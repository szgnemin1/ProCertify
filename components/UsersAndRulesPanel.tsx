/* Copyright (c) 2026 Mehmet Emin Sezgin (szgn_emin) <m.e.sezgin04@gmail.com>. Lisans: PolyForm Noncommercial 1.0.0 — Kaynak kod açıktır; yazılı izin olmadan satılamaz, ticari amaçla kullanılamaz veya ücretli bir sisteme dahil edilemez. */
import React, { useEffect, useMemo, useState } from 'react';
import {
  Users,
  CalendarClock,
  Save,
  Smartphone,
  RefreshCw,
  Lock,
  CheckCircle2,
  Building2,
  Plus,
  Search,
  X,
  Check,
  KeyRound,
  AlertCircle,
} from 'lucide-react';
import { CertificateProject, SpecialistUserConfig, ValidityRule } from '../types';
import { getEffectiveValidityRule, normalizeTrText } from '../services/validityHelper';

interface TetkikCompanyMeta {
  id: string;
  name: string;
  hazardClass: string;
  assignedSpecialist: string;
  assignedDoctor?: string;
}

interface UsersAndRulesPanelProps {
  getApiUrl: (ep: string) => string;
  token: string;
  projects: CertificateProject[];
  onUpdateProjectRule: (projectId: string, rule: ValidityRule) => void;
}

