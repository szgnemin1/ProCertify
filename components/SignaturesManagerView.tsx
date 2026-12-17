/* Copyright (c) 2026 Mehmet Emin Sezgin (szgn_emin) <m.e.sezgin04@gmail.com>. Lisans: PolyForm Noncommercial 1.0.0 — Kaynak kod açıktır; yazılı izin olmadan satılamaz, ticari amaçla kullanılamaz veya ücretli bir sisteme dahil edilemez. */
import React, { useMemo, useState } from 'react';
import {
  PenTool,
  PenLine,
  Plus,
  Upload,
  Trash2,
  Edit3,
  Search,
  Stethoscope,
  HardHat,
  Building2,
  Sparkles,
  X,
  Check,
  Image as ImageIcon,
  Type as TypeIcon
} from 'lucide-react';
import { SavedSignature, SignatureCategory } from '../types';

export function inferSignatureCategory(sig: Pick<SavedSignature, 'name' | 'category' | 'captionText'>): SignatureCategory {
  if (sig.category) return sig.category;
  const text = `${sig.name || ''} ${sig.captionText || ''}`;
  if (/\bdr\.?\b|doktor|hekim|önder|onder|tarık|tarik|metin|çetin|cetin|tülay|tulay/i.test(text)) {
    return 'doctor';
  }
  if (/uzman|\bisg\b|turgut|refi|adnan|soner|nurten|saliha|vildan|fatih|mehmet\s+emin|sezgin|hıdıroğlu|hidiroglu|şıkça|sikca|doğan|dogan/i.test(text)) {
    return 'specialist';
  }
  return 'company';
}

const CATEGORY_META: Record<SignatureCategory, { label: string; badgeClass: string }> = {
  doctor: { label: 'Doktor', badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
  specialist: { label: 'İSG Uzmanı', badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-500/30' },
  company: { label: 'Firma', badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30' }
};

const TEXT_COLOR_PRESETS = [
  { label: 'Koyu Siyah', value: '#0f172a' },
  { label: 'Lacivert', value: '#1e3a8a' },
  { label: 'Kaşe Mavisi', value: '#1d4ed8' }
];

interface CompositeSignatureBoxProps {
  url?: string;
  alt?: string;
  captionText?: string;
  captionFontSize?: number;
  captionColor?: string;
  signatureScale?: number;
  signatureOffsetY?: number;
  previewScale?: number;
}

/**
 * Renders crisp multi-line caption text underneath with the transparent signature
 * overlaid directly on top so raster stamp text never blurs.
 */
export const CompositeSignatureBox: React.FC<CompositeSignatureBoxProps> = ({
  url,
  alt = 'Signature',
  captionText,
  captionFontSize = 23,
  captionColor = '#0f172a',
  signatureScale = 1,
  signatureOffsetY = -6,
  previewScale = 1
}) => {
  const lines = useMemo(
    () => (captionText || '').split('\n').map(l => l.trim()).filter(Boolean),
    [captionText]
  );

  if (lines.length === 0) {
    return url ? (
      <img
        src={url}
        alt={alt}
        className="pointer-events-none select-none w-full h-full object-contain"
        style={{ mixBlendMode: 'multiply' }}
      />
    ) : null;
  }

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'visible'
      }}
    >
      <div
        style={{
          fontFamily: 'Inter, sans-serif',
          fontSize: `${captionFontSize * previewScale}px`,
          lineHeight: 1.25,
          color: captionColor,
          textAlign: 'center',
          width: '100%',
          zIndex: 1,
          userSelect: 'none',
          pointerEvents: 'none',
          padding: `${2 * previewScale}px ${4 * previewScale}px`
        }}
      >
        {lines.map((line, idx) => (
          <div
            key={idx}
            style={{
              fontWeight: idx === 0 ? 700 : 500,
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word'
            }}
          >
            {line}
          </div>
        ))}
      </div>
      {url && (
        <img
          src={url}
          alt={alt}
          className="pointer-events-none select-none"
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'contain',
            mixBlendMode: 'multiply',
            transform: `translateY(${signatureOffsetY * previewScale}px) scale(${signatureScale})`,
            transformOrigin: 'center center',
            zIndex: 2
          }}
        />
      )}
    </div>
  );
};

interface SignaturesManagerViewProps {
  signatures: SavedSignature[];
  onSaveSignature: (sig: SavedSignature) => void;
  onDeleteSignature: (id: string) => void;
  onBulkUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onOpenSignaturePad: () => void;
}

