/* Copyright (c) 2026 Mehmet Emin Sezgin (szgn_emin) <m.e.sezgin04@gmail.com>. Lisans: PolyForm Noncommercial 1.0.0 — Kaynak kod açıktır; yazılı izin olmadan satılamaz, ticari amaçla kullanılamaz veya ücretli bir sisteme dahil edilemez. */
import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarClock,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Search,
  RefreshCw,
  ExternalLink,
  Shield,
  Eye,
  X,
  Lock,
  Edit3,
  Download
} from 'lucide-react';
import { ValidityStatus, normalizeTrText } from '../services/validityHelper';

export interface ValidityItem {
  serialNo: string;
  fullName: string;
  tcNo: string;
  company: string;
  tetkikCompanyName?: string;
  currentSpecialist: string;
  hazardClass: string;
  projects: string[];
  projectIds?: string[];
  fields?: Record<string, string>;
  issueDate: string;
  issueDateDisplay: string;
  validUntil: string | null;
  validUntilDisplay: string | null;
  validityYears: number | null;
  status: ValidityStatus;
  daysRemaining: number | null;
  issuedBy: string;
  image?: string;
}

export interface ValidityPersonGroup {
  key: string;
  fullName: string;
  tcNo: string;
  company: string;
  currentSpecialist: string;
  hazardClass: string;
  issueDate: string;
  issueDateDisplay: string;
  validUntil: string | null;
  validUntilDisplay: string | null;
  validityYears: number | null;
  status: ValidityStatus;
  daysRemaining: number | null;
  projects: string[];
  items: ValidityItem[];
}

interface ValidityTrackerViewProps {
  getApiUrl: (ep: string) => string;
  token: string;
  isAdmin: boolean;
  userName: string;
  onItemsLoaded?: (items: ValidityItem[]) => void;
  onEditGroup?: (group: ValidityPersonGroup) => void;
  onDownloadGroup?: (group: ValidityPersonGroup) => Promise<void>;
  renderItemPreview?: (item: ValidityItem) => React.ReactNode;
}

