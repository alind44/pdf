import { Menu } from 'lucide-react';
import { YadakLogo } from './YadakLogo';

interface HeaderProps {
  onOpenMenu: () => void;
  onResetHome: () => void;
}

export function Header({ onOpenMenu, onResetHome }: HeaderProps) {
  return (
    <header className="bg-[#1D4ED8] border-b border-white/15 sticky top-0 z-30">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onResetHome}
          className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#1D4ED8] rounded-lg cursor-pointer"
          aria-label="صفحه اصلی یدک مارکت"
        >
          <YadakLogo size="sm" variant="inverted" />
        </button>

        <button
          type="button"
          onClick={onOpenMenu}
          aria-label="باز کردن منو"
          className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-semibold text-[#1D4ED8] bg-white hover:bg-blue-50 rounded-xl transition-colors whitespace-nowrap shrink-0 min-h-[40px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#1D4ED8] cursor-pointer"
        >
          <Menu className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>منو</span>
        </button>
      </div>
    </header>
  );
}
