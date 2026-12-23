import { useState, type ReactNode } from 'react';
import { Copy, Check, ArrowUpLeft, Search, Download } from 'lucide-react';
import type { CrossFileResult, ExtractedDocument } from '../types/pdf';
import {
  copyTextToClipboard,
  downloadSearchResultsCsv,
  downloadSearchResultsTxt,
} from '../utils/clipboard';
import { formatNumberFa, getTextDirection, toPersianDigits } from '../utils/persian';
import {
  calculateSalePrice,
  formatPriceFa,
  type RoundingStep,
} from '../utils/pricing';

interface CrossFileResultsProps {
  query: string;
  results: CrossFileResult[];
  totalRowsCount: number;
  totalPricedCount: number;
  onlyPriced: boolean;
  onOnlyPricedChange: (value: boolean) => void;
  frequentKeywords: string[];
  onQuickKeywordClick: (word: string) => void;
  searchedDocs: ExtractedDocument[];
  markupPercent: number;
  roundingStep: RoundingStep;
  onOpenResultPage: (docId: string, pageNumber: number) => void;
}

function renderHighlightedText(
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
  totalRowsCount,
  totalPricedCount,
  onlyPriced,
  onOnlyPricedChange,
  frequentKeywords,
  onQuickKeywordClick,
  searchedDocs,
  markupPercent,
  roundingStep,
  onOpenResultPage,
}: CrossFileResultsProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const totalPages = searchedDocs.reduce((s, d) => s + d.pageCount, 0);
  const hasQuery = query.trim().length > 0;
  const hasMarkup = markupPercent !== 0;

  const saleHeaderLabel = hasMarkup
    ? `قیمت فروش (${markupPercent > 0 ? '+' : ''}${toPersianDigits(markupPercent)}٪)`
    : 'قیمت فروش';

  const handleCopyLine = async (res: CrossFileResult) => {
    const saleAmount =
      res.priceAmount !== null
        ? calculateSalePrice(res.priceAmount, markupPercent, roundingStep)
        : null;

    const parts = [res.productName];
    if (res.detectedPrice) parts.push(`قیمت خرید: ${res.detectedPrice}`);
    if (saleAmount !== null) {
      parts.push(`قیمت فروش: ${formatPriceFa(saleAmount, res.priceUnit)}`);
    }

    const ok = await copyTextToClipboard(parts.join(' | '));
    if (ok) {
      setCopiedId(res.id);
      window.setTimeout(() => {
        setCopiedId((curr) => (curr === res.id ? null : curr));
      }, 1800);
    }
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200/90 overflow-hidden">
      {/* Table Top Bar: Count + Only-Priced Toggle + Quick Export */}
      <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className="text-sm font-semibold text-slate-900 tabular-nums">
            {hasQuery
              ? `${formatNumberFa(results.length)} کالا پیدا شد`
              : `${formatNumberFa(totalRowsCount)} ردیف`}
          </span>

          <div
            role="group"
            aria-label="فیلتر ردیف‌ها"
            className="flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg"
          >
            <button
              type="button"
              onClick={() => onOnlyPricedChange(true)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap tabular-nums cursor-pointer ${
                onlyPriced
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              فقط قیمت‌دار ({formatNumberFa(totalPricedCount)})
            </button>
            <button
              type="button"
              onClick={() => onOnlyPricedChange(false)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                !onlyPriced
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              همه ردیف‌ها
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={results.length === 0}
            onClick={() =>
              downloadSearchResultsTxt(results, query, { markupPercent, roundingStep })
            }
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200/80 disabled:opacity-40 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap min-h-[34px] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>TXT</span>
          </button>
          <button
            type="button"
            disabled={results.length === 0}
            onClick={() =>
              downloadSearchResultsCsv(results, query, { markupPercent, roundingStep })
            }
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 disabled:opacity-40 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap min-h-[34px] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>اکسل (CSV)</span>
          </button>
        </div>
      </div>

      {/* Real word-by-word quick filters extracted from uploaded PDFs */}
      {frequentKeywords.length > 0 && (
        <div className="px-4 sm:px-5 py-2.5 bg-slate-50/60 border-b border-slate-100 flex items-center gap-2 overflow-x-auto subtle-scroll">
          <span className="text-xs text-slate-500 whitespace-nowrap shrink-0">
            فیلتر سریع:
          </span>
          {frequentKeywords.map((word) => {
            const isActive = query.trim().split(/\s+/).includes(word);
            return (
              <button
                key={word}
                type="button"
                onClick={() => onQuickKeywordClick(word)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-amber-100 border-amber-300 text-amber-950'
                    : 'bg-white border-slate-200 text-slate-700 hover:border-blue-400 hover:text-blue-700'
                }`}
              >
                {word}
              </button>
            );
          })}
        </div>
      )}

      {/* Empty States */}
      {results.length === 0 ? (
        <div className="px-6 sm:px-10 py-14 text-center">
          <div className="w-12 h-12 mx-auto rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center">
            <Search className="w-6 h-6" aria-hidden="true" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-slate-900">
            {hasQuery
              ? `موردی برای «${query.trim()}» پیدا نشد`
              : onlyPriced
              ? 'در این فایل‌ها ردیف قیمت‌داری به‌صورت خودکار شناسایی نشد'
              : 'هنوز ردیفی برای نمایش وجود ندارد'}
          </h2>
          <p className="mt-2 text-sm text-slate-500 max-w-md mx-auto leading-relaxed">
            {hasQuery
              ? 'کلمه‌های کوتاه‌تر را امتحان کنید یا اگر فیلتر «فقط قیمت‌دار» روشن است، روی «همه ردیف‌ها» بزنید.'
              : `می‌توانید از ${toPersianDigits(searchedDocs.length)} فایل (${formatNumberFa(totalPages)} صفحه) گزینه «همه ردیف‌ها» را بزنید تا تمام خطوط در جدول نمایش داده شوند.`}
          </p>
          {onlyPriced && (
            <button
              type="button"
              onClick={() => onOnlyPricedChange(false)}
              className="mt-4 px-4 py-2 text-sm font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors cursor-pointer"
            >
              نمایش همه ردیف‌ها
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Desktop Structured HTML Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full border-collapse text-start">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="w-12 px-3 py-3 text-center border-l border-slate-200/80">
                    ردیف
                  </th>
                  <th className="px-4 py-3 text-start border-l border-slate-200/80">
                    نام کالا
                  </th>
                  <th className="w-40 px-4 py-3 text-start border-l border-slate-200/80 whitespace-nowrap">
                    قیمت خرید
                  </th>
                  <th className="w-44 px-4 py-3 text-start border-l border-slate-200/80 whitespace-nowrap text-emerald-800 bg-emerald-50/50">
                    {saleHeaderLabel}
                  </th>
                  <th className="w-40 px-3 py-3 text-start border-l border-slate-200/80 whitespace-nowrap">
                    فایل و صفحه
                  </th>
                  <th className="w-24 px-3 py-3 text-center whitespace-nowrap">
                    اقدام
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 text-sm">
                {results.map((res, idx) => {
                  const isCopied = copiedId === res.id;
                  const saleAmount =
                    res.priceAmount !== null
                      ? calculateSalePrice(res.priceAmount, markupPercent, roundingStep)
                      : null;

                  return (
                    <tr
                      key={res.id}
                      className="hover:bg-slate-50/80 transition-colors align-middle"
                    >
                      <td className="px-3 py-3 text-center text-xs text-slate-400 tabular-nums border-l border-slate-100">
                        {toPersianDigits(idx + 1)}
                      </td>

                      <td className="px-4 py-3 border-l border-slate-100 min-w-[220px]">
                        <p
                          className="text-slate-900 font-medium leading-[1.75] whitespace-normal break-words"
                          dir={getTextDirection(res.productName)}
                        >
                          {renderHighlightedText(res.productName, res.matchRanges)}
                        </p>
                      </td>

                      <td className="px-4 py-3 border-l border-slate-100 whitespace-nowrap tabular-nums">
                        {res.detectedPrice ? (
                          <span className="font-semibold text-slate-800">
                            {res.detectedPrice}
                          </span>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>

                      <td className="px-4 py-3 border-l border-slate-100 whitespace-nowrap tabular-nums bg-emerald-50/25">
                        {saleAmount !== null ? (
                          <span className="font-bold text-emerald-700">
                            {formatPriceFa(saleAmount, res.priceUnit)}
                          </span>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>

                      <td className="px-3 py-3 border-l border-slate-100 text-xs text-slate-500">
                        <div
                          className="truncate max-w-[140px] font-medium text-slate-700"
                          dir={getTextDirection(res.docFileName)}
                          title={res.docFileName}
                        >
                          {res.docFileName.replace(/\.pdf$/i, '')}
                        </div>
                        <div className="mt-0.5 tabular-nums">
                          صفحه {toPersianDigits(res.pageNumber)}
                        </div>
                      </td>

                      <td className="px-2 py-3 text-center">
                        <div className="inline-flex items-center justify-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => void handleCopyLine(res)}
                            title="کپی نام کالا و قیمت‌ها"
                            aria-label="کپی ردیف"
                            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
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
                            aria-label="مشاهده صفحه PDF"
                            className="p-1.5 text-blue-700 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                          >
                            <ArrowUpLeft className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Clean Stacked Cards */}
          <div className="md:hidden divide-y divide-slate-200/80">
            {results.map((res, idx) => {
              const isCopied = copiedId === res.id;
              const saleAmount =
                res.priceAmount !== null
                  ? calculateSalePrice(res.priceAmount, markupPercent, roundingStep)
                  : null;

              return (
                <div key={res.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <p
                      className="text-sm font-medium text-slate-900 leading-[1.75] min-w-0 flex-1 whitespace-normal break-words"
                      dir={getTextDirection(res.productName)}
                    >
                      <span className="text-xs text-slate-400 tabular-nums me-1.5">
                        {toPersianDigits(idx + 1)}.
                      </span>
                      {renderHighlightedText(res.productName, res.matchRanges)}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="bg-slate-50 rounded-lg px-3 py-2 border border-slate-100">
                      <div className="text-slate-500">قیمت خرید</div>
                      <div className="mt-0.5 text-sm font-semibold text-slate-900 tabular-nums">
                        {res.detectedPrice ?? '—'}
                      </div>
                    </div>
                    <div className="bg-emerald-50/70 rounded-lg px-3 py-2 border border-emerald-100">
                      <div className="text-emerald-700">{saleHeaderLabel}</div>
                      <div className="mt-0.5 text-sm font-bold text-emerald-800 tabular-nums">
                        {saleAmount !== null
                          ? formatPriceFa(saleAmount, res.priceUnit)
                          : '—'}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                    <span className="truncate" dir={getTextDirection(res.docFileName)}>
                      {res.docFileName.replace(/\.pdf$/i, '')} · صفحه{' '}
                      {toPersianDigits(res.pageNumber)}
                    </span>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleCopyLine(res)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg cursor-pointer"
                      >
                        {isCopied ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{isCopied ? 'کپی شد' : 'کپی'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenResultPage(res.docId, res.pageNumber)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-lg cursor-pointer"
                      >
                        <span>صفحه</span>
                        <ArrowUpLeft className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
