interface YadakLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
  variant?: 'default' | 'inverted';
  layout?: 'inline' | 'stacked';
}

/**
 * Displays the official cropped یدک مارکت logo (/yadak-market-logo.png).
 * On blue backgrounds (variant="inverted") it sits inside a crisp flat pure-white rounded badge
 * so the dark navy typography, steel gear, and orange accent stay razor-sharp.
 */
export function YadakLogo({
  size = 'md',
  showTagline = false,
  variant = 'default',
  layout = 'inline',
}: YadakLogoProps) {
  const inverted = variant === 'inverted';
  const isStacked = layout === 'stacked';

  const imgClasses = {
    sm: 'h-8 sm:h-9 w-auto',
    md: 'h-10 sm:h-11 w-auto',
    lg: 'h-16 sm:h-20 w-auto',
  };

  const badgePadding = {
    sm: 'px-2.5 py-1 rounded-xl',
    md: 'px-3.5 py-1.5 rounded-xl',
    lg: 'px-6 py-3.5 sm:px-7 sm:py-4 rounded-2xl',
  };

  const logoElement = (
    <img
      src="/yadak-market-logo.png"
      alt="یدک مارکت"
      className={`${imgClasses[size]} object-contain block select-none`}
      draggable={false}
    />
  );

  return (
    <div
      className={`inline-flex items-center select-none ${
        isStacked ? 'flex-col gap-3 text-center' : 'gap-2.5 text-start'
      }`}
    >
      {inverted ? (
        <div className={`bg-white ${badgePadding[size]} inline-flex items-center justify-center`}>
          {logoElement}
        </div>
      ) : (
        logoElement
      )}

      {showTagline && (
        <div
          className={`text-xs sm:text-sm font-medium ${
            inverted ? 'text-blue-100' : 'text-[#3B61A8]'
          }`}
        >
          جست‌وجوی سریع قطعات و لیست قیمت
        </div>
      )}
    </div>
  );
}
