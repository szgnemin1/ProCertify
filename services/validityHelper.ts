/* Copyright (c) 2026 Mehmet Emin Sezgin (szgn_emin) <m.e.sezgin04@gmail.com>. Lisans: PolyForm Noncommercial 1.0.0 — Kaynak kod açıktır; yazılı izin olmadan satılamaz, ticari amaçla kullanılamaz veya ücretli bir sisteme dahil edilemez. */
import { ValidityRule } from '../types';

export const normalizeTrText = (s: string | undefined | null): string =>
  String(s || '')
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i')
    .replace(/ı/g, 'i')
    .replace(/Ş/g, 'ş')
    .replace(/Ğ/g, 'ğ')
    .replace(/Ü/g, 'ü')
    .replace(/Ö/g, 'ö')
    .replace(/Ç/g, 'ç')
    .toLowerCase()
    .replace(/\u0307/g, '')
    .replace(/\s+/g, ' ')
    .trim();

export const getDefaultValidityRule = (projectName?: string): ValidityRule => {
  const n = normalizeTrText(projectName);
  if (n.includes('yükse') || n.includes('yukse') || n.includes('kapalı') || n.includes('kapali')) {
    return { mode: 'fixed_years', fixedYears: 1 };
  }
  if (n.includes('özet') || n.includes('ozet') || n.includes('rapor')) {
    return {
      mode: 'hazard_based',
      azTehlikeliYears: 5,
      tehlikeliYears: 3,
      cokTehlikeliYears: 1,
    };
  }
  return {
    mode: 'hazard_based',
    azTehlikeliYears: 3,
    tehlikeliYears: 2,
    cokTehlikeliYears: 1,
  };
};

export const getEffectiveValidityRule = (
  projectName?: string,
  customRule?: ValidityRule
): ValidityRule => {
  if (customRule && customRule.mode) {
    return customRule;
  }
  return getDefaultValidityRule(projectName);
};

export const resolveYearsFromRule = (
  rule: ValidityRule,
  hazardClass?: string
): number | null => {
  if (!rule || rule.mode === 'none') return null;
  if (rule.mode === 'fixed_years') {
    const yrs = Number(rule.fixedYears);
    return Number.isFinite(yrs) && yrs > 0 ? yrs : 1;
  }
  const nh = normalizeTrText(hazardClass);
  if (nh.includes('cok') || nh.includes('çok')) {
    return Number(rule.cokTehlikeliYears) || 1;
  }
  if (nh.includes('az')) {
    return Number(rule.azTehlikeliYears) || 3;
  }
  // Varsayılan (belirsizse güvenli/standart tehlikeli)
  return Number(rule.tehlikeliYears) || 2;
};

export const parseTurkishOrIsoDate = (raw?: string | null): Date | null => {
  if (!raw) return null;
  const clean = String(raw).trim();
  if (!clean) return null;

  // DD.MM.YYYY or DD/MM/YYYY or DD-MM-YYYY
  const trMatch = clean.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (trMatch) {
    const day = Number(trMatch[1]);
    const month = Number(trMatch[2]) - 1;
    const year = Number(trMatch[3]);
    const d = new Date(year, month, day, 12, 0, 0);
    if (!Number.isNaN(d.getTime()) && d.getFullYear() === year && d.getMonth() === month) {
      return d;
    }
  }

  // YYYY-MM-DD or ISO
  const isoMatch = clean.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]) - 1;
    const day = Number(isoMatch[3]);
    const d = new Date(year, month, day, 12, 0, 0);
    if (!Number.isNaN(d.getTime())) return d;
  }

  const parsed = new Date(clean);
  if (!Number.isNaN(parsed.getTime())) return parsed;
  return null;
};

export const formatDateIso = (d: Date): string => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

export const formatDateTr = (d: Date): string => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${day}.${m}.${y}`;
};

export const extractIssueDateStr = (fields?: Record<string, any>, fallbackIsoDate?: string): string => {
  if (fields && typeof fields === 'object') {
    const priorityKeys = ['tarih', 'tarihyç', 'tarihkç', 'tarihözt', 'eğitim tarihi', 'belge tarihi', 'düzenlenme tarihi'];
    for (const pk of priorityKeys) {
      for (const [k, v] of Object.entries(fields)) {
        if (normalizeTrText(k) === normalizeTrText(pk) && typeof v === 'string' && v.trim()) {
          if (parseTurkishOrIsoDate(v)) return v.trim();
        }
      }
    }
    for (const [k, v] of Object.entries(fields)) {
      const nk = normalizeTrText(k);
      if (nk.includes('tarih') && !nk.includes('dogum') && !nk.includes('doğum') && typeof v === 'string' && v.trim()) {
        if (parseTurkishOrIsoDate(v)) return v.trim();
      }
    }
  }
  return fallbackIsoDate || new Date().toISOString();
};

export interface ValidityResult {
  issueDate: string;
  issueDateDisplay: string;
  validUntil: string | null;
  validUntilDisplay: string | null;
  validityYears: number | null;
  hazardClassUsed: string;
}

export const calculateCertificateValidity = (
  issueDateRaw: string | undefined,
  hazardClass: string | undefined,
  rule: ValidityRule
): ValidityResult => {
  const baseDate = parseTurkishOrIsoDate(issueDateRaw) || new Date();
  const years = resolveYearsFromRule(rule, hazardClass);
  const issueDate = formatDateIso(baseDate);
  const issueDateDisplay = formatDateTr(baseDate);

  if (!years) {
    return {
      issueDate,
      issueDateDisplay,
      validUntil: null,
      validUntilDisplay: null,
      validityYears: null,
      hazardClassUsed: hazardClass || 'Belirsiz',
    };
  }

  const expiry = new Date(baseDate.getTime());
  expiry.setFullYear(expiry.getFullYear() + years);

  return {
    issueDate,
    issueDateDisplay,
    validUntil: formatDateIso(expiry),
    validUntilDisplay: formatDateTr(expiry),
    validityYears: years,
    hazardClassUsed: hazardClass || 'Tehlikeli (Varsayılan)',
  };
};

export type ValidityStatus = 'EXPIRED' | 'CRITICAL_30' | 'WARNING_60' | 'VALID' | 'UNTRACKED';

export const computeValidityStatus = (
  validUntilIso?: string | null
): { status: ValidityStatus; daysRemaining: number | null } => {
  if (!validUntilIso) return { status: 'UNTRACKED', daysRemaining: null };
  const target = parseTurkishOrIsoDate(validUntilIso);
  if (!target) return { status: 'UNTRACKED', daysRemaining: null };

  const now = new Date();
  const todayMid = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0);
  const diffDays = Math.ceil((target.getTime() - todayMid.getTime()) / (1000 * 60 * 60 * 24));

  if (diffDays < 0) return { status: 'EXPIRED', daysRemaining: diffDays };
  if (diffDays <= 30) return { status: 'CRITICAL_30', daysRemaining: diffDays };
  if (diffDays <= 60) return { status: 'WARNING_60', daysRemaining: diffDays };
  return { status: 'VALID', daysRemaining: diffDays };
};
