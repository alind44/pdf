import type { ExtractedDocument } from '../types/pdf';
import { toAsciiDigits } from './persian';

export interface PdfQualityReport {
  isLikelyGarbled: boolean;
  isLikelyReversed: boolean;
  hasMalformedNumbers: boolean;
  issuesCount: number;
}

// Common Persian header/body words stored backwards inside non-standard PDF text layers
const REVERSED_WORD_PATTERNS = [
  'تمیق', // قیمت
  'لاک حرش', // شرح کالا
  'فیدر', // ردیف
  'داتعت', // تعداد
  'خیرخت', // تاریخ
  'خییرات', // تاریخ
  'اتمر', // ردیف/مرتب
  'دیرخ', // خرید
  'شورف', // فروش
  'حرش', // شرح
  'غلبم', // مبلغ
  'عمج', // جمع
];

/**
 * Detects Persian PDFs whose internal font /ToUnicode map is broken or stored visually reversed.
 * Such PDFs look perfectly readable as rendered images, even though raw extracted text is scrambled.
 */
export function assessPdfTextQuality(doc: ExtractedDocument): PdfQualityReport {
  if (doc.isScanned || !doc.fullText) {
    return {
      isLikelyGarbled: false,
      isLikelyReversed: false,
      hasMalformedNumbers: false,
      issuesCount: 0,
    };
  }

  const sample = doc.fullText.slice(0, 12000);
  const asciiSample = toAsciiDigits(sample);
  let issuesCount = 0;

  // 1. Check reversed Persian words
  let reversedWordHits = 0;
  for (const w of REVERSED_WORD_PATTERNS) {
    if (sample.includes(w)) reversedWordHits++;
  }

  // 2. Check reversed Persian/Gregorian dates like "82/90/5041" (1405/09/28 reversed)
  const reversedDateMatches = asciiSample.match(/\b\d{2}\/\d{2}\/\d041\b/g) ?? [];
  const isLikelyReversed = reversedWordHits >= 1 || reversedDateMatches.length > 0;
  if (isLikelyReversed) issuesCount += reversedWordHits + reversedDateMatches.length;

  // 3. Check malformed truncated thousands numbers like "11,600,00" or letters glued into numbers ("و3,40,000")
  const malformedCommaMatches =
    asciiSample.match(/\b\d{1,3},\d{3},\d{1,2}\b(?!\d)/g) ?? [];
  const letterGluedPriceMatches =
    sample.match(/[\u0600-\u06FF]\d{1,3},\d{2,3},\d{3}/g) ?? [];
  const hasMalformedNumbers =
    malformedCommaMatches.length > 0 || letterGluedPriceMatches.length > 0;
  if (hasMalformedNumbers) {
    issuesCount += malformedCommaMatches.length + letterGluedPriceMatches.length;
  }

  // 4. Check digits glued inside Persian words (classic broken /ToUnicode map, e.g. "5لخس", "5راس")
  const digitInsidePersianWord =
    asciiSample.match(/(?:[\u0600-\u06FF]{2,}\d[\u0600-\u06FF]{1,}|\d[\u0600-\u06FF]{2,})/g) ?? [];
  const digitWordNoise = digitInsidePersianWord.filter(
    (tok) =>
      !/^(?:\d+(?:تومان|ریال|عدد|بسته|متر|کیلو|گرم|سانت|میلی|میلیمتری|اینچ|ماه|روز|سال|صفحه|وات|ولت|آمپر|دندانه|لیتر|لیتری|دنده|فیش|پین|خار|پژو|سمند|تیپ))$/.test(
        tok
      )
  );
  if (digitWordNoise.length >= 3) {
    issuesCount += 2;
  }

  // 5. Check impossible doubled-shin / garbled endings common in broken Iranian fonts
  const brokenFontTokens =
    sample.match(/(?:ششد|فرششا|صضرت|هششماد|(?<!ا)ستعلا(?!م)|اعسق|حخچک|اتمر)/g) ?? [];
  if (brokenFontTokens.length >= 2) {
    issuesCount += 2;
  }

  const isLikelyGarbled =
    isLikelyReversed ||
    hasMalformedNumbers ||
    digitWordNoise.length >= 4 ||
    brokenFontTokens.length >= 2;

  return {
    isLikelyGarbled,
    isLikelyReversed,
    hasMalformedNumbers,
    issuesCount,
  };
}
