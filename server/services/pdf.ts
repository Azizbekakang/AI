import fs from 'node:fs';
import { PDFDocument as PdfLibDocument } from 'pdf-lib';
import PDFDocument from 'pdfkit';
import type { Book, Certificate, Course, Lesson } from '../types.ts';

const FONT_PATHS = {
  regular: '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
  bold: '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
  mono: '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf',
  serifBold: '/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf',
};

const BRAND_PRIMARY = '#4338ca'; // indigo-700
const BRAND_DARK = '#0f172a'; // slate-900
const BRAND_MUTED = '#64748b'; // slate-500
const BRAND_ACCENT = '#0891b2'; // cyan-600
const BRAND_GOLD = '#b45309'; // amber-700
const BRAND_BORDER = '#e2e8f0'; // slate-200
const BRAND_BG = '#f8fafc'; // slate-50

interface FontSet {
  regular: string;
  bold: string;
  mono: string;
  serifBold: string;
  unicode: boolean;
}

function registerFonts(doc: PDFKit.PDFDocument): FontSet {
  const hasRegular = fs.existsSync(FONT_PATHS.regular);
  const hasBold = fs.existsSync(FONT_PATHS.bold);
  const hasMono = fs.existsSync(FONT_PATHS.mono);
  const hasSerifBold = fs.existsSync(FONT_PATHS.serifBold);

  if (hasRegular) doc.registerFont('EduRegular', FONT_PATHS.regular);
  if (hasBold) doc.registerFont('EduBold', FONT_PATHS.bold);
  if (hasMono) doc.registerFont('EduMono', FONT_PATHS.mono);
  if (hasSerifBold) doc.registerFont('EduSerifBold', FONT_PATHS.serifBold);

  return {
    regular: hasRegular ? 'EduRegular' : 'Helvetica',
    bold: hasBold ? 'EduBold' : 'Helvetica-Bold',
    mono: hasMono ? 'EduMono' : 'Courier',
    serifBold: hasSerifBold ? 'EduSerifBold' : hasBold ? 'EduBold' : 'Times-Bold',
    unicode: hasRegular,
  };
}

