import { useState, useEffect } from 'react';
import { Percent, RotateCcw, ArrowRight } from 'lucide-react';
import { toAsciiDigits, toPersianDigits } from '../utils/persian';
import {
  MARKUP_PRESETS,
  ROUNDING_OPTIONS,
  calculateSalePrice,
  formatPriceFa,
  type RoundingStep,
} from '../utils/pricing';

interface ProfitPanelProps {
  markupPercent: number;
  onMarkupChange: (percent: number) => void;
  roundingStep: RoundingStep;
  onRoundingChange: (step: RoundingStep) => void;
  onBackToSearch: () => void;
}

export function ProfitPanel({
  markupPercent,
  onMarkupChange,
  roundingStep,
  onRoundingChange,
  onBackToSearch,
}: ProfitPanelProps) {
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

  const samplePrices = [100000, 500000, 1250000];
  const hasMarkup = markupPercent !== 0;

  return (
    <main className="max-w-2xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
      <div className="mb-6 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-white text-[#1D4ED8] flex items-center justify-center shrink-0">
            <Percent className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-bold text-white">سود فروش</h1>
            <p className="text-xs sm:text-sm text-blue-100">
              درصد افزایش قیمت به‌صورت خودکار روی تمام جست‌وجوها و خروجی‌ها اعمال می‌شود.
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

      <div className="bg-white rounded-2xl border border-[#DBEAFE] p-5 sm:p-7 space-y-6">
        {/* Markup percentage input */}
        <div>
          <label
            htmlFor="profit-percent-input"
            className="block text-sm font-semibold text-[#0F2A5F] mb-2"
          >
            درصد سود / افزایش قیمت
          </label>
          <div className="flex items-center gap-3">
            <div className="relative w-40">
              <input
                id="profit-percent-input"
                type="text"
                inputMode="decimal"
                value={rawInput}
                onChange={(e) => handleInputChange(e.target.value)}
                placeholder="0"
                dir="ltr"
                className="w-full pl-4 pr-10 py-2.5 text-lg font-bold text-center bg-[#F4F7FC] border border-[#BFDBFE] rounded-xl text-[#0F2A5F] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8] tabular-nums"
              />
              <span
                aria-hidden="true"
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-[#3B61A8] pointer-events-none"
              >
                %
              </span>
            </div>

            {hasMarkup && (
              <button
                type="button"
                onClick={() => onMarkupChange(0)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs sm:text-sm font-medium text-[#3B61A8] bg-[#EFF6FF] hover:bg-[#DBEAFE] rounded-xl transition-colors whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>صفر کردن</span>
              </button>
            )}
          </div>
        </div>

        {/* Quick preset buttons */}
        <div>
          <div className="text-xs font-medium text-[#64748B] mb-2.5">انتخاب سریع درصد:</div>
          <div className="flex flex-wrap gap-2">
            {MARKUP_PRESETS.map((preset) => {
              const isSelected = markupPercent === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onMarkupChange(isSelected ? 0 : preset)}
                  className={`px-3.5 py-2 text-sm font-medium rounded-xl border transition-colors tabular-nums cursor-pointer ${
                    isSelected
                      ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                      : 'bg-[#F8FBFF] text-[#0F2A5F] border-[#DBEAFE] hover:border-[#1D4ED8] hover:text-[#1D4ED8]'
                  }`}
                >
                  +{toPersianDigits(preset)}٪
                </button>
              );
            })}
          </div>
        </div>

        {/* Rounding selector */}
        <div>
          <label
            htmlFor="rounding-step-select"
            className="block text-sm font-semibold text-[#0F2A5F] mb-2"
          >
            رند کردن قیمت فروش
          </label>
          <select
            id="rounding-step-select"
            value={roundingStep}
            onChange={(e) => onRoundingChange(Number(e.target.value) as RoundingStep)}
            className="w-full sm:w-64 px-3.5 py-2.5 text-sm bg-[#F4F7FC] border border-[#BFDBFE] rounded-xl text-[#0F2A5F] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8] cursor-pointer"
          >
            {ROUNDING_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {/* Live flat calculation preview */}
        <div className="pt-5 border-t border-[#DBEAFE]">
          <div className="text-xs font-semibold text-[#3B61A8] mb-3">
            پیش‌نمایش محاسبه (تومان)
          </div>
          <div className="divide-y divide-[#EFF6FF] rounded-xl border border-[#DBEAFE] overflow-hidden">
            {samplePrices.map((base) => {
              const sale = calculateSalePrice(base, markupPercent, roundingStep);
              return (
                <div
                  key={base}
                  className="px-4 py-3 bg-[#F8FBFF] flex items-center justify-between gap-4 text-sm tabular-nums"
                >
                  <span className="text-[#475569]">خرید: {formatPriceFa(base)}</span>
                  <span className="font-bold text-[#1D4ED8]">
                    فروش: {formatPriceFa(sale)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </main>
  );
}
