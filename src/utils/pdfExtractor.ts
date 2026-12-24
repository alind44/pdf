import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { ExtractedDocument, ExtractedLine, ExtractedPage } from '../types/pdf';
import {
  countWords,
  hasRtlScript,
  isArabicOrPersianLetter,
  isLatinOrDigit,
  normalizePdfPersianText,
  stripPdfExtension,
  toPersianDigits,
} from './persian';
import { repairBrokenPdfToUnicode } from './pdfFontRepair';

function resolveWorkerUrl(): string {
  if (typeof window === 'undefined') return pdfWorkerUrl;
  try {
    return new URL(pdfWorkerUrl, window.location.href).href;
  } catch {
    return pdfWorkerUrl;
  }
}

pdfjsLib.GlobalWorkerOptions.workerSrc = resolveWorkerUrl();

/** Bump whenever PDF BiDi / spacing / font-repair reconstruction improves to refresh cached docs */
export const CURRENT_EXTRACTOR_VERSION = 3;

interface RawTextChunk {
  str: string;
  isSpaceOnly: boolean;
  hadLeadingSpace: boolean;
  hadTrailingSpace: boolean;
  x: number;
  endX: number;
  y: number;
  centerY: number;
  fontSize: number;
  height: number;
  width: number;
  hasEOL: boolean;
  streamIndex: number;
}

interface TextLine {
  centerY: number;
  height: number;
  chunks: RawTextChunk[];
}

function isPunctuationLeading(s: string): boolean {
  return /^[.,،؛:!?؟)\]}»›%٪]/.test(s);
}