const createEmptyDraft = (defaultCategory: SignatureCategory = 'doctor'): SavedSignature => ({
  id: '',
  name: '',
  url: '',
  category: defaultCategory,
  captionText: '',
  captionFontSize: 23,
  captionColor: '#0f172a',
  signatureScale: 1,
  signatureOffsetY: -6
});

export const SignaturesManagerView: React.FC<SignaturesManagerViewProps> = ({
  signatures,
  onSaveSignature,
  onDeleteSignature,
  onBulkUpload,
  onOpenSignaturePad
}) => {
  const [categoryFilter, setCategoryFilter] = useState<'all' | SignatureCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [draft, setDraft] = useState<SavedSignature>(createEmptyDraft());
  const [formError, setFormError] = useState('');

  const counts = useMemo(() => {
    const res = { all: signatures.length, doctor: 0, specialist: 0, company: 0 };
    signatures.forEach(s => {
      res[inferSignatureCategory(s)] += 1;
    });
    return res;
  }, [signatures]);

  const filteredSignatures = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase('tr-TR');
    return signatures.filter(sig => {
      const cat = inferSignatureCategory(sig);
      if (categoryFilter !== 'all' && cat !== categoryFilter) return false;
      if (!q) return true;
      return (
        (sig.name || '').toLocaleLowerCase('tr-TR').includes(q) ||
        (sig.captionText || '').toLocaleLowerCase('tr-TR').includes(q)
      );
    });
  }, [signatures, categoryFilter, searchQuery]);

  const openCreateModal = () => {
    const defaultCat: SignatureCategory = categoryFilter === 'all' ? 'doctor' : categoryFilter;
    setDraft(createEmptyDraft(defaultCat));
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (sig: SavedSignature) => {
    setDraft({
      ...sig,
      category: inferSignatureCategory(sig),
      captionText: sig.captionText || '',
      captionFontSize: sig.captionFontSize ?? 23,
      captionColor: sig.captionColor || '#0f172a',
      signatureScale: sig.signatureScale ?? 1,
      signatureOffsetY: sig.signatureOffsetY ?? -6
    });
    setFormError('');
    setModalOpen(true);
  };

  const handleDraftImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      const dataUrl = evt.target?.result as string;
      if (!dataUrl) return;
      setDraft(prev => ({
        ...prev,
        url: dataUrl,
        name: prev.name.trim() ? prev.name : file.name.replace(/\.[^/.]+$/, '')
      }));
      setFormError('');
    };
    reader.readAsDataURL(file);
  };

  const handleSaveDraft = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.name.trim()) {
      setFormError('Lütfen imza veya kişi/firma adını girin.');
      return;
    }
    if (!draft.url) {
      setFormError('Lütfen imza görseli yükleyin.');
      return;
    }
    onSaveSignature({
      ...draft,
      id: draft.id || (Date.now().toString() + Math.random().toString(36).slice(2, 7)),
      name: draft.name.trim(),
      captionText: draft.captionText?.trim() ? draft.captionText : undefined
    });
    setModalOpen(false);
  };

  const applySampleTemplate = (cat: SignatureCategory) => {
    if (cat === 'doctor') {
      setDraft(prev => ({
        ...prev,
        captionText: prev.captionText?.trim()
          ? prev.captionText
          : 'Dr. Ad Soyad\nİşyeri Hekimi\nDip.No: .....  Tes.No: .....\nSertifika No: .....'
      }));
    } else if (cat === 'specialist') {
      setDraft(prev => ({
        ...prev,
        captionText: prev.captionText?.trim()
          ? prev.captionText
          : 'Ad SOYAD\nA Sınıfı İş Güvenliği Uzmanı\nBelge No: İGU-.....'
      }));
    } else {
      setDraft(prev => ({
        ...prev,
        captionText: prev.captionText?.trim()
          ? prev.captionText
          : 'FİRMA ÜNVANI LTD. ŞTİ.\nİşveren / İşveren Vekili'
      }));
    }
  };

  return (
    <div className="flex-1 bg-slate-900 p-6 md:p-10 overflow-y-auto custom-scrollbar">
      <div className="max-w-6xl mx-auto bg-slate-800 rounded-2xl p-6 border border-slate-700 shadow-xl">
        {/* Header */}
        <div className="flex flex-wrap justify-between items-start gap-4 mb-6">
          <div>
            <h2 className="text-xl font-semibold flex items-center gap-2 text-white">
              <PenTool className="text-amber-500" /> Kayıtlı İmzalar &amp; Vektör Kaşeler
            </h2>
            <p className="text-xs text-slate-400 mt-1 max-w-2xl">
              Doktor, İSG Uzmanı ve Firma imzalarını kategoriye göre yönetin. Alt bilgi metni eklediğinizde PDF ve önizlemede yazı <strong className="text-slate-200">keskin vektör metin</strong> olarak altta, şeffaf imza ise doğrudan üstünde yer alır.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={openCreateModal}
              className="bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 rounded-lg flex items-center gap-2 text-sm font-semibold transition shadow-lg shadow-emerald-900/20"
            >
              <Plus size={17} /> Yeni Kaşe / İmza Oluştur
            </button>
            <button
              type="button"
              onClick={onOpenSignaturePad}
              className="bg-slate-700 hover:bg-slate-600 text-white px-3.5 py-2 rounded-lg flex items-center gap-2 text-sm font-medium transition border border-slate-600"
            >
              <PenLine size={16} /> İmza Çiz
            </button>
            <label className="bg-amber-600 hover:bg-amber-700 text-white px-3.5 py-2 rounded-lg cursor-pointer flex items-center gap-2 text-sm font-medium transition shadow-lg shadow-amber-900/20">
              <Upload size={16} /> Toplu Görsel Yükle
              <input type="file" accept="image/*" multiple className="hidden" onChange={onBulkUpload} />
            </label>
          </div>
        </div>

        {/* Category Filter Tabs & Search */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6 bg-slate-900/60 p-3 rounded-xl border border-slate-700/70">
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => setCategoryFilter('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                categoryFilter === 'all'
                  ? 'bg-amber-500 text-slate-900 shadow'
                  : 'bg-slate-800 text-slate-300 hover:text-white border border-slate-700'
              }`}
            >
              Tümü ({counts.all})
            </button>
            <button
              type="button"
              onClick={() => setCategoryFilter('doctor')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 ${
                categoryFilter === 'doctor'
                  ? 'bg-emerald-500 text-slate-900 shadow'
                  : 'bg-slate-800 text-emerald-300 hover:bg-slate-700 border border-slate-700'
              }`}
            >
              <Stethoscope size={13} /> Doktor ({counts.doctor})
            </button>
            <button
              type="button"
              onClick={() => setCategoryFilter('specialist')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 ${
                categoryFilter === 'specialist'
                  ? 'bg-sky-500 text-slate-900 shadow'
                  : 'bg-slate-800 text-sky-300 hover:bg-slate-700 border border-slate-700'
              }`}
            >
              <HardHat size={13} /> İSG Uzmanı ({counts.specialist})
            </button>
            <button
              type="button"
              onClick={() => setCategoryFilter('company')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 ${
                categoryFilter === 'company'
                  ? 'bg-amber-500 text-slate-900 shadow'
                  : 'bg-slate-800 text-amber-300 hover:bg-slate-700 border border-slate-700'
              }`}
            >
              <Building2 size={13} /> Firma ({counts.company})
            </button>
          </div>

          <div className="relative min-w-[220px] flex-1 max-w-xs">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="İmza adı veya kaşe metni ara..."
              className="w-full bg-slate-800 border border-slate-700 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
            />
          </div>
        </div>

        {/* Signatures Grid */}
        {filteredSignatures.length === 0 ? (
          <div className="text-center py-14 border-2 border-dashed border-slate-700 rounded-xl bg-slate-900/40">
            <Upload className="mx-auto text-slate-600 mb-3" size={38} />
            <p className="text-slate-400 text-sm font-medium">
              {signatures.length === 0 ? 'Henüz hiç imza yüklenmemiş.' : 'Seçili filtreye uygun imza bulunamadı.'}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Sadece ham imza görselini yükleyip altındaki metni klavyeyle yazmak için "Yeni Kaşe / İmza Oluştur" butonunu kullanabilirsiniz.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filteredSignatures.map(sig => {
              const cat = inferSignatureCategory(sig);
              const meta = CATEGORY_META[cat];
              const hasVectorCaption = Boolean(sig.captionText && sig.captionText.trim());
              return (
                <div
                  key={sig.id}
                  className="bg-slate-900/90 rounded-xl border border-slate-700 hover:border-amber-500/60 transition flex flex-col overflow-hidden shadow-md"
                >
                  {/* Top Badges */}
                  <div className="px-3 py-2 bg-slate-800/80 border-b border-slate-700/80 flex items-center justify-between gap-2">
                    <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${meta.badgeClass}`}>
                      {meta.label}
                    </span>
                    {hasVectorCaption ? (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 flex items-center gap-1">
                        <Sparkles size={10} /> Vektör Kaşe
                      </span>
                    ) : (
                      <span className="text-[10px] text-slate-500">Sadece Görsel</span>
                    )}
                  </div>

                  {/* White Paper Preview */}
                  <div
                    onClick={() => openEditModal(sig)}
                    title="Düzenlemek için tıklayın"
                    className="bg-white h-28 px-3 py-2 flex items-center justify-center cursor-pointer overflow-hidden relative"
                  >
                    <CompositeSignatureBox
                      url={sig.url}
                      alt={sig.name}
                      captionText={sig.captionText}
                      captionFontSize={sig.captionFontSize}
                      captionColor={sig.captionColor}
                      signatureScale={sig.signatureScale}
                      signatureOffsetY={sig.signatureOffsetY}
                      previewScale={0.45}
                    />
                  </div>

                  {/* Footer Info & Actions */}
                  <div className="p-2.5 bg-slate-900 border-t border-slate-800 flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-white truncate flex-1" title={sig.name}>
                      {sig.name}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditModal(sig)}
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-amber-600 text-slate-300 hover:text-white transition border border-slate-700"
                        title="Düzenle / Alt Yazı Ekle"
                      >
                        <Edit3 size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm(`"${sig.name}" imzasını silmek istediğinize emin misiniz?`)) {
                            onDeleteSignature(sig.id);
                          }
                        }}
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-red-600 text-slate-400 hover:text-white transition border border-slate-700"
                        title="Sil"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Add / Edit Composite Signature Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <form
            onSubmit={handleSaveDraft}
            className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden"
          >
            <div className="px-6 py-4 bg-slate-800 border-b border-slate-700 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <PenTool size={17} className="text-amber-500" />
                  {draft.id ? 'İmza & Kaşe Düzenle' : 'Yeni Kaşe / İmza Oluştur'}
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Alt bilgileri net bilgisayar yazısı olarak yazın; sadece imzayı yükleyin, otomatik üstüne otursun.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-700 text-slate-400 hover:text-white transition"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5 custom-scrollbar">
              {formError && (
                <div className="bg-red-500/15 border border-red-500/40 text-red-300 text-xs px-3.5 py-2.5 rounded-lg">
                  {formError}
                </div>
              )}

              {/* Category + Name */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">Kategori</label>
                  <select
                    value={draft.category || 'doctor'}
                    onChange={(e) => setDraft(prev => ({ ...prev, category: e.target.value as SignatureCategory }))}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-500"
                  >
                    <option value="doctor">Doktor</option>
                    <option value="specialist">İSG Uzmanı</option>
                    <option value="company">Firma</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    İmza Adı <span className="text-slate-500 font-normal">(Sevk eşleştirme için kullanılır)</span>
                  </label>
                  <input
                    type="text"
                    value={draft.name}
                    onChange={(e) => setDraft(prev => ({ ...prev, name: e.target.value }))}
                    placeholder="Örn: DR METİN EKİCİ veya TURGUT AYHAN"
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              {/* Live Composite Preview Box */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-semibold text-slate-300">Canlı Sertifika Önizlemesi (1:1 Kutu Oranı)</span>
                  <span className="text-[11px] text-slate-400">1. satır kalın, diğer satırlar normal basılır</span>
                </div>
                <div className="bg-slate-950/60 border border-slate-700 rounded-xl p-4 flex items-center justify-center">
                  <div className="bg-white rounded-lg border border-slate-300 shadow-inner w-[240px] h-[115px] flex items-center justify-center px-2 py-1 overflow-visible">
                    {draft.url || draft.captionText?.trim() ? (
                      <CompositeSignatureBox
                        url={draft.url}
                        alt={draft.name || 'Önizleme'}
                        captionText={draft.captionText}
                        captionFontSize={draft.captionFontSize ?? 23}
                        captionColor={draft.captionColor || '#0f172a'}
                        signatureScale={draft.signatureScale ?? 1}
                        signatureOffsetY={draft.signatureOffsetY ?? -6}
                        previewScale={0.5}
                      />
                    ) : (
                      <span className="text-xs text-slate-400">İmza görseli ve/veya kaşe yazısı girin</span>
                    )}
                  </div>
                </div>
              </div>

              {/* Caption Text Area */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                    <TypeIcon size={13} className="text-amber-400" />
                    Alttaki Bilgiler / Kaşe Yazısı
                  </label>
                  <button
                    type="button"
                    onClick={() => applySampleTemplate(draft.category || 'doctor')}
                    className="text-[11px] text-amber-400 hover:text-amber-300 underline"
                  >
                    Örnek Şablon Doldur
                  </button>
                </div>
                <textarea
                  rows={4}
                  value={draft.captionText || ''}
                  onChange={(e) => setDraft(prev => ({ ...prev, captionText: e.target.value }))}
                  placeholder={'Dr. Metin EKİCİ\nİşyeri Hekimi\nDip.No: 975   Tes.No: 58509\nSertifika No: 10467/93'}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white font-sans focus:outline-none focus:border-amber-500"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Boş bırakırsanız yalnızca yüklediğiniz görsel eski usul basılır. Doldurursanız bu yazı net vektör olarak alta, imzanız da üstüne gelir.
                </p>
              </div>

              {/* Signature Upload + Fine-Tuning Sliders */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-800/60 p-4 rounded-xl border border-slate-700/70">
                <div className="space-y-3">
                  <label className="block text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                    <ImageIcon size={13} className="text-emerald-400" />
                    Üstteki İmza Görseli (Beyazı Otomatik Temizlenir)
                  </label>
                  <label className="inline-flex items-center gap-2 bg-slate-700 hover:bg-slate-600 text-white text-xs font-medium px-3.5 py-2 rounded-lg cursor-pointer border border-slate-600 transition">
                    <Upload size={14} /> {draft.url ? 'İmza Görselini Değiştir' : 'İmza Görseli Yükle'}
                    <input type="file" accept="image/*" className="hidden" onChange={handleDraftImageUpload} />
                  </label>

                  <div>
                    <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                      <span>İmza Boyutu</span>
                      <span className="text-white font-mono">{Math.round((draft.signatureScale ?? 1) * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={1.6}
                      step={0.05}
                      value={draft.signatureScale ?? 1}
                      onChange={(e) => setDraft(prev => ({ ...prev, signatureScale: Number(e.target.value) }))}
                      className="w-full accent-amber-500"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                      <span>İmza Dikey Konum (Yazının Üstüne)</span>
                      <span className="text-white font-mono">{draft.signatureOffsetY ?? -6} px</span>
                    </div>
                    <input
                      type="range"
                      min={-35}
                      max={35}
                      step={1}
                      value={draft.signatureOffsetY ?? -6}
                      onChange={(e) => setDraft(prev => ({ ...prev, signatureOffsetY: Number(e.target.value) }))}
                      className="w-full accent-amber-500"
                    />
                  </div>
                </div>

                <div className="space-y-3">
                  <label className="block text-xs font-semibold text-slate-300">Yazı Ayarları</label>
                  <div>
                    <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                      <span>Yazı Boyutu</span>
                      <span className="text-white font-mono">{draft.captionFontSize ?? 23} px</span>
                    </div>
                    <input
                      type="range"
                      min={12}
                      max={36}
                      step={1}
                      value={draft.captionFontSize ?? 23}
                      onChange={(e) => setDraft(prev => ({ ...prev, captionFontSize: Number(e.target.value) }))}
                      className="w-full accent-amber-500"
                    />
                  </div>

                  <div>
                    <span className="block text-[11px] text-slate-400 mb-1.5">Yazı Rengi</span>
                    <div className="flex items-center gap-2">
                      {TEXT_COLOR_PRESETS.map(c => (
                        <button
                          key={c.value}
                          type="button"
                          onClick={() => setDraft(prev => ({ ...prev, captionColor: c.value }))}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-medium border flex items-center gap-1.5 transition ${
                            (draft.captionColor || '#0f172a') === c.value
                              ? 'border-amber-400 bg-slate-700 text-white'
                              : 'border-slate-700 bg-slate-800 text-slate-300 hover:border-slate-500'
                          }`}
                        >
                          <span className="w-2.5 h-2.5 rounded-full inline-block" style={{ backgroundColor: c.value }} />
                          {c.label}
                        </button>
                      ))}
                      <input
                        type="color"
                        value={draft.captionColor || '#0f172a'}
                        onChange={(e) => setDraft(prev => ({ ...prev, captionColor: e.target.value }))}
                        className="w-7 h-7 rounded cursor-pointer bg-transparent border-0"
                        title="Özel renk seç"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="px-6 py-4 bg-slate-800 border-t border-slate-700 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 rounded-lg text-sm font-medium bg-slate-700 hover:bg-slate-600 text-slate-200 transition"
              >
                İptal
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-lg text-sm font-semibold bg-amber-600 hover:bg-amber-500 text-white flex items-center gap-1.5 transition shadow-lg"
              >
                <Check size={16} /> Kaydet
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
