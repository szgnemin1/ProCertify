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

export async function registerPdfFonts(pdf: jsPDF): Promise<boolean> {
  const fonts = [
    { url: '/fonts/Sans-Regular.ttf', vfs: 'Sans-Regular.ttf', style: 'normal' },
    { url: '/fonts/Sans-Bold.ttf', vfs: 'Sans-Bold.ttf', style: 'bold' },
    { url: '/fonts/Sans-Italic.ttf', vfs: 'Sans-Italic.ttf', style: 'italic' },
    { url: '/fonts/Sans-BoldItalic.ttf', vfs: 'Sans-BoldItalic.ttf', style: 'bolditalic' }
  ];

  let loadedAny = false;
  for (const f of fonts) {
    const b64 = await fetchFontBase64(f.url);
    if (b64) {
      pdf.addFileToVFS(f.vfs, b64);
      pdf.addFont(f.vfs, 'CustomSans', f.style);
      loadedAny = true;
    }
  }
  if (loadedAny) {
    pdf.setFont('CustomSans', 'normal');
  }
  return loadedAny;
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

/**
 * İmza görselindeki beyaz/açık gri arka planı temizleyip
 * şeffaf, keskin hatlı PNG data URL'sine çevirir.
 */
export async function cleanSignatureToTransparentPng(src: string): Promise<string> {
  if (!src) return src;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (!w || !h) return resolve(src);

        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(src);

        ctx.drawImage(img, 0, 0, w, h);
        const imgData = ctx.getImageData(0, 0, w, h);
        const data = imgData.data;

        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const a = data[i + 3];
          if (a === 0) continue;

          // Parlaklık (luminance) hesapla
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          const maxDiff = Math.max(Math.abs(r - g), Math.abs(g - b), Math.abs(r - b));

          // Beyaz / çok açık gri arka plan piksellerini şeffaflaştır
          if (lum > 230 && maxDiff < 25) {
            data[i + 3] = 0;
          } else if (lum > 190 && maxDiff < 25) {
            // Kenar yumuşatma (anti-aliasing) için kademeli şeffaflık
            const factor = (230 - lum) / 40;
            data[i + 3] = Math.round(a * Math.max(0, Math.min(1, factor)));
          }
        }

        ctx.putImageData(imgData, 0, 0);
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(src);
      }
    };
    img.onerror = () => resolve(src);
    img.src = src;
  });
}
