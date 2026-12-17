/* Copyright (c) 2026 Mehmet Emin Sezgin (szgn_emin) <m.e.sezgin04@gmail.com>. Lisans: PolyForm Noncommercial 1.0.0 — Kaynak kod açıktır; yazılı izin olmadan satılamaz, ticari amaçla kullanılamaz veya ücretli bir sisteme dahil edilemez. */
import { jsPDF } from 'jspdf';

const fontCache: Record<string, string> = {};

async function fetchFontBase64(url: string): Promise<string | null> {
  if (fontCache[url]) return fontCache[url];
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const buffer = await res.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    const b64 = btoa(binary);
    fontCache[url] = b64;
    return b64;
  } catch {
    return null;
  }
}

export async function registerPdfFonts(pdf: jsPDF): Promise<{ sans: boolean; serif: boolean }> {
  const fonts = [
    { url: '/fonts/Sans-Regular.ttf', vfs: 'Sans-Regular.ttf', family: 'CustomSans', style: 'normal' },
    { url: '/fonts/Sans-Bold.ttf', vfs: 'Sans-Bold.ttf', family: 'CustomSans', style: 'bold' },
    { url: '/fonts/Sans-Italic.ttf', vfs: 'Sans-Italic.ttf', family: 'CustomSans', style: 'italic' },
    { url: '/fonts/Sans-BoldItalic.ttf', vfs: 'Sans-BoldItalic.ttf', family: 'CustomSans', style: 'bolditalic' },
    { url: '/fonts/Serif-Regular.ttf', vfs: 'Serif-Regular.ttf', family: 'CustomSerif', style: 'normal' },
    { url: '/fonts/Serif-Bold.ttf', vfs: 'Serif-Bold.ttf', family: 'CustomSerif', style: 'bold' },
    { url: '/fonts/Serif-Italic.ttf', vfs: 'Serif-Italic.ttf', family: 'CustomSerif', style: 'italic' },
    { url: '/fonts/Serif-BoldItalic.ttf', vfs: 'Serif-BoldItalic.ttf', family: 'CustomSerif', style: 'bolditalic' }
  ];

  let sans = false;
  let serif = false;
  for (const f of fonts) {
    const b64 = await fetchFontBase64(f.url);
    if (b64) {
      pdf.addFileToVFS(f.vfs, b64);
      pdf.addFont(f.vfs, f.family, f.style);
      if (f.family === 'CustomSans') sans = true;
      if (f.family === 'CustomSerif') serif = true;
    }
  }
  if (sans) {
    pdf.setFont('CustomSans', 'normal');
  }
  return { sans, serif };
}

export function hexToRgb(hex: string): [number, number, number] {
  const clean = (hex || '#000000').replace('#', '').trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16) || 0;
    const g = parseInt(clean[1] + clean[1], 16) || 0;
    const b = parseInt(clean[2] + clean[2], 16) || 0;
    return [r, g, b];
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16) || 0;
    const g = parseInt(clean.slice(2, 4), 16) || 0;
    const b = parseInt(clean.slice(4, 6), 16) || 0;
    return [r, g, b];
  }
  return [0, 0, 0];
}

export interface CleanedSignature {
  dataUrl: string;
  width: number;
  height: number;
}

/**
 * İmza görselindeki beyaz/açık gri arka plan kalıntılarını temizleyip
 * şeffaf, keskin hatlı PNG data URL'sine çevirir ve doğal boyutlarını döndürür.
 */
export async function cleanSignatureToTransparentPng(src: string): Promise<CleanedSignature> {
  if (!src) return { dataUrl: src, width: 0, height: 0 };
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (!w || !h) return resolve({ dataUrl: src, width: 0, height: 0 });

        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve({ dataUrl: src, width: w, height: h });

        ctx.drawImage(img, 0, 0, w, h);
        const imgData = ctx.getImageData(0, 0, w, h);
        const data = imgData.data;

        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const a = data[i + 3];
          if (a === 0) continue;

          // Parlaklık (luminance) ve renk doygunluğu hesapla
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          const maxDiff = Math.max(Math.abs(r - g), Math.abs(g - b), Math.abs(r - b));

          // Beyaz / çok açık gri arka plan ve kenar halelerini temizle
          if (lum > 225 && maxDiff < 25) {
            data[i + 3] = 0;
          } else if (lum > 185 && maxDiff < 25) {
            const factor = (225 - lum) / 40;
            data[i + 3] = Math.round(a * Math.max(0, Math.min(1, factor)));
          } else if (a < 25) {
            // Çok silik gürültü piksellerini tamamen temizle
            data[i + 3] = 0;
          }
        }

        ctx.putImageData(imgData, 0, 0);
        resolve({ dataUrl: canvas.toDataURL('image/png'), width: w, height: h });
      } catch {
        resolve({ dataUrl: src, width: 0, height: 0 });
      }
    };
    img.onerror = () => resolve({ dataUrl: src, width: 0, height: 0 });
    img.src = src;
  });
}

/**
 * CSS object-contain mantığıyla hedef kutu içinde orantılı yerleştirme hesaplar.
 */
export function computeContainRect(
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number,
  imgW: number,
  imgH: number
): { x: number; y: number; w: number; h: number } {
  if (!imgW || !imgH || !boxW || !boxH) {
    return { x: boxX, y: boxY, w: boxW, h: boxH };
  }
  const boxRatio = boxW / boxH;
  const imgRatio = imgW / imgH;
  let drawW = boxW;
  let drawH = boxH;
  if (imgRatio > boxRatio) {
    drawH = boxW / imgRatio;
  } else {
    drawW = boxH * imgRatio;
  }
  return {
    x: boxX + (boxW - drawW) / 2,
    y: boxY + (boxH - drawH) / 2,
    w: drawW,
    h: drawH
  };
}