function cleanText(raw: string, unicode: boolean): string {
  const normalized = (raw || '').replace(/\r\n/g, '\n').replace(/\t/g, '  ');
  if (unicode) return normalized;
  return normalized
    .replace(/[‘’ʻʼ`]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/…/g, '...');
}

function stripInlineMarkdown(text: string): string {
  return text
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/__(.*?)__/g, '$1')
    .replace(/\*(.*?)\*/g, '$1')
    .replace(/_(.*?)_/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
}

function renderInlineRichText(
  doc: PDFKit.PDFDocument,
  text: string,
  fonts: FontSet,
  options: { width: number; fontSize: number; color: string; indent?: number; lineGap?: number }
): void {
  const cleaned = cleanText(text, fonts.unicode);
  const segments = cleaned.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).filter(Boolean);
  if (segments.length === 0) return;

  doc.fontSize(options.fontSize);
  const startX = doc.page.margins.left + (options.indent || 0);
  const width = options.width - (options.indent || 0);

  segments.forEach((seg, idx) => {
    const isLast = idx === segments.length - 1;
    if (seg.startsWith('**') && seg.endsWith('**') && seg.length > 4) {
      doc
        .font(fonts.bold)
        .fillColor(BRAND_DARK)
        .text(seg.slice(2, -2), idx === 0 ? startX : undefined, undefined, {
          width: idx === 0 ? width : undefined,
          lineGap: options.lineGap ?? 3,
          continued: !isLast,
        });
    } else if (seg.startsWith('`') && seg.endsWith('`') && seg.length > 2) {
      doc
        .font(fonts.mono)
        .fillColor(BRAND_PRIMARY)
        .text(seg.slice(1, -1), idx === 0 ? startX : undefined, undefined, {
          width: idx === 0 ? width : undefined,
          lineGap: options.lineGap ?? 3,
          continued: !isLast,
        });
    } else {
      const plain = seg.replace(/\*([^*]+)\*/g, '$1').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
      doc
        .font(fonts.regular)
        .fillColor(options.color)
        .text(plain, idx === 0 ? startX : undefined, undefined, {
          width: idx === 0 ? width : undefined,
          lineGap: options.lineGap ?? 3,
          continued: !isLast,
        });
    }
  });
}

function ensureSpace(doc: PDFKit.PDFDocument, neededHeight: number): void {
  const maxY = doc.page.height - doc.page.margins.bottom - 18;
  if (doc.y + neededHeight > maxY) {
    doc.addPage();
  }
}

function renderMarkdownBlocks(doc: PDFKit.PDFDocument, markdown: string, fonts: FontSet): void {
  const contentWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const left = doc.page.margins.left;
  const lines = cleanText(markdown, fonts.unicode).split('\n');

  let i = 0;
  while (i < lines.length) {
    const rawLine = lines[i];
    const line = rawLine.trim();

    if (!line) {
      doc.moveDown(0.35);
      i += 1;
      continue;
    }

    // Fenced code block
    if (line.startsWith('```')) {
      const langLabel = line.slice(3).trim();
      i += 1;
      const codeLines: string[] = [];
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1; // skip closing fence

      const codeText = codeLines.join('\n') || ' ';
      doc.font(fonts.mono).fontSize(8.5);
      const textHeight = doc.heightOfString(codeText, { width: contentWidth - 24, lineGap: 2 });
      const boxHeight = textHeight + (langLabel ? 26 : 18);
      ensureSpace(doc, Math.min(boxHeight, 140));

      // Split tall code blocks cleanly if taller than remaining page
      const available = doc.page.height - doc.page.margins.bottom - doc.y - 20;
      if (boxHeight <= available) {
        const y0 = doc.y;
        doc.save();
        doc.roundedRect(left, y0, contentWidth, boxHeight, 6).fill('#0f172a');
        doc.restore();
        if (langLabel) {
          doc.font(fonts.bold).fontSize(7.5).fillColor('#94a3b8').text(langLabel.toUpperCase(), left + 12, y0 + 7, { width: contentWidth - 24 });
          doc.font(fonts.mono).fontSize(8.5).fillColor('#e2e8f0').text(codeText, left + 12, y0 + 19, { width: contentWidth - 24, lineGap: 2 });
        } else {
          doc.font(fonts.mono).fontSize(8.5).fillColor('#e2e8f0').text(codeText, left + 12, y0 + 9, { width: contentWidth - 24, lineGap: 2 });
        }
        doc.y = y0 + boxHeight + 10;
      } else {
        for (const cl of codeLines) {
          ensureSpace(doc, 16);
          const ry = doc.y;
          doc.save();
          doc.rect(left, ry, contentWidth, 13).fill('#0f172a');
          doc.restore();
          doc.font(fonts.mono).fontSize(8.2).fillColor('#e2e8f0').text(cl || ' ', left + 10, ry + 2, { width: contentWidth - 20 });
          doc.y = ry + 13;
        }
        doc.moveDown(0.5);
      }
      continue;
    }

    // Horizontal rule
    if (/^[-*_]{3,}$/.test(line)) {
      ensureSpace(doc, 16);
      doc.moveDown(0.3);
      doc
        .strokeColor(BRAND_BORDER)
        .lineWidth(0.8)
        .moveTo(left, doc.y)
        .lineTo(left + contentWidth, doc.y)
        .stroke();
      doc.moveDown(0.6);
      i += 1;
      continue;
    }

    // Markdown pipe table
    if (line.startsWith('|') && line.endsWith('|') && i + 1 < lines.length && /^\|[\s:|-]+\|$/.test(lines[i + 1].trim())) {
      const parseCells = (row: string) =>
        row
          .trim()
          .slice(1, -1)
          .split('|')
          .map((c) => stripInlineMarkdown(c.trim()));

      const header = parseCells(line);
      i += 2; // skip header + separator
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|') && lines[i].trim().endsWith('|')) {
        rows.push(parseCells(lines[i]));
        i += 1;
      }

      const colCount = Math.max(1, header.length);
      const colWidth = contentWidth / colCount;
      ensureSpace(doc, 46);

      // Header row
      const hy = doc.y;
      doc.font(fonts.bold).fontSize(8.5);
      const hHeight = Math.max(
        22,
        ...header.map((c) => doc.heightOfString(c, { width: colWidth - 10 }) + 10)
      );
      doc.save();
      doc.rect(left, hy, contentWidth, hHeight).fill('#eef2ff');
      doc.strokeColor(BRAND_BORDER).lineWidth(0.6).rect(left, hy, contentWidth, hHeight).stroke();
      doc.restore();
      header.forEach((cell, idx) => {
        doc.font(fonts.bold).fontSize(8.5).fillColor(BRAND_PRIMARY).text(cell, left + idx * colWidth + 5, hy + 6, { width: colWidth - 10 });
      });
      doc.y = hy + hHeight;

      rows.forEach((row, rIdx) => {
        doc.font(fonts.regular).fontSize(8.3);
        const rHeight = Math.max(
          20,
          ...row.map((c) => doc.heightOfString(c, { width: colWidth - 10 }) + 9)
        );
        ensureSpace(doc, rHeight + 4);
        const ry = doc.y;
        doc.save();
        if (rIdx % 2 === 1) doc.rect(left, ry, contentWidth, rHeight).fill(BRAND_BG);
        doc.strokeColor(BRAND_BORDER).lineWidth(0.5).rect(left, ry, contentWidth, rHeight).stroke();
        doc.restore();
        row.slice(0, colCount).forEach((cell, idx) => {
          doc.font(fonts.regular).fontSize(8.3).fillColor('#1e293b').text(cell, left + idx * colWidth + 5, ry + 5, { width: colWidth - 10 });
        });
        doc.y = ry + rHeight;
      });
      doc.moveDown(0.7);
      continue;
    }

    // Headings
    const headingMatch = line.match(/^(#{1,4})\s+(.*)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = stripInlineMarkdown(headingMatch[2]);
      const sizes = [17, 14, 11.8, 10.6];
      const size = sizes[level - 1] || 11;
      ensureSpace(doc, size * 2.5);
      doc.moveDown(level === 1 ? 0.6 : 0.45);
      doc
        .font(fonts.bold)
        .fontSize(size)
        .fillColor(level === 1 ? BRAND_PRIMARY : BRAND_DARK)
        .text(text, left, doc.y, { width: contentWidth, lineGap: 2 });
      if (level <= 2) {
        doc.moveDown(0.15);
        doc
          .strokeColor(level === 1 ? BRAND_PRIMARY : BRAND_BORDER)
          .lineWidth(level === 1 ? 1.2 : 0.7)
          .moveTo(left, doc.y)
          .lineTo(left + (level === 1 ? contentWidth * 0.35 : contentWidth), doc.y)
          .stroke();
      }
      doc.moveDown(0.35);
      i += 1;
      continue;
    }

    // Blockquote
    if (line.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      const quoteText = stripInlineMarkdown(quoteLines.join(' '));
      doc.font(fonts.regular).fontSize(9.5);
      const qHeight = doc.heightOfString(quoteText, { width: contentWidth - 22, lineGap: 3 }) + 14;
      ensureSpace(doc, qHeight);
      const qy = doc.y;
      doc.save();
      doc.roundedRect(left, qy, contentWidth, qHeight, 4).fill('#f1f5f9');
      doc.rect(left, qy, 3.5, qHeight).fill(BRAND_PRIMARY);
      doc.restore();
      doc.font(fonts.regular).fontSize(9.5).fillColor('#334155').text(quoteText, left + 14, qy + 7, { width: contentWidth - 22, lineGap: 3 });
      doc.y = qy + qHeight + 7;
      continue;
    }

    // Bullet item
    const bulletMatch = line.match(/^[-*•]\s+(.*)$/);
    if (bulletMatch) {
      ensureSpace(doc, 18);
      const by = doc.y;
      doc.font(fonts.bold).fontSize(10).fillColor(BRAND_PRIMARY).text('•', left + 6, by);
      doc.y = by;
      renderInlineRichText(doc, bulletMatch[1], fonts, {
        width: contentWidth,
        fontSize: 9.8,
        color: '#1e293b',
        indent: 18,
        lineGap: 2.5,
      });
      doc.moveDown(0.18);
      i += 1;
      continue;
    }

    // Numbered item
    const numMatch = line.match(/^(\d+)[.)]\s+(.*)$/);
    if (numMatch) {
      ensureSpace(doc, 18);
      const ny = doc.y;
      doc.font(fonts.bold).fontSize(9.5).fillColor(BRAND_PRIMARY).text(`${numMatch[1]}.`, left + 2, ny, { width: 20 });
      doc.y = ny;
      renderInlineRichText(doc, numMatch[2], fonts, {
        width: contentWidth,
        fontSize: 9.8,
        color: '#1e293b',
        indent: 22,
        lineGap: 2.5,
      });
      doc.moveDown(0.18);
      i += 1;
      continue;
    }

    // Paragraph
    ensureSpace(doc, 22);
    renderInlineRichText(doc, line, fonts, {
      width: contentWidth,
      fontSize: 9.8,
      color: '#1e293b',
      lineGap: 3,
    });
    doc.moveDown(0.32);
    i += 1;
  }
}

