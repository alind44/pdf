const PERSIAN_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

export function toPersianDigits(input: number | string): string {
  return String(input).replace(/\d/g, (digit) => PERSIAN_DIGITS[Number(digit)]);
}

export function toAsciiDigits(input: string): string {
  return input
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
}

export function formatNumberFa(value: number): string {
  return toPersianDigits(value.toLocaleString('en-US'));
}

export function formatDateFa(timestamp: number): string {
  try {
    return new Intl.DateTimeFormat('fa-IR', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(new Date(timestamp));
  } catch {
    return toPersianDigits(new Date(timestamp).toISOString().slice(0, 10));
  }
}

export function formatFileSizeFa(bytes: number): string {
  if (bytes < 1024) {
    return `${toPersianDigits(bytes)} بایت`;
  }
  const kb = bytes / 1024;
  if (kb < 1024) {
    const formatted = kb < 10 ? kb.toFixed(1) : Math.round(kb).toString();
    return `${toPersianDigits(formatted)} کیلوبایت`;
  }
  const mb = kb / 1024;
  return `${toPersianDigits(mb.toFixed(mb < 10 ? 1 : 0))} مگابایت`;
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

export function stripPdfExtension(fileName: string): string {
  return fileName.replace(/\.pdf$/i, '') || 'extracted-text';
}

const ARABIC_CHAR_REGEX = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
const LATIN_OR_DIGIT_REGEX = /[A-Za-z0-9۰-۹٠-٩]/;
const PRESENTATION_FORM_REGEX = /[\uFB50-\uFDFF\uFE70-\uFEFF]+/g;

export function hasRtlScript(text: string): boolean {
  return ARABIC_CHAR_REGEX.test(text);
}

/**
 * Returns 'rtl' whenever text contains any Persian/Arabic letter so mixed lines
 * starting with English brands (e.g. "Samsung A55 گوشی سامسونگ") stay properly right-aligned.
 */
export function getTextDirection(text: string): 'rtl' | 'ltr' {
  return ARABIC_CHAR_REGEX.test(text) ? 'rtl' : 'ltr';
}

export function isArabicOrPersianLetter(ch: string): boolean {
  return /[\u0621-\u064A\u0671-\u06D3\u06F0-\u06F9\uFB50-\uFDFF\uFE70-\uFEFF]/.test(ch);
}

export function isLatinOrDigit(ch: string): boolean {
  return LATIN_OR_DIGIT_REGEX.test(ch);
}

/**
 * Cleans Persian/English PDF text:
 * - Decodes Arabic presentation forms back to standard Unicode letters
 * - Normalizes Arabic Yeh/Kaf to Persian Yeh/Kaf
 * - Strips invisible BiDi/zero-width noise (while keeping ZWNJ \u200C)
 * - Tidies uneven spaces and spaces around punctuation
 */
export function normalizePdfPersianText(text: string): string {
  let result = text.replace(PRESENTATION_FORM_REGEX, (segment) =>
    segment.normalize('NFKC')
  );

  result = result
    .replace(/\u064A/g, '\u06CC') // Arabic Yeh -> Persian Yeh
    .replace(/\u0649/g, '\u06CC') // Alef Maksura -> Persian Yeh
    .replace(/\u0643/g, '\u06A9') // Arabic Kaf -> Persian Kaf
    .replace(/\u00A0/g, ' ') // Non-breaking space -> normal space
    .replace(/[\u200B\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '') // Strip stray BiDi marks & zero-width noise
    .replace(/\u200C{2,}/g, '\u200C') // Collapse duplicate ZWNJs
    .replace(/\s+\u200C|\u200C\s+/g, ' ') // Don't keep ZWNJ next to a real space
    .replace(/[ \t]+/g, ' ') // Uniform single space inside a cell/segment
    .replace(/ +([.,،؛:!?؟)\]}»›])/g, '$1') // No stray space before closing punct
    .replace(/([(\[{«‹]) +/g, '$1') // No stray space after opening punct
    .trim();

  return result;
}

/**
 * Folds a single character for forgiving Persian + English + digit search matching.
 * Returns empty string for ignorable diacritics/tatweel so they don't break queries.
 */
export function foldSearchChar(ch: string): string {
  if (/[\u064B-\u065F\u0670\u0640\u200B\u200E\u200F\u202A-\u202E\u2066-\u2069]/.test(ch)) {
    return '';
  }
  switch (ch) {
    case '\u064A': // ي
    case '\u0649': // ى
    case '\u06D2': // ے
      return '\u06CC'; // ی
    case '\u0643': // ك
      return '\u06A9'; // ک
    case '\u0629': // ة
      return '\u0647'; // ه
    case '\u0622': // آ
    case '\u0623': // أ
    case '\u0625': // إ
      return '\u0627'; // ا
    case '\u200C': // ZWNJ (nim-fasele)
      return ' ';
    default: {
      const code = ch.charCodeAt(0);
      if (code >= 0x06f0 && code <= 0x06f9) {
        return String(code - 0x06f0);
      }
      if (code >= 0x0660 && code <= 0x0669) {
        return String(code - 0x0660);
      }
      return ch.toLowerCase();
    }
  }
}

export function normalizeQueryForSearch(query: string): string {
  let out = '';
  for (let i = 0; i < query.length; i++) {
    const folded = foldSearchChar(query[i]);
    if (folded) {
      out += folded;
    }
  }
  return out.replace(/\s+/g, ' ').trim();
}

export function tokenizeSearchQuery(query: string): string[] {
  const normalized = normalizeQueryForSearch(query);
  if (!normalized) return [];
  const parts = normalized.split(' ').filter(Boolean);
  return Array.from(new Set(parts));
}

/**
 * Extracts the most likely price token directly from a real product/price-list line.
 * Never fabricates or modifies values; returns null when no plausible price is present.
 */
export function extractPriceFromLine(line: string): string | null {
  if (!line || !line.trim()) return null;

  // Normalize Arabic thousands separator (٬) and decimal (٫) just for matching length
  const numPattern = '[0-9۰-۹٠-٩]+(?:[.,٬،][0-9۰-۹٠-٩]{3})*(?:[.,٫][0-9۰-۹٠-٩]{1,2})?';

  // 1. Highest priority: number explicitly paired with a currency unit
  const currencyRegex = new RegExp(
    `(${numPattern})\\s*(تومان|تومن|ریال|هزار\\s*تومان|میلیون\\s*تومان|درهم|دلار|یورو|ت\\b|\\$|€)`
  );
  const currencyMatch = line.match(currencyRegex);
  if (currencyMatch) {
    return `${currencyMatch[1].trim()} ${currencyMatch[2].trim()}`;
  }

  // Currency prefix ($120, €45)
  const prefixCurrencyRegex = new RegExp(`(\\$|€)\\s*(${numPattern})`);
  const prefixMatch = line.match(prefixCurrencyRegex);
  if (prefixMatch) {
    return `${prefixMatch[1]}${prefixMatch[2].trim()}`;
  }

  // 2. Formatted thousands-separated numbers (e.g. 25,400,000 or ۴۵۰٬۰۰۰)
  const formattedRegex = /[0-9۰-۹٠-٩]{1,3}(?:[,٬.][0-9۰-۹٠-٩]{3})+(?:[.,٫][0-9۰-۹٠-٩]{1,2})?/g;
  const formattedMatches = Array.from(line.matchAll(formattedRegex)).map((m) => m[0]);
  if (formattedMatches.length > 0) {
    // Pick the one with the largest numeric value (typically price vs pack size)
    let best = formattedMatches[0];
    let bestVal = -1;
    for (const candidate of formattedMatches) {
      const clean = toAsciiDigits(candidate).replace(/[,٬.٫]/g, '');
      const val = Number(clean);
      if (!Number.isNaN(val) && val > bestVal) {
        bestVal = val;
        best = candidate;
      }
    }
    return best;
  }

  // 3. Fallback: standalone large integer (>= 4 digits, not obviously a Persian/Gregorian year alone if multiple exist)
  const intMatches = Array.from(
    line.matchAll(/(?<![A-Za-z0-9۰-۹٠-٩])[0-9۰-۹٠-٩]{4,12}(?![A-Za-z0-9۰-۹٠-٩])/g)
  ).map((m) => m[0]);

  if (intMatches.length > 0) {
    const nonYears = intMatches.filter((m) => {
      const v = Number(toAsciiDigits(m));
      return !(v >= 1390 && v <= 1415) && !(v >= 2015 && v <= 2035);
    });
    const pool = nonYears.length > 0 ? nonYears : intMatches;
    // Choose the last/largest number (in Persian RTL tables, price is usually toward the end of the line)
    return pool[pool.length - 1];
  }

  return null;
}
