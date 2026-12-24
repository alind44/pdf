import { memo, useState, type ReactNode } from 'react';
import { Copy, Check, ArrowUpLeft, Search } from 'lucide-react';
import type { CrossFileResult, ExtractedDocument } from '../types/pdf';
import { copyTextToClipboard } from '../utils/clipboard';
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
  isPending?: boolean;
  onShowMore?: () => void;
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

export const CrossFileResults = memo(function CrossFileResults({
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
  isPending = false,
  onShowMore,
}: CrossFileResultsProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const totalPages = searchedDocs.reduce((s, d) => s + d.pageCount, 0);
  const hasQuery = query.trim().length > 0;
  const hasMarkup = markupPercent !== 0;
  const remainingCount = Math.max(0, totalRowsCount - results.length);

  const saleHeaderLabel = hasMarkup
    ? `قیمت فروش (${markupPercent > 0 ? '+' : ''}${toPersianDigits(markupPercent)}٪)`
    : 'قیمت فروش';

  const visibleKeywords = frequentKeywords.slice(0, 6);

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
    <div
      className={`bg-white rounded-2xl border border-[#DBEAFE] overflow-hidden transition-opacity ${
        isPending ? 'opacity-75' : 'opacity-100'
      }`}
    >
      {/* Clean Table Top Bar */}
      <div className="px-4 sm:px-5 py-3 border-b border-[#DBEAFE] bg-[#F8FBFF] flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm font-semibold text-[#0F2A5F] tabular-nums">
            {hasQuery
              ? `${formatNumberFa(totalRowsCount)} کالا`
              : `${formatNumberFa(totalRowsCount)} ردیف`}
          </span>

          <div
            role="group"
            aria-label="فیلتر ردیف‌ها"
            className="flex items-center gap-0.5 p-0.5 bg-[#EFF6FF] border border-[#DBEAFE] rounded-lg"
          >
            <button
              type="button"
              onClick={() => onOnlyPricedChange(true)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap tabular-nums cursor-pointer ${
                onlyPriced
                  ? 'bg-[#1D4ED8] text-white'
                  : 'text-[#3B61A8] hover:text-[#1D4ED8]'
              }`}
            >
              قیمت‌دار ({formatNumberFa(totalPricedCount)})
            </button>
            <button
              type="button"
              onClick={() => onOnlyPricedChange(false)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                !onlyPriced
                  ? 'bg-[#1D4ED8] text-white'
                  : 'text-[#3B61A8] hover:text-[#1D4ED8]'
              }`}
            >
              همه ردیف‌ها
            </button>
          </div>
        </div>

        {visibleKeywords.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto subtle-scroll max-w-full">
            {visibleKeywords.map((word) => {
              const isActive = query.trim().split(/\s+/).includes(word);
              return (
                <button
                  key={word}
                  type="button"
                  onClick={() => onQuickKeywordClick(word)}
                  className={`px-2 py-1 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'bg-amber-100 text-amber-950 font-medium'
                      : 'bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  {word}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Empty States */}
      {results.length === 0 ? (
        <div className="px-6 py-14 text-center">
          <div className="w-11 h-11 mx-auto rounded-xl bg-slate-100 text-slate-400 flex items-center justify-center">
            <Search className="w-5 h-5" aria-hidden="true" />
          </div>
          <h2 className="mt-3.5 text-sm sm:text-base font-semibold text-slate-900">
            {hasQuery
              ? `موردی برای «${query.trim()}» پیدا نشد`
              : onlyPriced
              ? 'ردیف قیمت‌داری به‌صورت خودکار پیدا نشد'
              : 'ردیفی برای نمایش وجود ندارد'}
          </h2>
          <p className="mt-1.5 text-xs sm:text-sm text-slate-500 max-w-md mx-auto leading-relaxed">
            {hasQuery
              ? 'کلمه کوتاه‌تری امتحان کنید یا روی «همه ردیف‌ها» بزنید.'
              : `از ${toPersianDigits(searchedDocs.length)} فایل (${formatNumberFa(totalPages)} صفحه) می‌توانید «همه ردیف‌ها» را ببینید.`}
          </p>
          {onlyPriced && (
            <button
              type="button"
              onClick={() => onOnlyPricedChange(false)}
              className="mt-4 px-4 py-2 text-xs sm:text-sm font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors cursor-pointer"
            >
              نمایش همه ردیف‌ها
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Desktop Clean Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full border-collapse text-start">
              <thead>
                <tr className="bg-[#EFF6FF] border-b border-[#DBEAFE] text-xs font-semibold text-[#1E40AF]">
                  <th className="w-12 px-3 py-3 text-center">#</th>
                  <th className="px-4 py-3 text-start">نام کالا</th>
                  <th className="w-36 px-4 py-3 text-start whitespace-nowrap">
                    قیمت خرید
                  </th>
                  <th className="w-40 px-4 py-3 text-start whitespace-nowrap text-[#1D4ED8]">
                    {saleHeaderLabel}
                  </th>
                  <th className="w-36 px-3 py-3 text-start whitespace-nowrap">
                    فایل / صفحه
                  </th>
                  <th className="w-20 px-2 py-3 text-center whitespace-nowrap">
                    اقدام
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFF6FF] text-sm">
                {results.map((res, idx) => {
                  const isCopied = copiedId === res.id;
                  const saleAmount =
                    res.priceAmount !== null
                      ? calculateSalePrice(res.priceAmount, markupPercent, roundingStep)
                      : null;

                  return (
                    <tr
                      key={res.id}
                      className="hover:bg-[#F8FBFF] transition-colors align-middle"
                    >
                      <td className="px-3 py-3 text-center text-xs text-[#64748B] tabular-nums">
                        {toPersianDigits(idx + 1)}
                      </td>

                      <td className="px-4 py-3 min-w-[220px]">
                        <p
                          className="text-[#0F2A5F] font-medium leading-[1.7] whitespace-normal break-words"
                          dir={getTextDirection(res.productName)}
                        >
                          {renderHighlightedText(res.productName, res.matchRanges)}
                        </p>
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap tabular-nums">
                        {res.detectedPrice ? (
                          <span className="font-semibold text-[#334155]">
                            {res.detectedPrice}
                          </span>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap tabular-nums">
                        {saleAmount !== null ? (
                          <span className="font-bold text-[#1D4ED8]">
                            {formatPriceFa(saleAmount, res.priceUnit)}
                          </span>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>

                      <td className="px-3 py-3 text-xs text-slate-500">
                        <div
                          className="truncate max-w-[130px] text-slate-600"
                          dir={getTextDirection(res.docFileName)}
                          title={res.docFileName}
                        >
                          {res.docFileName.replace(/\.pdf$/i, '')}
                        </div>
                        <div className="mt-0.5 tabular-nums text-slate-400">
                          ص {toPersianDigits(res.pageNumber)}
                        </div>
                      </td>

                      <td className="px-2 py-3 text-center">
                        <div className="inline-flex items-center justify-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => void handleCopyLine(res)}
                            title="کپی ردیف"
                            aria-label="کپی ردیف"
                            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                              isCopied
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'text-slate-400 hover:bg-slate-100 hover:text-slate-800'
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
                            title="مشاهده در PDF"
                            aria-label="مشاهده صفحه PDF"
                            className="p-1.5 text-slate-400 hover:bg-blue-50 hover:text-blue-700 rounded-lg transition-colors cursor-pointer"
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
          <div className="md:hidden divide-y divide-slate-100">
            {results.map((res, idx) => {
              const isCopied = copiedId === res.id;
              const saleAmount =
                res.priceAmount !== null
                  ? calculateSalePrice(res.priceAmount, markupPercent, roundingStep)
                  : null;

              return (
                <div key={res.id} className="p-4 space-y-2.5">
                  <p
                    className="text-sm font-medium text-slate-900 leading-[1.7] whitespace-normal break-words"
                    dir={getTextDirection(res.productName)}
                  >
                    <span className="text-xs text-slate-400 tabular-nums me-1.5">
                      {toPersianDigits(idx + 1)}.
                    </span>
                    {renderHighlightedText(res.productName, res.matchRanges)}
                  </p>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="bg-[#F8FBFF] border border-[#EFF6FF] rounded-lg px-3 py-2">
                      <div className="text-[#64748B]">قیمت خرید</div>
                      <div className="mt-0.5 text-sm font-semibold text-[#0F2A5F] tabular-nums">
                        {res.detectedPrice ?? '—'}
                      </div>
                    </div>
                    <div className="bg-[#EFF6FF] border border-[#DBEAFE] rounded-lg px-3 py-2">
                      <div className="text-[#1D4ED8]">{saleHeaderLabel}</div>
                      <div className="mt-0.5 text-sm font-bold text-[#1D4ED8] tabular-nums">
                        {saleAmount !== null
                          ? formatPriceFa(saleAmount, res.priceUnit)
                          : '—'}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                    <span className="truncate" dir={getTextDirection(res.docFileName)}>
                      {res.docFileName.replace(/\.pdf$/i, '')} · ص{' '}
                      {toPersianDigits(res.pageNumber)}
                    </span>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleCopyLine(res)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md cursor-pointer"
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
                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-md cursor-pointer"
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
          {remainingCount > 0 && onShowMore && (
            <div className="px-4 py-3.5 bg-[#F8FBFF] border-t border-[#DBEAFE] flex flex-wrap items-center justify-center gap-3">
              <span className="text-xs text-[#64748B] tabular-nums">
                نمایش {formatNumberFa(results.length)} از {formatNumberFa(totalRowsCount)} مورد
              </span>
              <button
                type="button"
                onClick={onShowMore}
                className="px-4 py-1.5 text-xs font-semibold text-[#1D4ED8] bg-white border border-[#DBEAFE] hover:bg-[#EFF6FF] rounded-lg transition-colors cursor-pointer"
              >
                نمایش نتایج بیشتر
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
});
