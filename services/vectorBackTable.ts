/* Copyright (c) 2026 Mehmet Emin Sezgin (szgn_emin) <m.e.sezgin04@gmail.com>. Lisans: PolyForm Noncommercial 1.0.0 — Kaynak kod açıktır; yazılı izin olmadan satılamaz, ticari amaçla kullanılamaz veya ücretli bir sisteme dahil edilemez. */
import { jsPDF } from 'jspdf';

export type CurriculumHazardVariant = 'AZ' | 'TEHLIKELI' | 'COK';

interface TopicPair {
  left: string;
  leftDur: string;
  right: string;
  rightDur: string;
}

interface CurriculumSpec {
  genelHours: string;
  genelRows: TopicPair[];
  saglikHours: string;
  saglikRows: TopicPair[];
  bagimlilikDur: string;
  teknikHours: string;
  teknikRows: TopicPair[];
  iseOzguHours: string;
  iseOzguDur: string;
}

const SPECS: Record<CurriculumHazardVariant, CurriculumSpec> = {
  AZ: {
    genelHours: '1 D.S',
    genelRows: [
      { left: 'Çalışma mevzuatı ile ilgili bilgiler', leftDur: '15 DK', right: 'Çalışanların yasal hak ve sorumlulukları', rightDur: '10 DK' },
      { left: 'İşyeri temizliği ve düzeni', leftDur: '10 DK', right: 'İş kazası ve meslek hastalığından doğan hukuki sonuçlar', rightDur: '10 DK' },
    ],
    saglikHours: '1 D.S',
    saglikRows: [
      { left: 'Meslek hastalıklarının sebepleri', leftDur: '20 DK', right: 'Hastalıktan korunma prensipleri ve korunma tekniklerinin uygulanması', rightDur: '15 DK' },
      { left: 'Biyolojik ve psikososyal risk etmenleri', leftDur: '15 DK', right: 'İlk yardım', rightDur: '20 DK' },
    ],
    bagimlilikDur: '20 DK',
    teknikHours: '4 D.S',
    teknikRows: [
      { left: 'Kimyasal, fiziksel ve ergonomik risk etmenleri', leftDur: '5 DK', right: 'Elle kaldırma ve taşıma', rightDur: '5 DK' },
      { left: 'Parlama ve patlama', leftDur: '0 DK', right: 'Yangın ve yangından korunma', rightDur: '10 DK' },
      { left: 'İş ekipmanlarının güvenli kullanımı', leftDur: '0 DK', right: 'Ekranlı araçlarla çalışma', rightDur: '10 DK' },
      { left: 'Elektrik, tehlikeleri, riskleri ve önlemleri', leftDur: '10 DK', right: 'İş kazalarının sebepleri ve korunma prensipleri ile tekniklerinin uygulanması', rightDur: '10 DK' },
      { left: 'Sağlık ve güvenlik işaretleri', leftDur: '10 DK', right: 'Kişisel koruyucu donanım kullanımı', rightDur: '10 DK' },
      { left: 'İş sağlığı ve güvenliği genel kuralları ve güvenlik kültürü', leftDur: '10 DK', right: 'Acil durumlar, tahliye ve kurtarma', rightDur: '10 DK' },
    ],
    iseOzguHours: '2 D.S',
    iseOzguDur: '90 DK',
  },
  TEHLIKELI: {
    genelHours: '1 D.S',
    genelRows: [
      { left: 'Çalışma mevzuatı ile ilgili bilgiler', leftDur: '15 DK', right: 'Çalışanların yasal hak ve sorumlulukları', rightDur: '10 DK' },
      { left: 'İşyeri temizliği ve düzeni', leftDur: '10 DK', right: 'İş kazası ve meslek hastalığından doğan hukuki sonuçlar', rightDur: '10 DK' },
    ],
    saglikHours: '3 D.S',
    saglikRows: [
      { left: 'Meslek hastalıklarının sebepleri', leftDur: '30 DK', right: 'Hastalıktan korunma prensipleri ve korunma tekniklerinin uygulanması', rightDur: '30 DK' },
      { left: 'Biyolojik ve psikososyal risk etmenleri', leftDur: '15 DK', right: 'İlk yardım', rightDur: '30 DK' },
    ],
    bagimlilikDur: '30 DK',
    teknikHours: '5 D.S',
    teknikRows: [
      { left: 'Kimyasal, fiziksel ve ergonomik risk etmenleri', leftDur: '15 DK', right: 'Elle kaldırma ve taşıma', rightDur: '15 DK' },
      { left: 'Parlama ve patlama', leftDur: '10 DK', right: 'Yangın ve yangından korunma', rightDur: '10 DK' },
      { left: 'İş ekipmanlarının güvenli kullanımı', leftDur: '15 DK', right: 'Ekranlı araçlarla çalışma', rightDur: '10 DK' },
      { left: 'Elektrik, tehlikeleri, riskleri ve önlemleri', leftDur: '15 DK', right: 'İş kazalarının sebepleri ve korunma prensipleri ile tekniklerinin uygulanması', rightDur: '15 DK' },
      { left: 'Sağlık ve güvenlik işaretleri', leftDur: '15 DK', right: 'Kişisel koruyucu donanım kullanımı', rightDur: '15 DK' },
      { left: 'İş sağlığı ve güvenliği genel kuralları ve güvenlik kültürü', leftDur: '10 DK', right: 'Acil durumlar, tahliye ve kurtarma', rightDur: '15 DK' },
    ],
    iseOzguHours: '3 D.S',
    iseOzguDur: '135 DK',
  },
  COK: {
    genelHours: '2 D.S',
    genelRows: [
      { left: 'Çalışma mevzuatı ile ilgili bilgiler', leftDur: '30 DK', right: 'Çalışanların yasal hak ve sorumlulukları', rightDur: '20 DK' },
      { left: 'İşyeri temizliği ve düzeni', leftDur: '20 DK', right: 'İş kazası ve meslek hastalığından doğan hukuki sonuçlar', rightDur: '20 DK' },
    ],
    saglikHours: '3 D.S',
    saglikRows: [
      { left: 'Meslek hastalıklarının sebepleri', leftDur: '30 DK', right: 'Hastalıktan korunma prensipleri ve korunma tekniklerinin uygulanması', rightDur: '30 DK' },
      { left: 'Biyolojik ve psikososyal risk etmenleri', leftDur: '15 DK', right: 'İlk yardım', rightDur: '30 DK' },
    ],
    bagimlilikDur: '30 DK',
    teknikHours: '6 D.S',
    teknikRows: [
      { left: 'Kimyasal, fiziksel ve ergonomik risk etmenleri', leftDur: '20 DK', right: 'Elle kaldırma ve taşıma', rightDur: '20 DK' },
      { left: 'Parlama ve patlama', leftDur: '20 DK', right: 'Yangın ve yangından korunma', rightDur: '20 DK' },
      { left: 'İş ekipmanlarının güvenli kullanımı', leftDur: '35 DK', right: 'Ekranlı araçlarla çalışma', rightDur: '20 DK' },
      { left: 'Elektrik, tehlikeleri, riskleri ve önlemleri', leftDur: '25 DK', right: 'İş kazalarının sebepleri ve korunma prensipleri ile tekniklerinin uygulanması', rightDur: '20 DK' },
      { left: 'Sağlık ve güvenlik işaretleri', leftDur: '25 DK', right: 'Kişisel koruyucu donanım kullanımı', rightDur: '20 DK' },
      { left: 'İş sağlığı ve güvenliği genel kuralları ve güvenlik kültürü', leftDur: '15 DK', right: 'Acil durumlar, tahliye ve kurtarma', rightDur: '25 DK' },
    ],
    iseOzguHours: '5 D.S',
    iseOzguDur: '225 DK',
  },
};

