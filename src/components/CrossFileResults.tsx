import { useState, type ReactNode } from 'react';
import { Copy, Check, ArrowUpLeft, Search, Download } from 'lucide-react';
import type { CrossFileResult, ExtractedDocument } from '../types/pdf';
import {
  copyTextToClipboard,
  downloadSearchResultsCsv,
  downloadSearchResultsTxt,
} from '../utils/clipboard';
import { formatNumberFa, toPersianDigits } from '../utils/persian';
import {
  calculateSalePrice,
  formatPriceFa,
  type RoundingStep,
} from '../utils/pricing';

interface CrossFileResultsProps {
  query: string;
  results: CrossFileResult[];
  totalPricedCount: number;
  searchedDocs: ExtractedDocument[];
  markupPercent: number;
  roundingStep: RoundingStep;
  onOpenResultPage: (docId: string, pageNumber: number) => void;
}

function renderHighlightedLine(
  text: string,
  ranges: Array<{ start: number; end: number }>
): ReactNode {
  if (ranges.length === 0) return text;
  const parts: ReactNode[] = [];
  let cursor = 0;

  ranges.forEach((r, idx) => {
    if (r.start < cursor) return;
    if (r.start > cursor) {
      parts.push(<span key={`t-${idx}`}>{text.slice(cursor, r.start)}</span>);
    }
    parts.push(
      <mark key={`m-${idx}`} className="search-mark">
        {text.slice(r.start, r.end)}
      </mark>
    );
    cursor = r.end;
  });

  if (cursor < text.length) {
    parts.push(<span key="t-end">{text.slice(cursor)}</span>);
  }
  return parts;
}