export const UsersAndRulesPanel: React.FC<UsersAndRulesPanelProps> = ({
  getApiUrl,
  token,
  projects,
  onUpdateProjectRule,
}) => {
  const [specialists, setSpecialists] = useState<string[]>([]);
  const [tetkikCompanies, setTetkikCompanies] = useState<TetkikCompanyMeta[]>([]);
  const [specialistUsers, setSpecialistUsers] = useState<Record<string, SpecialistUserConfig>>({});
  const [newUserName, setNewUserName] = useState('');
  const [loading, setLoading] = useState(true);
  const [savingUsers, setSavingUsers] = useState(false);
  const [userSaveMsg, setUserSaveMsg] = useState('');
  const [userSaveErr, setUserSaveErr] = useState('');
  const [recalcMsg, setRecalcMsg] = useState('');
  const [recalculating, setRecalculating] = useState(false);

  // Firma Atama Modal State
  const [assignModalSpecialist, setAssignModalSpecialist] = useState<string | null>(null);
  const [assignSearch, setAssignSearch] = useState('');
  const [assignFilter, setAssignFilter] = useState<'ALL' | 'MINE' | 'UNASSIGNED'>('ALL');
  const [selectedCompanyIds, setSelectedCompanyIds] = useState<string[]>([]);
  const [savingAssignment, setSavingAssignment] = useState(false);

  const loadUsers = async () => {
    setLoading(true);
    try {
      const res = await fetch(getApiUrl('/api/admin/users'), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setSpecialists(Array.isArray(data.specialists) ? data.specialists : []);
        setTetkikCompanies(Array.isArray(data.companies) ? data.companies : []);
        setSpecialistUsers(data.specialistUsers || {});
        setUserSaveErr('');
      } else {
        const errData = await res.json().catch(() => ({}));
        setUserSaveErr(errData.error || 'Kullanıcı listesi sunucudan alınamadı.');
      }
    } catch (_) {
      setUserSaveErr('Kullanıcı listesi sunucudan alınamadı.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadUsers();
  }, [token]);

  const updateUserField = (name: string, patch: Partial<SpecialistUserConfig>) => {
    setSpecialistUsers(prev => ({
      ...prev,
      [name]: {
        name,
        isActive: true,
        ...(prev[name] || {}),
        ...patch,
      },
    }));
  };

  const handleAddUser = async () => {
    const clean = newUserName.replace(/\s+/g, ' ').trim().toLocaleUpperCase('tr-TR');
    if (!clean || savingUsers) return;
    if (specialists.some(s => normalizeTrText(s) === normalizeTrText(clean))) {
      setUserSaveErr(`"${clean}" zaten kullanıcı listesinde mevcut.`);
      return;
    }
    const nextList = [...specialists, clean].sort((a, b) => a.localeCompare(b, 'tr'));
    const nextUsers: Record<string, SpecialistUserConfig> = {
      ...specialistUsers,
      [clean]: { name: clean, password: '', phone: '', isActive: true },
    };

    setSavingUsers(true);
    setUserSaveMsg('');
    setUserSaveErr('');
    try {
      const res = await fetch(getApiUrl('/api/admin/users'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ specialistUsers: nextUsers, specialists: nextList }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setSpecialists(Array.isArray(data.specialists) ? data.specialists : nextList);
        setSpecialistUsers(data.specialistUsers || nextUsers);
        setNewUserName('');
        setUserSaveErr('');
        setUserSaveMsg(`"${clean}" kullanıcı listesine eklendi ve kaydedildi.`);
        setTimeout(() => setUserSaveMsg(''), 3500);
      } else {
        setUserSaveErr(data.error || 'Yeni kullanıcı kaydedilemedi.');
      }
    } catch (_) {
      setUserSaveErr('Sunucu bağlantı hatası: Yeni kullanıcı kaydedilemedi.');
    } finally {
      setSavingUsers(false);
    }
  };

  const handleSaveUsers = async () => {
    setSavingUsers(true);
    setUserSaveMsg('');
    setUserSaveErr('');
    try {
      const res = await fetch(getApiUrl('/api/admin/users'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ specialistUsers, specialists }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        if (Array.isArray(data.specialists)) setSpecialists(data.specialists);
        if (data.specialistUsers) setSpecialistUsers(data.specialistUsers);
        setUserSaveMsg('Kullanıcı listesi, şifreler ve WhatsApp telefon numaraları kaydedildi.');
        setTimeout(() => setUserSaveMsg(''), 3500);
      } else {
        setUserSaveErr(data.error || 'Kaydedilemedi.');
      }
    } catch (_) {
      setUserSaveErr('Sunucu bağlantı hatası.');
    } finally {
      setSavingUsers(false);
    }
  };

  const openAssignModal = (specialistName: string) => {
    setAssignModalSpecialist(specialistName);
    setAssignSearch('');
    setAssignFilter('ALL');
    const preSelected = tetkikCompanies
      .filter(c => normalizeTrText(c.assignedSpecialist) === normalizeTrText(specialistName))
      .map(c => c.id);
    setSelectedCompanyIds(preSelected);
  };

  const handleSaveAssignments = async (mode: 'SET_EXACT' | 'UNASSIGN_UNCHECKED') => {
    if (!assignModalSpecialist) return;
    setSavingAssignment(true);
    try {
      const currentlyMine = tetkikCompanies
        .filter(c => normalizeTrText(c.assignedSpecialist) === normalizeTrText(assignModalSpecialist))
        .map(c => c.id);

      const toAssign = selectedCompanyIds.filter(id => !currentlyMine.includes(id));
      const toUnassign = mode === 'SET_EXACT' ? currentlyMine.filter(id => !selectedCompanyIds.includes(id)) : [];

      if (toAssign.length > 0) {
        const res = await fetch(getApiUrl('/api/admin/assign-specialist'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ companyIds: toAssign, specialistName: assignModalSpecialist }),
        });
        const data = await res.json();
        if (!res.ok || !data.success) throw new Error(data.error || 'Atama kaydedilemedi.');
      }

      if (toUnassign.length > 0) {
        const res2 = await fetch(getApiUrl('/api/admin/assign-specialist'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ companyIds: toUnassign, specialistName: '' }),
        });
        const data2 = await res2.json();
        if (!res2.ok || !data2.success) throw new Error(data2.error || 'Atama kaldırma hatası.');
      }

      await loadUsers();
      setAssignModalSpecialist(null);
      setUserSaveMsg(`${assignModalSpecialist} için firma atamaları güncellendi.`);
      setTimeout(() => setUserSaveMsg(''), 3500);
    } catch (e: any) {
      alert(e?.message || 'Firma atamaları kaydedilemedi.');
    } finally {
      setSavingAssignment(false);
    }
  };

  const filteredModalCompanies = useMemo(() => {
    const q = normalizeTrText(assignSearch);
    const targetNorm = normalizeTrText(assignModalSpecialist);
    return tetkikCompanies
      .filter(c => {
        const isMine = normalizeTrText(c.assignedSpecialist) === targetNorm;
        const isUnassigned = !c.assignedSpecialist || ['-', '.', 'belirlenmedi'].includes(normalizeTrText(c.assignedSpecialist));
        if (assignFilter === 'MINE' && !isMine) return false;
        if (assignFilter === 'UNASSIGNED' && !isUnassigned) return false;
        if (q && !normalizeTrText(c.name).includes(q) && !normalizeTrText(c.assignedSpecialist).includes(q)) return false;
        return true;
      })
      .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'tr'));
  }, [tetkikCompanies, assignSearch, assignFilter, assignModalSpecialist]);

  const handleRecalculateAll = async () => {
    setRecalculating(true);
    setRecalcMsg('');
    try {
      const res = await fetch(getApiUrl('/api/admin/recalculate-validity'), {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setRecalcMsg(`${data.updatedCount || 0} sertifikanın geçerlilik tarihi güncel kurallara göre yeniden hesaplandı.`);
        setTimeout(() => setRecalcMsg(''), 4000);
      }
    } catch (_) {
    } finally {
      setRecalculating(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* BÖLÜM 1: KULLANICILAR (ŞİFRE + WHATSAPP OTP + FİRMA ATAMA) */}
      <div className="bg-slate-800 rounded-2xl p-6 border border-slate-700 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-700 pb-4">
          <div>
            <h2 className="text-xl font-semibold flex items-center gap-2 text-white">
              <Users className="text-blue-400" /> Kullanıcılar, Giriş Şifreleri & Firma Atamaları
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Giriş ekranında sadece şifre sorulur — her kullanıcı için <strong>benzersiz bir şifre</strong> belirleyin. Telefon numarası yazılanlara şifre sonrası WhatsApp'tan yalnızca 6 haneli onay kodu gider. Geçerlilik takibini yalnızca atanan firmalar için görürler.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={loadUsers}
              className="px-3 py-2 bg-slate-900 hover:bg-slate-700 text-slate-300 border border-slate-700 rounded-lg text-xs font-bold flex items-center gap-1.5"
            >
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Yenile
            </button>
            <button
              type="button"
              onClick={handleSaveUsers}
              disabled={savingUsers}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-lg shadow-blue-900/20"
            >
              <Save size={14} /> {savingUsers ? 'Kaydediliyor...' : 'Kullanıcıları Kaydet'}
            </button>
          </div>
        </div>

        {/* Yeni Kullanıcı Ekle */}
        <div className="flex flex-col sm:flex-row gap-2 bg-slate-900/70 p-3 rounded-xl border border-slate-700/80">
          <input
            type="text"
            value={newUserName}
            onChange={e => setNewUserName(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handleAddUser(); } }}
            placeholder="Yeni İSG Uzmanı / Kullanıcı Adı Soyadı..."
            className="flex-1 bg-slate-950 border border-slate-700 focus:border-blue-500 rounded-lg px-3 py-2 text-xs text-white outline-none"
          />
          <button
            type="button"
            onClick={handleAddUser}
            disabled={savingUsers}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-1.5"
          >
            <Plus size={14} /> Yeni Kullanıcı Ekle
          </button>
        </div>

        {userSaveErr && (
          <div className="p-3 bg-red-500/15 border border-red-500/40 rounded-xl text-xs text-red-300 font-bold flex items-center gap-2">
            <AlertCircle size={15} /> {userSaveErr}
          </div>
        )}
        {userSaveMsg && (
          <div className="p-3 bg-emerald-500/15 border border-emerald-500/40 rounded-xl text-xs text-emerald-300 font-bold flex items-center gap-2">
            <CheckCircle2 size={15} /> {userSaveMsg}
          </div>
        )}

        <div className="space-y-2.5 max-h-[460px] overflow-y-auto pr-1 custom-scrollbar">
          {specialists.length === 0 ? (
            <div className="text-center py-8 text-xs text-slate-500 border border-dashed border-slate-700 rounded-xl">
              Kullanıcı listesi boş. Yukarıdan kullanıcı ekleyebilirsiniz.
            </div>
          ) : (
            specialists.map(name => {
              const cfg = specialistUsers[name] || { name, password: '', phone: '', isActive: true };
              const isActive = cfg.isActive !== false;
              const hasOtp = Boolean(cfg.phone && cfg.phone.replace(/\D/g, '').length >= 10);
              const assignedCount = tetkikCompanies.filter(
                c => normalizeTrText(c.assignedSpecialist) === normalizeTrText(name)
              ).length;

              return (
                <div
                  key={name}
                  className={`grid grid-cols-1 lg:grid-cols-12 gap-3 items-center p-3.5 rounded-xl border transition ${
                    isActive ? 'bg-slate-900/80 border-slate-700' : 'bg-slate-950/60 border-slate-800 opacity-60'
                  }`}
                >
                  <div className="lg:col-span-4 flex flex-wrap items-center gap-2 min-w-0">
                    <span className="text-xs font-bold text-white truncate">{name}</span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-300 border border-blue-500/30 font-mono">
                      {assignedCount} firma
                    </span>
                    {hasOtp && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-bold">
                        WP OTP
                      </span>
                    )}
                  </div>

                  <div className="lg:col-span-3 relative">
                    <KeyRound size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-amber-400" />
                    <input
                      type="text"
                      value={cfg.password || ''}
                      onChange={e => updateUserField(name, { password: e.target.value })}
                      placeholder="Benzersiz giriş şifresi..."
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg pl-8 pr-2.5 py-2 text-xs text-white font-mono outline-none focus:border-amber-500"
                    />
                  </div>

                  <div className="lg:col-span-2 relative">
                    <Smartphone size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-emerald-400" />
                    <input
                      type="text"
                      value={cfg.phone || ''}
                      onChange={e => updateUserField(name, { phone: e.target.value })}
                      placeholder="WP Tel: 05xx..."
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg pl-8 pr-2.5 py-2 text-xs text-white font-mono outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div className="lg:col-span-3 flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => openAssignModal(name)}
                      className="px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 text-[11px] font-bold flex items-center gap-1.5"
                    >
                      <Building2 size={13} /> Firmaları Yönet
                    </button>
                    <button
                      type="button"
                      onClick={() => updateUserField(name, { isActive: !isActive })}
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border transition ${
                        isActive
                          ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                          : 'bg-slate-800 border-slate-700 text-slate-400'
                      }`}
                    >
                      {isActive ? 'Aktif' : 'Pasif'}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* BÖLÜM 2: ŞABLON BAZLI SİSTEM KİLİTLİ GEÇERLİLİK KURALLARI */}
      <div className="bg-slate-800 rounded-2xl p-6 border border-slate-700 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-700 pb-4">
          <div>
            <h2 className="text-xl font-semibold flex items-center gap-2 text-white">
              <CalendarClock className="text-amber-400" /> Şablon Geçerlilik Kuralları
              <span className="text-[10px] px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 font-bold flex items-center gap-1">
                <Lock size={10} /> Sistem Kilitli
              </span>
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Her şablon için geçerlilik süresi buradan belirlenir. Sertifika doldurma ekranında kullanıcılar tarafından değiştirilemez; firmanın tehlike sınıfı + belge tarihine göre otomatik hesaplanır.
            </p>
          </div>
          <button
            type="button"
            onClick={handleRecalculateAll}
            disabled={recalculating}
            className="px-4 py-2 bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shrink-0"
          >
            <RefreshCw size={13} className={recalculating ? 'animate-spin' : ''} />
            <span>Mevcut Sertifikaları Yeniden Hesapla</span>
          </button>
        </div>

        {recalcMsg && (
          <div className="p-3 bg-emerald-500/15 border border-emerald-500/40 rounded-xl text-xs text-emerald-300 font-bold">
            ✓ {recalcMsg}
          </div>
        )}

        <div className="space-y-3">
          {projects.map(proj => {
            const rule = getEffectiveValidityRule(proj.name, proj.validityRule);
            return (
              <div key={proj.id} className="bg-slate-900/70 border border-slate-700 rounded-xl p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="font-bold text-sm text-white flex items-center gap-2">
                    <span>{proj.name}</span>
                    {proj.isActive === false && (
                      <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-400">Pasif Şablon</span>
                    )}
                  </div>
                  <select
                    value={rule.mode}
                    onChange={e => {
                      const nextMode = e.target.value as ValidityRule['mode'];
                      if (nextMode === 'fixed_years') {
                        onUpdateProjectRule(proj.id, { ...rule, mode: 'fixed_years', fixedYears: rule.fixedYears || 1 });
                      } else if (nextMode === 'hazard_based') {
                        onUpdateProjectRule(proj.id, {
                          ...rule,
                          mode: 'hazard_based',
                          azTehlikeliYears: rule.azTehlikeliYears || 3,
                          tehlikeliYears: rule.tehlikeliYears || 2,
                          cokTehlikeliYears: rule.cokTehlikeliYears || 1,
                        });
                      } else {
                        onUpdateProjectRule(proj.id, { mode: 'none' });
                      }
                    }}
                    className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white outline-none focus:border-amber-500"
                  >
                    <option value="hazard_based">Tehlike Sınıfına Göre (Yıl)</option>
                    <option value="fixed_years">Sabit Süre (Yıl)</option>
                    <option value="none">Geçerlilik Takibi Yok</option>
                  </select>
                </div>

                {rule.mode === 'hazard_based' && (
                  <div className="grid grid-cols-3 gap-3 pt-1">
                    <div>
                      <label className="block text-[10px] font-bold text-emerald-400 mb-1">Az Tehlikeli (Yıl)</label>
                      <input
                        type="number"
                        min={1}
                        max={20}
                        value={rule.azTehlikeliYears ?? 3}
                        onChange={e => onUpdateProjectRule(proj.id, { ...rule, azTehlikeliYears: Number(e.target.value) || 1 })}
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-amber-400 mb-1">Tehlikeli (Yıl)</label>
                      <input
                        type="number"
                        min={1}
                        max={20}
                        value={rule.tehlikeliYears ?? 2}
                        onChange={e => onUpdateProjectRule(proj.id, { ...rule, tehlikeliYears: Number(e.target.value) || 1 })}
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-red-400 mb-1">Çok Tehlikeli (Yıl)</label>
                      <input
                        type="number"
                        min={1}
                        max={20}
                        value={rule.cokTehlikeliYears ?? 1}
                        onChange={e => onUpdateProjectRule(proj.id, { ...rule, cokTehlikeliYears: Number(e.target.value) || 1 })}
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white font-mono"
                      />
                    </div>
                  </div>
                )}

                {rule.mode === 'fixed_years' && (
                  <div className="flex items-center gap-3 pt-1">
                    <label className="text-[11px] font-bold text-slate-300">Sabit Geçerlilik Süresi (Yıl):</label>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={rule.fixedYears ?? 1}
                      onChange={e => onUpdateProjectRule(proj.id, { ...rule, fixedYears: Number(e.target.value) || 1 })}
                      className="w-24 bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white font-mono"
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* FİRMA ATAMA MODALI */}
      {assignModalSpecialist && (
        <div
          className="fixed inset-0 z-[160] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setAssignModalSpecialist(null)}
        >
          <div
            className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-3xl h-[82vh] flex flex-col shadow-2xl overflow-hidden"
            onClick={e => e.stopPropagation()}
          >
            <div className="p-4 border-b border-slate-800 bg-slate-950/70 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <Building2 className="text-amber-400" size={18} />
                  <span>{assignModalSpecialist} — Firma Atamaları</span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  İşaretlenen firmalar bu uzmana atanır (Seçili: <strong>{selectedCompanyIds.length}</strong> firma). Değişiklik Sevk ve Geçerlilik Takibine anında yansır.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAssignModalSpecialist(null)}
                className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-3 border-b border-slate-800 flex flex-col sm:flex-row gap-2 bg-slate-900">
              <div className="relative flex-1">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={assignSearch}
                  onChange={e => setAssignSearch(e.target.value)}
                  placeholder="Firma adı veya mevcut uzman ara..."
                  className="w-full pl-8 pr-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white outline-none focus:border-amber-500"
                />
              </div>
              <div className="flex gap-1.5">
                {([
                  { key: 'ALL', label: 'Tümü' },
                  { key: 'MINE', label: 'Bu Uzmanda' },
                  { key: 'UNASSIGNED', label: 'Atanmamış' },
                ] as const).map(f => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setAssignFilter(f.key)}
                    className={`px-3 py-2 rounded-lg text-xs font-bold border ${
                      assignFilter === f.key
                        ? 'bg-amber-600 border-amber-500 text-white'
                        : 'bg-slate-950 border-slate-700 text-slate-300'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-1.5 custom-scrollbar">
              {filteredModalCompanies.map(comp => {
                const isChecked = selectedCompanyIds.includes(comp.id);
                const otherSpec =
                  comp.assignedSpecialist && normalizeTrText(comp.assignedSpecialist) !== normalizeTrText(assignModalSpecialist)
                    ? comp.assignedSpecialist
                    : null;
                return (
                  <button
                    key={comp.id}
                    type="button"
                    onClick={() => {
                      setSelectedCompanyIds(prev =>
                        prev.includes(comp.id) ? prev.filter(id => id !== comp.id) : [...prev, comp.id]
                      );
                    }}
                    className={`w-full text-left p-2.5 rounded-xl border flex items-center justify-between gap-3 transition ${
                      isChecked
                        ? 'bg-blue-950/40 border-blue-500/50 text-white'
                        : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                          isChecked ? 'bg-blue-600 border-blue-500 text-white' : 'border-slate-600'
                        }`}
                      >
                        {isChecked && <Check size={11} />}
                      </div>
                      <span className="text-xs font-semibold truncate">{comp.name}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 text-[10px]">
                      {comp.hazardClass && (
                        <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300">{comp.hazardClass}</span>
                      )}
                      {otherSpec && (
                        <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                          Mevcut: {otherSpec}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
              {filteredModalCompanies.length === 0 && (
                <div className="py-10 text-center text-xs text-slate-500">Eşleşen firma bulunamadı.</div>
              )}
            </div>

            <div className="p-4 border-t border-slate-800 bg-slate-950/70 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAssignModalSpecialist(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold"
              >
                İptal
              </button>
              <button
                type="button"
                disabled={savingAssignment}
                onClick={() => handleSaveAssignments('SET_EXACT')}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5"
              >
                <Save size={14} />
                <span>{savingAssignment ? 'Kaydediliyor...' : 'Atamaları Kaydet'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
