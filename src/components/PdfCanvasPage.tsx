import { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { Loader2, AlertCircle } from 'lucide-react';
import { toPersianDigits } from '../utils/persian';

function resolveWorkerUrl(): string {
  if (typeof window === 'undefined') return pdfWorkerUrl;
  try {
    return new URL(pdfWorkerUrl, window.location.href).href;
  } catch {
    return pdfWorkerUrl;
  }
}

interface PdfCanvasPageProps {
  pdfBlob: Blob;
  pageNumber: number;
  totalPages: number;
  password?: string;
}

/**
 * Renders an exact visual page of the original PDF onto a crisp high-DPI canvas.
 * Works identically to Adobe Reader even for PDFs with broken Persian /ToUnicode fonts or scanned images.
 */
export function PdfCanvasPage({
  pdfBlob,
  pageNumber,
  totalPages,
  password,
}: PdfCanvasPageProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [rendering, setRendering] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [renderWidth, setRenderWidth] = useState(0);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateWidth = () => {
      const next = Math.max(280, Math.floor(el.clientWidth - 24));
      setRenderWidth(next);
    };

    updateWidth();
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!renderWidth) return;
    let cancelled = false;
    let renderTask: { cancel: () => void; promise: Promise<void> } | null = null;
    let loadingTask: ReturnType<typeof pdfjsLib.getDocument> | null = null;

    const drawPage = async () => {
      setRendering(true);
      setError(null);

      try {
        pdfjsLib.GlobalWorkerOptions.workerSrc = resolveWorkerUrl();
        const buffer = await pdfBlob.arrayBuffer();
        if (cancelled) return;

        loadingTask = pdfjsLib.getDocument({
          data: new Uint8Array(buffer.slice(0)),
          password,
          useSystemFonts: true,
          cMapPacked: true,
          verbosity: pdfjsLib.VerbosityLevel.ERRORS,
        });

        const pdfDoc = await loadingTask.promise;
        if (cancelled) return;

        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) {
          page.cleanup();
          return;
        }

        const baseViewport = page.getViewport({ scale: 1 });
        const targetCssScale = Math.min(2.2, renderWidth / Math.max(baseViewport.width, 1));
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const viewport = page.getViewport({ scale: targetCssScale * dpr });

        const canvas = canvasRef.current;
        if (!canvas) {
          page.cleanup();
          return;
        }

        const context = canvas.getContext('2d');
        if (!context) {
          page.cleanup();
          throw new Error('CANVAS_CONTEXT_UNAVAILABLE');
        }

        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        canvas.style.width = `${Math.floor(viewport.width / dpr)}px`;
        canvas.style.height = `${Math.floor(viewport.height / dpr)}px`;

        renderTask = page.render({
          canvas,
          canvasContext: context,
          viewport,
        });

        await renderTask.promise;
        page.cleanup();
        if (!cancelled) {
          setRendering(false);
        }
      } catch (err: unknown) {
        if (cancelled) return;
        const e = err as { name?: string };
        if (e?.name === 'RenderingCancelledException') return;
        console.error(`Failed to render PDF page ${pageNumber}:`, err);
        setError('نمایش تصویر اصلی این صفحه با خطا مواجه شد.');
        setRendering(false);
      } finally {
        if (loadingTask) {
          try {
            await loadingTask.destroy();
          } catch {
            // ignore cleanup errors
          }
        }
      }
    };

    void drawPage();

    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [pdfBlob, pageNumber, password, renderWidth]);

  return (
    <article className="bg-white rounded-2xl border border-[#DBEAFE] overflow-hidden">
      <div className="px-5 py-3 bg-[#F8FBFF] border-b border-[#DBEAFE] flex items-center justify-between gap-3">
        <div className="text-sm font-semibold text-[#0F2A5F] tabular-nums">
          صفحه {toPersianDigits(pageNumber)}{' '}
          <span className="text-xs font-normal text-[#64748B]">
            از {toPersianDigits(totalPages)}
          </span>
        </div>
        <span className="text-xs text-[#3B61A8]">تصویر اصلی PDF</span>
      </div>

      <div
        ref={containerRef}
        className="p-3 flex flex-col items-center justify-center min-h-[260px] bg-white overflow-x-auto relative"
      >
        {rendering && !error && (
          <div className="absolute inset-0 bg-white/80 flex items-center justify-center gap-2 text-sm text-[#1D4ED8] z-10">
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            <span>در حال نمایش صفحه...</span>
          </div>
        )}

        {error ? (
          <div className="py-10 px-4 text-center flex flex-col items-center gap-2 text-red-700">
            <AlertCircle className="w-5 h-5" aria-hidden="true" />
            <p className="text-sm">{error}</p>
          </div>
        ) : (
          <canvas
            ref={canvasRef}
            className="block max-w-full h-auto rounded border border-[#EFF6FF]"
            aria-label={`تصویر صفحه ${pageNumber}`}
          />
        )}
      </div>
    </article>
  );
}
