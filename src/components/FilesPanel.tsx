import { useState, useCallback, type DragEvent } from 'react';
import {
  FolderOpen,
  Upload,
  FileText,
  RefreshCw,
  Trash2,
  Download,
  ArrowRight,
  BookOpen,
} from 'lucide-react';
import type { ExtractedDocument } from '../types/pdf';
import {
  formatDateFa,
  formatFileSizeFa,
  getTextDirection,
  toPersianDigits,
} from '../utils/persian';

interface FilesPanelProps {
  documents: ExtractedDocument[];
  onFilesSelected: (files: File[]) => void;
  onSelectFilesClick: () => void;
  onReplaceDoc: (docId: string) => void;
  onDeleteDoc: (docId: string) => void;
  onDownloadDocTxt: (doc: ExtractedDocument) => void;
  onOpenDocPages: (docId: string) => void;
  onBackToSearch: () => void;
}

export function FilesPanel({
  documents,
  onFilesSelected,
  onSelectFilesClick,
  onReplaceDoc,
  onDeleteDoc,
  onDownloadDocTxt,
  onOpenDocPages,
  onBackToSearch,
}: FilesPanelProps) {
  const [isDragging, setIsDragging] = useState(false);

  const handleDragOver = useCallback(
    (e: DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      if (!isDragging) setIsDragging(true);
    },
    [isDragging]
  );

  const handleDragLeave = useCallback((e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.currentTarget === e.target || !e.currentTarget.contains(e.relatedTarget as Node)) {
      setIsDragging(false);
    }
  }, []);

  const handleDrop = useCallback(
    (e: DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDragging(false);
      const files = Array.from(e.dataTransfer.files ?? []);
      if (files.length > 0) {
        onFilesSelected(files);
      }
    },
    [onFilesSelected]
  );

  return (
    <main className="max-w-3xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
      <div className="mb-6 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-white text-[#1D4ED8] flex items-center justify-center shrink-0">
            <FolderOpen className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-bold text-white">
              فایل‌های PDF
            </h1>
            <p className="text-xs sm:text-sm text-blue-100 tabular-nums">
              {documents.length > 0
                ? `${toPersianDigits(documents.length)} فایل ذخیره‌شده در حافظه مرورگر`
                : 'فایل‌های لیست قیمت خود را اضافه کنید'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onBackToSearch}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium text-[#1D4ED8] bg-white hover:bg-blue-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>بازگشت به سرچ</span>
        </button>
      </div>

      {/* Flat Upload Dropzone */}
      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={onSelectFilesClick}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelectFilesClick();
          }
        }}
        className={`bg-white rounded-2xl border-2 border-dashed p-7 sm:p-9 text-center transition-colors cursor-pointer mb-6 ${
          isDragging
            ? 'border-white bg-blue-50'
            : 'border-white/70 hover:border-white'
        }`}
      >
        <div className="w-11 h-11 mx-auto rounded-xl bg-[#EFF6FF] text-[#1D4ED8] flex items-center justify-center">
          <Upload className="w-5 h-5" aria-hidden="true" />
        </div>
        <div className="mt-3 text-sm sm:text-base font-semibold text-[#0F2A5F]">
          {isDragging
            ? 'فایل‌ها را اینجا رها کنید'
            : 'برای افزودن یک یا چند فایل PDF کلیک کنید یا اینجا بکشید'}
        </div>
        <div className="mt-1 text-xs text-[#64748B]">
          اگر فایل هم‌نام قبلاً وجود داشته باشد، به‌صورت خودکار به‌روزرسانی می‌شود.
        </div>
      </div>

      {/* Saved Files List */}
      {documents.length > 0 && (
        <div className="bg-white rounded-2xl border border-[#DBEAFE] overflow-hidden">
          <div className="px-5 py-3 bg-[#F8FBFF] border-b border-[#DBEAFE] text-xs font-semibold text-[#3B61A8]">
            لیست فایل‌های بارگذاری‌شده
          </div>

          <div className="divide-y divide-[#EFF6FF]">
            {documents.map((doc) => (
              <div
                key={doc.id}
                className="px-4 sm:px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#F8FBFF] transition-colors"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-[#EFF6FF] text-[#1D4ED8] flex items-center justify-center shrink-0 mt-0.5">
                    <FileText className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <div
                      className="text-sm font-semibold text-[#0F2A5F] truncate"
                      dir={getTextDirection(doc.fileName)}
                      title={doc.fileName}
                    >
                      {doc.fileName}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#64748B] tabular-nums">
                      <span>{toPersianDigits(doc.pageCount)} صفحه</span>
                      <span aria-hidden="true" className="text-[#CBD5E1]">·</span>
                      <span>{formatFileSizeFa(doc.fileSize)}</span>
                      <span aria-hidden="true" className="text-[#CBD5E1]">·</span>
                      <span>{formatDateFa(doc.updatedAt)}</span>
                      {doc.isScanned && (
                        <>
                          <span aria-hidden="true" className="text-[#CBD5E1]">·</span>
                          <span className="text-amber-700 font-medium">اسکن‌شده</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                  {!doc.isScanned && (
                    <>
                      <button
                        type="button"
                        onClick={() => onOpenDocPages(doc.id)}
                        title="مشاهده صفحات PDF"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#1D4ED8] bg-[#EFF6FF] hover:bg-[#DBEAFE] rounded-lg transition-colors cursor-pointer"
                      >
                        <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>صفحات</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDownloadDocTxt(doc)}
                        title="دانلود متن (TXT)"
                        aria-label={`دانلود متن ${doc.fileName}`}
                        className="p-2 text-[#475569] hover:text-[#1D4ED8] hover:bg-[#EFF6FF] rounded-lg transition-colors cursor-pointer"
                      >
                        <Download className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => onReplaceDoc(doc.id)}
                    title="جایگزینی با نسخه جدید"
                    aria-label={`جایگزینی ${doc.fileName}`}
                    className="p-2 text-[#475569] hover:text-[#1D4ED8] hover:bg-[#EFF6FF] rounded-lg transition-colors cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteDoc(doc.id)}
                    title="حذف فایل"
                    aria-label={`حذف ${doc.fileName}`}
                    className="p-2 text-[#64748B] hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </main>
  );
}
