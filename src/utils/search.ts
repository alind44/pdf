import type {
  CrossFileResult,
  ExtractedDocument,
  ExtractedPage,
  SearchMatch,
} from '../types/pdf';
import {
  foldSearchChar,
  normalizeQueryForSearch,
  tokenizeSearchQuery,
} from './persian';
import {
  extractProductName,
  formatPriceFa,
  parsePriceFromLine,
} from './pricing';

export interface SearchResultBundle {
  normalizedQuery: string;
  matches: SearchMatch[];
  matchesByPage: Map<number, SearchMatch[]>;
}

function buildIndexMappedFoldedText(text: string): {
  folded: string;
  starts: number[];
  ends: number[];
} {
  let folded = '';
  const starts: number[] = [];
  const ends: number[] = [];
  let prevWasSpace = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const mapped = foldSearchChar(ch);
    if (!mapped) continue;

    if (/\s/.test(mapped)) {
      if (prevWasSpace) {
        if (ends.length > 0) {
          ends[ends.length - 1] = i + 1;
        }
        continue;
      }
      folded += ' ';
      starts.push(i);
      ends.push(i + 1);
      prevWasSpace = true;
    } else {
      for (let j = 0; j < mapped.length; j++) {
        folded += mapped[j];
        starts.push(i);
        ends.push(i + 1);
      }
      prevWasSpace = false;
    }
  }

  return { folded, starts, ends };
}

function mergeRanges(
  ranges: Array<{ start: number; end: number }>
): Array<{ start: number; end: number }> {
  if (ranges.length <= 1) return ranges;
  const sorted = [...ranges].sort((a, b) => a.start - b.start);
  const merged: Array<{ start: number; end: number }> = [sorted[0]];
  for (let i = 1; i < sorted.length; i++) {
    const last = merged[merged.length - 1];
    const curr = sorted[i];
    if (curr.start <= last.end) {
      last.end = Math.max(last.end, curr.end);
    } else {
      merged.push(curr);
    }
  }
  return merged;
}

export function findTokenHighlightRanges(
  text: string,
  tokens: string[]
): Array<{ start: number; end: number }> {
  if (!text || tokens.length === 0) return [];
  const { folded, starts, ends } = buildIndexMappedFoldedText(text);
  if (!folded) return [];

  const rawRanges: Array<{ start: number; end: number }> = [];
  for (const tok of tokens) {
    if (!tok) continue;
    let pos = 0;
    while (pos <= folded.length - tok.length) {
      const idx = folded.indexOf(tok, pos);
      if (idx === -1) break;
      rawRanges.push({
        start: starts[idx],
        end: ends[idx + tok.length - 1],
      });
      pos = idx + tok.length;
    }
  }

  return mergeRanges(rawRanges);
}

export function findMatchesInPages(
  pages: ExtractedPage[],
  rawQuery: string
): SearchResultBundle {
  const normalizedQuery = normalizeQueryForSearch(rawQuery);
  const matches: SearchMatch[] = [];
  const matchesByPage = new Map<number, SearchMatch[]>();

  if (!normalizedQuery) {
    return { normalizedQuery: '', matches, matchesByPage };
  }

  let globalIndex = 0;

  for (const page of pages) {
    if (!page.text) continue;
    const { folded, starts, ends } = buildIndexMappedFoldedText(page.text);
    if (!folded) continue;

    const pageMatches: SearchMatch[] = [];
    let searchFrom = 0;

    while (searchFrom <= folded.length - normalizedQuery.length) {
      const idx = folded.indexOf(normalizedQuery, searchFrom);
      if (idx === -1) break;

      const origStart = starts[idx];
      const origEnd = ends[idx + normalizedQuery.length - 1];

      const match: SearchMatch = {
        globalIndex,
        pageNumber: page.pageNumber,
        start: origStart,
        end: origEnd,
      };
      matches.push(match);
      pageMatches.push(match);
      globalIndex++;

      searchFrom = idx + normalizedQuery.length;
    }

    if (pageMatches.length > 0) {
      matchesByPage.set(page.pageNumber, pageMatches);
    }
  }

  return { normalizedQuery, matches, matchesByPage };
}

function getPageLineItems(page: ExtractedPage) {
  return page.lines && page.lines.length > 0
    ? page.lines
    : page.text
        .split('\n')
        .filter((l) => l.trim().length > 0)
        .map((l) => ({ text: l, cells: [l], gapBefore: 0 }));
}

/**
 * Lists extracted product rows (either only rows with detected prices, or all rows)
 * with cleanly separated product name, purchase price, and sale price support.
 */
