/* Copyright (c) 2026 Mehmet Emin Sezgin (szgn_emin) <m.e.sezgin04@gmail.com>. Lisans: PolyForm Noncommercial 1.0.0 — Kaynak kod açıktır; yazılı izin olmadan satılamaz, ticari amaçla kullanılamaz veya ücretli bir sisteme dahil edilemez. */
import React, { useState, useMemo, useEffect } from 'react';
import { X, RefreshCw, Search, Clock, Stethoscope, FileCheck2, CheckCircle2, ArrowRight, User, Building2, Calendar, Link2, Save, Plus, CalendarClock, Layers } from 'lucide-react';
import { Company } from '../types';

export type QueueStatus = 'WAITING_EXAMS' | 'WAITING_DOCTOR' | 'WAITING_CERTIFICATE' | 'COMPLETED';

export interface TetkikQueueItem {
  referralId: string;
  fullName: string;
  tcNo: string;
  birthDate: string;
  phone?: string;
  companyName: string;
  companyId?: string;
  hazardClass?: string;
  doctorName?: string;
  specialistName?: string;
  referralDate?: string;
  exams?: string[];
  examStatus?: string;
  hasPdf?: boolean;
  doctorApproved?: boolean;
  doctorApprovedAt?: string | null;
  certificateCompleted?: boolean;
  certificateCompletedAt?: string | null;
  certificateSerialNos?: string[];
  queueStatus: QueueStatus;
}

interface TetkikQueueModalProps {
  isOpen: boolean;
  onClose: () => void;
  queue: TetkikQueueItem[];
  loading: boolean;
  onRefresh: () => void;
  onSelectForCertificate: (item: TetkikQueueItem) => void;
  companies: Company[];
  companyMappings: Record<string, string>;
  onSaveCompanyMappings: (mappings: Record<string, string>, addCompanies?: string[]) => Promise<void>;
  inline?: boolean;
  isAdmin?: boolean;
  expiringSoonCount?: number;
  onNavigateToValidity?: () => void;
  initialSubView?: 'queue' | 'mapping';
}

