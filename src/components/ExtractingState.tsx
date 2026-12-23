import { Loader2 } from 'lucide-react';
import { toPersianDigits } from '../utils/persian';

interface ExtractingStateProps {
  fileName: string;
  fileIndex: number;
  totalFiles: number;
  currentPage: number;
  totalPages: number;
}

export function ExtractingState({
  fileName,
  fileIndex,
  totalFiles,
  currentPage,
  totalPages,
}: ExtractingStateProps) {
  const progressPct = totalPages > 0 ? Math.min(100, Math.round((currentPage / totalPages) * 100)) : 0;

  return (
    <main className="max-w-lg mx-auto px-4 sm:px-6 pt-20 pb-24">
      <div className="bg-white rounded-2xl border border-slate-200/90 p-8 sm:p-10 text-center">
        <div className="w-12 h-12 mx-auto rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center">
          <Loader2 className="w-6 h-6 animate-spin" aria-hidden="true" />
        </div>

        <h2 className="mt-5 text-lg font-semibold text-slate-900">
          {totalFiles > 1
            ? `در حال پردازش فایل ${toPersianDigits(fileIndex)} از ${toPersianDigits(totalFiles)}`
            : 'در حال استخراج متن فایل'}
        </h2>

        <p className="mt-1.5 text-sm text-slate-500 truncate max-w-full" dir="auto">
          {fileName}
        </p>

        <div className="mt-6">
          <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-blue-700 rounded-full transition-all duration-200"
              style={{ width: `${totalPages > 0 ? progressPct : 25}%` }}
            />
          </div>
          <p className="mt-3 text-sm text-slate-600 tabular-nums">
            {totalPages > 0
              ? `صفحه ${toPersianDigits(currentPage)} از ${toPersianDigits(totalPages)}`
              : 'در حال آماده‌سازی فایل PDF...'}
          </p>
        </div>
      </div>
    </main>
  );
}
