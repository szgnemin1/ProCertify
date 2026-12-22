/* Copyright (c) 2026 Mehmet Emin Sezgin (szgn_emin) <m.e.sezgin04@gmail.com>. Lisans: PolyForm Noncommercial 1.0.0 — Kaynak kod açıktır; yazılı izin olmadan satılamaz, ticari amaçla kullanılamaz veya ücretli bir sisteme dahil edilemez. */
import express from "express"
import path from "path"
import fs from "fs"
import crypto from "crypto"
import jwt from "jsonwebtoken"
import { exec } from "child_process"
import { jsPDF } from "jspdf"
import {
  normalizeTrText,
  getEffectiveValidityRule,
  extractIssueDateStr,
  calculateCertificateValidity,
  computeValidityStatus
} from "./services/validityHelper"

// Minimal .env loader (no extra dependency required)
(() => {
  try {
    const envPath = path.join(process.cwd(), '.env')
    if (!fs.existsSync(envPath)) return
    const lines = fs.readFileSync(envPath, 'utf-8').split(/\r?\n/)
    for (const rawLine of lines) {
      const line = rawLine.trim()
      if (!line || line.startsWith('#')) continue
      const eqIdx = line.indexOf('=')
      if (eqIdx <= 0) continue
      const k = line.slice(0, eqIdx).trim()
      const v = line.slice(eqIdx + 1).trim().replace(/^['"]|['"]$/g, '')
      if (k && process.env[k] === undefined) {
        process.env[k] = v
      }
    }
  } catch (_) {}
})()

const getInternalHeaders = (extra: Record<string, string> = {}): Record<string, string> => {
  const key = process.env.INTERNAL_API_KEY ? String(process.env.INTERNAL_API_KEY).trim() : ''
  return {
    ...extra,
    ...(key ? { 'X-Internal-Api-Key': key } : {})
  }
}

const requireInternalAccess = (req: express.Request, res: express.Response, next: express.NextFunction) => {
  const remoteIp = String(req.socket?.remoteAddress || '')
  const isLocal = remoteIp === '127.0.0.1' || remoteIp === '::1' || remoteIp === '::ffff:127.0.0.1'
  if (!isLocal || req.headers['x-forwarded-for']) {
    return res.status(403).json({ success: false, error: 'Yalnızca yerel servis erişimi.' })
  }
  const expectedKey = process.env.INTERNAL_API_KEY ? String(process.env.INTERNAL_API_KEY).trim() : ''
  if (expectedKey) {
    const providedKey = String(req.headers['x-internal-api-key'] || '').trim()
    const a = Buffer.from(providedKey)
    const b = Buffer.from(expectedKey)
    if (!providedKey || a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return res.status(401).json({ success: false, error: 'Geçersiz veya eksik X-Internal-Api-Key.' })
    }
  }
  next()
}

const JWT_SECRET = "procertify-super-secret-key-2024-static"

async function startServer() {
  const app = express()
  const PORT = 3000

  app.use(express.json({ limit: '200mb' }))
  
  const DATA_FILE = path.join(process.cwd(), 'data.json')
  const CERT_FILE = path.join(process.cwd(), 'certificates.json')
  const CERTS_DIR = path.join(process.cwd(), 'storage', 'certs')

  if (!fs.existsSync(CERTS_DIR)) {
    try { fs.mkdirSync(CERTS_DIR, { recursive: true }) } catch (e) { /* ignore */ }
  }
  
  const isProduction = process.env.NODE_ENV === "production"

  // Helper functions for reading and writing JSON storage safely
  const readJsonFile = <T>(filePath: string, defaultValue: T): T => {
    try {
      if (fs.existsSync(filePath)) {
        const content = fs.readFileSync(filePath, 'utf-8')
        return JSON.parse(content) as T
      }
    } catch (err) {
      console.error(`Error reading ${filePath}:`, err)
    }
    return defaultValue
  }

  const writeJsonFile = (filePath: string, data: any): void => {
    try {
      const tempPath = `${filePath}.tmp`
      fs.writeFileSync(tempPath, JSON.stringify(data, null, 2), 'utf-8')
      fs.renameSync(tempPath, filePath)
    } catch (err) {
      console.error(`Error writing ${filePath}:`, err)
    }
  }

  // Ensure initial data files exist if not present
  if (!fs.existsSync(DATA_FILE)) {
    writeJsonFile(DATA_FILE, { projects: [], signatures: [], companies: [], serverSettings: {} })
  }
  if (!fs.existsSync(CERT_FILE)) {
    writeJsonFile(CERT_FILE, {})
  }

  const TETKIK_API_URL = process.env.TETKIK_API_URL || 'http://127.0.0.1:4000'
  const FATURA_API_URL = process.env.FATURA_API_URL || 'http://127.0.0.1:5000'
  const INVALID_PERSONNEL = new Set(['-', '.', 'belirlenmedi', 'ek2 firmaya teslim', 'dr', 'al.,', 'yok'])

  const pendingUserOtps = new Map<string, { code: string; specialistName: string; expiresAt: number }>()

  const getTetkikDataFileFallback = () => {
    const candidatePaths = [
      process.env.TETKIK_DATA_PATH,
      path.join(process.cwd(), '..', 'osgb-fatura-takip-main', 'osgb-tetkik-takip', 'global_data.json'),
      'C:\\osgb-tetkik\\extracted\\osgb-tetkik-takip-sistemi-main\\global_data.json',
      'C:\\osgb-tetkik\\app\\global_data.json',
      'C:\\osgb-tetkik\\global_data.json'
    ].filter(Boolean) as string[]
    return candidatePaths.find(p => {
      try { return fs.existsSync(p) } catch (_) { return false }
    }) || null
  }

  const fetchTetkikPersonnelAndCompanies = async (): Promise<{
    specialists: string[]
    doctors: string[]
    companies: Array<{ id: string; name: string; hazardClass: string; assignedSpecialist: string; assignedDoctor: string; isPassive?: boolean }>
  }> => {
    try {
      const resp = await fetch(`${TETKIK_API_URL}/api/internal/personnel`, {
        headers: getInternalHeaders(),
        signal: AbortSignal.timeout(3500)
      })
      if (resp.ok) {
        const json: any = await resp.json()
        return {
          specialists: Array.isArray(json.specialists) ? json.specialists : [],
          doctors: Array.isArray(json.doctors) ? json.doctors : [],
          companies: Array.isArray(json.companies) ? json.companies : []
        }
      }
    } catch (_) {}

    const foundPath = getTetkikDataFileFallback()
    if (!foundPath) return { specialists: [], doctors: [], companies: [] }
    const raw = readJsonFile<any>(foundPath, { companies: [], appSettings: {} })
    const companies = Array.isArray(raw.companies) ? raw.companies : []

    const deriveList = (configured: any, field: 'assignedSpecialist' | 'assignedDoctor') => {
      const map = new Map<string, string>()
      const add = (val: any) => {
        const clean = String(val || '').replace(/\s+/g, ' ').trim()
        const k = normalizeTrText(clean)
        if (clean.length >= 3 && !INVALID_PERSONNEL.has(k) && !map.has(k)) map.set(k, clean)
      }
      if (Array.isArray(configured) && configured.length > 0) configured.forEach(add)
      else companies.forEach((c: any) => add(c?.[field]))
      return Array.from(map.values()).sort((a, b) => a.localeCompare(b, 'tr'))
    }

    return {
      specialists: deriveList(raw.appSettings?.specialists, 'assignedSpecialist'),
      doctors: deriveList(raw.appSettings?.doctors, 'assignedDoctor'),
      companies: companies.map((c: any) => ({
        id: c.id,
        name: c.name,
        hazardClass: c.hazardClass || '',
        assignedSpecialist: c.assignedSpecialist || '',
        assignedDoctor: c.assignedDoctor || '',
        isPassive: Boolean(c.isPassive)
      }))
    }
  }

  const mergeSpecialistLists = (
    tetkikSpecialists: string[],
    specialistUsers?: Record<string, any>,
    savedSpecialists?: string[]
  ): string[] => {
    const map = new Map<string, string>()
    const add = (val: any) => {
      const clean = String(val || '').replace(/\s+/g, ' ').trim()
      if (!clean) return
      const key = normalizeTrText(clean)
      if (!key || INVALID_PERSONNEL.has(key) || map.has(key)) return
      map.set(key, clean)
    }
    if (Array.isArray(tetkikSpecialists)) tetkikSpecialists.forEach(add)
    if (Array.isArray(savedSpecialists)) savedSpecialists.forEach(add)
    if (specialistUsers && typeof specialistUsers === 'object') {
      Object.entries(specialistUsers).forEach(([k, cfg]) => {
        add(cfg?.name || k)
      })
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b, 'tr'))
  }

  const resolveTetkikCompanyInfo = (
    certCompanyName: string,
    tetkikCompanies: Array<{ id: string; name: string; hazardClass: string; assignedSpecialist: string; assignedDoctor: string }>,
    mappings: Record<string, string>
  ) => {
    const cleanCertComp = String(certCompanyName || '').trim()
    if (!cleanCertComp) return null
    const normCert = normalizeTrText(cleanCertComp)

    const byNorm = new Map<string, typeof tetkikCompanies[0]>()
    tetkikCompanies.forEach(c => {
      const nc = normalizeTrText(c.name)
      if (nc && !byNorm.has(nc)) byNorm.set(nc, c)
    })

    // 1. Direct exact normalized match in Tetkik
    if (byNorm.has(normCert)) return byNorm.get(normCert)!

    // 2. Reverse lookup through tetkikCompanyMappings (tetkikName -> procertifyName)
    for (const [tetkikKey, mappedProName] of Object.entries(mappings || {})) {
      if (normalizeTrText(mappedProName) === normCert) {
        const found = byNorm.get(normalizeTrText(tetkikKey))
        if (found) return found
      }
    }

    // 3. Forward lookup in case certCompanyName is itself a Tetkik name mapped to ProCertify
    const forward = mappings?.[cleanCertComp]
    if (forward && byNorm.has(normalizeTrText(forward))) {
      return byNorm.get(normalizeTrText(forward))!
    }

    return null
  }

  const extractCertCompanyName = (rec: any): string => {
    if (rec?.company && String(rec.company).trim()) return String(rec.company).trim()
    if (rec?.fields && typeof rec.fields === 'object') {
      for (const [k, v] of Object.entries(rec.fields)) {
        if (!v || typeof v !== 'string') continue
        const lk = normalizeTrText(k)
        if (lk.includes('firma') || lk.includes('kurum') || lk.includes('sirket') || lk.includes('şirket') || lk.includes('company')) {
          return v.trim()
        }
      }
    }
    return ''
  }

  const findBestProjectForRecord = (rec: any, projectsList: any[]) => {
    const ids = Array.isArray(rec?.projectIds) ? rec.projectIds : []
    if (ids.length > 0) {
      const byId = projectsList.find(p => ids.includes(p.id))
      if (byId) return byId
    }
    const pNames = Array.isArray(rec?.projects) ? rec.projects : []
    for (const pn of pNames) {
      const n = normalizeTrText(pn)
      const byName = projectsList.find(p => normalizeTrText(p.name) === n)
      if (byName) return byName
    }
    return null
  }

  const computeEnrichedValidityFields = (
    rec: any,
    projectsList: any[],
    tetkikCompanies: Array<{ id: string; name: string; hazardClass: string; assignedSpecialist: string; assignedDoctor: string }>,
    mappings: Record<string, string>
  ) => {
    const companyName = extractCertCompanyName(rec)
    const tetkikComp = resolveTetkikCompanyInfo(companyName, tetkikCompanies, mappings)
    const proj = findBestProjectForRecord(rec, projectsList)
    const projName = proj?.name || (Array.isArray(rec?.projects) ? rec.projects[0] : '') || ''
    const rule = getEffectiveValidityRule(projName, proj?.validityRule)
    const issueRaw = extractIssueDateStr(rec?.fields, rec?.date)
    const hazardClass = tetkikComp?.hazardClass || rec?.hazardClass || 'Tehlikeli'
    const calc = calculateCertificateValidity(issueRaw, hazardClass, rule)

    return {
      companyName,
      tetkikComp,
      projName,
      ...calc
    }
  }

  const ensureExistingCertsEnriched = async (forceRecalculate = false) => {
    const data = readJsonFile<any>(DATA_FILE, { projects: [], companies: [], tetkikCompanyMappings: {} })
    const certs = readJsonFile<Record<string, any>>(CERT_FILE, {})
    const keys = Object.keys(certs)
    if (keys.length === 0) return 0

    const needsWork = forceRecalculate || keys.some(k => certs[k] && certs[k].validUntil === undefined)
    if (!needsWork) return 0

    const { companies: tetkikCompanies } = await fetchTetkikPersonnelAndCompanies()
    const projectsList = Array.isArray(data.projects) ? data.projects : []
    const mappings = data.tetkikCompanyMappings || {}
    let updatedCount = 0

    for (const k of keys) {
      const rec = certs[k]
      if (!rec) continue
      if (!forceRecalculate && rec.validUntil !== undefined) continue
      const enriched = computeEnrichedValidityFields(rec, projectsList, tetkikCompanies, mappings)
      rec.issueDate = enriched.issueDate
      rec.issueDateDisplay = enriched.issueDateDisplay
      rec.validUntil = enriched.validUntil
      rec.validUntilDisplay = enriched.validUntilDisplay
      rec.validityYears = enriched.validityYears
      rec.hazardClass = enriched.hazardClassUsed
      updatedCount++
    }

    if (updatedCount > 0) {
      writeJsonFile(CERT_FILE, certs)
    }
    return updatedCount
  }

  // Sunucu açılışında mevcut sertifikaların geçerlilik tarihlerini eksikse otomatik hesapla
  ensureExistingCertsEnriched(false).catch(() => {})

  const verifyToken = (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const authHeader = req.headers['authorization']
    const token = authHeader && authHeader.split(' ')[1]
    
    if (!token) {
      return res.status(401).json({ error: "Erişim reddedildi. Oturum açmanız gerekiyor." })
    }
    
    try {
      const verified: any = jwt.verify(token, JWT_SECRET)
      const role: 'admin' | 'user' = verified.role === 'user' ? 'user' : 'admin'
      const name: string = verified.name || (role === 'admin' ? 'Admin' : String(verified.user || 'Uzman'))
      ;(req as any).user = { role, name }
      next()
    } catch (err) {
      res.status(401).json({ error: "Geçersiz veya süresi dolmuş oturum." })
    }
  }

  const requireAdmin = (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const user = (req as any).user
    if (!user || user.role !== 'admin') {
      return res.status(403).json({ error: "Bu işlem için Admin yetkisi gereklidir." })
    }
    next()
  }

  // Giriş ekranı için Sevk'teki temiz İSG Uzmanı isimleri (şifre/telefon bilgisi DÖNDÜRÜLMEZ)
  app.get('/api/auth/specialists', async (req, res) => {
    try {
      const { specialists: tetkikSpecialists } = await fetchTetkikPersonnelAndCompanies()
      const data = readJsonFile<any>(DATA_FILE, { serverSettings: {} })
      const userConfigs: Record<string, any> = data?.serverSettings?.specialistUsers || {}
      const specialists = mergeSpecialistLists(tetkikSpecialists, userConfigs, data?.serverSettings?.specialists)
      const hasDefaultPwd = Boolean(String(data?.serverSettings?.defaultUserPassword || '').trim())

      const items = specialists.map(name => {
        const cfg = Object.entries(userConfigs).find(([k]) => normalizeTrText(k) === normalizeTrText(name))?.[1]
        return {
          name,
          isActive: cfg?.isActive !== false,
          hasOtp: Boolean(cfg?.phone && String(cfg.phone).replace(/\D/g, '').length >= 10),
          canLogin: Boolean((cfg?.password && String(cfg.password).trim()) || hasDefaultPwd)
        }
      })
      res.json({ success: true, specialists, items })
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message })
    }
  })

  app.get('/api/auth/me', verifyToken, (req, res) => {
    res.json({ success: true, user: (req as any).user })
  })

  app.get('/api/data', verifyToken, async (req, res) => {
    try {
      const data = readJsonFile<any>(DATA_FILE, { projects: [], signatures: [], companies: [], serverSettings: {}, tetkikCompanyMappings: {} })
      const safeSettings = { ...(data.serverSettings || {}) }
      delete safeSettings.adminPassword
      delete safeSettings.defaultUserPassword
      delete safeSettings.specialistUsers
      delete safeSettings.specialists
      res.json({
        projects: Array.isArray(data.projects) ? data.projects : [],
        signatures: Array.isArray(data.signatures) ? data.signatures : [],
        companies: Array.isArray(data.companies) ? data.companies : [],
        tetkikCompanyMappings: data.tetkikCompanyMappings || {},
        serverSettings: safeSettings
      })
    } catch (error) {
      console.error("Error reading data:", error)
      res.status(500).json({ error: "Veri okuma hatasi" })
    }
  })

  // Hafif canlı firma & eşleştirme listesi (açık tarayıcı sekmesinde F5 gerektirmeden anlık senkron için)
  app.get('/api/companies', verifyToken, (req, res) => {
    try {
      const data = readJsonFile<any>(DATA_FILE, { companies: [], tetkikCompanyMappings: {} })
      res.json({
        success: true,
        companies: Array.isArray(data.companies) ? data.companies : [],
        tetkikCompanyMappings: data.tetkikCompanyMappings || {}
      })
    } catch (error) {
      res.status(500).json({ error: "Firma listesi okuma hatasi" })
    }
  })

  app.get('/api/tetkik-companies-info', verifyToken, async (req, res) => {
    try {
      const { specialists, doctors, companies } = await fetchTetkikPersonnelAndCompanies()
      res.json({ success: true, specialists, doctors, companies })
    } catch (error: any) {
      res.status(500).json({ success: false, error: error.message })
    }
  })

  app.post('/api/data', verifyToken, requireAdmin, async (req, res) => {
    try {
      const { projects, signatures, companies, serverSettings } = req.body
      const current = readJsonFile<any>(DATA_FILE, { projects: [], signatures: [], companies: [], serverSettings: {} })
      if (projects !== undefined) current.projects = projects
      if (signatures !== undefined) current.signatures = signatures
      if (companies !== undefined) current.companies = companies
      if (serverSettings !== undefined && typeof serverSettings === 'object') {
        current.serverSettings = {
          ...(current.serverSettings || {}),
          ...serverSettings,
          adminPassword: current.serverSettings?.adminPassword,
          defaultUserPassword: current.serverSettings?.defaultUserPassword,
          specialistUsers: current.serverSettings?.specialistUsers,
          specialists: current.serverSettings?.specialists
        }
      }
      writeJsonFile(DATA_FILE, current)
      res.json({ success: true })
    } catch (error) {
      console.error("Error writing data:", error)
      res.status(500).json({ error: "Veri kaydetme hatasi" })
    }
  })

  app.post('/api/login', async (req, res) => {
    try {
      const { password } = req.body || {}
      const cleanPassword = String(password || '')
      if (!cleanPassword.trim()) {
        return res.status(400).json({ success: false, error: "Lütfen şifrenizi girin." })
      }

      const data = readJsonFile<any>(DATA_FILE, { serverSettings: {} })
      const adminPassword = data?.serverSettings?.adminPassword || "159357Vp!!"

      // 1. Önce Admin şifresini kontrol et
      if (cleanPassword === adminPassword) {
        const token = jwt.sign({ role: "admin", name: "Admin", user: "admin" }, JWT_SECRET, { expiresIn: "24h" })
        return res.json({ success: true, token, user: { role: "admin", name: "Admin" } })
      }

      // 2. Aktif İSG Uzmanı kullanıcıları arasında şifreyle birebir eşleşeni bul
      const userConfigs: Record<string, any> = data?.serverSettings?.specialistUsers || {}
      const { specialists } = await fetchTetkikPersonnelAndCompanies()

      let matchedUser: { name: string; phone?: string; isActive?: boolean } | null = null
      for (const [keyName, cfg] of Object.entries(userConfigs)) {
        if (!cfg || cfg.isActive === false) continue
        const uPwd = String(cfg.password || '').trim()
        if (uPwd && uPwd === cleanPassword) {
          // Sevk listesiyle normalize isim eşleşmesi varsa resmi adı kullan, yoksa keyName
          const officialName = specialists.find(s => normalizeTrText(s) === normalizeTrText(cfg.name || keyName)) || cfg.name || keyName
          matchedUser = { name: officialName, phone: cfg.phone, isActive: cfg.isActive }
          break
        }
      }

      if (!matchedUser) {
        return res.status(401).json({ success: false, error: "Hatalı şifre." })
      }

      const rawPhone = String(matchedUser.phone || '').trim()
      const digits = rawPhone.replace(/\D/g, '')
      if (digits.length >= 10) {
        const otpCode = String(crypto.randomInt(100000, 1000000))
        const otpToken = crypto.randomBytes(24).toString('hex')
        pendingUserOtps.set(otpToken, {
          code: otpCode,
          specialistName: matchedUser.name,
          expiresAt: Date.now() + 5 * 60 * 1000
        })

        // Fatura ortak WhatsApp hattından SADECE 6 haneli kısa onay kodu gönder
        try {
          const waRes = await fetch(`${FATURA_API_URL}/api/whatsapp/send-external`, {
            method: 'POST',
            headers: getInternalHeaders({ 'Content-Type': 'application/json' }),
            signal: AbortSignal.timeout(10000),
            body: JSON.stringify({
              system: 'sertifika_otp',
              phone: rawPhone,
              message: otpCode
            })
          })
          const waJson: any = await waRes.json().catch(() => ({}))
          if (!waRes.ok || !waJson.success) {
            pendingUserOtps.delete(otpToken)
            return res.status(503).json({
              success: false,
              error: waJson.error || "WhatsApp onay kodu gönderilemedi. Fatura sisteminde WhatsApp bağlantısını kontrol edin."
            })
          }
        } catch (_) {
          pendingUserOtps.delete(otpToken)
          return res.status(503).json({
            success: false,
            error: "WhatsApp servisine ulaşılamadı. Lütfen Fatura sisteminin açık ve WhatsApp'ın bağlı olduğundan emin olun."
          })
        }

        const maskedPhone = digits.length >= 4
          ? `${'*'.repeat(Math.max(0, digits.length - 4))}${digits.slice(-4)}`
          : '***'
        return res.json({
          success: true,
          otpRequired: true,
          otpToken,
          maskedPhone,
          specialistName: matchedUser.name
        })
      }

      const token = jwt.sign({ role: 'user', name: matchedUser.name }, JWT_SECRET, { expiresIn: "24h" })
      return res.json({ success: true, token, user: { role: 'user', name: matchedUser.name } })
    } catch (err: any) {
      console.error("Login error:", err)
      res.status(500).json({ success: false, error: "Giriş sırasında sunucu hatası oluştu." })
    }
  })

  app.post('/api/login/verify-otp', (req, res) => {
    const { otpToken, code } = req.body || {}
    if (!otpToken || !code) {
      return res.status(400).json({ success: false, error: "Onay kodu ve oturum bilgisi gereklidir." })
    }
    const entry = pendingUserOtps.get(String(otpToken))
    if (!entry) {
      return res.status(401).json({ success: false, error: "Onay kodu oturumu bulunamadı veya süresi doldu." })
    }
    if (Date.now() > entry.expiresAt) {
      pendingUserOtps.delete(String(otpToken))
      return res.status(401).json({ success: false, error: "Onay kodunun süresi doldu. Lütfen tekrar giriş yapın." })
    }
    if (String(code).trim() !== entry.code) {
      return res.status(401).json({ success: false, error: "Onay kodu hatalı." })
    }
    pendingUserOtps.delete(String(otpToken))
    const token = jwt.sign({ role: 'user', name: entry.specialistName }, JWT_SECRET, { expiresIn: "24h" })
    res.json({ success: true, token, user: { role: 'user', name: entry.specialistName } })
  })

  app.get('/api/admin/users', verifyToken, requireAdmin, async (req, res) => {
    try {
      const { specialists: tetkikSpecialists, companies } = await fetchTetkikPersonnelAndCompanies()
      const data = readJsonFile<any>(DATA_FILE, { serverSettings: {} })
      const specialistUsers = data?.serverSettings?.specialistUsers || {}
      const specialists = mergeSpecialistLists(tetkikSpecialists, specialistUsers, data?.serverSettings?.specialists)
      res.json({
        success: true,
        specialists,
        companies,
        specialistUsers
      })
    } catch (e: any) {
      res.status(500).json({ success: false, error: e.message })
    }
  })

  app.post('/api/admin/users', verifyToken, requireAdmin, async (req, res) => {
    try {
      const { specialistUsers, specialists } = req.body || {}
      const data = readJsonFile<any>(DATA_FILE, { projects: [], signatures: [], companies: [], serverSettings: {} })
      if (!data.serverSettings) data.serverSettings = {}
      const adminPassword = data?.serverSettings?.adminPassword || "159357Vp!!"

      if (specialistUsers && typeof specialistUsers === 'object') {
        const usedPasswords = new Map<string, string>()
        for (const [nameKey, cfg] of Object.entries(specialistUsers as Record<string, any>)) {
          if (!cfg || cfg.isActive === false) continue
          const pwd = String(cfg.password || '').trim()
          if (!pwd) continue
          if (pwd === adminPassword) {
            return res.status(400).json({
              success: false,
              error: `"${nameKey}" için girilen şifre Admin şifresiyle aynı olamaz.`
            })
          }
          if (usedPasswords.has(pwd)) {
            return res.status(400).json({
              success: false,
              error: `Aynı şifre birden fazla kullanıcıya verilemez ("${usedPasswords.get(pwd)}" ve "${nameKey}").`
            })
          }
          usedPasswords.set(pwd, nameKey)
        }
        data.serverSettings.specialistUsers = specialistUsers
      }

      const mergedSpecialists = mergeSpecialistLists(
        Array.isArray(specialists) ? specialists : [],
        data.serverSettings.specialistUsers,
        data.serverSettings.specialists
      )
      data.serverSettings.specialists = mergedSpecialists

      writeJsonFile(DATA_FILE, data)

      // Kullanıcı listesini Sevk sistemindeki uzman listesiyle de senkronize et
      let tetkikSynced = false
      try {
        const syncRes = await fetch(`${TETKIK_API_URL}/api/internal/specialists`, {
          method: 'POST',
          headers: getInternalHeaders({ 'Content-Type': 'application/json' }),
          signal: AbortSignal.timeout(3500),
          body: JSON.stringify({ specialists: mergedSpecialists })
        })
        tetkikSynced = syncRes.ok
      } catch (_) {}

      res.json({
        success: true,
        specialistUsers: data.serverSettings.specialistUsers || {},
        specialists: mergedSpecialists,
        tetkikSynced
      })
    } catch (e: any) {
      res.status(500).json({ success: false, error: e.message })
    }
  })

  app.get('/api/admin/specialist-assignments', verifyToken, requireAdmin, async (req, res) => {
    try {
      const { specialists: tetkikSpecialists, companies } = await fetchTetkikPersonnelAndCompanies()
      const data = readJsonFile<any>(DATA_FILE, { serverSettings: {} })
      const specialists = mergeSpecialistLists(
        tetkikSpecialists,
        data?.serverSettings?.specialistUsers,
        data?.serverSettings?.specialists
      )
      res.json({ success: true, specialists, companies })
    } catch (e: any) {
      res.status(500).json({ success: false, error: e.message })
    }
  })

  app.post('/api/admin/assign-specialist', verifyToken, requireAdmin, async (req, res) => {
    try {
      const { companyIds, companyNames, specialistName } = req.body || {}
      const r = await fetch(`${TETKIK_API_URL}/api/internal/assign-specialist`, {
        method: 'POST',
        headers: getInternalHeaders({ 'Content-Type': 'application/json' }),
        signal: AbortSignal.timeout(4500),
        body: JSON.stringify({ companyIds, companyNames, specialistName })
      })
      const json: any = await r.json().catch(() => ({}))
      if (!r.ok || !json.success) {
        return res.status(r.status || 500).json({ success: false, error: json.error || 'Firma ataması Sevk sistemine yazılamadı.' })
      }
      res.json(json)
    } catch (e: any) {
      res.status(503).json({ success: false, error: 'Sevk sunucusuna ulaşılamadı.' })
    }
  })

  app.post('/api/admin/import-isgkatip', verifyToken, requireAdmin, async (req, res) => {
    try {
      const { fileBase64, fileName, csvText } = req.body || {}
      const r = await fetch(`${TETKIK_API_URL}/api/internal/import-isgkatip`, {
        method: 'POST',
        headers: getInternalHeaders({ 'Content-Type': 'application/json' }),
        signal: AbortSignal.timeout(20000),
        body: JSON.stringify({ fileBase64, fileName, csvText })
      })
      const json: any = await r.json().catch(() => ({}))
      if (!r.ok || !json.success) {
        return res.status(r.status || 500).json({ success: false, error: json.error || 'İSG-KATİP dosyası içe aktarılamadı.' })
      }
      res.json(json)
    } catch (e: any) {
      res.status(503).json({ success: false, error: 'Sevk sunucusuna ulaşılamadı.' })
    }
  })

  app.post('/api/change-password', verifyToken, requireAdmin, (req, res) => {
    try {
      const { newPassword } = req.body
      if (!newPassword || typeof newPassword !== 'string' || newPassword.trim().length === 0) {
        return res.status(400).json({ success: false, error: "Lütfen geçerli bir şifre girin." })
      }
      const data = readJsonFile<any>(DATA_FILE, { projects: [], signatures: [], companies: [], serverSettings: {} })
      if (!data.serverSettings) data.serverSettings = {}
      data.serverSettings.adminPassword = newPassword.trim()
      writeJsonFile(DATA_FILE, data)
      res.json({ success: true, message: "Şifre başarıyla güncellendi!" })
    } catch (error) {
      console.error("Error changing password:", error)
      res.status(500).json({ success: false, error: "Şifre değiştirilirken hata oluştu." })
    }
  })

  const saveCertImageIfBase64 = (record: any) => {
    if (!record || !record.serialNo || !record.image) return
    const imgStr = record.image
    if (typeof imgStr === 'string' && imgStr.startsWith('data:image/')) {
      try {
        const safeSerial = record.serialNo.replace(/[^a-zA-Z0-9_\-]/g, '')
        const isPng = imgStr.startsWith('data:image/png')
        const ext = isPng ? 'png' : 'jpg'
        const base64Data = imgStr.replace(/^data:image\/\w+;base64,/, '')
        const filePath = path.join(CERTS_DIR, `${safeSerial}.${ext}`)
        fs.writeFileSync(filePath, Buffer.from(base64Data, 'base64'))
        record.image = `/api/cert-image/${safeSerial}`
      } catch (err) {
        console.error("Error offloading certificate image to disk:", err)
      }
    }
  }

  app.get('/api/cert-image/:id', (req, res) => {
    const safeSerial = req.params.id.replace(/[^a-zA-Z0-9_\-]/g, '')
    const jpgPath = path.join(CERTS_DIR, `${safeSerial}.jpg`)
    const pngPath = path.join(CERTS_DIR, `${safeSerial}.png`)
    const targetPath = fs.existsSync(jpgPath) ? jpgPath : (fs.existsSync(pngPath) ? pngPath : null)
    if (targetPath) {
      res.setHeader('Cache-Control', 'public, max-age=86400')
      res.sendFile(targetPath)
    } else {
      res.status(404).send('Sertifika görseli bulunamadı.')
    }
  })

  const extractCertEmployeeFields = (rec: any) => {
    let fullName = ''
    let tcNo = ''
    const fields = rec?.fields && typeof rec.fields === 'object' ? rec.fields : {}
    for (const [k, v] of Object.entries(fields)) {
      if (!v || typeof v !== 'string') continue
      const nk = normalizeTrText(k)
      if (!fullName && (nk.includes('ad soyad') || nk === 'adsoyad' || nk === 'isim' || nk.includes('çalışan') || nk.includes('calisan'))) {
        fullName = v.trim()
      }
      if (!tcNo && (nk.includes('tc') || nk.includes('kimlik'))) {
        tcNo = v.trim()
      }
    }
    return { fullName: fullName || '-', tcNo: tcNo || '-' }
  }

  app.get('/api/verify/:id', async (req, res) => {
    try {
      const certs = readJsonFile<Record<string, any>>(CERT_FILE, {})
      const record = certs[req.params.id]
      if (record) {
        if (record.validUntil === undefined) {
          const data = readJsonFile<any>(DATA_FILE, { projects: [], tetkikCompanyMappings: {} })
          const { companies: tetkikCompanies } = await fetchTetkikPersonnelAndCompanies()
          const enriched = computeEnrichedValidityFields(record, Array.isArray(data.projects) ? data.projects : [], tetkikCompanies, data.tetkikCompanyMappings || {})
          record.issueDate = enriched.issueDate
          record.issueDateDisplay = enriched.issueDateDisplay
          record.validUntil = enriched.validUntil
          record.validUntilDisplay = enriched.validUntilDisplay
          record.validityYears = enriched.validityYears
          record.hazardClass = enriched.hazardClassUsed
        }
        const resolvedCompany = extractCertCompanyName(record) || ''
        res.json({
          serialNo: record.serialNo,
          company: resolvedCompany,
          validUntil: record.validUntil || null,
          validUntilDisplay: record.validUntilDisplay || null,
          validityYears: record.validityYears ?? null
        })
      } else {
        res.status(404).json({ error: "Certificate not found" })
      }
    } catch (err) {
      res.status(500).json({ error: "Database error" })
    }
  })

  app.post('/api/issue', verifyToken, async (req, res) => {
    try {
      const records = req.body
      const certs = readJsonFile<Record<string, any>>(CERT_FILE, {})
      const data = readJsonFile<any>(DATA_FILE, { projects: [], tetkikCompanyMappings: {} })
      const projectsList = Array.isArray(data.projects) ? data.projects : []
      const mappings = data.tetkikCompanyMappings || {}
      const { companies: tetkikCompanies } = await fetchTetkikPersonnelAndCompanies()
      const caller = (req as any).user
      const validitySummary: Array<{ serialNo: string; validUntilDisplay: string | null; validityYears: number | null }> = []

      const processOne = (r: any) => {
        if (!r || !r.serialNo) return
        saveCertImageIfBase64(r)
        // SİSTEM KİLİDİ: Geçerlilik tarihi yalnızca şablon kuralı + firmanın Tetkik'teki tehlike sınıfı ile sunucuda hesaplanır
        const enriched = computeEnrichedValidityFields(r, projectsList, tetkikCompanies, mappings)
        r.issueDate = enriched.issueDate
        r.issueDateDisplay = enriched.issueDateDisplay
        r.validUntil = enriched.validUntil
        r.validUntilDisplay = enriched.validUntilDisplay
        r.validityYears = enriched.validityYears
        r.hazardClass = enriched.hazardClassUsed
        r.issuedBy = caller?.name || 'Sistem'
        r.issuedByRole = caller?.role || 'admin'
        certs[r.serialNo] = r
        validitySummary.push({
          serialNo: r.serialNo,
          validUntilDisplay: r.validUntilDisplay,
          validityYears: r.validityYears
        })
      }

      if (Array.isArray(records)) {
        for (const r of records) processOne(r)
      } else if (records && records.serialNo) {
        processOne(records)
      }
      writeJsonFile(CERT_FILE, certs)

      // Üretilen sertifika bir sevk kaydına aitse (hangi statüde olursa olsun) otomatik "Tamamlandı" olarak işaretle
      const issuedArr = Array.isArray(records) ? records : (records && records.serialNo ? [records] : [])
      const groupedByTarget = new Map<string, { referralId?: string; tcNo?: string; serialNos: string[] }>()
      for (const rec of issuedArr) {
        if (!rec || !rec.serialNo) continue
        const refId = typeof rec.referralId === 'string' && rec.referralId.trim() ? rec.referralId.trim() : undefined
        const tcVal = extractCertTcNo(rec)
        if (!refId && !tcVal) continue
        const key = refId ? `id:${refId}` : `tc:${tcVal}`
        const existing = groupedByTarget.get(key) || { referralId: refId, tcNo: tcVal, serialNos: [] }
        existing.serialNos.push(String(rec.serialNo))
        groupedByTarget.set(key, existing)
      }
      for (const entry of groupedByTarget.values()) {
        try {
          await markTetkikReferralCompleted(entry)
        } catch (err) {
          console.error('Auto queue complete on /api/issue failed:', err)
        }
      }

      res.json({ success: true, validitySummary })
    } catch (e) {
      console.error(e)
      res.status(500).json({ error: "Failed to issue certificates" })
    }
  })

  // Geçerlilik Takibi (Dinamik Firma Uzmanı Yetkilendirmesi ile)
  app.get('/api/certificates/validity', verifyToken, async (req, res) => {
    try {
      await ensureExistingCertsEnriched(false)
      const caller = (req as any).user as { role: 'admin' | 'user'; name: string }
      const certs = readJsonFile<Record<string, any>>(CERT_FILE, {})
      const data = readJsonFile<any>(DATA_FILE, { projects: [], tetkikCompanyMappings: {} })
      const projectsList = Array.isArray(data.projects) ? data.projects : []
      const mappings = data.tetkikCompanyMappings || {}
      const { companies: tetkikCompanies } = await fetchTetkikPersonnelAndCompanies()
      const callerNorm = normalizeTrText(caller.name)

      const rows: any[] = []
      for (const rec of Object.values(certs)) {
        if (!rec || !rec.serialNo) continue
        const companyName = extractCertCompanyName(rec)
        const tetkikComp = resolveTetkikCompanyInfo(companyName, tetkikCompanies, mappings)
        const currentSpecialist = tetkikComp?.assignedSpecialist || ''

        // YETKİ KURALI: Her kullanıcı herkese evrak yapabilir ama geçerlilik tarihini SADECE o firmanın GÜNCEL uzmanı (ve Admin) görür!
        if (caller.role !== 'admin') {
          if (!currentSpecialist || normalizeTrText(currentSpecialist) !== callerNorm) {
            continue
          }
        }

        const emp = extractCertEmployeeFields(rec)
        const enriched = rec.validUntil === undefined
          ? computeEnrichedValidityFields(rec, projectsList, tetkikCompanies, mappings)
          : null

        const validUntil = rec.validUntil !== undefined ? rec.validUntil : enriched?.validUntil || null
        const validUntilDisplay = rec.validUntilDisplay !== undefined ? rec.validUntilDisplay : enriched?.validUntilDisplay || null
        const validityYears = rec.validityYears !== undefined ? rec.validityYears : enriched?.validityYears || null
        const issueDateDisplay = rec.issueDateDisplay || enriched?.issueDateDisplay || ''
        const hazardClass = tetkikComp?.hazardClass || rec.hazardClass || enriched?.hazardClassUsed || ''
        const { status, daysRemaining } = computeValidityStatus(validUntil)

        rows.push({
          serialNo: rec.serialNo,
          fullName: emp.fullName,
          tcNo: emp.tcNo,
          company: companyName || '-',
          tetkikCompanyName: tetkikComp?.name || '',
          currentSpecialist: currentSpecialist || 'Atanmamış',
          hazardClass: hazardClass || '-',
          projects: Array.isArray(rec.projects) ? rec.projects : [],
          projectIds: Array.isArray(rec.projectIds) ? rec.projectIds : [],
          fields: rec.fields || {},
          issueDate: rec.issueDate || enriched?.issueDate || rec.date || '',
          issueDateDisplay,
          validUntil,
          validUntilDisplay,
          validityYears,
          status,
          daysRemaining,
          issuedBy: rec.issuedBy || '-',
          date: rec.date || '',
          image: rec.image || ''
        })
      }

      // Süresi dolmuş ve yaklaşanlar en üstte sıralansın
      rows.sort((a, b) => {
        const da = a.daysRemaining === null ? 999999 : a.daysRemaining
        const db = b.daysRemaining === null ? 999999 : b.daysRemaining
        return da - db
      })

      res.json({ success: true, items: rows, role: caller.role, userName: caller.name })
    } catch (e: any) {
      res.status(500).json({ success: false, error: e.message })
    }
  })

  // Admin Arşiv Listesi & Silme & Toplu Geçerlilik Yeniden Hesaplama
  app.get('/api/certificates/archive', verifyToken, requireAdmin, async (req, res) => {
    try {
      await ensureExistingCertsEnriched(false)
      const certs = readJsonFile<Record<string, any>>(CERT_FILE, {})
      const data = readJsonFile<any>(DATA_FILE, { tetkikCompanyMappings: {} })
      const { companies: tetkikCompanies } = await fetchTetkikPersonnelAndCompanies()
      const mappings = data.tetkikCompanyMappings || {}

      const items = Object.values(certs)
        .filter((r: any) => r && r.serialNo)
        .map((r: any) => {
          const emp = extractCertEmployeeFields(r)
          const companyName = extractCertCompanyName(r)
          const tetkikComp = resolveTetkikCompanyInfo(companyName, tetkikCompanies, mappings)
          const { status, daysRemaining } = computeValidityStatus(r.validUntil)
          return {
            serialNo: r.serialNo,
            fullName: emp.fullName,
            tcNo: emp.tcNo,
            company: companyName || '-',
            currentSpecialist: tetkikComp?.assignedSpecialist || '-',
            hazardClass: tetkikComp?.hazardClass || r.hazardClass || '-',
            projects: Array.isArray(r.projects) ? r.projects : [],
            issueDateDisplay: r.issueDateDisplay || '',
            validUntil: r.validUntil || null,
            validUntilDisplay: r.validUntilDisplay || null,
            validityYears: r.validityYears || null,
            status,
            daysRemaining,
            issuedBy: r.issuedBy || '-',
            date: r.date || '',
            image: r.image || ''
          }
        })
        .sort((a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime())

      res.json({ success: true, items })
    } catch (e: any) {
      res.status(500).json({ success: false, error: e.message })
    }
  })

  app.delete('/api/certificates/:serialNo', verifyToken, requireAdmin, (req, res) => {
    try {
      const serialNo = req.params.serialNo
      const certs = readJsonFile<Record<string, any>>(CERT_FILE, {})
      if (!certs[serialNo]) {
        return res.status(404).json({ success: false, error: 'Sertifika bulunamadı.' })
      }
      delete certs[serialNo]
      writeJsonFile(CERT_FILE, certs)
      res.json({ success: true })
    } catch (e: any) {
      res.status(500).json({ success: false, error: e.message })
    }
  })

  app.post('/api/admin/recalculate-validity', verifyToken, requireAdmin, async (req, res) => {
    try {
      const updatedCount = await ensureExistingCertsEnriched(true)
      res.json({ success: true, updatedCount })
    } catch (e: any) {
      res.status(500).json({ success: false, error: e.message })
    }
  })

  // --- TETKİK (SEVK) SİSTEMİ BEKLEME LİSTESİ ENTEGRASYONU ---

  const resolveTetkikGlobalDataPath = (): string | null => {
    const candidatePaths = [
      process.env.TETKIK_DATA_PATH,
      path.join(process.cwd(), '..', 'osgb-fatura-takip-main', 'osgb-tetkik-takip', 'global_data.json'),
      'C:\\osgb-tetkik\\extracted\\osgb-tetkik-takip-sistemi-main\\global_data.json',
      'C:\\osgb-tetkik\\app\\global_data.json',
      'C:\\osgb-tetkik\\global_data.json'
    ].filter(Boolean) as string[]

    return candidatePaths.find(p => {
      try { return fs.existsSync(p) } catch (_) { return false }
    }) || null
  }

  const extractCertTcNo = (rec: any): string => {
    const fields = rec?.fields && typeof rec.fields === 'object' ? rec.fields : {}
    // Önce TC/Kimlik anahtarlı alanlara bak
    for (const [k, v] of Object.entries(fields)) {
      if (typeof v !== 'string') continue
      const lk = normalizeTrText(k)
      if (lk.includes('tc') || lk.includes('kimlik') || lk.includes('tckn')) {
        const digits = v.replace(/\D/g, '')
        if (digits.length === 11) return digits
      }
    }
    // Sonra herhangi bir 11 haneli alan değeri
    for (const v of Object.values(fields)) {
      if (typeof v !== 'string') continue
      const digits = v.replace(/\D/g, '')
      if (digits.length === 11 && /^\d{11}$/.test(v.trim())) return digits
    }
    return ''
  }

  const markTetkikReferralCompleted = async ({
    referralId,
    tcNo,
    serialNos = []
  }: {
    referralId?: string
    tcNo?: string
    serialNos?: string[]
  }): Promise<{ ok: boolean; status?: number; source?: string; referralId?: string; queueStatus?: string; error?: string }> => {
    if (!referralId && !tcNo) {
      return { ok: false, status: 400, error: 'referralId veya tcNo gereklidir.' }
    }

    // 1. Önce Tetkik HTTP köprüsünü dene
    try {
      const resp = await fetch(`${TETKIK_API_URL}/api/internal/certificate-complete`, {
        method: 'POST',
        headers: getInternalHeaders({ 'Content-Type': 'application/json' }),
        signal: AbortSignal.timeout(5000),
        body: JSON.stringify({ referralId, tcNo, serialNos })
      })
      const data = await resp.json().catch(() => ({}))
      if (resp.ok) {
        return { ok: true, status: 200, source: 'http', ...data }
      }
      if (resp.status === 404) {
        return { ok: false, status: 404, error: data.error || 'Eşleşen sevk kaydı bulunamadı.' }
      }
    } catch (_) {}

    // 2. HTTP ulaşılamaz/hatalı ise doğrudan diskten global_data.json güncelle
    const foundPath = resolveTetkikGlobalDataPath()
    if (!foundPath) {
      return { ok: false, status: 500, error: 'Tetkik sunucusuna ve veri dosyasına ulaşılamadı.' }
    }
    const raw = readJsonFile<any>(foundPath, { referrals: [] })
    const referrals = Array.isArray(raw.referrals) ? raw.referrals : []
    let target: any = null
    if (referralId) {
      target = referrals.find((r: any) => r && r.id === referralId)
    }
    if (!target && tcNo) {
      const cleanTc = String(tcNo).replace(/\D/g, '')
      target = referrals
        .filter((r: any) => r && !r.isExternalRecord && r.status !== 'CANCELLED' && String(r.employee?.tcNo || '').replace(/\D/g, '') === cleanTc)
        .sort((a: any, b: any) => new Date(b.referralDate || 0).getTime() - new Date(a.referralDate || 0).getTime())[0]
    }
    if (!target) {
      return { ok: false, status: 404, error: 'Eşleşen sevk kaydı bulunamadı.' }
    }

    target.certificateCompleted = true
    target.certificateCompletedAt = new Date().toISOString()
    if (Array.isArray(serialNos) && serialNos.length > 0) {
      const existing = Array.isArray(target.certificateSerialNos) ? target.certificateSerialNos : []
      target.certificateSerialNos = Array.from(new Set([...existing, ...serialNos]))
    }
    writeJsonFile(foundPath, raw)
    return { ok: true, status: 200, source: 'file', referralId: target.id, queueStatus: 'COMPLETED' }
  }

  const loadTetkikQueueFromFileFallback = () => {
    const found = resolveTetkikGlobalDataPath()
    if (!found) return null
    const raw = readJsonFile<any>(found, { referrals: [], companies: [] })
    const companies = Array.isArray(raw.companies) ? raw.companies : []
    const companyById = new Map<string, any>(companies.map((c: any) => [c.id, c]))
    const companyByName = new Map<string, any>(companies.map((c: any) => [String(c.name || '').trim().toLowerCase(), c]))
    const referrals = Array.isArray(raw.referrals) ? raw.referrals : []

    return referrals
      .filter((r: any) => r && !r.isExternalRecord && r.status !== 'CANCELLED')
      .map((r: any) => {
        const compObj =
          (r.companyId && companyById.get(r.companyId)) ||
          (r.employee?.companyId && companyById.get(r.employee.companyId)) ||
          companyByName.get(String(r.employee?.company || '').trim().toLowerCase()) ||
          null

        let queueStatus = 'WAITING_EXAMS'
        if (r.certificateCompleted) queueStatus = 'COMPLETED'
        else if (r.doctorApproved) queueStatus = 'WAITING_CERTIFICATE'
        else if (r.status === 'COMPLETED' || Boolean(r.resultPdfPath)) queueStatus = 'WAITING_DOCTOR'

        return {
          referralId: r.id,
          fullName: r.employee?.fullName || '',
          tcNo: r.employee?.tcNo || '',
          birthDate: r.employee?.birthDate || '',
          phone: r.employee?.phone || '',
          companyName: compObj?.name || r.employee?.company || '',
          companyId: r.companyId || compObj?.id || '',
          hazardClass: compObj?.hazardClass || '',
          doctorName: r.doctorName || compObj?.assignedDoctor || '',
          specialistName: r.specialistName || compObj?.assignedSpecialist || '',
          referralDate: r.referralDate || '',
          exams: Array.isArray(r.exams) ? r.exams : [],
          examStatus: r.status || 'PENDING',
          hasPdf: Boolean(r.resultPdfPath),
          doctorApproved: Boolean(r.doctorApproved),
          doctorApprovedAt: r.doctorApprovedAt || null,
          certificateCompleted: Boolean(r.certificateCompleted),
          certificateCompletedAt: r.certificateCompletedAt || null,
          certificateSerialNos: Array.isArray(r.certificateSerialNos) ? r.certificateSerialNos : [],
          queueStatus
        }
      })
      .sort((a: any, b: any) => new Date(b.referralDate || 0).getTime() - new Date(a.referralDate || 0).getTime())
  }

  app.get('/api/tetkik-queue', verifyToken, async (req, res) => {
    try {
      try {
        const resp = await fetch(`${TETKIK_API_URL}/api/internal/certificate-queue`, {
          headers: getInternalHeaders(),
          signal: AbortSignal.timeout(4000)
        })
        if (resp.ok) {
          const data = await resp.json()
          return res.json({ success: true, source: 'http', queue: Array.isArray(data.queue) ? data.queue : [] })
        }
      } catch (_) {}

      const fallbackQueue = loadTetkikQueueFromFileFallback()
      if (fallbackQueue) {
        return res.json({ success: true, source: 'file', queue: fallbackQueue })
      }
      res.json({ success: true, source: 'offline', queue: [] })
    } catch (e: any) {
      res.status(500).json({ error: e.message })
    }
  })

  app.post('/api/tetkik-queue/complete', verifyToken, async (req, res) => {
    try {
      const { referralId, tcNo, serialNos } = req.body || {}
      const result = await markTetkikReferralCompleted({ referralId, tcNo, serialNos })
      if (!result.ok) {
        return res.status(result.status || 500).json({ success: false, error: result.error || 'Tetkik sistemi güncellenemedi.' })
      }
      res.json({ success: true, source: result.source, referralId: result.referralId, queueStatus: result.queueStatus || 'COMPLETED' })
    } catch (e: any) {
      console.error('Tetkik queue complete proxy error:', e)
      res.status(500).json({ success: false, error: 'Tetkik sunucusuna ulaşılamadı.' })
    }
  })

  // --- SEVK (TETKİK) ↔ SERTİFİKA KALICI FİRMA EŞLEŞTİRME & TEK MERKEZ FİRMA SENKRONU ---
  const generateShortCompanyName = (fullName: string): string => {
    const clean = String(fullName || '').trim().replace(/\s+/g, ' ')
    const words = clean.split(' ').filter(Boolean)
    if (words.length <= 2) return words.join('_').slice(0, 32)
    return `${words[0]}_${words[1]}`.slice(0, 32)
  }

  app.get('/api/tetkik-company-mappings', verifyToken, async (req, res) => {
    try {
      const data = readJsonFile<any>(DATA_FILE, { projects: [], signatures: [], companies: [], serverSettings: {}, tetkikCompanyMappings: {} })
      const mappings: Record<string, string> = data.tetkikCompanyMappings || {}
      const procertifyCompanies = Array.isArray(data.companies) ? data.companies : []

      // Tetkik'teki benzersiz firma isimlerini canlı kuyruktan çek
      let queue: any[] = []
      try {
        const resp = await fetch(`${TETKIK_API_URL}/api/internal/certificate-queue`, {
          headers: getInternalHeaders(),
          signal: AbortSignal.timeout(4000)
        })
        if (resp.ok) {
          const j = await resp.json()
          if (Array.isArray(j.queue)) queue = j.queue
        }
      } catch (_) {}
      if (queue.length === 0) {
        queue = loadTetkikQueueFromFileFallback() || []
      }

      const tetkikCompSet = new Set<string>()
      queue.forEach((q: any) => {
        const n = String(q.companyName || '').trim()
        if (n) tetkikCompSet.add(n)
      })
      Object.keys(mappings).forEach(k => { if (k.trim()) tetkikCompSet.add(k.trim()) })

      const tetkikCompanies = Array.from(tetkikCompSet).sort((a, b) => a.localeCompare(b, 'tr'))
      res.json({ success: true, mappings, tetkikCompanies, procertifyCompanies })
    } catch (e: any) {
      res.status(500).json({ error: e.message })
    }
  })

  app.post('/api/tetkik-company-mappings', verifyToken, requireAdmin, async (req, res) => {
    try {
      const { mappings, addCompanies } = req.body || {}
      const data = readJsonFile<any>(DATA_FILE, { projects: [], signatures: [], companies: [], serverSettings: {}, tetkikCompanyMappings: {} })
      if (!data.tetkikCompanyMappings) data.tetkikCompanyMappings = {}
      if (!Array.isArray(data.companies)) data.companies = []

      if (Array.isArray(addCompanies)) {
        for (const cName of addCompanies) {
          const clean = String(cName || '').trim()
          if (!clean) continue
          const exists = data.companies.some((c: any) => String(c.name || '').trim().toLowerCase() === clean.toLowerCase())
          if (!exists) {
            data.companies.push({
              id: `${Date.now()}${Math.random()}`,
              name: clean,
              shortName: generateShortCompanyName(clean)
            })
          }
        }
      }

      if (mappings && typeof mappings === 'object') {
        for (const [k, v] of Object.entries(mappings)) {
          const key = String(k || '').trim()
          const val = String(v || '').trim()
          if (!key) continue
          if (val) data.tetkikCompanyMappings[key] = val
          else delete data.tetkikCompanyMappings[key]
        }
      }

      writeJsonFile(DATA_FILE, data)
      res.json({ success: true, mappings: data.tetkikCompanyMappings, companies: data.companies })
    } catch (e: any) {
      res.status(500).json({ error: e.message })
    }
  })

  // Dahili Köprü: Fatura Sisteminden Tek Merkezli Firma Ekleme/Güncelleme (Localhost + X-Internal-Api-Key)
  app.post('/api/internal/firm-sync', requireInternalAccess, (req, res) => {
    try {
      const { id, name, shortName, oldName } = req.body || {}
      const cleanName = String(name || '').trim()
      if (!cleanName) return res.status(400).json({ error: 'Firma adı gereklidir.' })

      const data = readJsonFile<any>(DATA_FILE, { projects: [], signatures: [], companies: [], serverSettings: {}, tetkikCompanyMappings: {} })
      if (!Array.isArray(data.companies)) data.companies = []
      if (!data.tetkikCompanyMappings) data.tetkikCompanyMappings = {}

      const norm = (s: string) =>
        String(s || '')
          .replace(/İ/g, 'i').replace(/I/g, 'i').replace(/ı/g, 'i')
          .toLowerCase().replace(/\u0307/g, '').replace(/\s+/g, ' ').trim()

      const targetNorm = norm(cleanName)
      const oldNorm = oldName ? norm(String(oldName)) : ''
      const existingIdx = data.companies.findIndex((c: any) =>
        (id && c.id === id) || norm(c.name) === targetNorm || (oldNorm && norm(c.name) === oldNorm)
      )
      const finalShort = String(shortName || '').trim() || generateShortCompanyName(cleanName)

      let actionLabel = 'updated'
      if (existingIdx >= 0) {
        data.companies[existingIdx] = {
          ...data.companies[existingIdx],
          name: cleanName,
          shortName: data.companies[existingIdx].shortName || finalShort
        }
      } else {
        actionLabel = 'created'
        data.companies.push({
          id: id || `${Date.now()}${Math.random()}`,
          name: cleanName,
          shortName: finalShort
        })
      }

      if (oldNorm && oldNorm !== targetNorm) {
        for (const [k, v] of Object.entries(data.tetkikCompanyMappings)) {
          if (norm(k) === oldNorm) {
            delete data.tetkikCompanyMappings[k]
          } else if (norm(String(v || '')) === oldNorm) {
            data.tetkikCompanyMappings[k] = cleanName
          }
        }
      }

      // Yeni/güncellenen firma eklendiği anda Sevk ↔ Sertifika eşleşmesini de otomatik oluştur
      data.tetkikCompanyMappings[cleanName] = cleanName
      writeJsonFile(DATA_FILE, data)
      res.json({ success: true, action: actionLabel, name: cleanName, shortName: finalShort })
    } catch (e: any) {
      res.status(500).json({ error: e.message })
    }
  })

  // Dahili Köprü: CRM & Müşteri Portalı için Sertifika Listesi, Görsel ve PDF İndirme (Localhost + X-Internal-Api-Key)
  const buildCertTargetNameSet = (req: express.Request, mappings: Record<string, string>) => {
    const set = new Set<string>()
    const addNorm = (val?: string) => {
      const n = normalizeTrText(String(val || '').trim())
      if (n) set.add(n)
    }
    addNorm(String(req.query.companyName || ''))
    addNorm(String(req.query.tetkikCompanyName || ''))
    const extra = String(req.query.companyNames || '')
    if (extra) extra.split('|').forEach(addNorm)

    // Mapping üzerinden ters/düz eşleşmeleri ekle
    if (set.size > 0 && mappings && typeof mappings === 'object') {
      for (const [k, v] of Object.entries(mappings)) {
        const nk = normalizeTrText(k)
        const nv = normalizeTrText(String(v || ''))
        if (set.has(nk) && nv) set.add(nv)
        if (set.has(nv) && nk) set.add(nk)
      }
    }
    return set
  }

  const findCertImagePath = (serialNo: string): { filePath: string; ext: 'jpg' | 'png' } | null => {
    const safeSerial = String(serialNo || '').replace(/[^a-zA-Z0-9_\-]/g, '')
    if (!safeSerial) return null
    const jpgPath = path.join(CERTS_DIR, `${safeSerial}.jpg`)
    if (fs.existsSync(jpgPath)) return { filePath: jpgPath, ext: 'jpg' }
    const pngPath = path.join(CERTS_DIR, `${safeSerial}.png`)
    if (fs.existsSync(pngPath)) return { filePath: pngPath, ext: 'png' }
    return null
  }

  const parseImageDimensions = (buf: Buffer, ext: 'jpg' | 'png'): { width: number; height: number } => {
    try {
      if (ext === 'png' && buf.length >= 24) {
        return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) }
      }
      if (ext === 'jpg') {
        let offset = 2
        while (offset < buf.length) {
          const marker = buf.readUInt16BE(offset)
          offset += 2
          if (marker >= 0xFFC0 && marker <= 0xFFC3) {
            return { height: buf.readUInt16BE(offset + 3), width: buf.readUInt16BE(offset + 5) }
          }
          const len = buf.readUInt16BE(offset)
          offset += len
        }
      }
    } catch (_) {}
    return { width: 1123, height: 794 }
  }

  app.get('/api/internal/certificates', requireInternalAccess, async (req, res) => {
    try {
      await ensureExistingCertsEnriched(false)
      const allFlag = String(req.query.all || '') === '1'
      const certs = readJsonFile<Record<string, any>>(CERT_FILE, {})
      const data = readJsonFile<any>(DATA_FILE, { projects: [], tetkikCompanyMappings: {} })
      const projectsList = Array.isArray(data.projects) ? data.projects : []
      const mappings = data.tetkikCompanyMappings || {}
      const { companies: tetkikCompanies } = await fetchTetkikPersonnelAndCompanies()
      const targetNames = buildCertTargetNameSet(req, mappings)

      if (!allFlag && targetNames.size === 0) {
        return res.status(400).json({ success: false, error: 'companyName veya all=1 parametresi gereklidir.' })
      }

      const items: any[] = []
      for (const rec of Object.values(certs)) {
        if (!rec || !rec.serialNo) continue
        const companyName = extractCertCompanyName(rec)
        const tetkikComp = resolveTetkikCompanyInfo(companyName, tetkikCompanies, mappings)

        if (!allFlag) {
          const certNorm = normalizeTrText(companyName)
          const tetkikNorm = normalizeTrText(tetkikComp?.name || '')
          const matched = (certNorm && targetNames.has(certNorm)) || (tetkikNorm && targetNames.has(tetkikNorm))
          if (!matched) continue
        }

        const emp = extractCertEmployeeFields(rec)
        const enriched = rec.validUntil === undefined
          ? computeEnrichedValidityFields(rec, projectsList, tetkikCompanies, mappings)
          : null

        const validUntil = rec.validUntil !== undefined ? rec.validUntil : enriched?.validUntil || null
        const validUntilDisplay = rec.validUntilDisplay !== undefined ? rec.validUntilDisplay : enriched?.validUntilDisplay || null
        const validityYears = rec.validityYears !== undefined ? rec.validityYears : enriched?.validityYears || null
        const issueDateDisplay = rec.issueDateDisplay || enriched?.issueDateDisplay || ''
        const hazardClass = tetkikComp?.hazardClass || rec.hazardClass || enriched?.hazardClassUsed || ''
        const { status, daysRemaining } = computeValidityStatus(validUntil)
        const hasImage = Boolean(findCertImagePath(rec.serialNo))

        items.push({
          serialNo: rec.serialNo,
          fullName: emp.fullName,
          tcNo: emp.tcNo,
          company: companyName || '-',
          tetkikCompanyName: tetkikComp?.name || '',
          currentSpecialist: tetkikComp?.assignedSpecialist || '',
          hazardClass: hazardClass || '-',
          projects: Array.isArray(rec.projects) ? rec.projects : [],
          issueDate: rec.issueDate || enriched?.issueDate || rec.date || '',
          issueDateDisplay,
          validUntil,
          validUntilDisplay,
          validityYears,
          status,
          daysRemaining,
          hasImage
        })
      }

      items.sort((a, b) => {
        const da = a.daysRemaining === null ? 999999 : a.daysRemaining
        const db = b.daysRemaining === null ? 999999 : b.daysRemaining
        return da - db
      })

      res.json({ success: true, items, count: items.length })
    } catch (e: any) {
      res.status(500).json({ success: false, error: e.message || 'Sertifikalar alınamadı.' })
    }
  })

  const verifyCertCompanyOwnership = async (serialNo: string, req: express.Request) => {
    const skipCheck = String(req.query.skipCompanyCheck || '') === '1'
    const certs = readJsonFile<Record<string, any>>(CERT_FILE, {})
    const rec = certs[serialNo]
    if (!rec) return { ok: false, status: 404, error: 'Sertifika kaydı bulunamadı.' }
    if (skipCheck) return { ok: true, rec }
    const data = readJsonFile<any>(DATA_FILE, { tetkikCompanyMappings: {} })
    const mappings = data.tetkikCompanyMappings || {}
    const targetNames = buildCertTargetNameSet(req, mappings)
    if (targetNames.size === 0) return { ok: false, status: 403, error: 'Firma doğrulaması için companyName gereklidir.' }
    const { companies: tetkikCompanies } = await fetchTetkikPersonnelAndCompanies()
    const companyName = extractCertCompanyName(rec)
    const tetkikComp = resolveTetkikCompanyInfo(companyName, tetkikCompanies, mappings)
    const certNorm = normalizeTrText(companyName)
    const tetkikNorm = normalizeTrText(tetkikComp?.name || '')
    const matched = (certNorm && targetNames.has(certNorm)) || (tetkikNorm && targetNames.has(tetkikNorm))
    if (!matched) return { ok: false, status: 403, error: 'Bu sertifika firmanıza ait değildir.' }
    return { ok: true, rec }
  }

  app.get('/api/internal/certificates/:serialNo/image', requireInternalAccess, async (req, res) => {
    try {
      const safeSerial = String(req.params.serialNo || '').replace(/[^a-zA-Z0-9_\-]/g, '')
      const check = await verifyCertCompanyOwnership(safeSerial, req)
      if (!check.ok) return res.status(check.status || 403).json({ success: false, error: check.error })
      const img = findCertImagePath(safeSerial)
      if (!img) return res.status(404).json({ success: false, error: 'Sertifika görseli bulunamadı.' })
      res.setHeader('Content-Type', img.ext === 'png' ? 'image/png' : 'image/jpeg')
      res.sendFile(img.filePath)
    } catch (e: any) {
      res.status(500).json({ success: false, error: e.message || 'Görsel okunamadı.' })
    }
  })

  app.get('/api/internal/certificates/:serialNo/pdf', requireInternalAccess, async (req, res) => {
    try {
      const safeSerial = String(req.params.serialNo || '').replace(/[^a-zA-Z0-9_\-]/g, '')
      const check = await verifyCertCompanyOwnership(safeSerial, req)
      if (!check.ok) return res.status(check.status || 403).json({ success: false, error: check.error })
      const img = findCertImagePath(safeSerial)
      if (!img) return res.status(404).json({ success: false, error: 'Sertifika görseli bulunamadı.' })

      const imgBuffer = fs.readFileSync(img.filePath)
      const dims = parseImageDimensions(imgBuffer, img.ext)
      const orientation = dims.width >= dims.height ? 'landscape' : 'portrait'
      const pdf = new jsPDF({
        orientation,
        unit: 'px',
        format: [dims.width, dims.height],
        hotfixes: ['px_scaling']
      })
      const mimeType = img.ext === 'png' ? 'PNG' : 'JPEG'
      const dataUrl = `data:image/${img.ext === 'png' ? 'png' : 'jpeg'};base64,${imgBuffer.toString('base64')}`
      pdf.addImage(dataUrl, mimeType, 0, 0, dims.width, dims.height)
      const pdfBuffer = Buffer.from(pdf.output('arraybuffer'))

      res.setHeader('Content-Type', 'application/pdf')
      res.setHeader('Content-Disposition', `attachment; filename="${safeSerial}.pdf"`)
      res.send(pdfBuffer)
    } catch (e: any) {
      res.status(500).json({ success: false, error: e.message || 'PDF oluşturulamadı.' })
    }
  })

  // --- SERVER FOLDER & STORAGE MANAGEMENT ---
  const getServerRootPath = (): string => {
    const data = readJsonFile<any>(DATA_FILE, { serverSettings: {} })
    const configuredPath = data?.serverSettings?.rootPath
    if (configuredPath && typeof configuredPath === 'string' && configuredPath.trim().length > 0) {
      const resolved = path.resolve(configuredPath.trim())
      if (!fs.existsSync(resolved)) {
        try { fs.mkdirSync(resolved, { recursive: true }) } catch (e) { /* ignore */ }
      }
      return resolved
    }
    const defaultArchive = path.join(process.cwd(), 'archive')
    if (!fs.existsSync(defaultArchive)) {
      try { fs.mkdirSync(defaultArchive, { recursive: true }) } catch (e) { /* ignore */ }
    }
    return defaultArchive
  }

  const sanitizePath = (name: string): string => {
    return name.replace(/[^a-zA-Z0-9ğüşıöçĞÜŞİÖÇ\-\. _]/g, '_')
  }

  const isSafeSubPath = (baseDir: string, targetPath: string): boolean => {
    const resolvedBase = path.resolve(baseDir)
    const resolvedTarget = path.resolve(targetPath)
    return resolvedTarget === resolvedBase || (resolvedTarget.startsWith(resolvedBase + path.sep) && !resolvedTarget.includes('..'))
  }

  app.get('/api/server-folders/available-roots', verifyToken, async (req, res) => {
    try {
      const rootPath = getServerRootPath()
      res.json({ rootPath, exists: fs.existsSync(rootPath) })
    } catch (err: any) {
      res.status(500).json({ error: err.message })
    }
  })

  app.get('/api/server-folders/browse', verifyToken, async (req, res) => {
    try {
      const reqDir = (req.query.dir as string) || ''
      const rootPath = getServerRootPath()
      const targetPath = path.resolve(rootPath, reqDir)

      if (!isSafeSubPath(rootPath, targetPath)) {
        return res.status(403).json({ error: "Geçersiz veya yetkisiz dizin yolu." })
      }

      if (!fs.existsSync(targetPath)) {
        return res.json({ folders: [] })
      }

      const items = await fs.promises.readdir(targetPath, { withFileTypes: true })
      const folders = items.filter(item => item.isDirectory()).map(item => item.name)
      res.json({ folders, currentPath: path.relative(rootPath, targetPath) })
    } catch (error: any) {
      console.error("Browse error:", error)
      res.status(500).json({ error: error.message })
    }
  })

  app.post('/api/server-folders/create', verifyToken, async (req, res) => {
    try {
      const { targetDir, newFolderName } = req.body
      if (!newFolderName || typeof newFolderName !== 'string' || !newFolderName.trim()) {
        return res.status(400).json({ error: "Klasör ismi boş olamaz." })
      }

      const rootPath = getServerRootPath()
      const sanitized = sanitizePath(newFolderName.trim())
      const targetDirResolved = path.resolve(rootPath, targetDir || '')

      if (!isSafeSubPath(rootPath, targetDirResolved)) {
        return res.status(403).json({ error: "Yetkisiz dizin yolu." })
      }

      const fullNewFolderPath = path.join(targetDirResolved, sanitized)
      if (!isSafeSubPath(rootPath, fullNewFolderPath)) {
        return res.status(403).json({ error: "Geçersiz klasör konumu." })
      }

      if (fs.existsSync(fullNewFolderPath)) {
        return res.status(400).json({ error: "Bu isimde bir klasör zaten mevcut." })
      }

      await fs.promises.mkdir(fullNewFolderPath, { recursive: true })
      res.json({ success: true, folderName: sanitized })
    } catch (error: any) {
      console.error("Folder create error:", error)
      res.status(500).json({ error: error.message })
    }
  })

  app.post('/api/server-folders/save-file', verifyToken, async (req, res) => {
    try {
      const { targetDir, filename, fileBase64 } = req.body
      if (!filename || !fileBase64) {
        return res.status(400).json({ error: "Dosya adı ve içeriği gereklidir." })
      }

      const rootPath = getServerRootPath()
      const safeFilename = sanitizePath(filename)
      const targetDirResolved = path.resolve(rootPath, targetDir || '')

      if (!isSafeSubPath(rootPath, targetDirResolved)) {
        return res.status(403).json({ error: "Yetkisiz dizin yolu." })
      }

      if (!fs.existsSync(targetDirResolved)) {
        await fs.promises.mkdir(targetDirResolved, { recursive: true })
      }

      const base64Data = fileBase64.replace(/^data:(.*,)?/, "")
      const buffer = Buffer.from(base64Data, 'base64')

      let finalFilename = safeFilename
      let finalPath = path.join(targetDirResolved, finalFilename)
      let counter = 1
      const extMatch = safeFilename.match(/(\.[^.]+)$/)
      const ext = extMatch ? extMatch[1] : ''
      const baseName = extMatch ? safeFilename.substring(0, safeFilename.length - ext.length) : safeFilename

      while (fs.existsSync(finalPath)) {
        finalFilename = `${baseName}_${counter}${ext}`
        finalPath = path.join(targetDirResolved, finalFilename)
        counter++
      }

      await fs.promises.writeFile(finalPath, buffer)
      res.json({ success: true, savedPath: finalPath, filename: finalFilename })
    } catch (error: any) {
      console.error("File save error:", error)
      res.status(500).json({ error: error.message })
    }
  })

  app.post('/api/update-app', verifyToken, requireAdmin, (req, res) => {
    console.log("GitHub güncelleme tetiklendi...")
    const cmd = "git pull && npm run build"
    
    exec(cmd, (error, stdout, stderr) => {
      if (error) {
        console.error("Güncelleme hatası oluştu:", error)
        return res.status(500).json({
          success: false,
          error: error.message,
          stdout: stdout || "",
          stderr: stderr || ""
        })
      }
      
      res.json({
        success: true,
        stdout: stdout || "",
        stderr: stderr || "",
        message: "Uygulama başarıyla güncellendi ve derlendi! Sunucu PM2 tarafından yeniden başlatılıyor..."
      })
      
      setTimeout(() => {
        console.log("PM2 tetiklemesi için çıkış yapılıyor...")
        process.exit(0)
      }, 1500)
    })
  })

  const dogrulaPath = isProduction 
      ? path.join(process.cwd(), 'dist', 'dogrula.html')
      : path.join(process.cwd(), 'public', 'dogrula.html')

  if (!isProduction) {
    const { createServer: createViteServer } = await import("vite")
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "custom",
    })
    
    // Custom middleware to intercept /dogrula to send dogrula.html
    app.use('/dogrula', (req, res) => {
        if (fs.existsSync(dogrulaPath)) {
            res.sendFile(dogrulaPath)
        } else {
            res.status(404).send("Dogrulama sayfasi bulunamadi.")
        }
    })

    app.use(vite.middlewares)

    app.get('*', async (req, res, next) => {
      const url = req.originalUrl
      try {
        let template = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf-8')
        template = await vite.transformIndexHtml(url, template)
        res.status(200).set({ 'Content-Type': 'text/html' }).end(template)
      } catch (e) {
        vite.ssrFixStacktrace(e as Error)
        next(e)
      }
    })
  } else {
    const distPath = path.join(process.cwd(), 'dist')
    app.use(express.static(distPath))
    
    app.get('/dogrula', (req, res) => {
      if (fs.existsSync(dogrulaPath)) {
         res.sendFile(dogrulaPath)
      } else {
         res.status(404).send("Dogrulama sayfasi bulunamadi.")
      }
    })

    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'))
    })
  }

  app.listen(Number(PORT), "0.0.0.0", () => {
    console.log(`Sunucu http://0.0.0.0:${PORT} adresinde çalışıyor`)
  })
}

startServer()