function drawHeadersAndFooters(
  doc: PDFKit.PDFDocument,
  fonts: FontSet,
  headerLabel: string,
  skipFirstPage = false
): void {
  const range = doc.bufferedPageRange();
  for (let p = 0; p < range.count; p++) {
    if (skipFirstPage && p === 0) continue;
    doc.switchToPage(range.start + p);
    const savedBottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;

    // Top thin bar & header text
    doc.save();
    doc.rect(0, 0, doc.page.width, 4).fill(BRAND_PRIMARY);
    doc.font(fonts.bold).fontSize(7.5).fillColor(BRAND_PRIMARY).text('EduCore-AI', 52, 18, { continued: true });
    doc.font(fonts.regular).fillColor(BRAND_MUTED).text(`   |   ${cleanText(headerLabel, fonts.unicode).slice(0, 80)}`);
    doc.strokeColor(BRAND_BORDER).lineWidth(0.5).moveTo(52, 32).lineTo(doc.page.width - 52, 32).stroke();

    // Footer
    const fy = doc.page.height - 30;
    doc.strokeColor(BRAND_BORDER).lineWidth(0.5).moveTo(52, fy - 7).lineTo(doc.page.width - 52, fy - 7).stroke();
    doc.font(fonts.regular).fontSize(7.5).fillColor(BRAND_MUTED).text('EduCore-AI Raqamli Ta’lim Platformasi', 52, fy, {
      width: doc.page.width - 200,
    });
    doc.font(fonts.bold).fontSize(7.5).fillColor(BRAND_MUTED).text(
      `Sahifa ${p + 1} / ${range.count}`,
      doc.page.width - 140,
      fy,
      { width: 88, align: 'right' }
    );
    doc.restore();
    doc.page.margins.bottom = savedBottom;
  }
}

