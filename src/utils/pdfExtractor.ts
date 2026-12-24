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

function resolveWorkerUrl(): string {
  if (typeof window === 'undefined') return pdfWorkerUrl;
  try {
    return new URL(pdfWorkerUrl, window.location.href).href;
  } catch {
    return pdfWorkerUrl;
  }
}

pdfjsLib.GlobalWorkerOptions.workerSrc = resolveWorkerUrl();

/** Bump whenever PDF BiDi / spacing reconstruction improves to refresh cached docs */
export const CURRENT_EXTRACTOR_VERSION = 2;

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

  return normalizePdfPersianText(text);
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
    .map((group) => joinCellChunks(group, isRtlLine))
    .filter((c) => c.length > 0);

  if (cells.length === 0) return null;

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

    chunks.push({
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

  if (chunks.length === 0) return { text: '', lines: [] };

  const sortedByY = [...chunks].sort((a, b) => b.centerY - a.centerY);
  const rawLines: TextLine[] = [];

  for (const chunk of sortedByY) {
    const tolerance = Math.max(chunk.fontSize * 0.45, 3.2);
    const targetLine = rawLines.find((line) => Math.abs(line.centerY - chunk.centerY) <= tolerance);

    if (targetLine) {
      targetLine.chunks.push(chunk);
      targetLine.height = Math.max(targetLine.height, chunk.fontSize);
    } else {
      rawLines.push({
        centerY: chunk.centerY,
        height: chunk.fontSize,
        chunks: [chunk],
      });
    }
  }

  rawLines.sort((a, b) => b.centerY - a.centerY);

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

  const runAttempt = async (disableFontFace: boolean): Promise<ExtractedDocument> => {
    const data = new Uint8Array(buffer.slice(0));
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
