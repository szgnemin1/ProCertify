/* Copyright (c) 2026 Mehmet Emin Sezgin (szgn_emin) <m.e.sezgin04@gmail.com>. Lisans: PolyForm Noncommercial 1.0.0 — Kaynak kod açıktır; yazılı izin olmadan satılamaz, ticari amaçla kullanılamaz veya ücretli bir sisteme dahil edilemez. */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search, UserCheck, Check, RefreshCw, CheckSquare, Square, Users, Upload, X } from 'lucide-react';
import { normalizeTrText } from '../services/validityHelper';

interface CompanyAssignmentItem {
  id: string;
  name: string;
  hazardClass: string;
  assignedSpecialist: string;
}

interface FirmSpecialistAssignViewProps {
  getApiUrl: (ep: string) => string;
  token: string;
}

export const FirmSpecialistAssignView: React.FC<FirmSpecialistAssignViewProps> = ({
  getApiUrl,
  token,
}) => {
  const [specialists, setSpecialists] = useState<string[]>([]);
  const [companies, setCompanies] = useState<CompanyAssignmentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [specFilter, setSpecFilter] = useState<string>('ALL');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkSpecialist, setBulkSpecialist] = useState<string>('');
  const [savingId, setSavingId] = useState<string | null>(null);
  const [bulkSaving, setBulkSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importSummary, setImportSummary] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleIsgKatipUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImporting(true);
    setImportSummary(null);
    try {
      const isCsv = /\.(csv|txt)$/i.test(file.name);
      const payload: any = { fileName: file.name };
      if (isCsv) {
        payload.csvText = await file.text();
      } else {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('Dosya okunamadı.'));
          reader.readAsDataURL(file);
        });
        payload.fileBase64 = dataUrl.replace(/^data:[^;]+;base64,/i, '');
      }

      const res = await fetch(getApiUrl('/api/admin/import-isgkatip'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'İçe aktarım başarısız.');
      }
      const fUpdated = data.faturaSync?.updatedFirms ?? '-';
      setImportSummary(
        `Sevk: ${data.matchedCompanies ?? 0} firma eşleşti, ${data.updatedSpecialists ?? 0} uzman / ${data.updatedDoctors ?? 0} hekim güncellendi, ${data.clearedDoctorFromSpecialist ?? 0} hekim uzman alanından temizlendi | Fatura: ${fUpdated} firma güncellendi`
      );
      await loadData();
    } catch (err: any) {
      alert(err?.message || 'İSG-KATİP dosyası işlenirken hata oluştu.');
    } finally {
      setImporting(false);
    }
  };

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await fetch(getApiUrl('/api/admin/specialist-assignments'), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setSpecialists(Array.isArray(data.specialists) ? data.specialists : []);
        setCompanies(Array.isArray(data.companies) ? data.companies : []);
      }
    } catch (_) {
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [token]);

  const assignCompanies = async (companyIds: string[], specialistName: string) => {
    const res = await fetch(getApiUrl('/api/admin/assign-specialist'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ companyIds, specialistName }),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.error || 'Atama kaydedilemedi.');
    }
    const idSet = new Set(companyIds);
    setCompanies(prev =>
      prev.map(c => (idSet.has(c.id) ? { ...c, assignedSpecialist: specialistName } : c))
    );
  };

  const handleSingleChange = async (companyId: string, specialistName: string) => {
    setSavingId(companyId);
    try {
      await assignCompanies([companyId], specialistName);
    } catch (e: any) {
      alert(e?.message || 'Hata oluştu.');
    } finally {
      setSavingId(null);
    }
  };

  const handleBulkAssign = async () => {
    if (selectedIds.length === 0) return;
    setBulkSaving(true);
    try {
      await assignCompanies(selectedIds, bulkSpecialist);
      setSelectedIds([]);
    } catch (e: any) {
      alert(e?.message || 'Toplu atama başarısız.');
    } finally {
      setBulkSaving(false);
    }
  };

  const filtered = useMemo(() => {
    const q = normalizeTrText(search);
    return companies
      .filter(c => {
        const curSpec = String(c.assignedSpecialist || '').trim();
        const isUnassigned = !curSpec || ['-', '.', 'belirlenmedi'].includes(normalizeTrText(curSpec));
        if (specFilter === 'UNASSIGNED' && !isUnassigned) return false;
        if (specFilter !== 'ALL' && specFilter !== 'UNASSIGNED') {
          if (normalizeTrText(curSpec) !== normalizeTrText(specFilter)) return false;
        }
        if (q) {
          const hay = `${c.name} ${c.assignedSpecialist} ${c.hazardClass}`;
          if (!normalizeTrText(hay).includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'tr'));
  }, [companies, search, specFilter]);

  const allFilteredSelected = filtered.length > 0 && filtered.every(c => selectedIds.includes(c.id));

  const toggleSelectAllFiltered = () => {
    if (allFilteredSelected) {
      const fSet = new Set(filtered.map(c => c.id));
      setSelectedIds(prev => prev.filter(id => !fSet.has(id)));
    } else {
      const merged = new Set([...selectedIds, ...filtered.map(c => c.id)]);
      setSelectedIds(Array.from(merged));
    }
  };

  return (
    <div className="flex-1 flex flex-col overflow-hidden bg-slate-900">
      {/* Üst Filtre & Toplu Atama Çubuğu */}
      <div className="p-4 md:px-6 border-b border-slate-800 bg-slate-900/95 space-y-3 shrink-0">
        <div className="flex flex-col lg:flex-row gap-3 lg:items-center justify-between">
          <div className="flex flex-wrap items-center gap-2 flex-1">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Firma adı veya uzman ara..."
                className="w-full pl-9 pr-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white outline-none focus:border-amber-500"
              />
            </div>

            <select
              value={specFilter}
              onChange={e => setSpecFilter(e.target.value)}
              className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-500"
            >
              <option value="ALL">Tüm Firmalar ({companies.length})</option>
              <option value="UNASSIGNED">Atanmamış Firmalar</option>
              {specialists.map(sp => (
                <option key={sp} value={sp}>{sp}</option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto">
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleIsgKatipUpload}
              className="hidden"
            />
            <button
              type="button"
              disabled={importing}
              onClick={() => fileInputRef.current?.click()}
              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
            >
              <Upload size={13} />
              <span>{importing ? 'Aktarılıyor...' : 'İSG-KATİP Excel/CSV Yükle'}</span>
            </button>
            <button
              type="button"
              onClick={loadData}
              className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-xs font-bold flex items-center gap-1.5"
            >
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
              <span>Yenile</span>
            </button>
          </div>
        </div>

        {importSummary && (
          <div className="p-3 rounded-xl bg-emerald-950/60 border border-emerald-500/40 flex items-center justify-between gap-3 text-xs text-emerald-200">
            <span className="font-semibold">✓ {importSummary}</span>
            <button type="button" onClick={() => setImportSummary(null)} className="text-emerald-300 hover:text-white shrink-0">
              <X size={14} />
            </button>
          </div>
        )}

        {/* Toplu Atama Barı */}
        {selectedIds.length > 0 && (
          <div className="p-3 rounded-xl bg-blue-950/50 border border-blue-500/40 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs font-bold text-blue-200 flex items-center gap-2">
              <Users size={15} className="text-blue-400" />
              <span>{selectedIds.length} firma seçildi</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={bulkSpecialist}
                onChange={e => setBulkSpecialist(e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white outline-none"
              >
                <option value="">-- Atamayı Kaldır --</option>
                {specialists.map(sp => (
                  <option key={sp} value={sp}>{sp}</option>
                ))}
              </select>
              <button
                type="button"
                disabled={bulkSaving}
                onClick={handleBulkAssign}
                className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-bold"
              >
                {bulkSaving ? 'Atanıyor...' : 'Seçilenlere Uygula'}
              </button>
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs"
              >
                Vazgeç
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Liste */}
      <div className="flex-1 overflow-y-auto p-4 md:px-6 space-y-1.5 custom-scrollbar">
        <div className="flex items-center justify-between px-2 pb-1 text-[11px] text-slate-400">
          <button
            type="button"
            onClick={toggleSelectAllFiltered}
            className="flex items-center gap-1.5 hover:text-white font-semibold"
          >
            {allFilteredSelected ? <CheckSquare size={14} className="text-blue-400" /> : <Square size={14} />}
            <span>Tümünü Seç ({filtered.length})</span>
          </button>
          <span>Uzman seçtiğiniz anda otomatik kaydedilir</span>
        </div>

        {loading ? (
          <div className="py-16 text-center text-slate-500 text-sm">Yükleniyor...</div>
        ) : filtered.length === 0 ? (
          <div className="py-16 text-center text-slate-500 text-sm">Kriterlere uygun firma bulunamadı.</div>
        ) : (
          filtered.map(comp => {
            const isChecked = selectedIds.includes(comp.id);
            const isSaving = savingId === comp.id;
            return (
              <div
                key={comp.id}
                className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition ${
                  isChecked
                    ? 'bg-blue-950/30 border-blue-500/40'
                    : 'bg-slate-950/60 border-slate-800 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedIds(prev =>
                        prev.includes(comp.id) ? prev.filter(id => id !== comp.id) : [...prev, comp.id]
                      )
                    }
                    className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                      isChecked ? 'bg-blue-600 border-blue-500 text-white' : 'border-slate-600'
                    }`}
                  >
                    {isChecked && <Check size={11} />}
                  </button>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white truncate" title={comp.name}>
                      {comp.name}
                    </div>
                    <div className="text-[10px] text-slate-400">{comp.hazardClass || 'Tehlike sınıfı yok'}</div>
                  </div>
                </div>

                <div className="flex items-center gap-2 sm:w-72 shrink-0">
                  <UserCheck size={14} className={comp.assignedSpecialist ? 'text-emerald-400 shrink-0' : 'text-slate-600 shrink-0'} />
                  <select
                    value={comp.assignedSpecialist || ''}
                    disabled={isSaving}
                    onChange={e => handleSingleChange(comp.id, e.target.value)}
                    className="flex-1 bg-slate-900 border border-slate-700 focus:border-emerald-500 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none disabled:opacity-50"
                  >
                    <option value="">-- Atanmamış --</option>
                    {comp.assignedSpecialist &&
                      !specialists.some(s => normalizeTrText(s) === normalizeTrText(comp.assignedSpecialist)) && (
                        <option value={comp.assignedSpecialist}>{comp.assignedSpecialist} (Eski)</option>
                      )}
                    {specialists.map(sp => (
                      <option key={sp} value={sp}>{sp}</option>
                    ))}
                  </select>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