export function CrossFileResults({
  query,
  results,
  totalPricedCount,
  searchedDocs,
  markupPercent,
  roundingStep,
  onOpenResultPage,
}: CrossFileResultsProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const totalPages = searchedDocs.reduce((s, d) => s + d.pageCount, 0);
  const hasQuery = query.trim().length > 0;
  const hasMarkup = markupPercent !== 0;

  const handleCopyLine = async (res: CrossFileResult) => {
    const baseText = res.cells.length > 1 ? res.cells.join(' | ') : res.lineText;
    const saleText =
      hasMarkup && res.priceAmount !== null
        ? ` | قیمت فروش (${markupPercent > 0 ? '+' : ''}${toPersianDigits(markupPercent)}٪): ${formatPriceFa(
            calculateSalePrice(res.priceAmount, markupPercent, roundingStep),
            res.priceUnit
          )}`
        : '';
    const ok = await copyTextToClipboard(`${baseText}${saleText}`);
    if (ok) {
      setCopiedId(res.id);
      window.setTimeout(() => {
        setCopiedId((curr) => (curr === res.id ? null : curr));
      }, 1800);
    }
  };

  if (!hasQuery && results.length === 0) {
    return (
      <div className="bg-white rounded-xl border border-slate-200/90 px-6 sm:px-10 py-14 text-center">
        <div className="w-12 h-12 mx-auto rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center">
          <Search className="w-6 h-6" aria-hidden="true" />
        </div>
        <h2 className="mt-5 text-lg font-semibold text-slate-900">
          نام محصول، مدل یا کد کالا را جست‌وجو کنید
        </h2>
        <p className="mt-2 text-sm text-slate-600 leading-relaxed max-w-md mx-auto">
          در حال جست‌وجو در{' '}
          <span className="font-semibold text-slate-900 tabular-nums">
            {toPersianDigits(searchedDocs.length)} فایل PDF
          </span>{' '}
          و{' '}
          <span className="font-semibold text-slate-900 tabular-nums">
            {formatNumberFa(totalPages)} صفحه
          </span>
          . قیمت مشخصی به‌صورت خودکار شناسایی نشد؛ می‌توانید با جست‌وجوی کلمه کلیدی یا رفتن به «صفحات PDF» کل متن را ببینید.
        </p>
      </div>
    );
  }

  if (hasQuery && results.length === 0) {
    return (
      <div className="bg-white rounded-xl border border-slate-200/90 px-6 py-14 text-center">
        <h2 className="text-base font-semibold text-slate-900">
          نتیجه‌ای برای «{query.trim()}» پیدا نشد
        </h2>
        <p className="mt-2 text-sm text-slate-500">
          املای کلمه را بررسی کنید یا با بخش کوتاه‌تری از نام محصول دوباره جست‌وجو کنید.
        </p>
      </div>
    );
  }

  const gridColsClass = hasMarkup
    ? 'md:grid-cols-[1fr_140px_156px_170px_96px]'
    : 'md:grid-cols-[1fr_160px_190px_104px]';

  return (
    <div className="bg-white rounded-xl border border-slate-200/90 overflow-hidden">
      <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
          <span className="text-sm font-semibold text-slate-900 tabular-nums">
            {hasQuery
              ? `${formatNumberFa(results.length)} ردیف پیدا شد`
              : `${formatNumberFa(totalPricedCount)} ردیف دارای قیمت شناسایی شد`}
          </span>
          {!hasQuery && totalPricedCount > results.length && (
            <>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span className="text-xs text-slate-500 tabular-nums">
                نمایش {formatNumberFa(results.length)} ردیف اول (برای محدود کردن، جست‌وجو کنید)
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() =>
              downloadSearchResultsTxt(results, query, { markupPercent, roundingStep })
            }
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200/80 rounded-lg transition-colors whitespace-nowrap min-h-[34px] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>TXT</span>
          </button>
          <button
            type="button"
            onClick={() =>
              downloadSearchResultsCsv(results, query, { markupPercent, roundingStep })
            }
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap min-h-[34px] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>اکسل (CSV)</span>
          </button>
        </div>
      </div>

      {/* Column headers on desktop */}
      <div
        className={`hidden md:grid ${gridColsClass} gap-4 px-5 py-2.5 bg-slate-50/70 border-b border-slate-100 text-xs font-medium text-slate-500`}
      >
        <div>ردیف محصول / متن</div>
        <div>قیمت پایه</div>
        {hasMarkup && (
          <div className="text-emerald-800">
            قیمت فروش ({markupPercent > 0 ? '+' : ''}
            {toPersianDigits(markupPercent)}٪)
          </div>
        )}
        <div>فایل و صفحه</div>
        <div className="text-end">اقدام</div>
      </div>

      <div className="divide-y divide-slate-100">
        {results.map((res) => {
          const isCopied = copiedId === res.id;
          const saleAmount =
            hasMarkup && res.priceAmount !== null
              ? calculateSalePrice(res.priceAmount, markupPercent, roundingStep)
              : null;

          return (
            <div
              key={res.id}
              className={`px-5 py-4 hover:bg-slate-50/70 transition-colors grid grid-cols-1 ${gridColsClass} gap-3 md:gap-4 items-start md:items-center`}
            >
              {/* Product line text with exact spacing + highlight */}
              <div className="min-w-0">
                <p
                  className="text-[14px] sm:text-[15px] text-slate-900 leading-[1.85] pdf-prose"
                  dir="auto"
                >
                  {renderHighlightedLine(res.lineText, res.matchRanges)}
                </p>
              </div>

              {/* Base price */}
              <div className="flex items-center justify-between md:block">
                <span className="text-xs text-slate-400 md:hidden">قیمت پایه:</span>
                {res.detectedPrice ? (
                  <span
                    className={`text-sm tabular-nums whitespace-nowrap ${
                      hasMarkup ? 'text-slate-600 font-medium' : 'text-slate-900 font-bold'
                    }`}
                  >
                    {res.detectedPrice}
                  </span>
                ) : (
                  <span className="text-xs text-slate-400">—</span>
                )}
              </div>

              {/* Sale price with markup */}
              {hasMarkup && (
                <div className="flex items-center justify-between md:block">
                  <span className="text-xs text-emerald-700 md:hidden">
                    قیمت فروش ({markupPercent > 0 ? '+' : ''}
                    {toPersianDigits(markupPercent)}٪):
                  </span>
                  {saleAmount !== null ? (
                    <span className="text-sm font-bold text-emerald-700 tabular-nums whitespace-nowrap">
                      {formatPriceFa(saleAmount, res.priceUnit)}
                    </span>
                  ) : (
                    <span className="text-xs text-slate-400">—</span>
                  )}
                </div>
              )}

              {/* Source file & page */}
              <div className="min-w-0 flex flex-wrap md:flex-col items-center md:items-start gap-x-2 gap-y-0.5 text-xs text-slate-500">
                <span
                  className="truncate max-w-full font-medium text-slate-700"
                  dir="auto"
                  title={res.docFileName}
                >
                  {res.docFileName.replace(/\.pdf$/i, '')}
                </span>
                <span className="tabular-nums whitespace-nowrap">
                  صفحه {toPersianDigits(res.pageNumber)}
                </span>
              </div>

              {/* Actions */}
              <div className="flex items-center md:justify-end gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleCopyLine(res)}
                  title="کپی این ردیف"
                  aria-label="کپی این ردیف"
                  className={`inline-flex items-center justify-center p-2 rounded-lg transition-colors min-h-[36px] min-w-[36px] cursor-pointer ${
                    isCopied
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'text-slate-500 hover:bg-slate-200/70 hover:text-slate-900'
                  }`}
                >
                  {isCopied ? (
                    <Check className="w-4 h-4 text-emerald-600" aria-hidden="true" />
                  ) : (
                    <Copy className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => onOpenResultPage(res.docId, res.pageNumber)}
                  title="مشاهده در صفحه PDF"
                  className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-50 rounded-lg transition-colors whitespace-nowrap min-h-[36px] cursor-pointer"
                >
                  <span>صفحه</span>
                  <ArrowUpLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