function bufferFromDoc(doc: PDFKit.PDFDocument): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.end();
  });
}

export function sanitizePdfFilename(name: string, fallback = 'educore-document'): string {
  const safe = (name || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 72);
  return `${safe || fallback}.pdf`;
}

export async function generateLessonPdfBuffer(params: {
  course: Course;
  moduleTitle: string;
  lesson: Lesson;
}): Promise<Buffer> {
  const { course, moduleTitle, lesson } = params;
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: 52, bottom: 52, left: 52, right: 52 },
    bufferPages: true,
    info: {
      Title: lesson.titleUz,
      Author: course.instructorName,
      Subject: course.titleUz,
      Creator: 'EduCore-AI',
    },
  });
  const fonts = registerFonts(doc);
  const contentWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;

  // Lesson Hero Banner
  const bannerY = doc.y;
  doc.save();
  doc.roundedRect(52, bannerY, contentWidth, 98, 10).fill('#eef2ff');
  doc.roundedRect(52, bannerY, 6, 98, 3).fill(BRAND_PRIMARY);
  doc.restore();

  doc.font(fonts.bold).fontSize(8.5).fillColor(BRAND_PRIMARY).text(
    cleanText(`${course.titleUz}  ·  ${moduleTitle}`, fonts.unicode),
    70,
    bannerY + 14,
    { width: contentWidth - 36 }
  );
  doc.font(fonts.bold).fontSize(17.5).fillColor(BRAND_DARK).text(
    cleanText(lesson.titleUz, fonts.unicode),
    70,
    bannerY + 32,
    { width: contentWidth - 36, lineGap: 2 }
  );

  doc.font(fonts.regular).fontSize(8.5).fillColor(BRAND_MUTED).text(
    cleanText(
      `O‘qituvchi: ${course.instructorName}   |   Davomiyligi: ${lesson.durationMinutes} daqiqa   |   Mukofot: +${lesson.xpReward} XP`,
      fonts.unicode
    ),
    70,
    bannerY + 76,
    { width: contentWidth - 36 }
  );

  doc.y = bannerY + 114;

  if (lesson.content && lesson.content.trim()) {
    renderMarkdownBlocks(doc, lesson.content, fonts);
  } else {
    doc.font(fonts.regular).fontSize(10).fillColor(BRAND_MUTED).text(
      cleanText('Ushbu dars uchun qo‘shimcha yozma konspekt tez orada boyitiladi.', fonts.unicode)
    );
  }

  // Video reference footer note if lesson also has video
  if (lesson.videoUrl) {
    ensureSpace(doc, 46);
    doc.moveDown(0.8);
    const vy = doc.y;
    doc.save();
    doc.roundedRect(52, vy, contentWidth, 34, 6).fill(BRAND_BG);
    doc.strokeColor(BRAND_BORDER).lineWidth(0.7).roundedRect(52, vy, contentWidth, 34, 6).stroke();
    doc.restore();
    doc.font(fonts.bold).fontSize(8.5).fillColor(BRAND_ACCENT).text('Video dars havolasi: ', 64, vy + 11, { continued: true });
    doc.font(fonts.regular).fillColor(BRAND_DARK).text(lesson.videoUrl, { width: contentWidth - 24 });
    doc.y = vy + 42;
  }

  drawHeadersAndFooters(doc, fonts, `${course.titleUz} — ${lesson.titleUz}`, false);
  return bufferFromDoc(doc);
}

