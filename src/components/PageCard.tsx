import { useMemo, type ReactNode } from 'react';
import { Copy, Check } from 'lucide-react';
import type { ExtractedLine, ExtractedPage, SearchMatch } from '../types/pdf';
import { formatNumberFa, getTextDirection, toPersianDigits } from '../utils/persian';
import {
  calculateSalePrice,
  formatPriceFa,
  parsePriceFromLine,
  type RoundingStep,
} from '../utils/pricing';

interface PageCardProps {
  page: ExtractedPage;
  totalPages: number;
  pageMatches: SearchMatch[];
  activeMatchGlobalIndex: number;
  markupPercent: number;
  roundingStep: RoundingStep;
  isCopied: boolean;
  onCopyPage: (page: ExtractedPage) => void;
}

function renderSegmentWithMatches(
  text: string,
  baseOffset: number,
  matches: SearchMatch[],
  activeMatchGlobalIndex: number
): ReactNode[] {
  const relevant = matches.filter(
    (m) => m.end > baseOffset && m.start < baseOffset + text.length
  );

  if (relevant.length === 0) return [text];

  const nodes: ReactNode[] = [];
  let cursor = 0;

  for (const match of relevant) {
    const relStart = Math.max(0, match.start - baseOffset);
    const relEnd = Math.min(text.length, match.end - baseOffset);
    if (relStart < cursor) continue;

    if (relStart > cursor) {
      nodes.push(
        <span key={`p-${match.globalIndex}-${cursor}`}>
          {text.slice(cursor, relStart)}
        </span>
      );
    }

    const isActive = match.globalIndex === activeMatchGlobalIndex;
    nodes.push(
      <mark
        key={`m-${match.globalIndex}-${relStart}`}
        data-match-index={match.start >= baseOffset ? match.globalIndex : undefined}
        className={isActive ? 'search-mark-active' : 'search-mark'}
      >
        {text.slice(relStart, relEnd)}
      </mark>
    );

    cursor = relEnd;
  }

  if (cursor < text.length) {
    nodes.push(<span key={`p-end-${baseOffset}`}>{text.slice(cursor)}</span>);
  }

  return nodes;
}

function renderStructuredLines(
  lines: ExtractedLine[],
  pageText: string,
  matches: SearchMatch[],
  activeMatchGlobalIndex: number,
  markupPercent: number,
  roundingStep: RoundingStep
): ReactNode[] {
  const nodes: ReactNode[] = [];
  let searchOffset = 0;
  const hasMarkup = markupPercent !== 0;

  lines.forEach((line, idx) => {
    if (line.gapBefore > 0 && idx > 0) {
      nodes.push(<div key={`gap-${idx}`} className="h-4" aria-hidden="true" />);
    }

    const lineStart = pageText.indexOf(line.text, searchOffset);
    const safeLineStart = lineStart >= 0 ? lineStart : searchOffset;
    searchOffset = safeLineStart + line.text.length;

    const parsedPrice = hasMarkup ? parsePriceFromLine(line.text, line.cells) : null;
    const saleLabel = parsedPrice
      ? formatPriceFa(
          calculateSalePrice(parsedPrice.amount, markupPercent, roundingStep),
          parsedPrice.unit
        )
      : null;

    if (line.cells.length > 1) {
      let cellOffset = safeLineStart;
      nodes.push(
        <div
          key={`row-${idx}`}
          className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-1.5 border-b border-slate-100/80 last:border-b-0"
        >
          <div
            dir={getTextDirection(line.text)}
            className="flex-1 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 min-w-0"
          >
            {line.cells.map((cell, cIdx) => {
              const foundIdx = line.text.indexOf(cell, cellOffset - safeLineStart);
              const absStart = foundIdx >= 0 ? safeLineStart + foundIdx : cellOffset;
              cellOffset = absStart + cell.length;
              const isLast = cIdx === line.cells.length - 1;

              return (
                <span
                  key={`cell-${idx}-${cIdx}`}
                  dir={getTextDirection(cell)}
                  className={`whitespace-normal leading-[1.85] ${
                    isLast ? 'tabular-nums font-medium text-slate-900' : 'text-slate-800'
                  }`}
                >
                  {renderSegmentWithMatches(cell, absStart, matches, activeMatchGlobalIndex)}
                </span>
              );
            })}
          </div>
          {saleLabel && (
            <span className="text-xs font-bold text-emerald-700 tabular-nums whitespace-nowrap shrink-0">
              فروش: {saleLabel}
            </span>
          )}
        </div>
      );
    } else {
      nodes.push(
        <div
          key={`line-${idx}`}
          className={`mb-1.5 ${saleLabel ? 'flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5' : ''}`}
        >
          <p dir={getTextDirection(line.text)} className="pdf-prose min-w-0">
            {renderSegmentWithMatches(line.text, safeLineStart, matches, activeMatchGlobalIndex)}
          </p>
          {saleLabel && (
            <span className="text-xs font-bold text-emerald-700 tabular-nums whitespace-nowrap shrink-0">
              فروش: {saleLabel}
            </span>
          )}
        </div>
      );
    }
  });

  return nodes;
}