export const ValidityTrackerView: React.FC<ValidityTrackerViewProps> = ({
  getApiUrl,
  token,
  isAdmin,
  userName,
  onItemsLoaded,
  onEditGroup,
  onDownloadGroup,
  renderItemPreview,
}) => {
  const [items, setItems] = useState<ValidityItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'EXPIRED' | 'CRITICAL_30' | 'WARNING_60' | 'VALID'>('ALL');
  const [search, setSearch] = useState('');
  const [projectFilter, setProjectFilter] = useState('ALL');
  const [specialistFilter, setSpecialistFilter] = useState('ALL');
  const [previewGroup, setPreviewGroup] = useState<ValidityPersonGroup | null>(null);
  const [previewItemIndex, setPreviewItemIndex] = useState(0);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);

  const fetchValidity = async () => {
    setLoading(true);
    try {
      const res = await fetch(getApiUrl('/api/certificates/validity'), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        const list = Array.isArray(data.items) ? data.items : [];
        setItems(list);
        if (onItemsLoaded) onItemsLoaded(list);
      }
    } catch (_) {
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchValidity();
  }, [token]);

  const groupedItems = useMemo<ValidityPersonGroup[]>(() => {
    const map = new Map<string, ValidityItem[]>();
    for (const item of items) {
      const hasIdentity = Boolean(
        (item.tcNo && item.tcNo !== '-') || (item.fullName && item.fullName !== '-')
      );
      const personPart =
        item.tcNo && item.tcNo !== '-'
          ? normalizeTrText(item.tcNo)
          : normalizeTrText(item.fullName || '');
      const companyPart = normalizeTrText(item.company || '');
      const datePart = item.issueDateDisplay || (item.issueDate || '').slice(0, 10);
      const key = hasIdentity
        ? `${personPart}__${companyPart}__${datePart}`
        : `serial__${item.serialNo}`;

      const bucket = map.get(key);
      if (bucket) bucket.push(item);
      else map.set(key, [item]);
    }

    const groups: ValidityPersonGroup[] = [];
    for (const [key, groupList] of map.entries()) {
      const sorted = [...groupList].sort((a, b) => {
        const da = a.daysRemaining === null ? 999999 : a.daysRemaining;
        const db = b.daysRemaining === null ? 999999 : b.daysRemaining;
        return da - db;
      });
      const primary = sorted[0];
      const projectSet = new Set<string>();
      sorted.forEach(it => it.projects?.forEach(p => { if (p) projectSet.add(p); }));

      const bestName = sorted.find(x => x.fullName && x.fullName !== '-')?.fullName || primary.fullName || '-';
      const bestTc = sorted.find(x => x.tcNo && x.tcNo !== '-')?.tcNo || primary.tcNo || '-';
      const bestCompany = sorted.find(x => x.company && x.company !== '-')?.company || primary.company || '-';
      const bestSpec =
        sorted.find(x => x.currentSpecialist && x.currentSpecialist !== 'Atanmamış')?.currentSpecialist ||
        primary.currentSpecialist ||
        'Atanmamış';
      const bestHazard =
        sorted.find(x => x.hazardClass && x.hazardClass !== '-')?.hazardClass || primary.hazardClass || '-';

      groups.push({
        key,
        fullName: bestName,
        tcNo: bestTc,
        company: bestCompany,
        currentSpecialist: bestSpec,
        hazardClass: bestHazard,
        issueDate: primary.issueDate,
        issueDateDisplay: primary.issueDateDisplay,
        validUntil: primary.validUntil,
        validUntilDisplay: primary.validUntilDisplay,
        validityYears: primary.validityYears,
        status: primary.status,
        daysRemaining: primary.daysRemaining,
        projects: Array.from(projectSet),
        items: sorted,
      });
    }

    groups.sort((a, b) => {
      const da = a.daysRemaining === null ? 999999 : a.daysRemaining;
      const db = b.daysRemaining === null ? 999999 : b.daysRemaining;
      return da - db;
    });

    return groups;
  }, [items]);

  const counts = useMemo(() => {
    return {
      total: groupedItems.length,
      expired: groupedItems.filter(g => g.status === 'EXPIRED').length,
      critical30: groupedItems.filter(g => g.status === 'CRITICAL_30').length,
      warning60: groupedItems.filter(g => g.status === 'WARNING_60').length,
      valid: groupedItems.filter(g => g.status === 'VALID').length,
    };
  }, [groupedItems]);

  const projectOptions = useMemo(() => {
    const s = new Set<string>();
    groupedItems.forEach(g => g.projects.forEach(p => s.add(p)));
    return Array.from(s).sort((a, b) => a.localeCompare(b, 'tr'));
  }, [groupedItems]);

  const specialistOptions = useMemo(() => {
    const s = new Set<string>();
    groupedItems.forEach(g => { if (g.currentSpecialist) s.add(g.currentSpecialist); });
    return Array.from(s).sort((a, b) => a.localeCompare(b, 'tr'));
  }, [groupedItems]);

  const filtered = useMemo(() => {
    const q = search.trim().toLocaleLowerCase('tr-TR');
    return groupedItems.filter(g => {
      if (statusFilter === 'EXPIRED' && g.status !== 'EXPIRED') return false;
      if (statusFilter === 'CRITICAL_30' && g.status !== 'CRITICAL_30' && g.status !== 'EXPIRED') return false;
      if (statusFilter === 'WARNING_60' && g.status !== 'WARNING_60') return false;
      if (statusFilter === 'VALID' && g.status !== 'VALID') return false;
      if (projectFilter !== 'ALL' && !g.projects.includes(projectFilter)) return false;
      if (isAdmin && specialistFilter !== 'ALL' && g.currentSpecialist !== specialistFilter) return false;
      if (q) {
        const serials = g.items.map(x => x.serialNo).join(' ');
        const hay = `${g.fullName} ${g.tcNo} ${g.company} ${g.currentSpecialist} ${serials}`.toLocaleLowerCase('tr-TR');
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [groupedItems, statusFilter, search, projectFilter, specialistFilter, isAdmin]);

  const handleDownloadClick = async (group: ValidityPersonGroup) => {
    if (!onDownloadGroup || downloadingKey) return;
    setDownloadingKey(group.key);
    try {
      await onDownloadGroup(group);
    } finally {
      setDownloadingKey(null);
    }
  };

  const shortCertLabel = (name: string) => {
    const up = (name || '').toLocaleUpperCase('tr-TR');
    if (up.includes('EĞİTİM KATILIM') || up.includes('EGITIM KATILIM')) return 'Eğitim';
    if (up.includes('YÜKSEKTE') || up.includes('YUKSEKTE')) return 'Yüksekte';
    if (up.includes('KAPALI')) return 'Kapalı Alan';
    if (up.includes('ÖZET') || up.includes('OZET')) return 'Özet';
    return name;
  };

  const renderBadge = (group: ValidityPersonGroup) => {
    if (group.status === 'EXPIRED') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-500/20 text-red-300 border border-red-500/40 whitespace-nowrap">
          <AlertTriangle size={10} />
          Doldu ({Math.abs(group.daysRemaining || 0)}g)
        </span>
      );
    }
    if (group.status === 'CRITICAL_30') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-orange-500/20 text-orange-300 border border-orange-500/40 whitespace-nowrap">
          <Clock size={10} />
          {group.daysRemaining} gün
        </span>
      );
    }
    if (group.status === 'WARNING_60') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40 whitespace-nowrap">
          <Clock size={10} />
          {group.daysRemaining} gün
        </span>
      );
    }
    if (group.status === 'VALID') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 whitespace-nowrap">
          <CheckCircle2 size={10} />
          {group.daysRemaining} gün
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-700 text-slate-300 whitespace-nowrap">
        Takip Dışı
      </span>
    );
  };

  const activePreviewItem = previewGroup
    ? previewGroup.items[previewItemIndex] || previewGroup.items[0] || null
    : null;

  return (
    <div className="flex-1 bg-slate-900 p-4 md:p-8 overflow-y-auto custom-scrollbar">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-white flex items-center gap-2.5">
              <CalendarClock className="text-amber-400" size={26} />
              <span>Sertifika Geçerlilik Takibi</span>
            </h1>
            <p className="text-xs text-slate-400 mt-1">
              Aynı tarihte düzenlenen kişi belgeleri tek satırda gruplanır · Düzenleme, görüntüleme ve tek PDF indirme
            </p>
          </div>
          <button
            type="button"
            onClick={fetchValidity}
            disabled={loading}
            className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-xs font-bold flex items-center gap-2 self-start sm:self-auto"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            <span>Yenile</span>
          </button>
        </div>

        {/* Rol / Yetki Bilgi Bandı */}
        {!isAdmin && (
          <div className="bg-blue-950/50 border border-blue-500/30 rounded-xl p-3.5 flex items-center gap-3">
            <Shield className="text-blue-400 shrink-0" size={18} />
            <div className="text-xs text-blue-100">
              <strong>Uzman Görünümü ({userName}):</strong> Her firmaya sertifika üretebilirsiniz; ancak geçerlilik tarihlerinde güvenlik gereği yalnızca şu anda <strong>size atanmış firmaların</strong> belgelerini görürsünüz.
            </div>
          </div>
        )}

        {/* Özet Kartlar */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <button
            type="button"
            onClick={() => setStatusFilter('ALL')}
            className={`p-4 rounded-xl border text-left transition ${
              statusFilter === 'ALL' ? 'bg-slate-800 border-blue-500 ring-1 ring-blue-500/40' : 'bg-slate-950/60 border-slate-800 hover:border-slate-700'
            }`}
          >
            <div className="text-[11px] font-bold text-slate-400 uppercase">Toplam Kişi / Kayıt</div>
            <div className="text-2xl font-bold text-white mt-1">{counts.total}</div>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter('EXPIRED')}
            className={`p-4 rounded-xl border text-left transition ${
              statusFilter === 'EXPIRED' ? 'bg-red-950/50 border-red-500 ring-1 ring-red-500/40' : 'bg-slate-950/60 border-slate-800 hover:border-red-500/40'
            }`}
          >
            <div className="text-[11px] font-bold text-red-400 uppercase">Süresi Dolmuş</div>
            <div className="text-2xl font-bold text-red-300 mt-1">{counts.expired}</div>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter('CRITICAL_30')}
            className={`p-4 rounded-xl border text-left transition ${
              statusFilter === 'CRITICAL_30' ? 'bg-orange-950/50 border-orange-500 ring-1 ring-orange-500/40' : 'bg-slate-950/60 border-slate-800 hover:border-orange-500/40'
            }`}
          >
            <div className="text-[11px] font-bold text-orange-400 uppercase">≤ 30 Gün (Kritik)</div>
            <div className="text-2xl font-bold text-orange-300 mt-1">{counts.critical30}</div>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter('WARNING_60')}
            className={`p-4 rounded-xl border text-left transition ${
              statusFilter === 'WARNING_60' ? 'bg-amber-950/50 border-amber-500 ring-1 ring-amber-500/40' : 'bg-slate-950/60 border-slate-800 hover:border-amber-500/40'
            }`}
          >
            <div className="text-[11px] font-bold text-amber-400 uppercase">31 - 60 Gün</div>
            <div className="text-2xl font-bold text-amber-300 mt-1">{counts.warning60}</div>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter('VALID')}
            className={`p-4 rounded-xl border text-left transition col-span-2 lg:col-span-1 ${
              statusFilter === 'VALID' ? 'bg-emerald-950/50 border-emerald-500 ring-1 ring-emerald-500/40' : 'bg-slate-950/60 border-slate-800 hover:border-emerald-500/40'
            }`}
          >
            <div className="text-[11px] font-bold text-emerald-400 uppercase">Geçerli</div>
            <div className="text-2xl font-bold text-emerald-300 mt-1">{counts.valid}</div>
          </button>
        </div>

        {/* Arama ve Filtreler */}
        <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Kişi adı, TC, firma, uzman veya seri no ara..."
              className="w-full pl-9 pr-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white focus:border-amber-500 outline-none"
            />
          </div>
          <select
            value={projectFilter}
            onChange={e => setProjectFilter(e.target.value)}
            className="bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white outline-none"
          >
            <option value="ALL">Tüm Sertifika Türleri</option>
            {projectOptions.map(p => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
          {isAdmin && (
            <select
              value={specialistFilter}
              onChange={e => setSpecialistFilter(e.target.value)}
              className="bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white outline-none"
            >
              <option value="ALL">Tüm İSG Uzmanları</option>
              {specialistOptions.map(sp => (
                <option key={sp} value={sp}>{sp}</option>
              ))}
            </select>
          )}
        </div>

        {/* Tablo */}
        <div className="bg-slate-950/80 border border-slate-800 rounded-xl overflow-hidden shadow-xl">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[11px]">
              <thead>
                <tr className="bg-slate-900/90 border-b border-slate-800 text-slate-400 uppercase text-[10px] tracking-wider">
                  <th className="py-2 px-3">Kişinin İsmi</th>
                  <th className="py-2 px-3">Firma Adı</th>
                  <th className="py-2 px-3">Firma Uzmanı</th>
                  <th className="py-2 px-3">Düzenleme</th>
                  <th className="py-2 px-3">Geçerlilik</th>
                  <th className="py-2 px-3">Kalan Gün</th>
                  <th className="py-2 px-3 text-right">İşlemler</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-500">
                      Yükleniyor...
                    </td>
                  </tr>
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-500">
                      Kriterlere uygun sertifika kaydı bulunamadı.
                    </td>
                  </tr>
                ) : (
                  filtered.map(group => {
                    const distinctValidDates = Array.from(
                      new Set(group.items.map(x => x.validUntilDisplay).filter(Boolean))
                    );
                    const isDownloading = downloadingKey === group.key;
                    return (
                      <tr key={group.key} className="hover:bg-slate-900/60 transition">
                        <td className="py-1.5 px-3">
                          <div className="flex items-baseline gap-1.5 flex-wrap">
                            <span className="font-semibold text-white">{group.fullName}</span>
                            {group.tcNo && group.tcNo !== '-' && (
                              <span className="text-[10px] text-slate-500 font-mono">{group.tcNo}</span>
                            )}
                          </div>
                          {group.projects.length > 0 && (
                            <div className="flex flex-wrap gap-1 mt-0.5">
                              {group.projects.map(p => (
                                <span
                                  key={p}
                                  title={p}
                                  className="px-1.5 py-0 rounded bg-slate-800/80 border border-slate-700/70 text-[9px] text-slate-400 leading-tight"
                                >
                                  {shortCertLabel(p)}
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="py-1.5 px-3 max-w-[200px]">
                          <div className="font-medium text-slate-200 truncate" title={group.company}>
                            {group.company}
                          </div>
                          <div className="text-[9px] text-slate-500 leading-tight">{group.hazardClass}</div>
                        </td>
                        <td className="py-1.5 px-3 whitespace-nowrap">
                          <span className="text-[11px] font-medium text-blue-300">{group.currentSpecialist}</span>
                        </td>
                        <td className="py-1.5 px-3 font-mono text-slate-300 whitespace-nowrap">
                          {group.issueDateDisplay || '-'}
                        </td>
                        <td className="py-1.5 px-3 whitespace-nowrap">
                          <div className="flex items-center gap-1 font-mono font-semibold text-white">
                            <Lock size={10} className="text-amber-400 shrink-0" />
                            <span>{group.validUntilDisplay || '-'}</span>
                            {group.validityYears && (
                              <span className="text-[9px] font-sans font-normal text-slate-500">
                                ({group.validityYears}y{distinctValidDates.length > 1 ? ` +${distinctValidDates.length - 1}` : ''})
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-1.5 px-3">{renderBadge(group)}</td>
                        <td className="py-1.5 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {onEditGroup && (
                              <button
                                type="button"
                                onClick={() => onEditGroup(group)}
                                className="px-2 py-1 rounded-md bg-amber-600/20 hover:bg-amber-600 text-amber-300 hover:text-white border border-amber-500/30 text-[10px] font-semibold inline-flex items-center gap-1 transition"
                                title="Sertifika Bilgilerini Düzenle"
                              >
                                <Edit3 size={11} />
                                <span>Düzenle</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setPreviewItemIndex(0);
                                setPreviewGroup(group);
                              }}
                              className="px-2 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white border border-slate-700 text-[10px] font-semibold inline-flex items-center gap-1 transition"
                              title="Sertifikaları Görüntüle"
                            >
                              <Eye size={11} />
                              <span>Görüntüle</span>
                            </button>
                            {onDownloadGroup && (
                              <button
                                type="button"
                                disabled={isDownloading}
                                onClick={() => handleDownloadClick(group)}
                                className="px-2 py-1 rounded-md bg-emerald-600/20 hover:bg-emerald-600 text-emerald-300 hover:text-white border border-emerald-500/30 text-[10px] font-semibold inline-flex items-center gap-1 transition disabled:opacity-60"
                                title="Tüm Belgeleri Tek PDF Olarak İndir"
                              >
                                {isDownloading ? (
                                  <RefreshCw size={11} className="animate-spin" />
                                ) : (
                                  <Download size={11} />
                                )}
                                <span>{isDownloading ? '...' : 'İndir'}</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Görüntüleme Modalı (Kişinin Belgeleri Sekmeli) */}
      {previewGroup && activePreviewItem && (
        <div
          className="fixed inset-0 z-[150] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPreviewGroup(null)}
        >
          <div
            className="bg-slate-900 border border-slate-700 rounded-2xl max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden shadow-2xl"
            onClick={e => e.stopPropagation()}
          >
            <div className="p-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-950/60">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-white truncate">
                  {previewGroup.fullName} — {previewGroup.company}
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Uzman: <strong className="text-blue-300">{previewGroup.currentSpecialist}</strong> · Düzenleme:{' '}
                  <strong className="text-slate-200">{activePreviewItem.issueDateDisplay || '-'}</strong> · Geçerlilik:{' '}
                  <strong className="text-amber-300">{activePreviewItem.validUntilDisplay || '-'}</strong> · Seri No:{' '}
                  <span className="font-mono text-slate-300">{activePreviewItem.serialNo}</span>
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {onDownloadGroup && (
                  <button
                    type="button"
                    disabled={downloadingKey === previewGroup.key}
                    onClick={() => handleDownloadClick(previewGroup)}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition"
                  >
                    <Download size={14} />
                    <span>PDF İndir</span>
                  </button>
                )}
                <a
                  href={`/dogrula?id=${encodeURIComponent(activePreviewItem.serialNo)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-1.5 rounded-lg bg-blue-600/20 hover:bg-blue-600/40 text-blue-300 border border-blue-500/30 text-xs font-semibold inline-flex items-center gap-1.5 transition"
                >
                  <ExternalLink size={14} />
                  <span>QR Doğrula</span>
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewGroup(null)}
                  className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            {previewGroup.items.length > 1 && (
              <div className="px-4 py-2 bg-slate-950/40 border-b border-slate-800 flex flex-wrap gap-1.5">
                {previewGroup.items.map((it, idx) => {
                  const tabName = it.projects?.[0] || it.serialNo;
                  const active = idx === previewItemIndex;
                  return (
                    <button
                      key={it.serialNo}
                      type="button"
                      onClick={() => setPreviewItemIndex(idx)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition border ${
                        active
                          ? 'bg-amber-500 text-slate-900 border-amber-400'
                          : 'bg-slate-800 text-slate-300 border-slate-700 hover:text-white'
                      }`}
                    >
                      {tabName}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="p-4 overflow-y-auto custom-scrollbar flex-1 flex flex-col items-center gap-4 bg-slate-950">
              {renderItemPreview ? (
                renderItemPreview(activePreviewItem)
              ) : activePreviewItem.image ? (
                <img
                  src={activePreviewItem.image}
                  alt={activePreviewItem.serialNo}
                  className="w-full max-h-[75vh] object-contain rounded-lg bg-slate-950"
                />
              ) : (
                <div className="py-12 text-slate-500 text-xs">Önizleme bulunamadı.</div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
