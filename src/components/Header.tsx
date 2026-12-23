import { Upload } from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';

interface HeaderProps {
  showNewUpload: boolean;
  onSelectNewFile: () => void;
  onResetHome: () => void;
}

export function Header({ showNewUpload, onSelectNewFile, onResetHome }: HeaderProps) {
  return (
    <header className="bg-white border-b border-slate-200/90">
      <div className="max-w-[1360px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onResetHome}
          className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 hover:text-blue-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 rounded-md cursor-pointer"
        >
          متن‌نگار پی‌دی‌اف
        </button>

        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton />

          {showNewUpload && (
            <button
              type="button"
              onClick={onSelectNewFile}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200/80 rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[40px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 cursor-pointer"
            >
              <Upload className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">افزودن فایل PDF</span>
              <span className="sm:hidden">افزودن</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
