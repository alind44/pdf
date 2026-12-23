import { useRef, type KeyboardEvent } from 'react';
import {
  Search,
  X,
  ChevronUp,
  ChevronDown,
  Copy,
  Check,
  Download,
  FileText,
  Layers,
} from 'lucide-react';
import type { ExtractedDocument, ViewMode, WorkspaceTab } from '../types/pdf';
import { formatFileSizeFa, formatNumberFa, toPersianDigits } from '../utils/persian';

interface SearchToolbarProps {
  documents: ExtractedDocument[];
  activeDoc: ExtractedDocument | null;
  workspaceTab: WorkspaceTab;
  onWorkspaceTabChange: (tab: WorkspaceTab) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  // Cross-file count (used when workspaceTab === 'search')
  crossFileResultCount: number;
  // In-page match jump controls (used when workspaceTab === 'pages')
  totalMatches: number;
  activeMatchIndex: number;
  onPrevMatch: () => void;
  onNextMatch: () => void;
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
  copiedAll: boolean;
  onCopyAll: () => void;
  onDownloadTxt: () => void;
  onDownloadCsv: () => void;
  hasOriginalPdf: boolean;
  onDownloadOriginalPdf: () => void;
}

export function SearchToolbar({
  documents,
  activeDoc,
  workspaceTab,
  onWorkspaceTabChange,
  searchQuery,
  onSearchChange,
  crossFileResultCount,
  totalMatches,
  activeMatchIndex,
  onPrevMatch,
  onNextMatch,
  viewMode,
  onViewModeChange,
  copiedAll,
  onCopyAll,
  onDownloadTxt,
  onDownloadCsv,
  hasOriginalPdf,
  onDownloadOriginalPdf,
}: SearchToolbarProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const hasQuery = searchQuery.trim().length > 0;
  const totalPagesAll = documents.reduce((s, d) => s + d.pageCount, 0);
  const hasExtractableDocs = activeDoc
    ? !activeDoc.isScanned
    : documents.some((d) => !d.isScanned);
  const isSearchExportingResults = workspaceTab === 'search' && hasQuery;
  const canExportCsv = isSearchExportingResults
    ? crossFileResultCount > 0
    : hasExtractableDocs;
  const canExportTxt = isSearchExportingResults
    ? crossFileResultCount > 0
    : hasExtractableDocs;

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (workspaceTab === 'pages' && e.key === 'Enter' && totalMatches > 0) {
      e.preventDefault();
      if (e.shiftKey) {
        onPrevMatch();
      } else {
        onNextMatch();
      }
    } else if (e.key === 'Escape' && hasQuery) {
      e.preventDefault();
      onSearchChange('');
      inputRef.current?.focus();
    }
  };

  return (
    <div className="bg-white border-b border-slate-200/90 lg:sticky lg:top-0 lg:z-20">
      <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-4 space-y-3.5">
        {/* Top row: Current scope + export actions */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 min-w-0">
              {activeDoc ? (
                <FileText className="w-5 h-5 text-blue-700 shrink-0" aria-hidden="true" />
              ) : (
                <Layers className="w-5 h-5 text-blue-700 shrink-0" aria-hidden="true" />
              )}
              <h1
                className="text-base sm:text-lg font-bold text-slate-900 truncate"
                dir="auto"
                title={activeDoc ? activeDoc.fileName : 'همه فایل‌های PDF'}
              >
                {activeDoc ? activeDoc.fileName : 'جست‌وجو در همه فایل‌های PDF'}
              </h1>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs sm:text-sm text-slate-500 tabular-nums">
              {activeDoc ? (
                <>
                  <span>{toPersianDigits(activeDoc.pageCount)} صفحه</span>
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <span>{formatNumberFa(activeDoc.totalWords)} کلمه</span>
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <span>{formatFileSizeFa(activeDoc.fileSize)}</span>
                </>
              ) : (
                <>
                  <span>{toPersianDigits(documents.length)} فایل ذخیره‌شده</span>
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <span>{formatNumberFa(totalPagesAll)} صفحه آماده جست‌وجو</span>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {activeDoc && hasOriginalPdf && (
              <button
                type="button"
                onClick={onDownloadOriginalPdf}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-sm font-medium rounded-lg border bg-white border-slate-200 text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 min-h-[40px] cursor-pointer"
              >
                <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>فایل PDF</span>
              </button>
            )}

            {activeDoc && !activeDoc.isScanned && workspaceTab === 'pages' && (
              <button
                type="button"
                onClick={onCopyAll}
                className={`inline-flex items-center justify-center gap-2 px-3.5 py-2 text-sm font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 min-h-[40px] cursor-pointer ${
                  copiedAll
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                {copiedAll ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                    <span>کپی شد</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>کپی کل متن</span>
                  </>
                )}
              </button>
            )}

            {canExportTxt && (
              <button
                type="button"
                onClick={onDownloadTxt}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-lg border bg-white border-slate-200 text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 min-h-[40px] cursor-pointer"
              >
                <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{isSearchExportingResults ? 'دانلود نتایج TXT' : 'دانلود TXT'}</span>
              </button>
            )}

            {canExportCsv && (
              <button
                type="button"
                onClick={onDownloadCsv}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[40px] cursor-pointer"
              >
                <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{isSearchExportingResults ? 'دانلود اکسل (CSV)' : 'دانلود اکسل'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Bottom row: Unified Live Search + Mode Toggle */}
        <div className="flex flex-col lg:flex-row lg:items-center gap-3">
          <div className="flex-1 flex flex-col sm:flex-row sm:items-center gap-2.5 min-w-0">
            <div className="relative flex-1 min-w-0">
              <Search
                className="w-4 h-4 text-slate-400 pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                ref={inputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={
                  activeDoc
                    ? 'جست‌وجوی کلمه‌به‌کلمه نام کالا (به هر ترتیبی، مثلاً: سامسونگ A55)...'
                    : 'جست‌وجوی کلمه‌به‌کلمه در تمام فایل‌ها (به هر ترتیبی)...'
                }
                aria-label="جست‌وجو در متن فایل‌ها"
                className="w-full ps-10 pe-10 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 transition-colors min-h-[42px]"
              />
              {hasQuery && (
                <button
                  type="button"
                  onClick={() => {
                    onSearchChange('');
                    inputRef.current?.focus();
                  }}
                  aria-label="پاک کردن جست‌وجو"
                  className="absolute end-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700 rounded-md hover:bg-slate-200/70 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              )}
            </div>

            {hasQuery && workspaceTab === 'search' && (
              <span className="text-sm text-slate-600 tabular-nums whitespace-nowrap px-1 shrink-0">
                {crossFileResultCount > 0
                  ? `${formatNumberFa(crossFileResultCount)} کالا`
                  : 'موردی یافت نشد'}
              </span>
            )}

            {hasQuery && workspaceTab === 'pages' && activeDoc && (
              <div className="flex items-center justify-between sm:justify-start gap-2 shrink-0">
                <span className="text-sm text-slate-600 tabular-nums whitespace-nowrap px-1">
                  {totalMatches > 0
                    ? `${formatNumberFa(activeMatchIndex + 1)} از ${formatNumberFa(totalMatches)} نتیجه`
                    : 'نتیجه‌ای یافت نشد'}
                </span>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={onPrevMatch}
                    disabled={totalMatches === 0}
                    aria-label="نتیجه قبلی"
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs sm:text-sm font-medium bg-slate-100 hover:bg-slate-200/80 disabled:opacity-40 disabled:cursor-not-allowed text-slate-800 rounded-lg transition-colors whitespace-nowrap min-h-[40px] cursor-pointer"
                  >
                    <ChevronUp className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>قبلی</span>
                  </button>
                  <button
                    type="button"
                    onClick={onNextMatch}
                    disabled={totalMatches === 0}
                    aria-label="نتیجه بعدی"
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs sm:text-sm font-medium bg-slate-100 hover:bg-slate-200/80 disabled:opacity-40 disabled:cursor-not-allowed text-slate-800 rounded-lg transition-colors whitespace-nowrap min-h-[40px] cursor-pointer"
                  >
                    <ChevronDown className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>بعدی</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 self-start lg:self-auto shrink-0">
            {activeDoc && !activeDoc.isScanned && (
              <div
                role="group"
                aria-label="حالت نمایش"
                className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg"
              >
                <button
                  type="button"
                  onClick={() => onWorkspaceTabChange('search')}
                  className={`px-3 py-1.5 text-sm font-medium rounded-md transition-all whitespace-nowrap shrink-0 min-h-[36px] cursor-pointer ${
                    workspaceTab === 'search'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  جدول قیمت‌ها
                </button>
                <button
                  type="button"
                  onClick={() => onWorkspaceTabChange('pages')}
                  className={`px-3 py-1.5 text-sm font-medium rounded-md transition-all whitespace-nowrap shrink-0 min-h-[36px] cursor-pointer ${
                    workspaceTab === 'pages'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  صفحات PDF
                </button>
              </div>
            )}

            {activeDoc && workspaceTab === 'pages' && !activeDoc.isScanned && (
              <div
                role="group"
                aria-label="حالت نمایش صفحات"
                className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg"
              >
                <button
                  type="button"
                  onClick={() => onViewModeChange('all')}
                  className={`px-3 py-1.5 text-xs sm:text-sm font-medium rounded-md transition-all whitespace-nowrap shrink-0 min-h-[36px] cursor-pointer ${
                    viewMode === 'all'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  همه
                </button>
                <button
                  type="button"
                  onClick={() => onViewModeChange('single')}
                  className={`px-3 py-1.5 text-xs sm:text-sm font-medium rounded-md transition-all whitespace-nowrap shrink-0 min-h-[36px] cursor-pointer ${
                    viewMode === 'single'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  تک‌صفحه
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