const normalizeTr = (s: string) =>
  String(s || '')
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i')
    .replace(/ı/g, 'i')
    .replace(/Ğ/g, 'g')
    .replace(/ğ/g, 'g')
    .replace(/Ü/g, 'u')
    .replace(/ü/g, 'u')
    .replace(/Ş/g, 's')
    .replace(/ş/g, 's')
    .replace(/Ö/g, 'o')
    .replace(/ö/g, 'o')
    .replace(/Ç/g, 'c')
    .replace(/ç/g, 'c')
    .toLowerCase()
    .replace(/\u0307/g, '')
    .replace(/\b(ltd|sti|san|tic|as|limited|sirketi|anonim)\b\.?/g, ' ')
    .replace(/[^a-z0-9]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const STATUS_TABS: { key: QueueStatus | 'ALL'; label: string; colorClass: string; badgeClass: string }[] = [
  {
    key: 'WAITING_CERTIFICATE',
    label: 'Sertifika Bekliyor',
    colorClass: 'bg-blue-600 text-white border-blue-500',
    badgeClass: 'bg-blue-500/20 text-blue-300 border-blue-500/40'
  },
  {
    key: 'WAITING_DOCTOR',
    label: 'Doktor İmza Bekliyor',
    colorClass: 'bg-purple-600 text-white border-purple-500',
    badgeClass: 'bg-purple-500/20 text-purple-300 border-purple-500/40'
  },
  {
    key: 'WAITING_EXAMS',
    label: 'Tetkikler Bekleniyor',
    colorClass: 'bg-amber-600 text-white border-amber-500',
    badgeClass: 'bg-amber-500/20 text-amber-300 border-amber-500/40'
  },
  {
    key: 'COMPLETED',
    label: 'Tamamlandı',
    colorClass: 'bg-emerald-600 text-white border-emerald-500',
    badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
  },
  {
    key: 'ALL',
    label: 'Tümü',
    colorClass: 'bg-slate-700 text-white border-slate-500',
    badgeClass: 'bg-slate-700 text-slate-300 border-slate-600'
  }
];

export const TetkikQueueModal: React.FC<TetkikQueueModalProps> = ({
  isOpen,
  onClose,
  queue,
  loading,
  onRefresh,
  onSelectForCertificate,
  companies,
  companyMappings,
  onSaveCompanyMappings,
  inline = false,
  isAdmin = true,
  expiringSoonCount = 0,
  onNavigateToValidity,
  initialSubView = 'queue'
}) => {
  const [modalView, setModalView] = useState<'queue' | 'mapping'>(initialSubView);
  const [activeStatus, setActiveStatus] = useState<QueueStatus | 'ALL'>('WAITING_CERTIFICATE');
  const [search, setSearch] = useState('');

  useEffect(() => {
    setModalView(initialSubView);
  }, [initialSubView]);

  // Firma Eşleştirme State'leri
  const [draftMappings, setDraftMappings] = useState<Record<string, string>>({});
  const [mappingSearch, setMappingSearch] = useState('');
  const [mappingFilter, setMappingFilter] = useState<'ALL' | 'UNMAPPED' | 'MAPPED'>('ALL');
  const [savingMappings, setSavingMappings] = useState(false);

  const sortedProCompanies = useMemo(() => {
    return [...companies].sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'tr'));
  }, [companies]);

  const tetkikCompanyNames = useMemo(() => {
    const s = new Set<string>();
    queue.forEach(q => {
      const n = String(q.companyName || '').trim();
      if (n) s.add(n);
    });
    Object.keys(companyMappings || {}).forEach(k => {
      if (k.trim()) s.add(k.trim());
    });
    return Array.from(s).sort((a, b) => a.localeCompare(b, 'tr'));
  }, [queue, companyMappings]);

  const suggestProCompany = (tetkikName: string): string => {
    const nt = normalizeTr(tetkikName);
    if (!nt) return '';
    const exact = companies.find(c => normalizeTr(c.name) === nt || normalizeTr(c.shortName || '') === nt);
    if (exact) return exact.name;
    if (nt.length >= 3) {
      const sub = companies.find(c => {
        const cn = normalizeTr(c.name);
        const sn = normalizeTr(c.shortName || '');
        return cn.includes(nt) || nt.includes(cn) || (sn.length >= 3 && (sn.includes(nt) || nt.includes(sn)));
      });
      if (sub) return sub.name;
    }
    return '';
  };

  useEffect(() => {
    if ((isOpen || inline) && modalView === 'mapping') {
      const next: Record<string, string> = {};
      tetkikCompanyNames.forEach(tName => {
        next[tName] = companyMappings[tName] || suggestProCompany(tName) || '';
      });
      setDraftMappings(next);
    }
  }, [isOpen, inline, modalView, tetkikCompanyNames, companyMappings]);

  const unmappedCount = useMemo(() => {
    return tetkikCompanyNames.filter(n => !companyMappings[n] && !suggestProCompany(n)).length;
  }, [tetkikCompanyNames, companyMappings, companies]);

  const counts = useMemo(() => {
    const c = { WAITING_EXAMS: 0, WAITING_DOCTOR: 0, WAITING_CERTIFICATE: 0, COMPLETED: 0, ALL: queue.length };
    queue.forEach(item => {
      if (item.queueStatus in c) c[item.queueStatus]++;
    });
    return c;
  }, [queue]);

  const filtered = useMemo(() => {
    const nq = normalizeTr(search);
    return queue.filter(item => {
      if (activeStatus !== 'ALL' && item.queueStatus !== activeStatus) return false;
      if (!nq) return true;
      return (
        normalizeTr(item.fullName).includes(nq) ||
        normalizeTr(item.tcNo).includes(nq) ||
        normalizeTr(item.companyName).includes(nq) ||
        normalizeTr(item.doctorName || '').includes(nq) ||
        normalizeTr(item.specialistName || '').includes(nq)
      );
    });
  }, [queue, activeStatus, search]);

  const filteredMappingNames = useMemo(() => {
    const nq = normalizeTr(mappingSearch);
    return tetkikCompanyNames.filter(tName => {
      const assigned = Boolean(draftMappings[tName] || companyMappings[tName]);
      if (mappingFilter === 'UNMAPPED' && assigned) return false;
      if (mappingFilter === 'MAPPED' && !assigned) return false;
      if (!nq) return true;
      return normalizeTr(tName).includes(nq) || normalizeTr(draftMappings[tName] || '').includes(nq);
    });
  }, [tetkikCompanyNames, mappingSearch, mappingFilter, draftMappings, companyMappings]);

  if (!isOpen && !inline) return null;

  const formatDate = (d?: string | null) => {
    if (!d) return '-';
    const dt = new Date(d);
    if (isNaN(dt.getTime())) return d;
    return dt.toLocaleDateString('tr-TR');
  };

  const handleSaveAllMappings = async () => {
    setSavingMappings(true);
    try {
      await onSaveCompanyMappings(draftMappings);
      alert('✅ Sevk ↔ Sertifika firma eşleştirmeleri kalıcı olarak kaydedildi!');
    } catch (e: any) {
      alert('Eşleştirme kaydedilemedi: ' + (e.message || 'Hata'));
    } finally {
      setSavingMappings(false);
    }
  };

  const handleQuickAddToProCertify = async (tName: string) => {
    setSavingMappings(true);
    try {
      const updated = { ...draftMappings, [tName]: tName };
      setDraftMappings(updated);
      await onSaveCompanyMappings(updated, [tName]);
    } catch (e: any) {
      alert('Firma eklenemedi: ' + (e.message || 'Hata'));
    } finally {
      setSavingMappings(false);
    }
  };

  const totalPendingCount = counts.WAITING_CERTIFICATE + counts.WAITING_DOCTOR + counts.WAITING_EXAMS;

  return (
    <div className={inline ? 'flex-1 flex flex-col h-full bg-slate-900 overflow-hidden' : 'fixed inset-0 z-[120] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 md:p-6'}>
      <div className={inline ? 'flex-1 flex flex-col overflow-hidden' : 'bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-6xl h-[88vh] flex flex-col shadow-2xl overflow-hidden'}>
        {/* Başlık */}
        <div className="p-4 md:px-6 md:py-4 border-b border-slate-800 bg-slate-950/70 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div>
            <h2 className="text-lg md:text-xl font-bold text-white flex items-center gap-2">
              {modalView === 'queue' ? (
                <>
                  <FileCheck2 className="w-5 h-5 text-amber-400" />
                  <span>Bekleyen Evraklar & Sevk Kuyruğu</span>
                </>
              ) : (
                <>
                  <Link2 className="w-5 h-5 text-emerald-400" />
                  <span>Sevk ↔ Sertifika Firma Eşleştirme</span>
                </>
              )}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {modalView === 'queue'
                ? 'Tetkik Takip sisteminden gelen çalışanlar için tek tıkla Sertifika Hazırla diyebilirsiniz.'
                : 'Sevk sistemindeki firma adlarını Sertifika (ProCertify) sistemindeki resmi firma adlarıyla kalıcı olarak eşleştirin.'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {isAdmin && (
              <button
                type="button"
                onClick={() => setModalView(v => (v === 'queue' ? 'mapping' : 'queue'))}
                className={`px-3 py-2 rounded-lg text-xs font-bold border flex items-center gap-1.5 transition-colors ${
                  modalView === 'mapping'
                    ? 'bg-emerald-600 text-white border-emerald-500'
                    : 'bg-slate-800 hover:bg-slate-700 text-emerald-300 border-emerald-500/40'
                }`}
              >
                <Link2 className="w-3.5 h-3.5" />
                <span>{modalView === 'mapping' ? 'Bekleyen Evraklara Dön' : 'Firma Eşleştirme'}</span>
                {modalView === 'queue' && unmappedCount > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-amber-500 text-slate-950 text-[10px] font-black">
                    {unmappedCount}
                  </span>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={onRefresh}
              className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Yenile</span>
            </button>
            {!inline && (
              <button
                type="button"
                onClick={onClose}
                className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>
        </div>

        {/* Üst Özet Kartları (Açılış Ekranı KPI) */}
        {inline && modalView === 'queue' && (
          <div className="px-4 md:px-6 pt-4 pb-2 grid grid-cols-2 lg:grid-cols-4 gap-3 bg-slate-900 shrink-0">
            <button
              type="button"
              onClick={() => setActiveStatus('ALL')}
              className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 hover:border-slate-600 text-left transition flex items-center justify-between"
            >
              <div>
                <div className="text-[11px] font-bold text-slate-400 uppercase">Toplam Bekleyen</div>
                <div className="text-2xl font-bold text-white mt-0.5">{totalPendingCount}</div>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-800 text-slate-300">
                <Layers size={20} />
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveStatus('WAITING_CERTIFICATE')}
              className="p-3.5 rounded-xl bg-blue-950/30 border border-blue-500/30 hover:border-blue-400 text-left transition flex items-center justify-between"
            >
              <div>
                <div className="text-[11px] font-bold text-blue-300 uppercase">Doktor Onaylı (Hazır)</div>
                <div className="text-2xl font-bold text-white mt-0.5">{counts.WAITING_CERTIFICATE}</div>
              </div>
              <div className="p-2.5 rounded-xl bg-blue-500/20 text-blue-400">
                <FileCheck2 size={20} />
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveStatus('WAITING_EXAMS')}
              className="p-3.5 rounded-xl bg-amber-950/25 border border-amber-500/30 hover:border-amber-400 text-left transition flex items-center justify-between"
            >
              <div>
                <div className="text-[11px] font-bold text-amber-300 uppercase">Tetkik / Doktor Bekleyen</div>
                <div className="text-2xl font-bold text-white mt-0.5">{counts.WAITING_EXAMS + counts.WAITING_DOCTOR}</div>
              </div>
              <div className="p-2.5 rounded-xl bg-amber-500/20 text-amber-400">
                <Clock size={20} />
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigateToValidity && onNavigateToValidity()}
              className="p-3.5 rounded-xl bg-rose-950/25 border border-rose-500/30 hover:border-rose-400 text-left transition flex items-center justify-between"
            >
              <div>
                <div className="text-[11px] font-bold text-rose-300 uppercase">Süresi Yaklaşan / Dolmuş</div>
                <div className="text-2xl font-bold text-white mt-0.5">{expiringSoonCount}</div>
              </div>
              <div className="p-2.5 rounded-xl bg-rose-500/20 text-rose-400">
                <CalendarClock size={20} />
              </div>
            </button>
          </div>
        )}

        {modalView === 'queue' ? (
          <>
            {/* 4 Statü Sekmesi + Arama */}
            <div className="p-3 md:px-5 border-b border-slate-800 bg-slate-900/90 flex flex-col lg:flex-row gap-3 lg:items-center justify-between">
              <div className="flex flex-wrap gap-1.5">
                {STATUS_TABS.map(tab => {
                  const active = activeStatus === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setActiveStatus(tab.key)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all flex items-center gap-1.5 ${
                        active ? tab.colorClass : 'bg-slate-950 text-slate-300 border-slate-700 hover:bg-slate-800'
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span className={`text-[10px] font-mono px-1.5 py-0.2 rounded-full ${active ? 'bg-black/25 text-white' : 'bg-slate-800 text-slate-400'}`}>
                        {counts[tab.key]}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="relative w-full lg:w-64">
                <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Ad Soyad, TC, Firma ara..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg pl-9 pr-3 py-1.5 text-xs text-white outline-none focus:border-amber-500"
                />
              </div>
            </div>

            {/* Liste */}
            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
              {filtered.length === 0 ? (
                <div className="py-16 text-center text-slate-500 text-sm">
                  Bu statüde bekleyen kayıt bulunmuyor.
                </div>
              ) : (
                filtered.map(item => {
                  const meta = STATUS_TABS.find(t => t.key === item.queueStatus) || STATUS_TABS[4];
                  const isReady = item.queueStatus === 'WAITING_CERTIFICATE';
                  const isDone = item.queueStatus === 'COMPLETED';
                  const mappedProName = companyMappings[item.companyName];
                  return (
                    <div
                      key={item.referralId}
                      className={`p-3.5 rounded-xl border transition-all flex flex-col md:flex-row md:items-center justify-between gap-3 ${
                        isReady
                          ? 'bg-blue-950/20 border-blue-500/40 hover:border-blue-400'
                          : isDone
                          ? 'bg-emerald-950/15 border-emerald-500/30'
                          : 'bg-slate-950/60 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-white flex items-center gap-1.5">
                            <User className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                            {item.fullName || 'İsimsiz'}
                          </span>
                          <span className="font-mono text-[11px] bg-slate-800 text-slate-200 px-2 py-0.5 rounded border border-slate-700">
                            TC: {item.tcNo || '-'}
                          </span>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${meta.badgeClass}`}>
                            {meta.label}
                          </span>
                          {isDone && (
                            item.doctorApproved ? (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded border bg-teal-500/15 text-teal-300 border-teal-500/35">
                                Doktor Onaylı
                              </span>
                            ) : (item.hasPdf || item.examStatus === 'COMPLETED') ? (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded border bg-amber-500/15 text-amber-300 border-amber-500/35">
                                Doktor İmza Bekliyor
                              </span>
                            ) : (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded border bg-slate-700/70 text-slate-300 border-slate-600">
                                Tetkik Bekliyor
                              </span>
                            )
                          )}
                          {item.hazardClass && (
                            <span className="text-[10px] bg-slate-800 text-amber-300 px-2 py-0.5 rounded border border-slate-700">
                              {item.hazardClass}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
                          <span className="inline-flex items-center gap-1 text-slate-200 font-medium">
                            <Building2 className="w-3.5 h-3.5 text-slate-500" />
                            {mappedProName || item.companyName || '-'}
                            {mappedProName && mappedProName !== item.companyName && (
                              <span className="text-[10px] text-emerald-400 font-normal">(Eşleşti)</span>
                            )}
                          </span>
                          {item.birthDate && (
                            <span className="inline-flex items-center gap-1">
                              <Calendar className="w-3 h-3 text-slate-500" />
                              Doğum: {formatDate(item.birthDate)}
                            </span>
                          )}
                          {item.doctorName && (
                            <span className="inline-flex items-center gap-1">
                              <Stethoscope className="w-3 h-3 text-emerald-400" />
                              Hekim: <b className="text-slate-300">{item.doctorName}</b>
                            </span>
                          )}
                          {item.specialistName && (
                            <span>
                              Uzman: <b className="text-slate-300">{item.specialistName}</b>
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                            <Clock className="w-3 h-3" />
                            Sevk: {formatDate(item.referralDate)}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {isDone ? (
                          <button
                            type="button"
                            onClick={() => onSelectForCertificate(item)}
                            className="px-3.5 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/40 text-xs font-semibold flex items-center gap-1.5"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            <span>Tekrar Üret</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onSelectForCertificate(item)}
                            className={`px-4 py-2 rounded-xl text-white text-xs font-bold flex items-center gap-1.5 transition-all ${
                              isReady
                                ? 'bg-blue-600 hover:bg-blue-500 shadow-lg shadow-blue-900/30'
                                : 'bg-slate-700 hover:bg-amber-600 border border-slate-600 hover:border-amber-500'
                            }`}
                          >
                            <span>Sertifika Hazırla</span>
                            <ArrowRight className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </>
        ) : (
          <>
            {/* FİRMA EŞLEŞTİRME ARAÇ ÇUBUĞU */}
            <div className="p-3 md:px-5 border-b border-slate-800 bg-slate-900/90 flex flex-col md:flex-row gap-3 md:items-center justify-between">
              <div className="flex items-center gap-1.5">
                {([
                  { key: 'ALL', label: `Tümü (${tetkikCompanyNames.length})` },
                  { key: 'UNMAPPED', label: 'Eşleşme Bekleyen' },
                  { key: 'MAPPED', label: 'Eşleşenler' }
                ] as const).map(f => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setMappingFilter(f.key)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                      mappingFilter === f.key
                        ? 'bg-emerald-600 text-white border-emerald-500'
                        : 'bg-slate-950 text-slate-300 border-slate-700 hover:bg-slate-800'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <div className="relative flex-1 md:w-64">
                  <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={mappingSearch}
                    onChange={e => setMappingSearch(e.target.value)}
                    placeholder="Sevk veya Sertifika firması ara..."
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg pl-9 pr-3 py-1.5 text-xs text-white outline-none focus:border-emerald-500"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleSaveAllMappings}
                  disabled={savingMappings}
                  className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 shrink-0"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{savingMappings ? 'Kaydediliyor...' : 'Eşleştirmeleri Kaydet'}</span>
                </button>
              </div>
            </div>

            {/* FİRMA EŞLEŞTİRME SATIRLARI */}
            <div className="flex-1 overflow-y-auto p-4 space-y-2">
              {filteredMappingNames.map(tName => {
                const selectedVal = draftMappings[tName] ?? companyMappings[tName] ?? '';
                const isMapped = Boolean(selectedVal);
                return (
                  <div
                    key={tName}
                    className={`p-3 rounded-xl border flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${
                      isMapped ? 'bg-emerald-950/15 border-emerald-500/30' : 'bg-slate-950/70 border-amber-500/30'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">
                        Sevk (Tetkik) Firma Adı
                      </div>
                      <div className="text-xs font-bold text-white truncate" title={tName}>
                        {tName}
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 lg:w-[55%]">
                      <select
                        value={selectedVal}
                        onChange={e => setDraftMappings(prev => ({ ...prev, [tName]: e.target.value }))}
                        className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
                      >
                        <option value="">-- Sertifika Firması Seçin --</option>
                        {sortedProCompanies.map(c => (
                          <option key={c.id} value={c.name}>
                            {c.name} {c.shortName ? `(${c.shortName})` : ''}
                          </option>
                        ))}
                      </select>
                      {!isMapped && (
                        <button
                          type="button"
                          onClick={() => handleQuickAddToProCertify(tName)}
                          disabled={savingMappings}
                          className="px-3 py-2 rounded-lg bg-amber-600/20 hover:bg-amber-600 text-amber-300 hover:text-white border border-amber-500/40 text-xs font-bold flex items-center justify-center gap-1 shrink-0 transition-colors"
                          title="Bu firmayı Sertifika listesine yeni firma olarak ekle ve eşleştir"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Sertifikaya Ekle</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
              {filteredMappingNames.length === 0 && (
                <div className="py-16 text-center text-slate-500 text-sm">
                  Kriterlere uygun firma bulunamadı.
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