export async function generateBookPdfBuffer(params: { book: Book }): Promise<Buffer> {
  const { book } = params;
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: 54, bottom: 54, left: 52, right: 52 },
    bufferPages: true,
    info: {
      Title: book.titleUz,
      Author: book.author,
      Subject: book.categorySlug,
      Creator: 'EduCore-AI Digital Library',
    },
  });
  const fonts = registerFonts(doc);
  const pageW = doc.page.width;
  const pageH = doc.page.height;
  const contentWidth = pageW - 104;

  // --- Cover Page ---
  doc.save();
  doc.rect(0, 0, pageW, pageH).fill('#0f172a');
  // Subtle geometric accent shapes
  doc.circle(pageW - 40, 100, 210).fill('#1e1b4b');
  doc.circle(60, pageH - 80, 170).fill('#0c4a6e');
  doc.rect(0, 0, 14, pageH).fill('#6366f1');
  doc.restore();

  doc.font(fonts.bold).fontSize(11).fillColor('#a5b4fc').text('EDUCORE-AI  ·  RAQAMLI KUTUBXONA', 64, 72);
  doc.font(fonts.regular).fontSize(9.5).fillColor('#94a3b8').text(
    cleanText(`${book.categorySlug.toUpperCase()}   •   ${book.grade}   •   ${book.isPremium ? 'PRO EDITION' : 'OCHIQ NASHR'}`, fonts.unicode),
    64,
    92
  );

  // Decorative divider
  doc.save();
  doc.rect(64, 152, 84, 4).fill('#38bdf8');
  doc.restore();

  // Title
  doc.font(fonts.serifBold).fontSize(31).fillColor('#ffffff').text(
    cleanText(book.titleUz, fonts.unicode),
    64,
    182,
    { width: pageW - 128, lineGap: 6 }
  );

  doc.moveDown(1.2);
  doc.font(fonts.regular).fontSize(12.5).fillColor('#cbd5e1').text(
    cleanText(book.description, fonts.unicode),
    64,
    doc.y,
    { width: pageW - 140, lineGap: 5 }
  );

  // Bottom author & edition block
  const bottomBoxY = pageH - 180;
  doc.save();
  doc.strokeColor('#334155').lineWidth(1).moveTo(64, bottomBoxY).lineTo(pageW - 64, bottomBoxY).stroke();
  doc.restore();

  doc.font(fonts.regular).fontSize(9.5).fillColor('#94a3b8').text('MUALLIF', 64, bottomBoxY + 22);
  doc.font(fonts.bold).fontSize(15).fillColor('#f8fafc').text(cleanText(book.author, fonts.unicode), 64, bottomBoxY + 38);

  doc.font(fonts.regular).fontSize(9.5).fillColor('#94a3b8').text('HAJMI', pageW - 220, bottomBoxY + 22);
  doc.font(fonts.bold).fontSize(15).fillColor('#38bdf8').text(
    `${book.pages} bet · ${book.sampleContent.length} bob`,
    pageW - 220,
    bottomBoxY + 38
  );

  doc.font(fonts.regular).fontSize(8.5).fillColor('#64748b').text(
    `EduCore-AI rasmiy elektron nashri · ${new Date().getFullYear()}`,
    64,
    pageH - 64
  );

  // --- Table of Contents Page ---
  doc.addPage();
  doc.font(fonts.bold).fontSize(18).fillColor(BRAND_PRIMARY).text('Mundarija', 52, 68);
  doc.strokeColor(BRAND_PRIMARY).lineWidth(1.4).moveTo(52, 94).lineTo(148, 94).stroke();
  doc.moveDown(1.4);

  book.sampleContent.forEach((chapter, idx) => {
    const firstHeading = chapter
      .split('\n')
      .map((l) => l.trim())
      .find((l) => l.startsWith('#'));
    const chapterTitle = firstHeading
      ? stripInlineMarkdown(firstHeading.replace(/^#+\s*/, ''))
      : `${idx + 1}-bob`;
    const rowY = doc.y;
    doc.save();
    doc.roundedRect(52, rowY, contentWidth, 30, 5).fill(idx % 2 === 0 ? BRAND_BG : '#ffffff');
    doc.restore();
    doc.font(fonts.bold).fontSize(10).fillColor(BRAND_PRIMARY).text(String(idx + 1).padStart(2, '0'), 62, rowY + 9, { width: 26 });
    doc.font(fonts.regular).fontSize(10).fillColor(BRAND_DARK).text(cleanText(chapterTitle, fonts.unicode), 92, rowY + 9, { width: contentWidth - 95 });
    doc.font(fonts.mono).fontSize(9).fillColor(BRAND_MUTED).text(`Bob ${idx + 1}`, pageW - 108, rowY + 10, { width: 46, align: 'right' });
    doc.y = rowY + 36;
  });

  doc.moveDown(1.5);
  doc.font(fonts.regular).fontSize(9).fillColor(BRAND_MUTED).text(
    cleanText(
      `Ushbu elektron qo‘llanma EduCore-AI raqamli kutubxonasidan yuklandi. Savollaringiz bo‘lsa, platformadagi AI Ustozdan har bir bob bo‘yicha qo‘shimcha tushuntirish va mashqlar so‘rashingiz mumkin.`,
      fonts.unicode
    ),
    52,
    doc.y,
    { width: contentWidth, lineGap: 4 }
  );

  // --- Chapters ---
  book.sampleContent.forEach((chapter, idx) => {
    doc.addPage();
    doc.font(fonts.bold).fontSize(8.5).fillColor(BRAND_ACCENT).text(`${idx + 1}-BOB`, 52, 48);
    doc.y = 66;
    renderMarkdownBlocks(doc, chapter, fonts);
  });

  drawHeadersAndFooters(doc, fonts, `${book.titleUz} — ${book.author}`, true);
  return bufferFromDoc(doc);
}

export async function generateCertificatePdfBuffer(params: { cert: Certificate }): Promise<Buffer> {
  const { cert } = params;
  const doc = new PDFDocument({
    size: 'A4',
    layout: 'landscape',
    margins: { top: 36, bottom: 36, left: 36, right: 36 },
    info: {
      Title: `Sertifikat - ${cert.title}`,
      Author: cert.issuerName || 'EduCore-AI Academy',
      Subject: `Certificate ${cert.code}`,
      Creator: 'EduCore-AI',
    },
  });
  const fonts = registerFonts(doc);
  const w = doc.page.width;
  const h = doc.page.height;

  // Prestige background + decorative frame
  doc.save();
  doc.rect(0, 0, w, h).fill('#fbfcff');
  // Subtle geometric corner washes
  doc.circle(0, 0, 180).fill('#eef2ff');
  doc.circle(w, h, 210).fill('#fef3c7');
  doc.circle(w, h, 165).fill('#f0f9ff');
  // Outer thick border
  doc.strokeColor(BRAND_PRIMARY).lineWidth(5).rect(20, 20, w - 40, h - 40).stroke();
  // Middle fine border
  doc.strokeColor('#c7d2fe').lineWidth(1).rect(28, 28, w - 56, h - 56).stroke();
  // Inner gold frame
  doc.strokeColor('#d97706').lineWidth(1.5).rect(34, 34, w - 68, h - 68).stroke();
  // Top & bottom brand accent bars
  doc.rect(w / 2 - 140, 20, 280, 11).fill(BRAND_PRIMARY);
  doc.rect(w / 2 - 90, h - 25, 180, 5).fill('#d97706');
  // Corner ornaments
  const c = 22;
  doc.strokeColor('#b45309').lineWidth(2.2);
  [[34, 34, 1, 1], [w - 34, 34, -1, 1], [34, h - 34, 1, -1], [w - 34, h - 34, -1, -1]].forEach(([x, y, dx, dy]) => {
    doc.moveTo(x, y + dy * c).lineTo(x, y).lineTo(x + dx * c, y).stroke();
  });
  doc.restore();

  // Brand Header
  doc.font(fonts.bold).fontSize(11.5).fillColor(BRAND_PRIMARY).text('EDUCORE-AI  ·  RAQAMLI TA’LIM AKADEMIYASI', 0, 62, {
    width: w,
    align: 'center',
    characterSpacing: 2.5,
  });

  // Certificate Title
  doc.font(fonts.serifBold).fontSize(44).fillColor(BRAND_DARK).text(
    cert.kind === 'competition' ? 'DIPLOM & SERTIFIKAT' : 'SERTIFIKAT',
    0,
    92,
    { width: w, align: 'center' }
  );

  // Placement Ribbon if provided (e.g. "1-o‘rin · Oltin diplom")
  let contentY = 160;
  if (cert.rankLabel) {
    const ribbonW = Math.min(340, Math.max(190, cert.rankLabel.length * 10 + 44));
    const ribbonX = w / 2 - ribbonW / 2;
    doc.save();
    doc.roundedRect(ribbonX, 152, ribbonW, 28, 14).fill('#fef3c7');
    doc.strokeColor('#d97706').lineWidth(1.2).roundedRect(ribbonX, 152, ribbonW, 28, 14).stroke();
    doc.restore();
    doc.font(fonts.bold).fontSize(11).fillColor('#92400e').text(
      cleanText(cert.rankLabel.toUpperCase(), fonts.unicode),
      ribbonX,
      159,
      { width: ribbonW, align: 'center' }
    );
    contentY = 196;
  }

  doc.font(fonts.regular).fontSize(12).fillColor(BRAND_MUTED).text(
    cert.kind === 'competition'
      ? 'Ushbu rasmiy hujjat quyidagi ishtirokchining olimpiadadagi yuqori natijasi va bilimini tasdiqlaydi:'
      : 'Ushbu rasmiy sertifikat quyidagi o‘quvchining kurs dasturini muvaffaqiyatli yakunlaganini tasdiqlaydi:',
    70,
    contentY,
    { width: w - 140, align: 'center' }
  );

  // Recipient Name
  doc.font(fonts.serifBold).fontSize(34).fillColor(BRAND_PRIMARY).text(
    cleanText(cert.userName, fonts.unicode),
    60,
    contentY + 34,
    { width: w - 120, align: 'center' }
  );

  // Gold underline beneath name
  doc.save();
  doc.strokeColor('#d97706').lineWidth(1.4).moveTo(w / 2 - 210, contentY + 84).lineTo(w / 2 + 210, contentY + 84).stroke();
  doc.restore();

  doc.font(fonts.regular).fontSize(11.5).fillColor('#475569').text(
    cert.kind === 'competition' ? 'Olimpiada yo‘nalishi:' : 'Yakunlangan o‘quv kursi:',
    0,
    contentY + 100,
    { width: w, align: 'center' }
  );

  doc.font(fonts.bold).fontSize(19.5).fillColor(BRAND_DARK).text(
    cleanText(cert.title, fonts.unicode),
    86,
    contentY + 122,
    { width: w - 172, align: 'center', lineGap: 3 }
  );

  if (cert.scoreText) {
    doc.font(fonts.bold).fontSize(11).fillColor(BRAND_ACCENT).text(
      cleanText(`Natija: ${cert.scoreText}`, fonts.unicode),
      0,
      contentY + 168,
      { width: w, align: 'center' }
    );
  }

  // Footer: Issue date | Gold Seal | Signature + Verification code
  const footerY = h - 124;

  // Left: Date & Verification Code
  doc.font(fonts.regular).fontSize(8.5).fillColor(BRAND_MUTED).text('BERILGAN SANA', 76, footerY);
  const issuedDate = new Date(cert.issuedAt).toLocaleDateString('uz-UZ', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  doc.font(fonts.bold).fontSize(11).fillColor(BRAND_DARK).text(cleanText(issuedDate, fonts.unicode), 76, footerY + 14);
  doc.font(fonts.regular).fontSize(8).fillColor(BRAND_MUTED).text('TASDIQLASH KODI', 76, footerY + 38);
  doc.font(fonts.mono).fontSize(10.5).fillColor(BRAND_PRIMARY).text(cert.code, 76, footerY + 50);

  // Center: Embossed Gold Seal
  const sealX = w / 2;
  const sealY = footerY + 30;
  doc.save();
  doc.circle(sealX, sealY, 40).fill('#eef2ff');
  doc.strokeColor(BRAND_PRIMARY).lineWidth(1.5).circle(sealX, sealY, 37).stroke();
  doc.strokeColor('#d97706').lineWidth(2).circle(sealX, sealY, 32).stroke();
  doc.restore();
  doc.font(fonts.bold).fontSize(7.5).fillColor('#92400e').text('RASMIY', sealX - 32, sealY - 14, { width: 64, align: 'center' });
  doc.font(fonts.bold).fontSize(8.5).fillColor(BRAND_PRIMARY).text('EDUCORE-AI', sealX - 36, sealY - 2, { width: 72, align: 'center' });
  doc.font(fonts.regular).fontSize(6.5).fillColor(BRAND_MUTED).text('VERIFIED', sealX - 32, sealY + 10, { width: 64, align: 'center' });

  // Right: Organizer Signature Block
  const sigX = w - 270;
  doc.font(fonts.regular).fontSize(8.5).fillColor(BRAND_MUTED).text('TASDIQLOVCHI MAS’UL', sigX, footerY, { width: 194, align: 'right' });
  doc.save();
  doc.strokeColor('#94a3b8').lineWidth(1).moveTo(sigX + 34, footerY + 34).lineTo(w - 76, footerY + 34).stroke();
  doc.restore();
  doc.font(fonts.bold).fontSize(10.5).fillColor(BRAND_DARK).text(
    cleanText(cert.issuerName || 'EduCore-AI Akademiyasi', fonts.unicode),
    sigX,
    footerY + 40,
    { width: 194, align: 'right' }
  );
  doc.font(fonts.regular).fontSize(8).fillColor(BRAND_MUTED).text('Bosh hakamlar hay’ati', sigX, footerY + 55, { width: 194, align: 'right' });

  return bufferFromDoc(doc);
}

interface PdfSliceResult {
  buffer: Buffer;
  totalPages: number;
  previewPages: number;
  truncated: boolean;
}

const MAX_PREVIEW_CACHE_ENTRIES = 20;
const previewPdfCache = new Map<string, PdfSliceResult>();

function setPreviewCache(key: string, value: PdfSliceResult) {
  if (previewPdfCache.has(key)) {
    previewPdfCache.delete(key);
  }
  previewPdfCache.set(key, value);
  while (previewPdfCache.size > MAX_PREVIEW_CACHE_ENTRIES) {
    const oldestKey = previewPdfCache.keys().next().value;
    if (oldestKey !== undefined) {
      previewPdfCache.delete(oldestKey);
    } else {
      break;
    }
  }
}

export async function slicePdfToPreviewPages(
  sourceBuffer: Buffer,
  maxPages = 10,
  cacheKey?: string
): Promise<PdfSliceResult> {
  if (cacheKey) {
    const cached = previewPdfCache.get(cacheKey);
    if (cached) {
      // Refresh LRU order
      setPreviewCache(cacheKey, cached);
      return cached;
    }
  }

  const safeMax = Math.max(1, Math.min(50, Math.floor(maxPages)));
  const srcDoc = await PdfLibDocument.load(sourceBuffer, { ignoreEncryption: true });
  const totalPages = srcDoc.getPageCount();

  if (totalPages <= safeMax) {
    const result: PdfSliceResult = {
      buffer: sourceBuffer,
      totalPages,
      previewPages: totalPages,
      truncated: false,
    };
    if (cacheKey) setPreviewCache(cacheKey, result);
    return result;
  }

  const outDoc = await PdfLibDocument.create();
  const pageIndices = Array.from({ length: safeMax }, (_, i) => i);
  const copiedPages = await outDoc.copyPages(srcDoc, pageIndices);
  for (const page of copiedPages) {
    outDoc.addPage(page);
  }
  const bytes = await outDoc.save();
  const result: PdfSliceResult = {
    buffer: Buffer.from(bytes),
    totalPages,
    previewPages: safeMax,
    truncated: true,
  };
  if (cacheKey) setPreviewCache(cacheKey, result);
  return result;
}

