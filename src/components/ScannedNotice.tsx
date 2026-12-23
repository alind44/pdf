import { ScanText, Upload } from 'lucide-react';
import type { ExtractedDocument } from '../types/pdf';
import { formatFileSizeFa, toPersianDigits } from '../utils/persian';

interface ScannedNoticeProps {
  doc: ExtractedDocument;
  onSelectNewFile: () => void;
}

export function ScannedNotice({ doc, onSelectNewFile }: ScannedNoticeProps) {
  return (
    <main className="max-w-2xl mx-auto px-4 sm:px-6 pt-16 pb-24">
      <div className="bg-white rounded-2xl border border-amber-200/90 p-8 sm:p-10">
        <div className="flex flex-col items-start gap-5">
          <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center">
            <ScanText className="w-6 h-6" aria-hidden="true" />
          </div>

          <div>
            <h2 className="text-xl font-bold text-slate-900">
              این فایل PDF متنی نیست و نیاز به OCR دارد
            </h2>
            <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-slate-500 tabular-nums">
              <span className="truncate max-w-xs text-slate-700 font-medium" dir="auto">
                {doc.fileName}
              </span>
              <span aria-hidden="true">·</span>
              <span>{toPersianDigits(doc.pageCount)} صفحه</span>
              <span aria-hidden="true">·</span>
              <span>{formatFileSizeFa(doc.fileSize)}</span>
            </div>
          </div>

          <p className="text-sm sm:text-base text-slate-600 leading-[1.9]">
            هیچ لایه متن قابل استخراجی در این فایل پیدا نشد. معمولاً چنین فایل‌هایی از طریق اسکنر یا تبدیل تصویر به PDF ساخته شده‌اند. برای استخراج متن از این نوع فایل‌ها، لازم است ابتدا با ابزارهای تشخیص نویسه نوری (OCR) به PDF متنی تبدیل شوند.
          </p>

          <button
            type="button"
            onClick={onSelectNewFile}
            className="mt-2 inline-flex items-center gap-2 px-5 py-2.5 bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium rounded-lg transition-colors min-h-[44px] whitespace-nowrap cursor-pointer"
          >
            <Upload className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>انتخاب فایل PDF دیگر</span>
          </button>
        </div>
      </div>
    </main>
  );
}
