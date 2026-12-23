import { useState, useCallback, type DragEvent } from 'react';
import { FileText, Upload, AlertCircle } from 'lucide-react';

interface UploadDropzoneProps {
  onFilesSelected: (files: File[]) => void;
  errorMessage?: string | null;
  onDismissError?: () => void;
}

export function UploadDropzone({
  onFilesSelected,
  errorMessage,
  onDismissError,
}: UploadDropzoneProps) {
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

  const handleOpenPicker = () => {
    const input = document.getElementById('pdf-file-input') as HTMLInputElement | null;
    input?.click();
  };

  return (
    <main className="max-w-3xl mx-auto px-4 sm:px-6 pt-12 sm:pt-20 pb-20">
      <div className="text-center mb-10">
        <h1 className="text-3xl sm:text-4xl font-bold text-slate-900 leading-[1.35] [text-wrap:balance]">
          جست‌وجوی سریع محصول و قیمت در فایل‌های PDF
        </h1>
        <p className="mt-4 text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl mx-auto">
          یک یا چند فایل PDF لیست قیمت را بارگذاری کنید تا به‌صورت محلی ذخیره شوند و با جست‌وجوی نام کالا فوراً قیمت آن را پیدا کنید.
        </p>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="mb-6 bg-red-50 border border-red-200 rounded-xl px-4 py-3.5 flex items-start justify-between gap-3 text-red-900"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
            <p className="text-sm leading-relaxed">{errorMessage}</p>
          </div>
          {onDismissError && (
            <button
              type="button"
              onClick={onDismissError}
              className="text-xs font-medium text-red-700 hover:text-red-900 whitespace-nowrap shrink-0 px-2 py-1 rounded hover:bg-red-100 transition-colors cursor-pointer"
            >
              بستن
            </button>
          )}
        </div>
      )}

      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={handleOpenPicker}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleOpenPicker();
          }
        }}
        aria-label="ناحیه بارگذاری فایل‌های PDF با کلیک یا کشیدن و رها کردن"
        className={`group bg-white rounded-2xl border-2 border-dashed p-10 sm:p-16 text-center transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 ${
          isDragging
            ? 'border-blue-600 bg-blue-50/40 scale-[1.005]'
            : 'border-slate-300 hover:border-blue-500 hover:bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]'
        }`}
      >
        <div
          className={`w-14 h-14 mx-auto rounded-xl flex items-center justify-center transition-colors duration-200 ${
            isDragging
              ? 'bg-blue-100 text-blue-700'
              : 'bg-slate-100 text-slate-600 group-hover:bg-blue-50 group-hover:text-blue-700'
          }`}
        >
          <FileText className="w-7 h-7" strokeWidth={1.75} aria-hidden="true" />
        </div>

        <h2 className="mt-6 text-lg sm:text-xl font-semibold text-slate-900">
          {isDragging
            ? 'فایل‌های PDF را اینجا رها کنید'
            : 'فایل‌های PDF را بکشید و اینجا رها کنید'}
        </h2>

        <p className="mt-2 text-sm text-slate-500">
          امکان انتخاب هم‌زمان چندین فایل PDF و به‌روزرسانی ماهانه هر فایل
        </p>

        <div className="mt-7">
          <span className="inline-flex items-center gap-2 px-6 py-3 bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium rounded-xl transition-colors whitespace-nowrap min-h-[44px]">
            <Upload className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>انتخاب فایل‌های PDF</span>
          </span>
        </div>
      </div>

      <div className="mt-8 flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-sm text-slate-500">
        <span>پشتیبانی از چند فایل هم‌زمان</span>
        <span aria-hidden="true" className="text-slate-300">·</span>
        <span>ذخیره محلی در مرورگر</span>
        <span aria-hidden="true" className="text-slate-300">·</span>
        <span>تشخیص خودکار فاصله و ستون قیمت</span>
      </div>

      <div className="mt-14 pt-8 border-t border-slate-200/90 grid grid-cols-1 sm:grid-cols-3 gap-8 text-start">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">جست‌وجوی یکجا در همه لیست‌ها</h3>
          <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
            کافی است نام یا بخشی از نام کالا را تایپ کنید تا ردیف محصول و قیمت آن در تمام فایل‌های بارگذاری‌شده نمایش داده شود.
          </p>
        </div>
        <div>
          <h3 className="text-sm font-semibold text-slate-900">حفظ دقیق فاصله و ساختار جدول</h3>
          <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
            فاصله کلمات و ستون‌های قیمت در خطوط فارسی و انگلیسی به‌درستی تشخیص داده شده و به شکل خوانا تفکیک می‌شوند.
          </p>
        </div>
        <div>
          <h3 className="text-sm font-semibold text-slate-900">به‌روزرسانی ساده ماهانه</h3>
          <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
            فایل‌ها در حافظه مرورگر باقی می‌مانند و هر ماه فقط کافی است فایل جدید را جایگزین کنید تا قیمت‌ها به‌روز شوند.
          </p>
        </div>
      </div>
    </main>
  );
}
