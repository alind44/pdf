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

export interface IndexedRow {
  id: string;
  docId: string;
  docFileName: string;
  pageNumber: number;
  lineIndex: number;
  lineText: string;
  cells: string[];
  foldedText: string;
  productName: string;
  detectedPrice: string | null;
  priceAmount: number | null;
  priceUnit: string;
  isPriced: boolean;
  hasMultiCells: boolean;
  keywords: string[];
}

export interface SearchIndex {
  rows: IndexedRow[];
  rowsByDoc: Map<string, IndexedRow[]>;
  totalPricedByDoc: Map<string, number>;
  totalPricedAll: number;
}

const STOP_WORDS = new Set([
  'در', 'از', 'با', 'به', 'برای', 'که', 'این', 'آن', 'و', 'یا', 'را', 'تا', 'بر',
  'تومان', 'تومن', 'ریال', 'هزار', 'میلیون', 'قیمت', 'خرید', 'فروش', 'مصرف',
  'همکار', 'واحد', 'عدد', 'بسته', 'کارتن', 'ردیف', 'کد', 'نام', 'کالا', 'محصول',
  'محصولات', 'توضیحات', 'صفحه', 'تاریخ', 'لیست', 'شماره', 'جمع', 'مبلغ',
]);

const WORD_SPLIT_REGEX = /[\s،,.:؛\-–—/|()[\]]+/;
const DIGITS_ONLY_REGEX = /^[0-9۰-۹٠-٩]+$/;

/**
 * Fast text folding for indexing/matching without allocating index-map arrays.
 */
