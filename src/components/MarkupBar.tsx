import { useState, useEffect } from 'react';
import { Percent, RotateCcw } from 'lucide-react';
import { toAsciiDigits, toPersianDigits } from '../utils/persian';
import {
  MARKUP_PRESETS,
  ROUNDING_OPTIONS,
  calculateSalePrice,
  formatPriceFa,
  type RoundingStep,
} from '../utils/pricing';

interface MarkupBarProps {
  markupPercent: number;
  onMarkupChange: (percent: number) => void;
  roundingStep: RoundingStep;
  onRoundingChange: (step: RoundingStep) => void;
}

export function MarkupBar({
  markupPercent,
  onMarkupChange,
  roundingStep,
  onRoundingChange,
}: MarkupBarProps) {
  const [rawInput, setRawInput] = useState(
    markupPercent === 0 ? '' : String(markupPercent)
  );

  useEffect(() => {
    setRawInput(markupPercent === 0 ? '' : String(markupPercent));
  }, [markupPercent]);

  const handleInputChange = (val: string) => {
    const ascii = toAsciiDigits(val).replace(/[^0-9.-]/g, '');
    setRawInput(val);

    if (ascii === '' || ascii === '-' || ascii === '.') {
      onMarkupChange(0);
      return;
    }

    const parsed = Number.parseFloat(ascii);
    if (Number.isFinite(parsed)) {
      const clamped = Math.max(-99, Math.min(1000, parsed));
      onMarkupChange(clamped);
    }
  };

  const sampleSale = calculateSalePrice(100000, markupPercent, roundingStep);
  const hasMarkup = markupPercent !== 0;

  return (
    <section
      aria-label="محاسبه قیمت فروش با درصد دلخواه"
      className="bg-white rounded-xl border border-slate-200/90 px-4 sm:px-5 py-3.5"
    >
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3.5">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900 whitespace-nowrap shrink-0">
            <Percent className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
            <span>درصد سود / افزایش قیمت:</span>
          </div>

          <div className="relative w-28 shrink-0">
            <input
              type="text"
              inputMode="decimal"
              value={rawInput}
              onChange={(e) => handleInputChange(e.target.value)}
              placeholder="0"
              aria-label="درصد افزایش قیمت"
              dir="ltr"
              className="w-full pl-3 pr-8 py-1.5 text-sm font-bold text-center bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600 tabular-nums min-h-[38px]"
            />
            <span
              aria-hidden="true"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-500 pointer-events-none"
            >
              %
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {MARKUP_PRESETS.slice(0, 6).map((preset) => {
              const isSelected = markupPercent === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onMarkupChange(isSelected ? 0 : preset)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap tabular-nums min-h-[34px] cursor-pointer ${
                    isSelected
                      ? 'bg-emerald-700 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200/80'
                  }`}
                >
                  +{toPersianDigits(preset)}٪
                </button>
              );
            })}

            {hasMarkup && (
              <button
                type="button"
                onClick={() => onMarkupChange(0)}
                title="صفر کردن درصد"
                aria-label="صفر کردن درصد"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap min-h-[34px] cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>صفر کردن</span>
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs sm:text-sm text-slate-600 tabular-nums whitespace-nowrap">
            {hasMarkup ? (
              <>
                مثال: {formatPriceFa(100000)}{' '}
                <span aria-hidden="true" className="text-slate-400">←</span>{' '}
                <strong className="text-emerald-700 font-bold">
                  {formatPriceFa(sampleSale)}
                </strong>
              </>
            ) : (
              'درصد را وارد کنید تا قیمت فروش محاسبه شود'
            )}
          </span>

          <select
            value={roundingStep}
            onChange={(e) => onRoundingChange(Number(e.target.value) as RoundingStep)}
            aria-label="رند کردن قیمت فروش"
            className="px-3 py-1.5 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600 min-h-[38px] cursor-pointer"
          >
            {ROUNDING_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>
    </section>
  );
}
