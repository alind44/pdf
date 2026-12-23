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

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface RawTextChunk {
  str: string;
  isSpaceOnly: boolean;
  hadLeadingSpace: boolean;
  hadTrailingSpace: boolean;
  x: number;
  endX: number;
  y: number;
  centerY: number;
  height: number;
  width: number;
  hasEOL: boolean;
  streamIndex: number;
}

interface TextLine {
  centerY: number;
  y: number;
  height: number;
  chunks: RawTextChunk[];
}

function isPunctuationLeading(s: string): boolean {
  return /^[.,،؛:!?؟)\]}»›%٪\-–—/\\]/.test(s);
}

function isPunctuationTrailing(s: string): boolean {
  return /[(\[{«‹\-–—/\\]$/.test(s);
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

  // Separate Persian letters from Latin letters/digits (e.g. "آیفون15" -> "آیفون 15", "2500تومان" -> "2500 تومان")
  // Never split two Persian letters or two Latin/digit chars
  return (prevIsAr && nextIsLatNum) || (prevIsLatNum && nextIsAr);
}

function buildLineCells(rawChunks: RawTextChunk[], isRtlLine: boolean): ExtractedLine | null {
  if (rawChunks.length === 0) return null;

  // Keep space tokens separately to know when PDF explicitly placed a space between adjacent chunks
  const sorted = [...rawChunks].sort((a, b) => {
    if (isRtlLine) {
      // Rightmost edge first for RTL lines; break near-ties by stream order
      const diff = b.endX - a.endX;
      if (Math.abs(diff) > 0.5) return diff;
      return a.streamIndex - b.streamIndex;
    }
    const diff = a.x - b.x;
    if (Math.abs(diff) > 0.5) return diff;
    return a.streamIndex - b.streamIndex;
  });

  // Walk sorted items and build visible cells while honoring explicit space tokens & physical gaps
  const cells: string[] = [];
  let currentCell = '';
  let prevVisible: RawTextChunk | null = null;
  let hadSpaceTokenBetween = false;
  let maxSpaceWidthBetween = 0;

  for (const chunk of sorted) {
    if (chunk.isSpaceOnly) {
      hadSpaceTokenBetween = true;
      maxSpaceWidthBetween = Math.max(maxSpaceWidthBetween, chunk.width);
      continue;
    }

    const str = chunk.str.trim();
    if (!str) continue;

    if (prevVisible === null) {
      currentCell = str;
      prevVisible = chunk;
      hadSpaceTokenBetween = false;
      maxSpaceWidthBetween = 0;
      continue;
    }

    // Physical gap between previous chunk and current chunk on the line
    const gap = isRtlLine
      ? prevVisible.x - chunk.endX
      : chunk.x - prevVisible.endX;

    const fontRef = Math.max(Math.min(prevVisible.height, chunk.height), 7);
    const effectiveGap = Math.max(gap, maxSpaceWidthBetween);

    const hasExplicitSpace =
      hadSpaceTokenBetween ||
      prevVisible.hadTrailingSpace ||
      chunk.hadLeadingSpace;

    // Large horizontal gap => separate table/price column
    const isColumnGap = effectiveGap > fontRef * 1.15;

    if (isColumnGap) {
      const cleanedCell = normalizePdfPersianText(currentCell.replace(/ {2,}/g, ' ').trim());
      if (cleanedCell) {
        cells.push(cleanedCell);
      }
      currentCell = str;
    } else {
      const leadingPunct = isPunctuationLeading(str);
      const trailingPunct = isPunctuationTrailing(currentCell);
      const scriptBoundary = needsScriptBoundarySpace(currentCell, str);

      const isWordGap =
        hasExplicitSpace ||
        gap > fontRef * 0.13 ||
        (scriptBoundary && gap > -fontRef * 0.12);

      if (isWordGap && !(leadingPunct && gap <= fontRef * 0.35) && !(trailingPunct && gap <= fontRef * 0.35)) {
        // Avoid doubling space if currentCell already ends with whitespace
        if (!/\s$/.test(currentCell)) {
          currentCell += ' ';
        }
        currentCell += str;
      } else {
        currentCell += str;
      }
    }

    prevVisible = chunk;
    hadSpaceTokenBetween = false;
    maxSpaceWidthBetween = 0;
  }

  const finalCell = normalizePdfPersianText(currentCell.replace(/ {2,}/g, ' ').trim());
  if (finalCell) {
    cells.push(finalCell);
  }

  if (cells.length === 0) return null;

  // Flat text joins table columns with generous visual spacing (3 spaces)
  // so copy/paste and search both preserve clear column boundaries
  const text = cells.length > 1 ? cells.join('   ') : cells[0];

  return {
    text,
    cells,
    gapBefore: 0,
  };
}

function reconstructPageContent(items: unknown[]): { text: string; lines: ExtractedLine[] } {
  const chunks: RawTextChunk[] = [];
  let streamIndex = 0;

  for (const raw of items) {
    if (!raw || typeof raw !== 'object' || !('str' in raw)) continue;
    const item = raw as {
      str: string;
      transform?: number[];
      width?: number;
      height?: number;
      hasEOL?: boolean;
    };

    const rawStr = item.str ?? '';
    if (!rawStr) continue;

    const transform = item.transform ?? [1, 0, 0, 1, 0, 0];
    const x = transform[4] ?? 0;
    const y = transform[5] ?? 0;
    const scaleY = Math.hypot(transform[2] ?? 0, transform[3] ?? 0);
    const scaleX = Math.hypot(transform[0] ?? 0, transform[1] ?? 0);
    const height = Math.max(item.height || scaleY || scaleX || 10, 6);

    const isSpaceOnly = rawStr.trim().length === 0;
    const fallbackWidth = isSpaceOnly
      ? Math.max(height * 0.25 * rawStr.length, 2)
      : Math.max(height * 0.42 * rawStr.length, 2);
    const width = item.width && item.width > 0 ? item.width : fallbackWidth;

    chunks.push({
      str: rawStr,
      isSpaceOnly,
      hadLeadingSpace: /^\s/.test(rawStr),
      hadTrailingSpace: /\s$/.test(rawStr),
      x,
      endX: x + width,
      y,
      centerY: y + height * 0.45,
      height,
      width,
      hasEOL: Boolean(item.hasEOL),
      streamIndex: streamIndex++,
    });
  }

  if (chunks.length === 0) return { text: '', lines: [] };

  // Group chunks into visual lines by vertical center so mixed fonts/numbers align cleanly
  const sortedByY = [...chunks].sort((a, b) => b.centerY - a.centerY);
  const rawLines: TextLine[] = [];

  for (const chunk of sortedByY) {
    const tolerance = Math.max(chunk.height * 0.44, 3.2);
    const targetLine = rawLines.find((line) => Math.abs(line.centerY - chunk.centerY) <= tolerance);

    if (targetLine) {
      targetLine.chunks.push(chunk);
      targetLine.height = Math.max(targetLine.height, chunk.height);
    } else {
      rawLines.push({
        centerY: chunk.centerY,
        y: chunk.y,
        height: chunk.height,
        chunks: [chunk],
      });
    }
  }

  // Strictly order top-to-bottom
  rawLines.sort((a, b) => b.centerY - a.centerY);

  // Estimate median vertical step to detect paragraph breaks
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

  // Build readable flat text preserving column spacing and paragraph gaps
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
  file: File,
  options?: {
    id?: string;
    password?: string;
    onProgress?: (currentPage: number, totalPages: number) => void;
    signal?: AbortSignal;
  }
): Promise<ExtractedDocument> {
  const buffer = await file.arrayBuffer();
  const data = new Uint8Array(buffer);

  const loadingTask = pdfjsLib.getDocument({
    data,
    password: options?.password,
    useSystemFonts: true,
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

      const page = await pdfDoc.getPage(pageNum);
      const textContent = await page.getTextContent({
        includeMarkedContent: false,
      });

      const { text: pageText, lines } = reconstructPageContent(textContent.items);
      const wordCount = countWords(pageText);
      const charCount = pageText.replace(/\s/g, '').length;

      pages.push({
        pageNumber: pageNum,
        text: pageText,
        lines,
        wordCount,
        charCount,
      });

      page.cleanup();
    }

    const totalWords = pages.reduce((sum, p) => sum + p.wordCount, 0);
    const totalChars = pages.reduce((sum, p) => sum + p.charCount, 0);
    const isScanned = totalChars < 5;

    const doc: ExtractedDocument = {
      id: options?.id ?? `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
      fileName: file.name,
      baseName: stripPdfExtension(file.name),
      fileSize: file.size,
      pageCount: totalPages,
      pages,
      fullText: '',
      totalWords,
      totalChars,
      isScanned,
      updatedAt: Date.now(),
    };

    doc.fullText = buildExportText(doc);
    return doc;
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }

    const maybePdfErr = err as { name?: string; code?: number };
    if (maybePdfErr?.name === 'PasswordException') {
      const wrongPassword = maybePdfErr.code === pdfjsLib.PasswordResponses.INCORRECT_PASSWORD;
      throw new PdfPasswordError(wrongPassword);
    }

    throw err;
  } finally {
    await loadingTask.destroy();
  }
}