export function listPricedLines(
  docs: ExtractedDocument[],
  options?: { onlyPriced?: boolean; maxResults?: number }
): { items: CrossFileResult[]; totalFound: number; totalPriced: number } {
  const onlyPriced = options?.onlyPriced ?? true;
  const maxResults = options?.maxResults ?? 400;

  const items: CrossFileResult[] = [];
  let totalFound = 0;
  let totalPriced = 0;

  for (const doc of docs) {
    if (doc.isScanned) continue;

    for (const page of doc.pages) {
      const lineItems = getPageLineItems(page);

      for (let lineIndex = 0; lineIndex < lineItems.length; lineIndex++) {
        const line = lineItems[lineIndex];
        if (!line.text.trim()) continue;

        const parsed = parsePriceFromLine(line.text, line.cells);
        if (parsed) totalPriced++;

        if (onlyPriced && !parsed) continue;

        totalFound++;
        if (items.length < maxResults) {
          const productName = extractProductName(line.text, line.cells, parsed);
          items.push({
            id: `${doc.id}-${page.pageNumber}-${lineIndex}`,
            docId: doc.id,
            docFileName: doc.fileName,
            pageNumber: page.pageNumber,
            lineIndex,
            productName,
            lineText: line.text,
            cells: line.cells,
            detectedPrice: parsed ? formatPriceFa(parsed.amount, parsed.unit) : null,
            priceAmount: parsed ? parsed.amount : null,
            priceUnit: parsed ? parsed.unit : '',
            matchRanges: [],
            score: parsed ? 100 : 10,
          });
        }
      }
    }
  }

  return { items, totalFound, totalPriced };
}

/**
 * Word-by-word cross-file search (AND across all keywords in any order),
 * highlighting every matched word directly inside the separated product name.
 */
export function searchAcrossDocuments(
  docs: ExtractedDocument[],
  rawQuery: string,
  options?: { onlyPriced?: boolean; maxResults?: number }
): CrossFileResult[] {
  const normalizedPhrase = normalizeQueryForSearch(rawQuery);
  const tokens = tokenizeSearchQuery(rawQuery);
  if (!normalizedPhrase || tokens.length === 0) return [];

  const onlyPriced = options?.onlyPriced ?? false;
  const maxResults = options?.maxResults ?? 400;

  const results: CrossFileResult[] = [];

  for (const doc of docs) {
    if (doc.isScanned) continue;

    for (const page of doc.pages) {
      const lineItems = getPageLineItems(page);

      for (let lineIndex = 0; lineIndex < lineItems.length; lineIndex++) {
        const line = lineItems[lineIndex];
        const lineText = line.text;
        if (!lineText.trim()) continue;

        const { folded } = buildIndexMappedFoldedText(lineText);
        if (!folded) continue;

        // Every word in query must match anywhere on this row (order-independent)
        const allTokensMatch = tokens.every((tok) => folded.includes(tok));
        if (!allTokensMatch) continue;

        const parsed = parsePriceFromLine(lineText, line.cells);
        if (onlyPriced && !parsed) continue;

        const productName = extractProductName(lineText, line.cells, parsed);
        const matchRanges = findTokenHighlightRanges(productName, tokens);

        const exactPhraseHit = folded.includes(normalizedPhrase);
        const score =
          (exactPhraseHit ? 100 : 50) +
          (parsed ? 35 : 0) +
          (line.cells.length > 1 ? 10 : 0);

        results.push({
          id: `${doc.id}-${page.pageNumber}-${lineIndex}`,
          docId: doc.id,
          docFileName: doc.fileName,
          pageNumber: page.pageNumber,
          lineIndex,
          productName,
          lineText,
          cells: line.cells,
          detectedPrice: parsed ? formatPriceFa(parsed.amount, parsed.unit) : null,
          priceAmount: parsed ? parsed.amount : null,
          priceUnit: parsed ? parsed.unit : '',
          matchRanges,
          score,
        });
      }
    }
  }

  results.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.docFileName !== b.docFileName) return a.docFileName.localeCompare(b.docFileName, 'fa');
    if (a.pageNumber !== b.pageNumber) return a.pageNumber - b.pageNumber;
    return a.lineIndex - b.lineIndex;
  });

  return results.slice(0, maxResults);
}

const STOP_WORDS = new Set([
  'در', 'از', 'با', 'به', 'برای', 'که', 'این', 'آن', 'و', 'یا', 'را', 'تا', 'بر',
  'تومان', 'تومن', 'ریال', 'هزار', 'میلیون', 'قیمت', 'خرید', 'فروش', 'مصرف',
  'همکار', 'واحد', 'عدد', 'بسته', 'کارتن', 'ردیف', 'کد', 'نام', 'کالا', 'محصول',
  'محصولات', 'توضیحات', 'صفحه', 'تاریخ', 'لیست', 'شماره', 'جمع', 'مبلغ',
]);

/**
 * Extracts real frequent product words from the user's uploaded PDFs
 * so they can filter their price list word-by-word with a single tap.
 */
export function extractFrequentKeywords(
  docs: ExtractedDocument[],
  limit = 10
): string[] {
  const counts = new Map<string, number>();

  for (const doc of docs) {
    if (doc.isScanned) continue;
    for (const page of doc.pages) {
      const lineItems = getPageLineItems(page);
      for (const line of lineItems) {
        const parsed = parsePriceFromLine(line.text, line.cells);
        if (!parsed) continue;
        const name = extractProductName(line.text, line.cells, parsed);
        const words = name.split(/[\s،,.:؛\-–—/|()[\]]+/);
        const seenInLine = new Set<string>();
        for (const raw of words) {
          const w = raw.trim();
          if (w.length < 3) continue;
          if (/^[0-9۰-۹٠-٩]+$/.test(w)) continue;
          const lower = w.toLowerCase();
          if (STOP_WORDS.has(lower)) continue;
          if (seenInLine.has(lower)) continue;
          seenInLine.add(lower);
          counts.set(w, (counts.get(w) ?? 0) + 1);
        }
      }
    }
  }

  return Array.from(counts.entries())
    .filter(([, count]) => count >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([word]) => word);
}