function renderFallbackText(
  text: string,
  matches: SearchMatch[],
  activeMatchGlobalIndex: number,
  markupPercent: number,
  roundingStep: RoundingStep
): ReactNode[] {
  const lines = text.split('\n');
  let offset = 0;
  const hasMarkup = markupPercent !== 0;

  return lines.map((line, i) => {
    const start = offset;
    offset += line.length + 1;
    if (line.trim() === '') {
      return <div key={i} className="h-3" aria-hidden="true" />;
    }
    const parsedPrice = hasMarkup ? parsePriceFromLine(line) : null;
    const saleLabel = parsedPrice
      ? formatPriceFa(
          calculateSalePrice(parsedPrice.amount, markupPercent, roundingStep),
          parsedPrice.unit
        )
      : null;

    return (
      <div
        key={i}
        className={`mb-1.5 ${saleLabel ? 'flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5' : ''}`}
      >
        <p dir={getTextDirection(line)} className="pdf-prose min-w-0">
          {renderSegmentWithMatches(line, start, matches, activeMatchGlobalIndex)}
        </p>
        {saleLabel && (
          <span className="text-xs font-bold text-emerald-700 tabular-nums whitespace-nowrap shrink-0">
            فروش: {saleLabel}
          </span>
        )}
      </div>
    );
  });
}

export function PageCard({
  page,
  totalPages,
  pageMatches,
  activeMatchGlobalIndex,
  markupPercent,
  roundingStep,
  isCopied,
  onCopyPage,
}: PageCardProps) {
  const renderedContent = useMemo(() => {
    if (page.lines && page.lines.length > 0) {
      return renderStructuredLines(
        page.lines,
        page.text,
        pageMatches,
        activeMatchGlobalIndex,
        markupPercent,
        roundingStep
      );
    }
    return renderFallbackText(
      page.text,
      pageMatches,
      activeMatchGlobalIndex,
      markupPercent,
      roundingStep
    );
  }, [page.lines, page.text, pageMatches, activeMatchGlobalIndex, markupPercent, roundingStep]);

  return (
    <article
      id={`page-${page.pageNumber}`}
      data-page-number={page.pageNumber}
      className="bg-white rounded-2xl border border-[#DBEAFE] overflow-hidden scroll-mt-[84px]"
    >
      <div className="px-5 sm:px-7 py-3.5 bg-[#F8FBFF] border-b border-[#DBEAFE] flex items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-sm">
          <span className="font-semibold text-[#0F2A5F] tabular-nums">
            صفحه {toPersianDigits(page.pageNumber)}
          </span>
          <span className="text-slate-400 tabular-nums text-xs">
            از {toPersianDigits(totalPages)}
          </span>
          {page.wordCount > 0 && (
            <>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span className="text-xs text-slate-500 tabular-nums">
                {formatNumberFa(page.wordCount)} کلمه
              </span>
            </>
          )}
          {pageMatches.length > 0 && (
            <>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span className="text-xs font-medium text-amber-700 tabular-nums">
                {formatNumberFa(pageMatches.length)} نتیجه
              </span>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => onCopyPage(page)}
          disabled={!page.text}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[34px] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
            isCopied
              ? 'bg-emerald-50 text-emerald-700'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          {isCopied ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
              <span>کپی شد</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>کپی این صفحه</span>
            </>
          )}
        </button>
      </div>

      <div className="px-5 sm:px-8 py-6 sm:py-8 text-[15px] sm:text-base text-slate-800">
        {page.text ? (
          <div className="w-full">{renderedContent}</div>
        ) : (
          <p className="text-sm text-slate-400 italic py-4">
            متنی در این صفحه وجود ندارد (ممکن است این صفحه خالی یا تصویری باشد).
          </p>
        )}
      </div>
    </article>
  );
}
