import { useState } from 'react';
import { MonitorDown, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[40px] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
      >
        <MonitorDown className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>نصب آیکون</span>
      </button>

      {showGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md p-6 text-start"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <img
                  src="/pwa-192x192.png"
                  alt="آیکون متن‌نگار پی‌دی‌اف"
                  className="w-11 h-11 rounded-xl shrink-0"
                />
                <div>
                  <h2 id="pwa-guide-title" className="text-base font-bold text-slate-900">
                    ساخت آیکون و نصب روی دستگاه
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    اجرای سریع و آفلاین با یک کلیک
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="بستن"
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {isIOS ? (
              <ol className="mt-5 space-y-2.5 text-sm text-slate-700 leading-relaxed list-decimal list-inside">
                <li>در مرورگر Safari دکمه <strong>Share</strong> (اشتراک‌گذاری) را بزنید.</li>
                <li>گزینه <strong>Add to Home Screen</strong> را انتخاب کنید.</li>
                <li>دکمه <strong>Add</strong> را بزنید تا آیکون برنامه روی صفحه اصلی ساخته شود.</li>
              </ol>
            ) : (
              <div className="mt-5 space-y-3 text-sm text-slate-700 leading-relaxed">
                <p>
                  ابتدا لینک مستقیم برنامه را (از دکمه <strong>Publish</strong> یا لینک اشتراک‌گذاری) در مرورگر <strong>Chrome</strong> یا <strong>Edge</strong> باز کنید، سپس:
                </p>
                <ol className="space-y-2 list-decimal list-inside">
                  <li>
                    در انتهای نوار آدرس مرورگر روی آیکون <strong>نصب (Install)</strong> کلیک کنید.
                  </li>
                  <li>
                    یا از منوی سه‌نقطه بالای مرورگر به مسیر <strong>Cast, save, and share → Install page as app</strong> بروید.
                  </li>
                  <li>
                    بعد از تأیید، آیکون برنامه روی دسکتاپ و منوی Start ساخته می‌شود و حتی بدون اینترنت هم اجرا می‌گردد.
                  </li>
                </ol>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-6 w-full py-2.5 bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium rounded-lg transition-colors min-h-[42px] cursor-pointer"
            >
              متوجه شدم
            </button>
          </div>
        </div>
      )}
    </>
  );
}
