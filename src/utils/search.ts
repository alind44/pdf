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
import { formatPriceFa, parsePriceFromLine } from './pricing';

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
 * Lists all lines containing a detected price across uploaded documents
 * so users immediately see their prices & calculated sale prices even before typing.
 */
export function listPricedLines(
  docs: ExtractedDocument[],
  maxResults = 300
): { items: CrossFileResult[]; totalFound: number } {
  const items: CrossFileResult[] = [];
  let totalFound = 0;

  for (const doc of docs) {
    if (doc.isScanned) continue;

    for (const page of doc.pages) {
      const lineItems = getPageLineItems(page);

      for (let lineIndex = 0; lineIndex < lineItems.length; lineIndex++) {
        const line = lineItems[lineIndex];
        const parsed = parsePriceFromLine(line.text, line.cells);
        if (!parsed) continue;

        totalFound++;
        if (items.length < maxResults) {
          items.push({
            id: `${doc.id}-${page.pageNumber}-${lineIndex}`,
            docId: doc.id,
            docFileName: doc.fileName,
            pageNumber: page.pageNumber,
            lineIndex,
            lineText: line.text,
            cells: line.cells,
            detectedPrice: formatPriceFa(parsed.amount, parsed.unit),
            priceAmount: parsed.amount,
            priceUnit: parsed.unit,
            matchRanges: [],
            score: 100,
          });
        }
      }
    }
  }

  return { items, totalFound };
}

/**
 * Searches across one or more extracted PDF documents by line, supporting
 * exact-phrase boost and multi-keyword AND matching (e.g. "شیر کاله").
 */
export function searchAcrossDocuments(
  docs: ExtractedDocument[],
  rawQuery: string,
  maxResults = 300
): CrossFileResult[] {
  const normalizedPhrase = normalizeQueryForSearch(rawQuery);
  const tokens = tokenizeSearchQuery(rawQuery);
  if (!normalizedPhrase || tokens.length === 0) return [];

  const results: CrossFileResult[] = [];

  for (const doc of docs) {
    if (doc.isScanned) continue;

    for (const page of doc.pages) {
      const lineItems = getPageLineItems(page);

      for (let lineIndex = 0; lineIndex < lineItems.length; lineIndex++) {
        const line = lineItems[lineIndex];
        const lineText = line.text;
        if (!lineText.trim()) continue;

        const { folded, starts, ends } = buildIndexMappedFoldedText(lineText);
        if (!folded) continue;

        const allTokensMatch = tokens.every((tok) => folded.includes(tok));
        if (!allTokensMatch) continue;

        const rawRanges: Array<{ start: number; end: number }> = [];
        let exactPhraseHit = false;

        if (folded.includes(normalizedPhrase)) {
          exactPhraseHit = true;
          let pos = 0;
          while (pos <= folded.length - normalizedPhrase.length) {
            const idx = folded.indexOf(normalizedPhrase, pos);
            if (idx === -1) break;
            rawRanges.push({
              start: starts[idx],
              end: ends[idx + normalizedPhrase.length - 1],
            });
            pos = idx + normalizedPhrase.length;
          }
        }

        for (const tok of tokens) {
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

        const parsed = parsePriceFromLine(lineText, line.cells);
        const score =
          (exactPhraseHit ? 100 : 40) +
          (parsed ? 30 : 0) +
          (line.cells.length > 1 ? 10 : 0);

        results.push({
          id: `${doc.id}-${page.pageNumber}-${lineIndex}`,
          docId: doc.id,
          docFileName: doc.fileName,
          pageNumber: page.pageNumber,
          lineIndex,
          lineText,
          cells: line.cells,
          detectedPrice: parsed ? formatPriceFa(parsed.amount, parsed.unit) : null,
          priceAmount: parsed ? parsed.amount : null,
          priceUnit: parsed ? parsed.unit : '',
          matchRanges: mergeRanges(rawRanges),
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
