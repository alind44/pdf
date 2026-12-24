import { toAsciiDigits, toPersianDigits } from './persian';

export interface ParsedPrice {
  raw: string;
  amount: number;
  unit: string;
}

export type RoundingStep = 0 | 1000 | 10000 | 50000 | 100000;

export const ROUNDING_OPTIONS: Array<{ value: RoundingStep; label: string }> = [
  { value: 0, label: 'بدون رند کردن' },
  { value: 1000, label: 'رند به ۱٬۰۰۰' },
  { value: 10000, label: 'رند به ۱۰٬۰۰۰' },
  { value: 50000, label: 'رند به ۵۰٬۰۰۰' },
  { value: 100000, label: 'رند به ۱۰۰٬۰۰۰' },
];

export const MARKUP_PRESETS = [5, 10, 15, 20, 25, 30, 40, 50];

function parseNumericString(rawNum: string): number | null {
  const ascii = toAsciiDigits(rawNum).trim();
  if (!ascii) return null;

  const unified = ascii
    .replace(/٬/g, ',')
    .replace(/،/g, ',')
    .replace(/٫/g, '.')
    .replace(/\s+/g, '');

  if (/^\d{1,3}(?:\/\d{3})+$/.test(unified)) {
    const val = Number(unified.replace(/\//g, ''));
    return Number.isFinite(val) && val > 0 ? val : null;
  }

  if (/^\d{1,3}(?:\.\d{3})+$/.test(unified)) {
    const val = Number(unified.replace(/\./g, ''));
    return Number.isFinite(val) && val > 0 ? val : null;
  }

  if (/^\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?$/.test(unified)) {
    const val = Number(unified.replace(/,/g, ''));
    return Number.isFinite(val) && val > 0 ? val : null;
  }

  if (/^\d+(?:\.\d{1,2})?$/.test(unified)) {
    const val = Number(unified);
    return Number.isFinite(val) && val > 0 ? val : null;
  }

  const stripped = unified.replace(/[,/]/g, '');
  if (/^\d+$/.test(stripped) && !/,\d{1,2}$/.test(unified) && !/,\d{4,}$/.test(unified)) {
    const val = Number(stripped);
    return Number.isFinite(val) && val > 0 ? val : null;
  }

  return null;
}

const NUM_TOKEN =
  '[0-9۰-۹٠-٩]{1,3}(?:[,٬،./\\s][0-9۰-۹٠-٩]{3})+(?:[.,٫][0-9۰-۹٠-٩]{1,2})?|[0-9۰-۹٠-٩]+(?:[.,٫][0-9۰-۹٠-٩]{1,2})?';

const CURRENCY_AFTER_REGEX = new RegExp(
  `(${NUM_TOKEN})\\s*(هزار\\s*تومان|میلیون\\s*تومان|تومان|تومن|ریال|درهم|دلار|یورو|ت|\\$|€)(?![\\u0600-\\u06FFa-zA-Z])`,
  'g'
);

const CURRENCY_BEFORE_REGEX = new RegExp(`(\\$|€)\\s*(${NUM_TOKEN})`, 'g');

const FORMATTED_NUM_REGEX =
  /(?<![A-Za-z0-9۰-۹٠-٩,٬،\u0600-\u06FF])[0-9۰-۹٠-٩]{1,3}(?:[,٬،./][0-9۰-۹٠-٩]{3})+(?:[.,٫][0-9۰-۹٠-٩]{1,2})?(?![A-Za-z0-9۰-۹٠-٩,٬،])/g;

const SPACE_GROUPED_NUM_REGEX =
  /(?<![A-Za-z0-9۰-۹٠-٩])[0-9۰-۹٠-٩]{1,3}(?:\s+[0-9۰-۹٠-٩]{3}){1,3}(?![A-Za-z0-9۰-۹٠-٩])/g;

const PURE_CELL_NUM_REGEX =
  /^[0-9۰-۹٠-٩]{1,3}(?:[,٬،./\s][0-9۰-۹٠-٩]{3})*(?:[.,٫][0-9۰-۹٠-٩]{1,2})?$/;

const STANDALONE_INT_REGEX =
  /(?<![A-Za-z0-9۰-۹٠-٩])[0-9۰-۹٠-٩]{3,12}(?![A-Za-z0-9۰-۹٠-٩])/g;

const UNIT_ONLY_REGEX =
  /^(?:هزار\s*تومان|میلیون\s*تومان|تومان|تومن|ریال|درهم|دلار|یورو|\$|€)$/;

function isLikelyYear(val: number): boolean {
  return (val >= 1390 && val <= 1415) || (val >= 2015 && val <= 2035);
}

function isLikelyBarcodeOrCode(raw: string, amount: number): boolean {
  const digits = toAsciiDigits(raw).replace(/[^0-9]/g, '');
  if (digits.length >= 11 && !/[,٬،./\s]/.test(raw)) return true;
  if (digits.startsWith('09') && digits.length === 11) return true;
  if (amount <= 0) return true;
  return false;
}

function pickBestCandidate(candidates: ParsedPrice[]): ParsedPrice | null {
  if (candidates.length === 0) return null;
  const nonBarcodes = candidates.filter((c) => !isLikelyBarcodeOrCode(c.raw, c.amount));
  const pool = nonBarcodes.length > 0 ? nonBarcodes : candidates;

  const nonYears = pool.filter((c) => !isLikelyYear(c.amount) || /[,٬،./]/.test(c.raw));
  const finalPool = nonYears.length > 0 ? nonYears : pool;

  let best = finalPool[0];
  for (let i = 1; i < finalPool.length; i++) {
    if (finalPool[i].amount > best.amount) {
      best = finalPool[i];
    }
  }
  return best;
}

/**
 * Extracts a genuine numeric price from a Persian/English product line or table row.
 */
export function parsePriceFromLine(
  line: string,
  cells?: string[]
): ParsedPrice | null {
  if (!line || !line.trim()) return null;

  // Strip forward/reversed date strings (e.g. 1405/09/28 or 82/90/5041) so year digits never look like prices
  const sanitizedLine = line.replace(
    /(?<![0-9۰-۹٠-٩,٬])[0-9۰-۹٠-٩]{1,4}\s*\/\s*[0-9۰-۹٠-٩]{1,2}\s*\/\s*[0-9۰-۹٠-٩]{1,4}(?![0-9۰-۹٠-٩,٬])/g,
    ' '
  );
  if (!sanitizedLine.trim()) return null;

  // Skip malformed truncated comma numbers (e.g. "11,600,00" where the last group has < 3 digits)
  const isMalformedGrouped = (raw: string): boolean => {
    const ascii = toAsciiDigits(raw).replace(/٬|،/g, ',');
    return /,\d{3},\d{1,2}$/.test(ascii) || /,\d{1,2},\d{3}/.test(ascii);
  };

  // 1. Explicit number + currency unit
  const currencyCandidates: ParsedPrice[] = [];

  for (const m of sanitizedLine.matchAll(CURRENCY_AFTER_REGEX)) {
    const rawNum = m[1].trim();
    const unit = m[2].trim();
    if (isMalformedGrouped(rawNum)) continue;
    const amount = parseNumericString(rawNum);
    if (amount !== null) {
      currencyCandidates.push({
        raw: m[0].trim(),
        amount,
        unit: unit === 'ت' ? 'تومان' : unit,
      });
    }
  }

  for (const m of sanitizedLine.matchAll(CURRENCY_BEFORE_REGEX)) {
    const unit = m[1].trim();
    const rawNum = m[2].trim();
    if (isMalformedGrouped(rawNum)) continue;
    const amount = parseNumericString(rawNum);
    if (amount !== null) {
      currencyCandidates.push({
        raw: m[0].trim(),
        amount,
        unit,
      });
    }
  }

  if (currencyCandidates.length > 0) {
    return pickBestCandidate(currencyCandidates);
  }

  let lineUnit = '';
  if (/(?<![\u0600-\u06FF])(?:هزار\s*تومان)/.test(line)) lineUnit = 'هزار تومان';
  else if (/(?<![\u0600-\u06FF])(?:میلیون\s*تومان)/.test(line)) lineUnit = 'میلیون تومان';
  else if (/(?<![\u0600-\u06FF])(?:تومان|تومن)/.test(line)) lineUnit = 'تومان';
  else if (/(?<![\u0600-\u06FF])ریال/.test(line)) lineUnit = 'ریال';

  // 2. Pure numeric table cells (best accuracy for multi-column price lists)
  if (cells && cells.length > 1) {
    const cellCandidates: ParsedPrice[] = [];
    for (const cell of cells) {
      const trimmed = cell.trim();
      if (!PURE_CELL_NUM_REGEX.test(trimmed)) continue;
      if (isMalformedGrouped(trimmed)) continue;
      const amount = parseNumericString(trimmed);
      if (amount !== null && amount >= 50) {
        cellCandidates.push({ raw: trimmed, amount, unit: lineUnit });
      }
    }
    if (cellCandidates.length > 0) {
      return pickBestCandidate(cellCandidates);
    }
  }

  // 3. Formatted thousands-separated numbers (e.g., 25,400,000 | 25/400/000 | ۲۵٬۴۰۰٬۰۰۰ | 25.400.000)
  const formattedCandidates: ParsedPrice[] = [];
  for (const m of sanitizedLine.matchAll(FORMATTED_NUM_REGEX)) {
    const rawNum = m[0].trim();
    if (isMalformedGrouped(rawNum)) continue;
    const amount = parseNumericString(rawNum);
    if (amount !== null && amount >= 50) {
      formattedCandidates.push({ raw: rawNum, amount, unit: lineUnit });
    }
  }
  if (formattedCandidates.length > 0) {
    return pickBestCandidate(formattedCandidates);
  }

  // 4. Space-grouped thousands (e.g., "25 400 000" or "۱ ۲۵۰ ۰۰۰")
  const spaceCandidates: ParsedPrice[] = [];
  for (const m of sanitizedLine.matchAll(SPACE_GROUPED_NUM_REGEX)) {
    const rawNum = m[0].trim();
    const amount = parseNumericString(rawNum);
    if (amount !== null && amount >= 1000) {
      spaceCandidates.push({ raw: rawNum, amount, unit: lineUnit });
    }
  }
  if (spaceCandidates.length > 0) {
    return pickBestCandidate(spaceCandidates);
  }

  // 5. Standalone integer (>= 4 digits preferred; ignore numbers glued to broken letters/commas)
  const intCandidates: ParsedPrice[] = [];
  for (const m of sanitizedLine.matchAll(STANDALONE_INT_REGEX)) {
    const rawNum = m[0].trim();
    const startIdx = m.index ?? 0;
    const endIdx = startIdx + rawNum.length;
    const prevChar = startIdx > 0 ? sanitizedLine[startIdx - 1] : '';
    const nextChar = endIdx < sanitizedLine.length ? sanitizedLine[endIdx] : '';
    // Skip fragments of broken comma-grouped numbers like "11,600,00"
    if (prevChar === ',' || nextChar === ',' || prevChar === '٬' || nextChar === '٬') continue;
    // Skip tokens glued directly to Persian/Arabic letters (common in corrupted PDFs like "و340")
    if (/[\u0600-\u06FF]/.test(prevChar) || /[\u0600-\u06FF]/.test(nextChar)) continue;

    const amount = parseNumericString(rawNum);
    if (amount !== null && !isLikelyBarcodeOrCode(rawNum, amount)) {
      intCandidates.push({ raw: rawNum, amount, unit: lineUnit });
    }
  }
  const bigInts = intCandidates.filter((c) => c.amount >= 1000);
  if (bigInts.length > 0) {
    return pickBestCandidate(bigInts);
  }

  return null;
}

/**
 * Separates the clean product name from the detected price & stray currency/punctuation
 * so the table clearly displays Product Name | Purchase Price | Sale Price.
 */
export function extractProductName(
  lineText: string,
  cells: string[] | undefined,
  parsedPrice: ParsedPrice | null
): string {
  if (!parsedPrice) {
    return lineText.trim();
  }

  // Prefer structured cells: keep descriptive cells, drop pure price & unit cells
  if (cells && cells.length > 1) {
    const kept: string[] = [];
    let removedPriceOnce = false;

    for (const rawCell of cells) {
      const cell = rawCell.trim();
      if (!cell) continue;
      if (UNIT_ONLY_REGEX.test(cell)) continue;
      if (!removedPriceOnce && cell === parsedPrice.raw.trim()) {
        removedPriceOnce = true;
        continue;
      }
      if (PURE_CELL_NUM_REGEX.test(cell)) {
        const val = parseNumericString(cell);
        if (val !== null && val === parsedPrice.amount && !removedPriceOnce) {
          removedPriceOnce = true;
          continue;
        }
        // Drop tiny standalone row numbers at the beginning (e.g. "1", "2", "14")
        if (kept.length === 0 && val !== null && val < 500 && !/[.,٬،/]/.test(cell)) {
          continue;
        }
      }
      // If price is inside this descriptive cell, strip it cleanly
      const cleaned = cell.includes(parsedPrice.raw)
        ? cell.replace(parsedPrice.raw, '').replace(/\s{2,}/g, ' ').trim()
        : cell;
      if (cleaned && !UNIT_ONLY_REGEX.test(cleaned)) {
        kept.push(cleaned);
      }
    }

    const joined = kept
      .join(' ')
      .replace(/\s+/g, ' ')
      .replace(/^[\s\-–—|:،,./]+|[\s\-–—|:،,./]+$/g, '')
      .trim();
    if (joined.length >= 2) {
      return joined;
    }
  }

  // Fallback for single-cell lines: strip raw matched price once
  let cleaned = lineText;
  if (parsedPrice.raw) {
    const idx = cleaned.indexOf(parsedPrice.raw);
    if (idx !== -1) {
      cleaned = cleaned.slice(0, idx) + ' ' + cleaned.slice(idx + parsedPrice.raw.length);
    }
  }

  cleaned = cleaned
    .replace(/\b(?:قیمت(?:\s*خرید|\s*فروش|\s*واحد|\s*همکار|\s*مصرف)?)\s*[:：\-]?\s*/g, '')
    .replace(/(?:قیمت(?:\s*خرید|\s*فروش|\s*واحد|\s*همکار|\s*مصرف)?)\s*[:：\-]?\s*/g, '')
    .replace(/\s+(?:هزار\s*تومان|میلیون\s*تومان|تومان|تومن|ریال)\s*$/g, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s\-–—|:،,./]+|[\s\-–—|:،,./]+$/g, '')
    .trim();

  return cleaned.length >= 2 ? cleaned : lineText.trim();
}

export function calculateSalePrice(
  baseAmount: number,
  markupPercent: number,
  roundingStep: RoundingStep
): number {
  const safePercent = Number.isFinite(markupPercent) ? markupPercent : 0;
  const computed = baseAmount * (1 + safePercent / 100);
  if (roundingStep > 0) {
    return Math.round(computed / roundingStep) * roundingStep;
  }
  return Math.round(computed);
}

export function formatPriceFa(amount: number, unit?: string): string {
  const hasDecimals = Math.abs(amount - Math.round(amount)) > 0.001;
  const formatted = hasDecimals
    ? amount.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 2 })
    : Math.round(amount).toLocaleString('en-US');
  const persianNum = toPersianDigits(formatted);
  return unit ? `${persianNum} ${unit}` : persianNum;
}
