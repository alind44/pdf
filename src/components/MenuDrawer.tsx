import { useEffect } from 'react';
import {
  X,
  Search,
  Percent,
  FolderOpen,
  FileText,
  Download,
} from 'lucide-react';
import { YadakLogo } from './YadakLogo';
import { PWAInstallButton } from './PWAInstallButton';
import { toPersianDigits } from '../utils/persian';

export type AppSection = 'search' | 'profit' | 'files' | 'pages';

interface MenuDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  activeSection: AppSection;
  onNavigate: (section: AppSection) => void;
  documentCount: number;
  markupPercent: number;
  canExport: boolean;
  onDownloadCsv: () => void;
  onDownloadTxt: () => void;
}

export function MenuDrawer({
  isOpen,
  onClose,
  activeSection,
  onNavigate,
  documentCount,
  markupPercent,
  canExport,
  onDownloadCsv,
  onDownloadTxt,
}: MenuDrawerProps) {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const navItems: Array<{
    id: AppSection;
    label: string;
    subtitle: string;
    icon: typeof Search;
    meta?: string;
  }> = [
    {
      id: 'search',
      label: 'جست‌وجو',
      subtitle: 'صفحه اصلی و جست‌وجوی قیمت',
      icon: Search,
    },
    {
      id: 'profit',
      label: 'سود فروش',
      subtitle: 'درصد افزایش قیمت و رند کردن',
      icon: Percent,
      meta:
        markupPercent !== 0
          ? `${markupPercent > 0 ? '+' : ''}${toPersianDigits(markupPercent)}٪`
          : undefined,
    },
    {
      id: 'files',
      label: 'فایل‌ها',
      subtitle: 'افزودن، جایگزینی و حذف PDF',
      icon: FolderOpen,
      meta: documentCount > 0 ? toPersianDigits(documentCount) : undefined,
    },
    {
      id: 'pages',
      label: 'صفحات PDF',
      subtitle: 'مرور و کپی متن هر صفحه',
      icon: FileText,
    },
  ];

  const handleSelect = (section: AppSection) => {
    onNavigate(section);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-start"
      role="dialog"
      aria-modal="true"
      aria-label="منوی یدک مارکت"
    >
      {/* Flat translucent navy backdrop */}
      <button
        type="button"
        onClick={onClose}
        aria-label="بستن منو"
        className="fixed inset-0 bg-[#0F2A5F]/25 cursor-pointer"
      />

      {/* Flat white-and-blue RTL slide-over drawer */}
      <aside className="relative z-10 w-[300px] max-w-[85vw] h-full bg-white border-l border-[#DBEAFE] flex flex-col">
        {/* Drawer Header */}
        <div className="px-5 h-16 border-b border-[#DBEAFE] flex items-center justify-between gap-3 bg-white">
          <YadakLogo size="sm" />
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن منو"
            className="p-2 text-[#3B61A8] hover:text-[#1D4ED8] hover:bg-[#EFF6FF] rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 overflow-y-auto p-3 space-y-1.5" aria-label="بخش‌های برنامه">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            const isDisabled = item.id === 'pages' && documentCount === 0;

            return (
              <button
                key={item.id}
                type="button"
                disabled={isDisabled}
                onClick={() => handleSelect(item.id)}
                className={`w-full px-3.5 py-3 rounded-xl flex items-center justify-between gap-3 text-start transition-colors border cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  isActive
                    ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                    : 'bg-white text-[#0F2A5F] border-transparent hover:bg-[#EFF6FF] hover:border-[#DBEAFE]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                      isActive ? 'bg-white/15 text-white' : 'bg-[#EFF6FF] text-[#1D4ED8]'
                    }`}
                  >
                    <Icon className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold truncate">{item.label}</div>
                    <div
                      className={`text-[11px] truncate ${
                        isActive ? 'text-blue-100' : 'text-[#64748B]'
                      }`}
                    >
                      {item.subtitle}
                    </div>
                  </div>
                </div>

                {item.meta && (
                  <span
                    className={`text-xs font-semibold tabular-nums whitespace-nowrap shrink-0 ${
                      isActive ? 'text-white' : 'text-[#1D4ED8]'
                    }`}
                  >
                    {item.meta}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Bottom Export & Install Actions */}
        <div className="p-4 border-t border-[#DBEAFE] bg-[#F8FBFF] space-y-2.5">
          {canExport && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  onDownloadCsv();
                  onClose();
                }}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1D4ED8] bg-white border border-[#BFDBFE] hover:bg-[#EFF6FF] rounded-lg transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>خروجی اکسل</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onDownloadTxt();
                  onClose();
                }}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0F2A5F] bg-white border border-[#DBEAFE] hover:bg-[#EFF6FF] rounded-lg transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>خروجی TXT</span>
              </button>
            </div>
          )}

          <div className="flex justify-center">
            <PWAInstallButton />
          </div>
        </div>
      </aside>
    </div>
  );
}