const normTr = (s: string) =>
  String(s || '')
    .replace(/İ/g, 'i').replace(/I/g, 'i').replace(/ı/g, 'i')
    .replace(/Ş/g, 's').replace(/ş/g, 's')
    .replace(/Ğ/g, 'g').replace(/ğ/g, 'g')
    .replace(/Ü/g, 'u').replace(/ü/g, 'u')
    .replace(/Ö/g, 'o').replace(/ö/g, 'o')
    .replace(/Ç/g, 'c').replace(/ç/g, 'c')
    .toLowerCase().replace(/\u0307/g, '').replace(/\s+/g, ' ').trim();

export function detectCurriculumVariant(projectName: string, backVariantName?: string): CurriculumHazardVariant | null {
  const nProj = normTr(projectName);
  if (!nProj.includes('egitim katilim')) return null;

  const nVar = normTr(backVariantName || '') || nProj;
  if (nVar.includes('cok')) return 'COK';
  if (nVar.includes('az')) return 'AZ';
  if (nVar.includes('tehlikeli')) return 'TEHLIKELI';
  return 'TEHLIKELI';
}

export function drawCurriculumBackTable(
  pdf: jsPDF,
  variant: CurriculumHazardVariant,
  pageWidth: number,
  pageHeight: number,
  loadedFonts: { sans: boolean; serif: boolean }
): void {
  const spec = SPECS[variant];
  const sx = pageWidth / 2000;
  const sy = pageHeight / 1414;
  const scale = Math.min(sx, sy);
  const pxToPt = pdf.internal.scaleFactor || (96 / 72);

  // 1. Arka plandaki bulanık raster tabloyu temiz beyazla kapat (altın çerçeve, logo ve alt adrese dokunmaz)
  pdf.setFillColor(255, 255, 255);
  pdf.rect(130 * sx, 356 * sy, 1740 * sx, 848 * sy, 'F');

  const x0 = 142 * sx;
  const c1W = 712 * sx;
  const c2W = 146 * sx;
  const c3W = 712 * sx;
  const c4W = 146 * sx;
  const totalW = c1W + c2W + c3W + c4W;
  const cLeftMergedW = c1W + c2W + c3W;

  const col1X = x0;
  const col2X = x0 + c1W;
  const col3X = col2X + c2W;
  const col4X = col3X + c3W;

  const fontName = loadedFonts.sans ? 'CustomSans' : 'helvetica';

  const drawBox = (x: number, y: number, w: number, h: number, fillRgb?: [number, number, number]) => {
    if (fillRgb) {
      pdf.setFillColor(fillRgb[0], fillRgb[1], fillRgb[2]);
      pdf.rect(x, y, w, h, 'FD');
    } else {
      pdf.rect(x, y, w, h, 'S');
    }
  };

  const drawSectionHeader = (y: number, title: string, hoursLabel: string, h: number) => {
    pdf.setDrawColor(30, 41, 59);
    pdf.setLineWidth(1.5 * scale);
    drawBox(col1X, y, cLeftMergedW, h, [248, 250, 252]);
    drawBox(col4X, y, c4W, h, [248, 250, 252]);

    pdf.setFont(fontName, 'bold');
    pdf.setFontSize(22 * scale * pxToPt);
    pdf.setTextColor(211, 47, 47);
    pdf.text(title, col1X + cLeftMergedW / 2, y + h / 2, { align: 'center', baseline: 'middle' });
    pdf.text(hoursLabel, col4X + c4W / 2, y + h / 2, { align: 'center', baseline: 'middle' });
  };

  const drawTopicRows = (startY: number, rows: TopicPair[], rowH: number): number => {
    let curY = startY;
    pdf.setDrawColor(30, 41, 59);
    pdf.setLineWidth(1.2 * scale);

    for (const r of rows) {
      drawBox(col1X, curY, c1W, rowH);
      drawBox(col2X, curY, c2W, rowH);
      drawBox(col3X, curY, c3W, rowH);
      drawBox(col4X, curY, c4W, rowH);

      pdf.setTextColor(15, 23, 42);
      pdf.setFont(fontName, 'normal');
      const leftLines = pdf.splitTextToSize(r.left, c1W - 22 * sx);
      pdf.setFontSize((leftLines.length > 1 ? 15.5 : 17.5) * scale * pxToPt);
      pdf.text(leftLines, col1X + 12 * sx, curY + rowH / 2, {
        align: 'left',
        baseline: leftLines.length > 1 ? 'middle' : 'middle',
        lineHeightFactor: 1.12,
      });

      const rightLines = pdf.splitTextToSize(r.right, c3W - 22 * sx);
      pdf.setFontSize((rightLines.length > 1 ? 15.5 : 17.5) * scale * pxToPt);
      pdf.text(rightLines, col3X + 12 * sx, curY + rowH / 2, {
        align: 'left',
        baseline: 'middle',
        lineHeightFactor: 1.12,
      });

      pdf.setFont(fontName, 'bold');
      pdf.setFontSize(17.5 * scale * pxToPt);
      pdf.text(r.leftDur, col2X + c2W / 2, curY + rowH / 2, { align: 'center', baseline: 'middle' });
      pdf.text(r.rightDur, col4X + c4W / 2, curY + rowH / 2, { align: 'center', baseline: 'middle' });

      curY += rowH;
    }
    return curY;
  };

  const secH = 42 * sy;
  const rowH = 40 * sy;
  let curY = 370 * sy;

  // 1. GENEL KONULAR
  drawSectionHeader(curY, '1. GENEL KONULAR', spec.genelHours, secH);
  curY += secH;
  curY = drawTopicRows(curY, spec.genelRows, rowH);

  // 2. SAĞLIK KONULARI
  drawSectionHeader(curY, '2. SAĞLIK KONULARI', spec.saglikHours, secH);
  curY += secH;
  curY = drawTopicRows(curY, spec.saglikRows, rowH);

  // Merged row: Bağımlılık yapıcı maddelerin zararları
  pdf.setDrawColor(30, 41, 59);
  pdf.setLineWidth(1.2 * scale);
  drawBox(col1X, curY, cLeftMergedW, rowH);
  drawBox(col4X, curY, c4W, rowH);
  pdf.setTextColor(15, 23, 42);
  pdf.setFont(fontName, 'normal');
  pdf.setFontSize(17.5 * scale * pxToPt);
  pdf.text('Bağımlılık yapıcı maddelerin zararları ve teknoloji bağımlılığı', col1X + 12 * sx, curY + rowH / 2, {
    align: 'left',
    baseline: 'middle',
  });
  pdf.setFont(fontName, 'bold');
  pdf.text(spec.bagimlilikDur, col4X + c4W / 2, curY + rowH / 2, { align: 'center', baseline: 'middle' });
  curY += rowH;

  // 3. TEKNİK KONULAR
  drawSectionHeader(curY, '3. TEKNİK KONULAR', spec.teknikHours, secH);
  curY += secH;
  curY = drawTopicRows(curY, spec.teknikRows, rowH);

  // 4. İŞE ÖZGÜ KONULAR
  drawSectionHeader(curY, '4. İŞE ÖZGÜ KONULAR', spec.iseOzguHours, secH);
  curY += secH;

  const p4H = 208 * sy;
  pdf.setDrawColor(30, 41, 59);
  pdf.setLineWidth(1.2 * scale);
  drawBox(col1X, curY, cLeftMergedW, p4H);
  drawBox(col4X, curY, c4W, p4H);

  const p4Text =
    'İşyerinin acil durum planı, risk değerlendirmesi dokümanı, bulunması halinde patlamadan korunma dokümanı ve iş sağlığı ve güvenliği mevzuatı kapsamında hazırlanan diğer dokümanlarda belirlenmiş olan hususlar ile işyerine ve işe özgü hususları içeren yüksekte çalışma, kapalı ortamda çalışma, yangın, radyasyon riskinin bulunduğu ortamlarda çalışma, kaynakla çalışma, özel risk taşıyan ekipman ile çalışma, kanserojen veya mutajen maddelerle, kimyasal veya biyolojik etkenlerle çalışma ve benzeri konular.';

  pdf.setTextColor(15, 23, 42);
  pdf.setFont(fontName, 'normal');
  pdf.setFontSize(18 * scale * pxToPt);
  const p4Lines = pdf.splitTextToSize(p4Text, cLeftMergedW - 36 * sx);
  const lineStep = 18 * 1.38 * sy;
  const blockH = p4Lines.length * lineStep;
  const startTextY = curY + Math.max(20 * sy, (p4H - blockH) / 2);
  pdf.text(p4Lines, col1X + 18 * sx, startTextY, {
    align: 'left',
    baseline: 'top',
    lineHeightFactor: 1.38,
  });

  pdf.setFont(fontName, 'bold');
  pdf.setFontSize(22 * scale * pxToPt);
  pdf.text(spec.iseOzguDur, col4X + c4W / 2, curY + p4H / 2, { align: 'center', baseline: 'middle' });

  // Outer crisp border frame around entire table
  pdf.setDrawColor(15, 23, 42);
  pdf.setLineWidth(2 * scale);
  pdf.rect(x0, 370 * sy, totalW, curY + p4H - 370 * sy, 'S');
}
