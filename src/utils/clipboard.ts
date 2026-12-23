import type { CrossFileResult, ExtractedDocument } from '../types/pdf';
import { toPersianDigits } from './persian';
import {
  calculateSalePrice,
  formatPriceFa,
  parsePriceFromLine,
  type RoundingStep,
} from './pricing';

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback
    }
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', 'true');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function downloadTextFile(content: string, baseFileName: string): void {
  const blob = new Blob(['\uFEFF', content], {
    type: 'text/plain;charset=utf-8',
  });
  triggerBlobDownload(blob, `${sanitizeFileName(baseFileName)}.txt`);
}

function escapeCsvCell(value: string): string {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function sanitizeFileName(name: string): string {
  return name.replace(/[\\/:*?"<>|]+/g, '_').trim() || 'export';
}

export function downloadCsvFile(rows: string[][], baseFileName: string): void {
  const csvContent = rows.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
  const blob = new Blob(['\uFEFF', csvContent], {
    type: 'text/csv;charset=utf-8',
  });
  triggerBlobDownload(blob, `${sanitizeFileName(baseFileName)}.csv`);
}

export interface ExportPricingOptions {
  markupPercent: number;
  roundingStep: RoundingStep;
}

export function downloadSearchResultsCsv(
  results: CrossFileResult[],
  query: string,
  pricing?: ExportPricingOptions
): void {
  const markup = pricing?.markupPercent ?? 0;
  const rounding = pricing?.roundingStep ?? 0;
  const hasMarkup = markup !== 0;

  const header = hasMarkup
    ? [
        'ردیف',
        'نام فایل',
        'صفحه',
        'قیمت پایه',
        `قیمت فروش (${markup > 0 ? '+' : ''}${toPersianDigits(markup)}٪)`,
        'متن ردیف محصول',
      ]
    : ['ردیف', 'نام فایل', 'صفحه', 'قیمت پایه', 'متن ردیف محصول'];

  const rows = [
    header,
    ...results.map((r, idx) => {
      const baseText = r.detectedPrice ?? '';
      const saleText =
        hasMarkup && r.priceAmount !== null
          ? formatPriceFa(calculateSalePrice(r.priceAmount, markup, rounding), r.priceUnit)
          : '';
      const rowText = r.cells.length > 1 ? r.cells.join(' | ') : r.lineText;

      return hasMarkup
        ? [String(idx + 1), r.docFileName, String(r.pageNumber), baseText, saleText, rowText]
        : [String(idx + 1), r.docFileName, String(r.pageNumber), baseText, rowText];
    }),
  ];

  const safeQuery = sanitizeFileName(query.trim()).slice(0, 40);
  downloadCsvFile(rows, safeQuery ? `لیست-قیمت-${safeQuery}` : 'لیست-قیمت-ها');
}

export function downloadSearchResultsTxt(
  results: CrossFileResult[],
  query: string,
  pricing?: ExportPricingOptions
): void {
  const markup = pricing?.markupPercent ?? 0;
  const rounding = pricing?.roundingStep ?? 0;
  const hasMarkup = markup !== 0;

  const lines = [
    query.trim() ? `نتایج جست‌وجو برای: ${query.trim()}` : 'لیست قیمت‌های شناسایی‌شده',
    `تعداد ردیف‌ها: ${toPersianDigits(results.length)}`,
    ...(hasMarkup
      ? [`درصد افزایش قیمت فروش: ${markup > 0 ? '+' : ''}${toPersianDigits(markup)}٪`]
      : []),
    '----------------------------------------',
    '',
    ...results.map((r, idx) => {
      const rowText = r.cells.length > 1 ? r.cells.join('\t') : r.lineText;
      const basePart = r.detectedPrice ? ` | قیمت پایه: ${r.detectedPrice}` : '';
      const salePart =
        hasMarkup && r.priceAmount !== null
          ? ` | قیمت فروش: ${formatPriceFa(
              calculateSalePrice(r.priceAmount, markup, rounding),
              r.priceUnit
            )}`
          : '';
      return `${toPersianDigits(idx + 1)}. ${rowText}${basePart}${salePart}\n   منبع: ${r.docFileName} — صفحه ${toPersianDigits(r.pageNumber)}`;
    }),
  ];
  const safeQuery = sanitizeFileName(query.trim()).slice(0, 40);
  downloadTextFile(lines.join('\n'), safeQuery ? `لیست-قیمت-${safeQuery}` : 'لیست-قیمت-ها');
}

export function downloadDocumentsCsv(
  docs: ExtractedDocument[],
  baseFileName: string,
  pricing?: ExportPricingOptions
): void {
  const markup = pricing?.markupPercent ?? 0;
  const rounding = pricing?.roundingStep ?? 0;
  const hasMarkup = markup !== 0;

  const header = hasMarkup
    ? [
        'نام فایل',
        'صفحه',
        'قیمت پایه',
        `قیمت فروش (${markup > 0 ? '+' : ''}${toPersianDigits(markup)}٪)`,
        'متن ردیف',
      ]
    : ['نام فایل', 'صفحه', 'قیمت پایه', 'متن ردیف'];

  const rows: string[][] = [header];

  for (const doc of docs) {
    if (doc.isScanned) continue;
    for (const page of doc.pages) {
      const lineItems =
        page.lines && page.lines.length > 0
          ? page.lines
          : page.text
              .split('\n')
              .filter((l) => l.trim().length > 0)
              .map((l) => ({ text: l, cells: [l], gapBefore: 0 }));

      for (const line of lineItems) {
        if (!line.text.trim()) continue;
        const parsed = parsePriceFromLine(line.text, line.cells);
        const baseText = parsed ? formatPriceFa(parsed.amount, parsed.unit) : '';
        const saleText =
          hasMarkup && parsed
            ? formatPriceFa(calculateSalePrice(parsed.amount, markup, rounding), parsed.unit)
            : '';
        const rowText = line.cells.length > 1 ? line.cells.join(' | ') : line.text;

        rows.push(
          hasMarkup
            ? [doc.fileName, String(page.pageNumber), baseText, saleText, rowText]
            : [doc.fileName, String(page.pageNumber), baseText, rowText]
        );
      }
    }
  }

  downloadCsvFile(rows, baseFileName);
}

export function downloadCombinedDocumentsTxt(docs: ExtractedDocument[]): void {
  const validDocs = docs.filter((d) => !d.isScanned);
  const content = validDocs
    .map((d) => {
      const banner = `========================================\nفایل: ${d.fileName}\nتعداد صفحات: ${toPersianDigits(d.pageCount)}\n========================================`;
      return `${banner}\n\n${d.fullText}`;
    })
    .join('\n\n\n');

  downloadTextFile(
    content,
    validDocs.length === 1 ? validDocs[0].baseName : 'مجموعه-فایل-های-PDF'
  );
}