function foldTextFast(text: string): string {
  let out = '';
  let prevWasSpace = false;

  for (let i = 0; i < text.length; i++) {
    const mapped = foldSearchChar(text[i]);
    if (!mapped) continue;

    if (
      mapped === ' ' ||
      mapped === '\t' ||
      mapped === '\n' ||
      mapped === '\r' ||
      mapped === '\u00A0'
    ) {
      if (!prevWasSpace) {
        out += ' ';
        prevWasSpace = true;
      }
    } else {
      out += mapped;
      prevWasSpace = false;
    }
  }

  return out;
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

    if (
      mapped === ' ' ||
      mapped === '\t' ||
      mapped === '\n' ||
      mapped === '\r' ||
      mapped === '\u00A0'
    ) {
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

function extractLineKeywords(productName: string): string[] {
  const words = productName.split(WORD_SPLIT_REGEX);
  const seen = new Set<string>();
  const keywords: string[] = [];

  for (const raw of words) {
    const w = raw.trim();
    if (w.length < 3) continue;
    if (DIGITS_ONLY_REGEX.test(w)) continue;
    const lower = w.toLowerCase();
    if (STOP_WORDS.has(lower)) continue;
    if (seen.has(lower)) continue;
    seen.add(lower);
    keywords.push(w);
  }

  return keywords;
}

/**
 * Precomputes folded search strings, parsed prices, product names, and keywords
 * ONCE when PDF documents load/update so keystroke search stays instantaneous.
 */
export function buildSearchIndex(docs: ExtractedDocument[]): SearchIndex {
  const rows: IndexedRow[] = [];
  const rowsByDoc = new Map<string, IndexedRow[]>();
  const totalPricedByDoc = new Map<string, number>();
  let totalPricedAll = 0;

  for (const doc of docs) {
    if (doc.isScanned) continue;

    const docRows: IndexedRow[] = [];
    let docPriced = 0;

    for (const page of doc.pages) {
      const lineItems = getPageLineItems(page);

      for (let lineIndex = 0; lineIndex < lineItems.length; lineIndex++) {
        const line = lineItems[lineIndex];
        const lineText = line.text;
        if (!lineText.trim()) continue;

        const foldedText = foldTextFast(lineText);
        if (!foldedText) continue;

        const parsed = parsePriceFromLine(lineText, line.cells);
        const productName = extractProductName(lineText, line.cells, parsed);
        const isPriced = parsed !== null;

        if (isPriced) {
          docPriced++;
          totalPricedAll++;
        }

        const indexed: IndexedRow = {
          id: `${doc.id}-${page.pageNumber}-${lineIndex}`,
          docId: doc.id,
          docFileName: doc.fileName,
          pageNumber: page.pageNumber,
          lineIndex,
          lineText,
          cells: line.cells,
          foldedText,
          productName,
          detectedPrice: parsed ? formatPriceFa(parsed.amount, parsed.unit) : null,
          priceAmount: parsed ? parsed.amount : null,
          priceUnit: parsed ? parsed.unit : '',
          isPriced,
          hasMultiCells: line.cells.length > 1,
          keywords: isPriced ? extractLineKeywords(productName) : [],
        };

        rows.push(indexed);
        docRows.push(indexed);
      }
    }

    rowsByDoc.set(doc.id, docRows);
    totalPricedByDoc.set(doc.id, docPriced);
  }

  return { rows, rowsByDoc, totalPricedByDoc, totalPricedAll };
}

function getScopedRows(
  index: SearchIndex,
  docId?: string | 'all'
): { rows: IndexedRow[]; totalPriced: number } {
  if (docId && docId !== 'all') {
    return {
      rows: index.rowsByDoc.get(docId) ?? [],
      totalPriced: index.totalPricedByDoc.get(docId) ?? 0,
    };
  }
  return {
    rows: index.rows,
    totalPriced: index.totalPricedAll,
  };
}

/**
 * Instant indexed row listing with optional single-document scoping.
 */
export function listIndexedRows(
  index: SearchIndex,
  options?: { docId?: string | 'all'; onlyPriced?: boolean; maxResults?: number }
): { items: CrossFileResult[]; totalFound: number; totalPriced: number } {
  const onlyPriced = options?.onlyPriced ?? true;
  const maxResults = options?.maxResults ?? 150;
  const { rows, totalPriced } = getScopedRows(index, options?.docId);

  const items: CrossFileResult[] = [];
  let totalFound = 0;

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (onlyPriced && !row.isPriced) continue;

    totalFound++;
    if (items.length < maxResults) {
      items.push({
        id: row.id,
        docId: row.docId,
        docFileName: row.docFileName,
        pageNumber: row.pageNumber,
        lineIndex: row.lineIndex,
        productName: row.productName,
        lineText: row.lineText,
        cells: row.cells,
        detectedPrice: row.detectedPrice,
        priceAmount: row.priceAmount,
        priceUnit: row.priceUnit,
        matchRanges: [],
        score: row.isPriced ? 100 : 10,
      });
    }
  }

  return { items, totalFound, totalPriced };
}

/**
 * Instant pre-indexed word-by-word search (AND across all keywords in any order),
 * optionally scoped to a single PDF list. Highlight ranges are computed ONLY for
 * the visible sliced results.
 */
export function searchIndexedRows(
  index: SearchIndex,
  rawQuery: string,
  options?: { docId?: string | 'all'; onlyPriced?: boolean; maxResults?: number }
): { items: CrossFileResult[]; totalFound: number } {
  const normalizedPhrase = normalizeQueryForSearch(rawQuery);
  const tokens = tokenizeSearchQuery(rawQuery);
  if (!normalizedPhrase || tokens.length === 0) {
    return { items: [], totalFound: 0 };
  }

  const onlyPriced = options?.onlyPriced ?? false;
  const maxResults = options?.maxResults ?? 150;
  const { rows } = getScopedRows(index, options?.docId);

  const matched: Array<{ row: IndexedRow; score: number }> = [];
  const tokenCount = tokens.length;

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (onlyPriced && !row.isPriced) continue;

    const folded = row.foldedText;
    let allMatch = true;
    for (let t = 0; t < tokenCount; t++) {
      if (!folded.includes(tokens[t])) {
        allMatch = false;
        break;
      }
    }
    if (!allMatch) continue;

    const exactPhraseHit =
      tokenCount === 1 || folded.includes(normalizedPhrase);
    const score =
      (exactPhraseHit ? 100 : 50) +
      (row.isPriced ? 35 : 0) +
      (row.hasMultiCells ? 10 : 0);

    matched.push({ row, score });
  }

  matched.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.row.docFileName !== b.row.docFileName) {
      return a.row.docFileName.localeCompare(b.row.docFileName, 'fa');
    }
    if (a.row.pageNumber !== b.row.pageNumber) {
      return a.row.pageNumber - b.row.pageNumber;
    }
    return a.row.lineIndex - b.row.lineIndex;
  });

  const totalFound = matched.length;
  const limit = Math.min(totalFound, maxResults);
  const items: CrossFileResult[] = new Array(limit);

  for (let i = 0; i < limit; i++) {
    const { row, score } = matched[i];
    items[i] = {
      id: row.id,
      docId: row.docId,
      docFileName: row.docFileName,
      pageNumber: row.pageNumber,
      lineIndex: row.lineIndex,
      productName: row.productName,
      lineText: row.lineText,
      cells: row.cells,
      detectedPrice: row.detectedPrice,
      priceAmount: row.priceAmount,
      priceUnit: row.priceUnit,
      matchRanges: findTokenHighlightRanges(row.productName, tokens),
      score,
    };
  }

  return { items, totalFound };
}

/**
 * Instant frequent product keyword extraction from the precomputed index.
 */
export function extractKeywordsFromIndex(
  index: SearchIndex,
  options?: { docId?: string | 'all'; limit?: number }
): string[] {
  const limit = options?.limit ?? 10;
  const { rows } = getScopedRows(index, options?.docId);
  const counts = new Map<string, number>();

  for (let i = 0; i < rows.length; i++) {
    const kws = rows[i].keywords;
    for (let k = 0; k < kws.length; k++) {
      const w = kws[k];
      counts.set(w, (counts.get(w) ?? 0) + 1);
    }
  }

  return Array.from(counts.entries())
    .filter(([, count]) => count >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([word]) => word);
}

/**
 * Backward-compatible wrappers (delegate to the fast indexed helpers).
 */
export function listPricedLines(
  docs: ExtractedDocument[],
  options?: { onlyPriced?: boolean; maxResults?: number }
): { items: CrossFileResult[]; totalFound: number; totalPriced: number } {
  return listIndexedRows(buildSearchIndex(docs), options);
}

export function searchAcrossDocuments(
  docs: ExtractedDocument[],
  rawQuery: string,
  options?: { onlyPriced?: boolean; maxResults?: number }
): CrossFileResult[] {
  return searchIndexedRows(buildSearchIndex(docs), rawQuery, options).items;
}

export function extractFrequentKeywords(
  docs: ExtractedDocument[],
  limit = 10
): string[] {
  return extractKeywordsFromIndex(buildSearchIndex(docs), { limit });
}
