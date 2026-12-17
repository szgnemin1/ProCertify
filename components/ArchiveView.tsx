/* Copyright (c) 2026 Mehmet Emin Sezgin (szgn_emin) <m.e.sezgin04@gmail.com>. Lisans: PolyForm Noncommercial 1.0.0 — Kaynak kod açıktır; yazılı izin olmadan satılamaz, ticari amaçla kullanılamaz veya ücretli bir sisteme dahil edilemez. */
import React, { useEffect, useMemo, useState } from 'react';
import { Archive, Search, Trash2, Eye, ExternalLink, Copy, Check, RefreshCw, X } from 'lucide-react';

interface ArchiveItem {
  serialNo: string;
  fullName: string;
  tcNo: string;
  company: string;
  currentSpecialist: string;
  hazardClass: string;
  projects: string[];
  issueDateDisplay: string;
  validUntilDisplay: string | null;
  validityYears: number | null;
  issuedBy: string;
  date: string;
  image?: string;
}

interface ArchiveViewProps {
  getApiUrl: (ep: string) => string;
  token: string;
}

export const ArchiveView: React.FC<ArchiveViewProps> = ({ getApiUrl, token }) => {
  const [items, setItems] = useState<ArchiveItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [copiedSerial, setCopiedSerial] = useState<string | null>(null);
  const [previewItem, setPreviewItem] = useState<ArchiveItem | null>(null);

  const loadArchive = async () => {
    setLoading(true);
    try {
      const res = await fetch(getApiUrl('/api/certificates/archive'), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setItems(Array.isArray(data.items) ? data.items : []);
      }
    } catch (_) {
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadArchive();
  }, [token]);

  const handleDelete = async (serialNo: string) => {
    if (!window.confirm(`${serialNo} numaralı sertifikayı arşivden silmek istediğinize emin misiniz?`)) return;
    try {
      const res = await fetch(getApiUrl(`/api/certificates/${encodeURIComponent(serialNo)}`), {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        setItems(prev => prev.filter(i => i.serialNo !== serialNo));
      }
    } catch (_) {}
  };

  const handleCopyVerifyLink = (serialNo: string) => {
    const url = `${window.location.origin}/dogrula?id=${encodeURIComponent(serialNo)}`;
    navigator.clipboard.writeText(url);
    setCopiedSerial(serialNo);
    setTimeout(() => setCopiedSerial(prev => (prev === serialNo ? null : prev)), 2000);
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLocaleLowerCase('tr-TR');
    if (!q) return items;
    return items.filter(i =>
      `${i.serialNo} ${i.fullName} ${i.tcNo} ${i.company} ${i.issuedBy} ${(i.projects || []).join(' ')}`
        .toLocaleLowerCase('tr-TR')
        .includes(q)
    );
  }, [items, search]);

  return (
    <div className="flex-1 bg-slate-900 p-4 md:p-8 overflow-y-auto custom-scrollbar">
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-white flex items-center gap-2.5">
              <Archive className="text-amber-400" size={26} />
              <span>Üretilen Sertifikalar Arşivi</span>
              <span className="text-xs font-mono bg-slate-800 border border-slate-700 text-slate-300 px-2.5 py-0.5 rounded-full">
                {items.length} Belge
              </span>
            </h1>
            <p className="text-xs text-slate-400 mt-1">Sistemde üretilmiş tüm sertifikalar, doğrulama bağlantıları ve düzenleyen kullanıcı bilgileri</p>
          </div>
          <button
            type="button"
            onClick={loadArchive}
            className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-xs font-bold flex items-center gap-2 self-start sm:self-auto"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            <span>Yenile</span>
          </button>
        </div>

        <div className="relative">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Seri no, çalışan adı, TC, firma veya düzenleyen kullanıcı ara..."
            className="w-full pl-10 pr-4 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white focus:border-amber-500 outline-none"
          />
        </div>

        <div className="bg-slate-950/80 border border-slate-800 rounded-xl overflow-hidden shadow-xl">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-900/90 border-b border-slate-800 text-slate-400 uppercase text-[10px] tracking-wider">
                  <th className="py-3 px-4">Seri No</th>
                  <th className="py-3 px-4">Çalışan</th>
                  <th className="py-3 px-4">Firma</th>
                  <th className="py-3 px-4">Belge Türü</th>
                  <th className="py-3 px-4">Düzenleyen</th>
                  <th className="py-3 px-4">Geçerlilik</th>
                  <th className="py-3 px-4 text-right">İşlem</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-slate-500">Yükleniyor...</td>
                  </tr>
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-slate-500">Arşivde eşleşen kayıt bulunamadı.</td>
                  </tr>
                ) : (
                  filtered.map(item => (
                    <tr key={item.serialNo} className="hover:bg-slate-900/60 transition">
                      <td className="py-3 px-4 font-mono font-bold text-amber-300">{item.serialNo}</td>
                      <td className="py-3 px-4">
                        <div className="font-bold text-white">{item.fullName}</div>
                        <div className="text-[11px] text-slate-400 font-mono">{item.tcNo}</div>
                      </td>
                      <td className="py-3 px-4 max-w-[220px] truncate text-slate-200" title={item.company}>{item.company}</td>
                      <td className="py-3 px-4">
                        {item.projects?.map(p => (
                          <span key={p} className="inline-block px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] text-slate-200 mr-1">
                            {p}
                          </span>
                        ))}
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-slate-200 font-medium">{item.issuedBy}</div>
                        <div className="text-[10px] text-slate-500">{item.issueDateDisplay || '-'}</div>
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-200">{item.validUntilDisplay || '-'}</td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {item.image && (
                            <button
                              type="button"
                              onClick={() => setPreviewItem(item)}
                              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white"
                              title="Görseli Önizle"
                            >
                              <Eye size={14} />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleCopyVerifyLink(item.serialNo)}
                            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white"
                            title="Doğrulama Linkini Kopyala"
                          >
                            {copiedSerial === item.serialNo ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
                          </button>
                          <a
                            href={`/dogrula?id=${encodeURIComponent(item.serialNo)}`}
                            target="_blank"
                            rel="noreferrer"
                            className="p-1.5 rounded-lg bg-blue-600/20 hover:bg-blue-600/40 text-blue-300"
                            title="Doğrulama Sayfasını Aç"
                          >
                            <ExternalLink size={14} />
                          </a>
                          <button
                            type="button"
                            onClick={() => handleDelete(item.serialNo)}
                            className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/25 text-red-400"
                            title="Arşivden Sil"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {previewItem && (
        <div className="fixed inset-0 z-[150] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setPreviewItem(null)}>
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-3xl w-full p-4 space-y-3" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
              <div>
                <h3 className="text-sm font-bold text-white">{previewItem.fullName} — {previewItem.serialNo}</h3>
                <p className="text-xs text-slate-400">Düzenleyen: {previewItem.issuedBy} · Geçerlilik: {previewItem.validUntilDisplay || '-'}</p>
              </div>
              <button type="button" onClick={() => setPreviewItem(null)} className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white">
                <X size={16} />
              </button>
            </div>
            {previewItem.image && (
              <img src={previewItem.image} alt={previewItem.serialNo} className="w-full max-h-[75vh] object-contain rounded-lg bg-slate-950" />
            )}
          </div>
        </div>
      )}
    </div>
  );
};
