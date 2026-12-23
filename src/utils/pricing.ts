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

// Parse Iranian/English price number strings into numeric amount
function parseNumericString(rawNum: string): number | null {
  const ascii = toAsciiDigits(rawNum).trim();
  if (!ascii) return null;

  // Replace Persian/Arabic separators
  const unified = ascii
    .replace(/٬/g, ',')
    .replace(/،/g, ',')
    .replace(/٫/g, '.')
    .replace(/\s+/g, '');

  // If formatted with slashes (e.g. 25/400/000), treat as thousands separators
  if (/^\d{1,3}(?:\/\d{3})+$/.test(unified)) {
    const val = Number(unified.replace(/\//g, ''));
    return Number.isFinite(val) && val > 0 ? val : null;
  }

  // Dot-separated thousands (e.g. 25.400.000 or 450.000)
  if (/^\d{1,3}(?:\.\d{3})+$/.test(unified)) {
    const val = Number(unified.replace(/\./g, ''));
    return Number.isFinite(val) && val > 0 ? val : null;
  }

  // Comma-separated thousands (with optional decimal tail like 1,250.50)
  if (/^\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?$/.test(unified)) {
    const val = Number(unified.replace(/,/g, ''));
    return Number.isFinite(val) && val > 0 ? val : null;
  }

  // Plain integer or simple decimal
  if (/^\d+(?:\.\d{1,2})?$/.test(unified)) {
    const val = Number(unified);
    return Number.isFinite(val) && val > 0 ? val : null;
  }

  // Mixed messy separators (e.g. 12,50000 or 12,50,000) - fallback strip commas/slashes
  const stripped = unified.replace(/[,/]/g, '');
  if (/^\d+$/.test(stripped)) {
    const val = Number(stripped);
    return Number.isFinite(val) && val > 0 ? val : null;
  }

  return null;
}

const NUM_TOKEN =
  '[0-9۰-۹٠-٩]{1,3}(?:[,٬،./\\s][0-9۰-۹٠-٩]{3})+(?:[.,٫][0-9۰-۹٠-٩]{1,2})?|[0-9۰-۹٠-٩]+(?:[.,٫][0-9۰-۹٠-٩]{1,2})?';

// Match currency units using safe Unicode lookahead instead of ASCII \b
const CURRENCY_AFTER_REGEX = new RegExp(
  `(${NUM_TOKEN})\\s*(هزار\\s*تومان|میلیون\\s*تومان|تومان|تومن|ریال|درهم|دلار|یورو|ت|\\$|€)(?![\\u0600-\\u06FFa-zA-Z])`,
  'g'
);

const CURRENCY_BEFORE_REGEX = new RegExp(`(\\$|€)\\s*(${NUM_TOKEN})`, 'g');

const FORMATTED_NUM_REGEX =
  /(?<![A-Za-z0-9۰-۹٠-٩])[0-9۰-۹٠-٩]{1,3}(?:[,٬،./][0-9۰-۹٠-٩]{3})+(?:[.,٫][0-9۰-۹٠-٩]{1,2})?(?![A-Za-z0-9۰-۹٠-٩])/g;

const SPACE_GROUPED_NUM_REGEX =
  /(?<![A-Za-z0-9۰-۹٠-٩])[0-9۰-۹٠-٩]{1,3}(?:\s+[0-9۰-۹٠-٩]{3}){1,3}(?![A-Za-z0-9۰-۹٠-٩])/g;

const PURE_CELL_NUM_REGEX =
  /^[0-9۰-۹٠-٩]{1,3}(?:[,٬،./\s][0-9۰-۹٠-٩]{3})*(?:[.,٫][0-9۰-۹٠-٩]{1,2})?$/;

const STANDALONE_INT_REGEX =
  /(?<![A-Za-z0-9۰-۹٠-٩])[0-9۰-۹٠-٩]{4,12}(?![A-Za-z0-9۰-۹٠-٩])/g;

function isLikelyYear(val: number): boolean {
  return (val >= 1390 && val <= 1415) || (val >= 2015 && val <= 2035);
}

function isLikelyBarcodeOrCode(raw: string, amount: number): boolean {
  const digits = toAsciiDigits(raw).replace(/[^0-9]/g, '');
  // Very long bare numbers without separators (>= 11 digits) are usually barcodes/phone numbers
  if (digits.length >= 11 && !/[,٬،./\s]/.test(raw)) return true;
  if (digits.startsWith('09') && digits.length === 11) return true;
  if (amount <= 0) return true;
  return false;
}

function pickBestCandidate(candidates: ParsedPrice[]): ParsedPrice | null {
  if (candidates.length === 0) return null;
  const nonBarcodes = candidates.filter((c) => !isLikelyBarcodeOrCode(c.raw, c.amount));
  const pool = nonBarcodes.length > 0 ? nonBarcodes : candidates;

  // Prefer non-year plausible values when multiple exist
  const nonYears = pool.filter((c) => !isLikelyYear(c.amount) || /[,٬،./]/.test(c.raw));
  const finalPool = nonYears.length > 0 ? nonYears : pool;

  // Pick largest amount (in price lists, main price beats pack count/index/discount)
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
 * Supports comma, Persian comma (،), Arabic thousands (٬), slash (/), dot (.), and space grouping.
 */
export function parsePriceFromLine(
  line: string,
  cells?: string[]
): ParsedPrice | null {
  if (!line || !line.trim()) return null;

  // 1. Highest confidence: explicit number paired with a currency unit
  const currencyCandidates: ParsedPrice[] = [];

  for (const m of line.matchAll(CURRENCY_AFTER_REGEX)) {
    const rawNum = m[1].trim();
    const unit = m[2].trim();
    const amount = parseNumericString(rawNum);
    if (amount !== null) {
      currencyCandidates.push({
        raw: `${rawNum} ${unit}`,
        amount,
        unit: unit === 'ت' ? 'تومان' : unit,
      });
    }
  }

  for (const m of line.matchAll(CURRENCY_BEFORE_REGEX)) {
    const unit = m[1].trim();
    const rawNum = m[2].trim();
    const amount = parseNumericString(rawNum);
    if (amount !== null) {
      currencyCandidates.push({
        raw: `${unit}${rawNum}`,
        amount,
        unit,
      });
    }
  }

  if (currencyCandidates.length > 0) {
    return pickBestCandidate(currencyCandidates);
  }

  // Detect ambient unit word on the line (e.g. price column separate from "تومان" cell)
  let lineUnit = '';
  if (/(?<![\u0600-\u06FF])(?:هزار\s*تومان)/.test(line)) lineUnit = 'هزار تومان';
  else if (/(?<![\u0600-\u06FF])(?:تومان|تومن)/.test(line)) lineUnit = 'تومان';
  else if (/(?<![\u0600-\u06FF])ریال/.test(line)) lineUnit = 'ریال';

  // 2. Pure numeric table cells (great for multi-column price lists)
  if (cells && cells.length > 1) {
    const cellCandidates: ParsedPrice[] = [];
    for (const cell of cells) {
      const trimmed = cell.trim();
      if (!PURE_CELL_NUM_REGEX.test(trimmed)) continue;
      const amount = parseNumericString(trimmed);
      if (amount !== null && amount >= 100) {
        cellCandidates.push({ raw: trimmed, amount, unit: lineUnit });
      }
    }
    if (cellCandidates.length > 0) {
      return pickBestCandidate(cellCandidates);
    }
  }

  // 3. Formatted thousands-separated numbers (e.g., 25,400,000 | 25/400/000 | ۲۵٬۴۰۰٬۰۰۰ | 25.400.000)
  const formattedCandidates: ParsedPrice[] = [];
  for (const m of line.matchAll(FORMATTED_NUM_REGEX)) {
    const rawNum = m[0].trim();
    const amount = parseNumericString(rawNum);
    if (amount !== null && amount >= 100) {
      formattedCandidates.push({ raw: rawNum, amount, unit: lineUnit });
    }
  }
  if (formattedCandidates.length > 0) {
    return pickBestCandidate(formattedCandidates);
  }

  // 4. Space-grouped thousands (e.g., "25 400 000" or "۱ ۲۵۰ ۰۰۰")
  const spaceCandidates: ParsedPrice[] = [];
  for (const m of line.matchAll(SPACE_GROUPED_NUM_REGEX)) {
    const rawNum = m[0].trim();
    const amount = parseNumericString(rawNum);
    if (amount !== null && amount >= 1000) {
      spaceCandidates.push({ raw: rawNum, amount, unit: lineUnit });
    }
  }
  if (spaceCandidates.length > 0) {
    return pickBestCandidate(spaceCandidates);
  }

  // 5. Fallback: standalone large integer (>= 4 digits)
  const intCandidates: ParsedPrice[] = [];
  for (const m of line.matchAll(STANDALONE_INT_REGEX)) {
    const rawNum = m[0].trim();
    const amount = parseNumericString(rawNum);
    if (amount !== null && !isLikelyBarcodeOrCode(rawNum, amount)) {
      intCandidates.push({ raw: rawNum, amount, unit: lineUnit });
    }
  }
  if (intCandidates.length > 0) {
    return pickBestCandidate(intCandidates);
  }

  return null;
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
