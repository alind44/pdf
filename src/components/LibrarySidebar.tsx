import { useState, type FormEvent } from 'react';
import { FileText, Layers, RefreshCw, Trash2, Plus, Download } from 'lucide-react';
import type { ExtractedDocument, ExtractedPage, SearchMatch, WorkspaceTab } from '../types/pdf';
import { formatDateFa, toPersianDigits } from '../utils/persian';

interface LibrarySidebarProps {
  documents: ExtractedDocument[];
  selectedDocId: string | 'all';
  workspaceTab: WorkspaceTab;
  onSelectAllDocs: () => void;
  onSelectDoc: (docId: string) => void;
  onAddFilesClick: () => void;
  onDownloadDoc: (doc: ExtractedDocument) => void;
  onReplaceDoc: (docId: string) => void;
  onDeleteDoc: (docId: string) => void;
  // Page navigation props (when viewing a specific document in pages tab)
  activeDocPages: ExtractedPage[];
  activePage: number;
  matchesByPage: Map<number, SearchMatch[]>;
  hasQuery: boolean;
  onSelectPage: (pageNumber: number) => void;
}

export function LibrarySidebar({
  documents,
  selectedDocId,
  workspaceTab,
  onSelectAllDocs,
  onSelectDoc,
  onAddFilesClick,
  onDownloadDoc,
  onReplaceDoc,
  onDeleteDoc,
  activeDocPages,
  activePage,
  matchesByPage,
  hasQuery,
  onSelectPage,
}: LibrarySidebarProps) {
  const [sidebarPane, setSidebarPane] = useState<'files' | 'pages'>('files');
  const [jumpInput, setJumpInput] = useState('');

  const canShowPagesTab = workspaceTab === 'pages' && selectedDocId !== 'all' && activeDocPages.length > 0;
  const effectivePane = canShowPagesTab ? sidebarPane : 'files';

  const handleJumpSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = jumpInput
      .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
      .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
      .trim();
    const num = Number.parseInt(cleaned, 10);
    if (!Number.isNaN(num) && num >= 1 && num <= activeDocPages.length) {
      onSelectPage(num);
      setJumpInput('');
    }
  };

  return (
    <>
      {/* Mobile / Tablet compact file strip */}
      <div className="lg:hidden mb-4 space-y-2.5">
        <div className="bg-white rounded-xl border border-slate-200/90 p-2.5 flex items-center gap-2 overflow-x-auto subtle-scroll">
          <button
            type="button"
            onClick={onSelectAllDocs}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[36px] cursor-pointer ${
              selectedDocId === 'all'
                ? 'bg-blue-700 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200/80'
            }`}
          >
            <Layers className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>همه فایل‌ها ({toPersianDigits(documents.length)})</span>
          </button>

          {documents.map((doc) => {
            const isSelected = selectedDocId === doc.id;
            return (
              <button
                key={doc.id}
                type="button"
                onClick={() => onSelectDoc(doc.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 max-w-[200px] min-h-[36px] cursor-pointer ${
                  isSelected
                    ? 'bg-blue-700 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200/80'
                }`}
              >
                <FileText className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate" dir="auto">
                  {doc.baseName}
                </span>
              </button>
            );
          })}
        </div>

        {canShowPagesTab && (
          <div className="bg-white rounded-xl border border-slate-200/90 p-2.5 flex items-center gap-2 overflow-x-auto subtle-scroll">
            <span className="text-xs font-medium text-slate-500 whitespace-nowrap shrink-0 px-1.5">
              صفحات:
            </span>
            {activeDocPages.map((page) => {
              const matchCount = matchesByPage.get(page.pageNumber)?.length ?? 0;
              const isActive = page.pageNumber === activePage;
              return (
                <button
                  key={page.pageNumber}
                  type="button"
                  onClick={() => onSelectPage(page.pageNumber)}
                  className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[34px] tabular-nums cursor-pointer ${
                    isActive
                      ? 'bg-blue-700 text-white'
                      : hasQuery && matchCount > 0
                      ? 'bg-amber-50 text-amber-900'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200/80'
                  }`}
                >
                  <span>{toPersianDigits(page.pageNumber)}</span>
                  {hasQuery && matchCount > 0 && (
                    <span className={isActive ? 'text-blue-100' : 'text-amber-700'}>
                      ({toPersianDigits(matchCount)})
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Desktop sticky sidebar */}
      <aside className="hidden lg:block w-[276px] shrink-0">
        <div className="sticky top-[156px] bg-white rounded-xl border border-slate-200/90 overflow-hidden">
          {canShowPagesTab ? (
            <div className="p-2 border-b border-slate-100 flex items-center gap-1 bg-slate-50/70">
              <button
                type="button"
                onClick={() => setSidebarPane('files')}
                className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  effectivePane === 'files'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                فایل‌ها ({toPersianDigits(documents.length)})
              </button>
              <button
                type="button"
                onClick={() => setSidebarPane('pages')}
                className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  effectivePane === 'pages'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                صفحات ({toPersianDigits(activeDocPages.length)})
              </button>
            </div>
          ) : (
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900">فایل‌های شما</h2>
              <span className="text-xs text-slate-500 tabular-nums">
                {toPersianDigits(documents.length)} فایل
              </span>
            </div>
          )}

          {effectivePane === 'files' ? (
            <div className="p-2 space-y-1 max-h-[calc(100vh-250px)] overflow-y-auto subtle-scroll">
              <button
                type="button"
                onClick={onSelectAllDocs}
                className={`w-full px-3 py-2.5 rounded-lg text-sm flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                  selectedDocId === 'all'
                    ? 'bg-blue-50 text-blue-800 font-semibold'
                    : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <Layers className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">همه فایل‌ها</span>
                </span>
                <span className="text-xs tabular-nums text-slate-500 shrink-0">
                  {toPersianDigits(documents.reduce((s, d) => s + d.pageCount, 0))} ص
                </span>
              </button>

              <div className="my-1.5 border-t border-slate-100" />

              {documents.map((doc) => {
                const isSelected = selectedDocId === doc.id;
                return (
                  <div
                    key={doc.id}
                    className={`group rounded-lg transition-colors ${
                      isSelected ? 'bg-blue-50/90' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-1 px-2.5 py-2">
                      <button
                        type="button"
                        onClick={() => onSelectDoc(doc.id)}
                        className="flex-1 min-w-0 text-start cursor-pointer"
                      >
                        <div
                          className={`text-sm truncate ${
                            isSelected ? 'font-semibold text-blue-900' : 'font-medium text-slate-800'
                          }`}
                          dir="auto"
                          title={doc.fileName}
                        >
                          {doc.baseName}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500 tabular-nums">
                          <span>{toPersianDigits(doc.pageCount)} صفحه</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatDateFa(doc.updatedAt)}</span>
                          {doc.isScanned && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-amber-700 font-medium">اسکن‌شده</span>
                            </>
                          )}
                        </div>
                      </button>

                      <div className="flex items-center gap-0.5 shrink-0 pt-0.5">
                        {!doc.isScanned && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDownloadDoc(doc);
                            }}
                            title="دانلود فایل متنی (TXT)"
                            aria-label={`دانلود متن فایل ${doc.fileName}`}
                            className="p-1.5 text-slate-400 hover:text-blue-700 hover:bg-white rounded-md transition-colors cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onReplaceDoc(doc.id);
                          }}
                          title="به‌روزرسانی با فایل جدید"
                          aria-label={`به‌روزرسانی فایل ${doc.fileName}`}
                          className="p-1.5 text-slate-400 hover:text-blue-700 hover:bg-white rounded-md transition-colors cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteDoc(doc.id);
                          }}
                          title="حذف فایل"
                          aria-label={`حذف فایل ${doc.fileName}`}
                          className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-white rounded-md transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}

              <button
                type="button"
                onClick={onAddFilesClick}
                className="w-full mt-2 px-3 py-2 text-xs font-medium text-blue-700 hover:bg-blue-50 rounded-lg border border-dashed border-blue-200 flex items-center justify-center gap-1.5 transition-colors cursor-pointer min-h-[38px]"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>افزودن یا جایگزینی فایل PDF</span>
              </button>
            </div>
          ) : (
            <div>
              {activeDocPages.length > 6 && (
                <form
                  onSubmit={handleJumpSubmit}
                  className="px-3 py-2.5 border-b border-slate-100 flex items-center gap-1.5"
                >
                  <input
                    type="text"
                    inputMode="numeric"
                    value={jumpInput}
                    onChange={(e) => setJumpInput(e.target.value)}
                    placeholder={`پرش به ۱ تا ${toPersianDigits(activeDocPages.length)}`}
                    aria-label="شماره صفحه برای پرش"
                    className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums"
                  />
                  <button
                    type="submit"
                    className="px-2.5 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    برو
                  </button>
                </form>
              )}

              <nav
                aria-label="پرش به صفحه"
                className="max-h-[calc(100vh-280px)] overflow-y-auto subtle-scroll p-2 space-y-0.5"
              >
                {activeDocPages.map((page) => {
                  const matchCount = matchesByPage.get(page.pageNumber)?.length ?? 0;
                  const isActive = page.pageNumber === activePage;
                  const isDimmed = hasQuery && matchCount === 0;

                  return (
                    <button
                      key={page.pageNumber}
                      type="button"
                      onClick={() => onSelectPage(page.pageNumber)}
                      className={`w-full px-3 py-2 rounded-lg text-sm flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-blue-50 text-blue-800 font-semibold'
                          : isDimmed
                          ? 'text-slate-400 hover:bg-slate-50 hover:text-slate-600'
                          : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900'
                      }`}
                    >
                      <span className="tabular-nums whitespace-nowrap">
                        صفحه {toPersianDigits(page.pageNumber)}
                      </span>
                      <span
                        className={`text-xs tabular-nums whitespace-nowrap ${
                          hasQuery && matchCount > 0
                            ? isActive
                              ? 'text-blue-700 font-semibold'
                              : 'text-amber-700 font-semibold'
                            : 'text-slate-400'
                        }`}
                      >
                        {hasQuery
                          ? matchCount > 0
                            ? `${toPersianDigits(matchCount)} مورد`
                            : '—'
                          : page.wordCount > 0
                          ? `${toPersianDigits(page.wordCount)} کلمه`
                          : 'خالی'}
                      </span>
                    </button>
                  );
                })}
              </nav>
            </div>
          )}
        </div>
      </aside>
    </>
  );
}