function isPunctuationTrailing(s: string): boolean {
  return /^[(\[{«‹]/.test(s) || /[(\[{«‹]$/.test(s);
}

function isPureLtrToken(s: string): boolean {
  // Contains Latin letters or digits and NO Persian/Arabic letters
  if (hasRtlScript(s)) return false;
  return /[A-Za-z0-9۰-۹٠-٩]/.test(s);
}

function isNeutralConnector(s: string): boolean {
  // Connectors like "-", "/", "+", "×", "." between two LTR chunks stay in the same LTR run
  return /^[-–—/+×x.,:()[\]]+$/.test(s.trim());
}

function needsScriptBoundarySpace(prevStr: string, nextStr: string): boolean {
  if (!prevStr || !nextStr) return false;
  const lastCh = prevStr[prevStr.length - 1];
  const firstCh = nextStr[0];
  if (!lastCh || !firstCh) return false;

  const prevIsAr = isArabicOrPersianLetter(lastCh);
  const nextIsAr = isArabicOrPersianLetter(firstCh);
  const prevIsLatNum = isLatinOrDigit(lastCh);
  const nextIsLatNum = isLatinOrDigit(firstCh);

  return (prevIsAr && nextIsLatNum) || (prevIsLatNum && nextIsAr);
}

/**
 * Inside a single RTL cell, consecutive LTR chunks (e.g. "Samsung", "Galaxy", "A55", "256GB")
 * were reversed when the line was sorted right-to-left.
 * Group contiguous LTR runs and sort each run left-to-right to restore natural reading order.
 */
function reorderLtrRunsInsideRtlCell(chunks: RawTextChunk[]): RawTextChunk[] {
  const result: RawTextChunk[] = [];
  let i = 0;

  while (i < chunks.length) {
    const chunk = chunks[i];
    if (chunk.isSpaceOnly) {
      result.push(chunk);
      i++;
      continue;
    }

    const trimmed = chunk.str.trim();
    if (isPureLtrToken(trimmed)) {
      let j = i;
      const run: RawTextChunk[] = [];

      while (j < chunks.length) {
        const c = chunks[j];
        if (c.isSpaceOnly) {
          // Include space inside run only if another LTR/connector follows
          let k = j + 1;
          while (k < chunks.length && chunks[k].isSpaceOnly) k++;
          if (k < chunks.length && isPureLtrToken(chunks[k].str.trim())) {
            run.push(c);
            j++;
            continue;
          }
          break;
        }
        const t = c.str.trim();
        if (isPureLtrToken(t)) {
          run.push(c);
          j++;
        } else if (isNeutralConnector(t)) {
          // Keep connector in LTR run if followed by an LTR token
          let k = j + 1;
          while (k < chunks.length && chunks[k].isSpaceOnly) k++;
          if (k < chunks.length && isPureLtrToken(chunks[k].str.trim())) {
            run.push(c);
            j++;
          } else {
            break;
          }
        } else {
          break;
        }
      }

      const visibleCount = run.filter((c) => !c.isSpaceOnly).length;
      if (visibleCount > 1) {
        // Restore left-to-right order inside this English/number phrase
        const orderedRun = [...run].sort((a, b) => {
          const diff = a.x - b.x;
          if (Math.abs(diff) > 0.5) return diff;
          return a.streamIndex - b.streamIndex;
        });
        result.push(...orderedRun);
      } else {
        result.push(...run);
      }
      i = j;
    } else {
      result.push(chunk);
      i++;
    }
  }

  return result;
}

function joinCellChunks(
  chunks: RawTextChunk[],
  isRtlLine: boolean
): string {
  const ordered = isRtlLine ? reorderLtrRunsInsideRtlCell(chunks) : chunks;
  let text = '';
  let prevVisible: RawTextChunk | null = null;
  let hadSpaceBetween = false;

  for (const chunk of ordered) {
    if (chunk.isSpaceOnly) {
      hadSpaceBetween = true;
      continue;
    }

    const str = chunk.str.trim();
    if (!str) continue;

    if (prevVisible === null) {
      text = str;
      prevVisible = chunk;
      hadSpaceBetween = false;
      continue;
    }

    // Distance between chunks regardless of direction (since LTR runs may be reordered inside RTL cells)
    const ltrGap = chunk.x - prevVisible.endX;
    const rtlGap = prevVisible.x - chunk.endX;
    const sameLtrRun =
      isPureLtrToken(prevVisible.str.trim()) && isPureLtrToken(str);

    const gap =
      !isRtlLine || sameLtrRun ? ltrGap : Math.max(rtlGap, ltrGap);

    const fontRef = Math.max(Math.min(prevVisible.fontSize, chunk.fontSize), 6.5);
    const hasExplicitSpace =
      hadSpaceBetween ||
      prevVisible.hadTrailingSpace ||
      chunk.hadLeadingSpace;

    const leadingPunct = isPunctuationLeading(str);
    const trailingPunct = isPunctuationTrailing(text);
    const scriptBoundary = needsScriptBoundarySpace(text, str);

    // Tight kerning / split Persian letters remain joined; real word gaps get exactly 1 space
    const needsSpace =
      hasExplicitSpace ||
      gap > fontRef * 0.16 ||
      (scriptBoundary && gap > -fontRef * 0.2);

    if (
      needsSpace &&
      !(leadingPunct && gap <= fontRef * 0.45) &&
      !(trailingPunct && gap <= fontRef * 0.45)
    ) {
      if (!text.endsWith(' ')) {
        text += ' ';
      }
      text += str;
    } else {
      text += str;
    }

    prevVisible = chunk;
    hadSpaceBetween = false;
  }

  const normalized = normalizePdfPersianText(text);
  return isRtlLine ? fixMirroredRtlParens(normalized) : normalized;
}

function buildLineCells(rawChunks: RawTextChunk[], isRtlLine: boolean): ExtractedLine | null {
  if (rawChunks.length === 0) return null;

  const sorted = [...rawChunks].sort((a, b) => {
    if (isRtlLine) {
      const diff = b.endX - a.endX;
      if (Math.abs(diff) > 0.5) return diff;
      return a.streamIndex - b.streamIndex;
    }
    const diff = a.x - b.x;
    if (Math.abs(diff) > 0.5) return diff;
    return a.streamIndex - b.streamIndex;
  });

  // Partition line into table cells based on wide horizontal gaps
  const cellGroups: RawTextChunk[][] = [];
  let currentGroup: RawTextChunk[] = [];
  let prevVisible: RawTextChunk | null = null;
  let maxSpaceWidthBetween = 0;

  for (const chunk of sorted) {
    if (chunk.isSpaceOnly) {
      maxSpaceWidthBetween = Math.max(maxSpaceWidthBetween, chunk.width);
      currentGroup.push(chunk);
      continue;
    }

    if (!chunk.str.trim()) continue;

    if (prevVisible !== null) {
      const gap = isRtlLine
        ? prevVisible.x - chunk.endX
        : chunk.x - prevVisible.endX;

      const fontRef = Math.max(Math.min(prevVisible.fontSize, chunk.fontSize), 6.5);
      const effectiveGap = Math.max(gap, maxSpaceWidthBetween);

      // Wide gap => real table/price column separator (avoids splitting justified text)
      if (effectiveGap > fontRef * 1.48) {
        if (currentGroup.some((c) => !c.isSpaceOnly)) {
          cellGroups.push(currentGroup);
        }
        currentGroup = [];
      }
    }

    currentGroup.push(chunk);
    prevVisible = chunk;
    maxSpaceWidthBetween = 0;
  }

  if (currentGroup.some((c) => !c.isSpaceOnly)) {
    cellGroups.push(currentGroup);
  }

  const cells = cellGroups
    .map((group) => {
      // If a cell contains vertically merged wrapped sub-lines (tagged via streamIndex shift),
      // read top sub-line first, then middle, then bottom sub-line.
      const hasVerticalParts = group.some((c) => Math.abs(c.streamIndex) >= 25000);
      if (!hasVerticalParts) {
        return joinCellChunks(group, isRtlLine);
      }
      const tiers = new Map<number, RawTextChunk[]>();
      for (const c of group) {
        const tier = c.streamIndex < -25000 ? -1 : c.streamIndex > 25000 ? 1 : 0;
        let list = tiers.get(tier);
        if (!list) {
          list = [];
          tiers.set(tier, list);
        }
        list.push(c);
      }
      return [-1, 0, 1]
        .filter((t) => tiers.has(t))
        .map((t) => joinCellChunks(tiers.get(t)!, isRtlLine))
        .filter((s) => s.length > 0)
        .join(' ')
        .replace(/ {2,}/g, ' ')
        .trim();
    })
    .filter((c) => c.length > 0);

  if (cells.length === 0) return null;

  const text = cells.length > 1 ? cells.join('   ') : cells[0];

  return {
    text,
    cells,
    gapBefore: 0,
  };
}

const TRUNCATED_PRICE_RE = /^[0-9۰-۹٠-٩]{1,3}(?:[,٬][0-9۰-۹٠-٩]{3})*,([0-9۰-۹٠-٩]{0,2})$/;
const SHORT_DIGITS_RE = /^[0-9۰-۹٠-٩]{1,3}$/;

/**
 * Repairs mirrored RTL parentheses left reversed by visual-to-logical PDF extraction,
 * e.g. "بزرگ)چپ(405" -> "بزرگ (چپ) 405" and "گیربکس)قیفی(VISIUN" -> "گیربکس (قیفی) VISIUN".
 */
function fixMirroredRtlParens(text: string): string {
  if (!text.includes(')') || !text.includes('(')) return text;
  // Swap ")" ... "(" only when ")" appears outside any open "(" group
  let depth = 0;
  let hasReversed = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '(') depth++;
    else if (ch === ')') {
      if (depth === 0) {
        hasReversed = true;
        break;
      }
      depth--;
    }
  }
  if (!hasReversed) return text;

  const swapped = text.replace(
    /\)\s*([^()]+?)\s*\(/g,
    (match, inner: string, offset: number, full: string) => {
      const before = offset > 0 ? full[offset - 1] : '';
      const after =
        offset + match.length < full.length ? full[offset + match.length] : '';
      const padBefore = before && !/[\s([{\-–—/+]/.test(before) ? ' ' : '';
      const padAfter = after && !/[\s.,،؛:!?؟)\]}\-–—/+]/.test(after) ? ' ' : '';
      return `${padBefore}(${inner.trim()})${padAfter}`;
    }
  );
  return swapped.replace(/ {2,}/g, ' ').trim();
}

/**
 * Stitches narrow-column comma-formatted prices that wrapped onto two stacked lines,
 * e.g. "11,600,00" directly above "0" -> "11,600,000", "215,984,9" + "92" -> "215,984,992".
 * Also centers the stitched chunk's Y coordinate so it aligns with its table row midline.
 */
function stitchWrappedPriceChunks(chunks: RawTextChunk[]): RawTextChunk[] {
  const used = new Set<number>();

  for (let i = 0; i < chunks.length; i++) {
    if (used.has(i)) continue;
    const top = chunks[i];
    if (top.isSpaceOnly) continue;

    const topText = top.str.trim();
    const match = TRUNCATED_PRICE_RE.exec(topText);
    if (!match) continue;

    const missingDigits = 3 - match[1].length;
    let bestIdx = -1;
    let bestDist = Infinity;

    for (let j = 0; j < chunks.length; j++) {
      if (i === j || used.has(j)) continue;
      const bot = chunks[j];
      if (bot.isSpaceOnly) continue;

      const botText = bot.str.trim();
      if (botText.length !== missingDigits || !SHORT_DIGITS_RE.test(botText)) continue;

      const dy = top.centerY - bot.centerY;
      if (dy < 4 || dy > top.fontSize * 1.9) continue;

      // Must sit directly beneath the same column width
      const inColumn = bot.x >= top.x - 10 && bot.endX <= top.endX + 10;
      if (!inColumn) continue;

      if (dy < bestDist) {
        bestDist = dy;
        bestIdx = j;
      }
    }

    if (bestIdx !== -1) {
      const bot = chunks[bestIdx];
      top.str = topText + bot.str.trim();
      top.hadTrailingSpace = bot.hadTrailingSpace;
      top.centerY = (top.centerY + bot.centerY) / 2;
      used.add(bestIdx);
    }
  }

  return used.size === 0 ? chunks : chunks.filter((_, idx) => !used.has(idx));
}

function getLineHorizontalBounds(line: TextLine): { minX: number; maxX: number } {
  let minX = Infinity;
  let maxX = -Infinity;
  for (const c of line.chunks) {
    if (c.isSpaceOnly) continue;
    if (c.x < minX) minX = c.x;
    if (c.endX > maxX) maxX = c.endX;
  }
  return { minX, maxX };
}

function isMultiColumnTableAnchor(line: TextLine): boolean {
  const visible = line.chunks.filter((c) => !c.isSpaceOnly && c.str.trim().length > 0);
  if (visible.length < 3) return false;
  const sorted = [...visible].sort((a, b) => a.x - b.x);
  let wideGaps = 0;
  for (let i = 1; i < sorted.length; i++) {
    const refFont = Math.max(Math.min(sorted[i - 1].fontSize, sorted[i].fontSize), 6.5);
    if (sorted[i].x - sorted[i - 1].endX > refFont * 1.48) {
      wideGaps++;
    }
  }
  return wideGaps >= 2;
}

/**
 * Merges 2-line wrapped cell text (such as a product description wrapping above and below
 * the vertical center of a table row) back onto its parent table row so each product
 * stays intact on a single searchable row.
 */
function mergeWrappedTableCellLines(rawLines: TextLine[]): TextLine[] {
  if (rawLines.length < 2) return rawLines;

  const isAnchor = rawLines.map((l) => isMultiColumnTableAnchor(l));
  const consumed = new Set<number>();

  for (let i = 0; i < rawLines.length; i++) {
    if (isAnchor[i]) continue;
    const sub = rawLines[i];
    const subVisible = sub.chunks.filter((c) => !c.isSpaceOnly && c.str.trim().length > 0);
    if (subVisible.length === 0) continue;

    // Only consider short wrapped cell lines (single column span, not full-width prose)
    const { minX: subMinX, maxX: subMaxX } = getLineHorizontalBounds(sub);
    const subWidth = subMaxX - subMinX;
    if (subWidth > 320) continue;

    // Must not itself look like a row with separate columns
    const subSorted = [...subVisible].sort((a, b) => a.x - b.x);
    let subWideGaps = 0;
    for (let k = 1; k < subSorted.length; k++) {
      const refFont = Math.max(Math.min(subSorted[k - 1].fontSize, subSorted[k].fontSize), 6.5);
      if (subSorted[k].x - subSorted[k - 1].endX > refFont * 1.48) subWideGaps++;
    }
    if (subWideGaps >= 1) continue;

    // Find closest vertically adjacent anchor row within wrapped-line distance
    let bestAnchor = -1;
    let bestDy = Infinity;
    for (const candidate of [i - 1, i + 1]) {
      if (candidate < 0 || candidate >= rawLines.length) continue;
      if (!isAnchor[candidate]) continue;
      const anchor = rawLines[candidate];
      const dy = Math.abs(sub.centerY - anchor.centerY);
      const maxDy = Math.max(sub.height, anchor.height) * 0.95;
      if (dy > maxDy) continue;

      // Sub-line must sit horizontally between the anchor's outer bounds (inside a table column)
      const { minX: aMinX, maxX: aMaxX } = getLineHorizontalBounds(anchor);
      if (subMinX >= aMinX - 8 && subMaxX <= aMaxX + 8 && dy < bestDy) {
        bestDy = dy;
        bestAnchor = candidate;
      }
    }

    if (bestAnchor !== -1) {
      // Tag wrapped continuation lines with vertical ordering via subLineOrder
      const anchor = rawLines[bestAnchor];
      const isTopPart = sub.centerY > anchor.centerY;
      // Offset streamIndex gently while keeping same column X so joinCellChunks reads top-then-bottom
      const shift = isTopPart ? -50000 : 50000;
      for (const c of sub.chunks) {
        c.streamIndex += shift;
      }
      anchor.chunks.push(...sub.chunks);
      consumed.add(i);
    }
  }

  return consumed.size === 0 ? rawLines : rawLines.filter((_, idx) => !consumed.has(idx));
}

function reconstructPageContent(items: unknown[]): { text: string; lines: ExtractedLine[] } {
  const rawChunks: RawTextChunk[] = [];
  let streamIndex = 0;

  for (const raw of items) {
    if (!raw || typeof raw !== 'object' || !('str' in raw)) continue;
    const item = raw as {
      str: string;
      transform?: number[];
      width?: number;
      height?: number;
      hasEOL?: boolean;
      dir?: string;
    };

    let rawStr = item.str ?? '';
    if (!rawStr) continue;
    if (item.dir === 'rtl' && rawStr.includes(')') && rawStr.includes('(')) {
      rawStr = fixMirroredRtlParens(rawStr);
    }

    const transform = item.transform ?? [1, 0, 0, 1, 0, 0];
    const x = transform[4] ?? 0;
    const y = transform[5] ?? 0;
    const scaleX = Math.hypot(transform[0] ?? 0, transform[1] ?? 0);
    const scaleY = Math.hypot(transform[2] ?? 0, transform[3] ?? 0);
    const fontSize = Math.max(
      scaleX > 0.5 ? scaleX : scaleY > 0.5 ? scaleY : item.height || 10,
      6
    );
    const height = Math.max(item.height || scaleY || fontSize, 6);

    const isSpaceOnly = rawStr.trim().length === 0;
    const fallbackWidth = isSpaceOnly
      ? Math.max(fontSize * 0.28 * rawStr.length, 2)
      : Math.max(fontSize * 0.48 * rawStr.length, 2);
    const width = item.width && item.width > 0 ? item.width : fallbackWidth;

    rawChunks.push({
      str: rawStr,
      isSpaceOnly,
      hadLeadingSpace: /^\s/.test(rawStr),
      hadTrailingSpace: /\s$/.test(rawStr),
      x,
      endX: x + width,
      y,
      centerY: y + fontSize * 0.45,
      fontSize,
      height,
      width,
      hasEOL: Boolean(item.hasEOL),
      streamIndex: streamIndex++,
    });
  }

  if (rawChunks.length === 0) return { text: '', lines: [] };

  const chunks = stitchWrappedPriceChunks(rawChunks);
  const sortedByY = [...chunks].sort((a, b) => b.centerY - a.centerY);
  const groupedLines: TextLine[] = [];

  for (const chunk of sortedByY) {
    const tolerance = Math.max(chunk.fontSize * 0.45, 3.2);
    const targetLine = groupedLines.find((line) => Math.abs(line.centerY - chunk.centerY) <= tolerance);

    if (targetLine) {
      targetLine.chunks.push(chunk);
      targetLine.height = Math.max(targetLine.height, chunk.fontSize);
    } else {
      groupedLines.push({
        centerY: chunk.centerY,
        height: chunk.fontSize,
        chunks: [chunk],
      });
    }
  }

  groupedLines.sort((a, b) => b.centerY - a.centerY);
  const rawLines = mergeWrappedTableCellLines(groupedLines);

  const gaps: number[] = [];
  for (let i = 1; i < rawLines.length; i++) {
    const diff = rawLines[i - 1].centerY - rawLines[i].centerY;
    if (diff > 1) gaps.push(diff);
  }
  gaps.sort((a, b) => a - b);
  const medianGap = gaps.length > 0 ? gaps[Math.floor(gaps.length / 2)] : 14;

  const lines: ExtractedLine[] = [];

  for (let i = 0; i < rawLines.length; i++) {
    const rawLine = rawLines[i];
    const combinedRaw = rawLine.chunks
      .filter((c) => !c.isSpaceOnly)
      .map((c) => c.str)
      .join(' ');
    if (!combinedRaw.trim()) continue;

    const isRtl = hasRtlScript(combinedRaw);
    const builtLine = buildLineCells(rawLine.chunks, isRtl);
    if (!builtLine) continue;

    if (i > 0 && lines.length > 0) {
      const verticalGap = rawLines[i - 1].centerY - rawLine.centerY;
      const lineRef = Math.max(medianGap, rawLine.height * 1.15);
      if (verticalGap > lineRef * 1.55) {
        builtLine.gapBefore = 1;
      }
    }

    lines.push(builtLine);
  }

  const outputParts: string[] = [];
  for (const line of lines) {
    if (line.gapBefore > 0 && outputParts.length > 0) {
      outputParts.push('');
    }
    outputParts.push(line.text);
  }

  const text = outputParts.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return { text, lines };
}

export function buildExportText(doc: ExtractedDocument): string {
  return doc.pages
    .map((p) => {
      const header = `--- صفحه ${toPersianDigits(p.pageNumber)} ---`;
      if (p.lines && p.lines.length > 0) {
        const bodyParts: string[] = [];
        for (const line of p.lines) {
          if (line.gapBefore > 0 && bodyParts.length > 0) {
            bodyParts.push('');
          }
          bodyParts.push(line.cells.length > 1 ? line.cells.join('\t') : line.text);
        }
        return `${header}\n${bodyParts.join('\n')}`;
      }
      return p.text ? `${header}\n${p.text}` : `${header}\n(متنی در این صفحه یافت نشد)`;
    })
    .join('\n\n');
}

export class PdfPasswordError extends Error {
  public readonly wrongPassword: boolean;
  constructor(wrongPassword: boolean) {
    super('PASSWORD_REQUIRED');
    this.name = 'PdfPasswordError';
    this.wrongPassword = wrongPassword;
  }
}

export async function extractPdfDocument(
  file: Blob & { name?: string },
  options?: {
    id?: string;
    fileName?: string;
    password?: string;
    onProgress?: (currentPage: number, totalPages: number) => void;
    signal?: AbortSignal;
  }
): Promise<ExtractedDocument> {
  const fileName = options?.fileName ?? file.name ?? 'document.pdf';
  if (file.size === 0) {
    throw new Error('فایل انتخاب‌شده خالی است.');
  }

  // Ensure workerSrc is always a resolved absolute URL in the browser
  pdfjsLib.GlobalWorkerOptions.workerSrc = resolveWorkerUrl();

  const buffer = await file.arrayBuffer();
  if (buffer.byteLength === 0) {
    throw new Error('فایل انتخاب‌شده خالی است.');
  }

  // Repair corrupted Identity-H /ToUnicode CMaps from embedded TrueType fonts (e.g. FastReport.NET)
  const { data: preparedBytes } = await repairBrokenPdfToUnicode(buffer);

  const runAttempt = async (disableFontFace: boolean): Promise<ExtractedDocument> => {
    const data = new Uint8Array(preparedBytes.slice(0));
    const loadingTask = pdfjsLib.getDocument({
      data,
      password: options?.password,
      useSystemFonts: true,
      cMapPacked: true,
      disableFontFace,
      verbosity: pdfjsLib.VerbosityLevel.ERRORS,
    });

    try {
      const pdfDoc = await loadingTask.promise;
      const totalPages = pdfDoc.numPages;
      const pages: ExtractedPage[] = [];

      for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
        if (options?.signal?.aborted) {
          throw new DOMException('Extraction aborted', 'AbortError');
        }

        options?.onProgress?.(pageNum, totalPages);

        let pageText = '';
        let lines: ExtractedLine[] = [];

        try {
          const page = await pdfDoc.getPage(pageNum);
          try {
            const textContent = await page.getTextContent({
              includeMarkedContent: false,
            });
            const reconstructed = reconstructPageContent(textContent.items);
            pageText = reconstructed.text;
            lines = reconstructed.lines;
          } finally {
            page.cleanup();
          }
        } catch (pageErr) {
          if (pageErr instanceof DOMException && pageErr.name === 'AbortError') {
            throw pageErr;
          }
          console.warn(`Skipping unreadable page ${pageNum} in ${fileName}:`, pageErr);
        }

        const wordCount = countWords(pageText);
        const charCount = pageText.replace(/\s/g, '').length;

        pages.push({
          pageNumber: pageNum,
          text: pageText,
          lines,
          wordCount,
          charCount,
        });
      }

      const totalWords = pages.reduce((sum, p) => sum + p.wordCount, 0);
      const totalChars = pages.reduce((sum, p) => sum + p.charCount, 0);
      const isScanned = totalChars < 5;

      const doc: ExtractedDocument = {
        id: options?.id ?? `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
        fileName,
        baseName: stripPdfExtension(fileName),
        fileSize: file.size,
        pageCount: totalPages,
        pages,
        fullText: '',
        totalWords,
        totalChars,
        isScanned,
        updatedAt: Date.now(),
        extractorVersion: CURRENT_EXTRACTOR_VERSION,
      };

      doc.fullText = buildExportText(doc);
      return doc;
    } finally {
      try {
        await loadingTask.destroy();
      } catch {
        // Never mask extraction errors with cleanup errors
      }
    }
  };

  try {
    return await runAttempt(false);
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }

    const maybePdfErr = err as { name?: string; code?: number; message?: string };
    if (maybePdfErr?.name === 'PasswordException') {
      const wrongPassword =
        maybePdfErr.code === pdfjsLib.PasswordResponses.INCORRECT_PASSWORD;
      throw new PdfPasswordError(wrongPassword);
    }

    // Retry once with safer font handling if the first parse hit a font/worker quirk
    try {
      return await runAttempt(true);
    } catch (retryErr: unknown) {
      if (retryErr instanceof DOMException && retryErr.name === 'AbortError') {
        throw retryErr;
      }
      const retryPdfErr = retryErr as { name?: string; code?: number };
      if (retryPdfErr?.name === 'PasswordException') {
        const wrongPassword =
          retryPdfErr.code === pdfjsLib.PasswordResponses.INCORRECT_PASSWORD;
        throw new PdfPasswordError(wrongPassword);
      }
      throw retryErr;
    }
  }
}
