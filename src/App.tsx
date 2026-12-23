import {
  useState,
  useMemo,
  useRef,
  useEffect,
  useCallback,
  type ChangeEvent,
  type DragEvent,
} from 'react';
import { ChevronRight, ChevronLeft, Upload, CheckCircle2, AlertCircle } from 'lucide-react';
import type {
  AppPhase,
  ExtractedDocument,
  ExtractedPage,
  ViewMode,
  WorkspaceTab,
} from './types/pdf';
import {
  CURRENT_EXTRACTOR_VERSION,
  extractPdfDocument,
  PdfPasswordError,
} from './utils/pdfExtractor';
import {
  extractFrequentKeywords,
  findMatchesInPages,
  listPricedLines,
  searchAcrossDocuments,
} from './utils/search';
import {
  copyTextToClipboard,
  downloadCombinedDocumentsTxt,
  downloadDocumentsCsv,
  downloadSearchResultsCsv,
  downloadSearchResultsTxt,
  downloadTextFile,
  triggerBlobDownload,
} from './utils/clipboard';
import {
  deleteDocumentFromDb,
  loadRawPdfFromDb,
  loadSavedDocuments,
  saveDocumentToDb,
  saveRawPdfToDb,
} from './utils/storage';
import { toPersianDigits } from './utils/persian';
import type { RoundingStep } from './utils/pricing';
import { Header } from './components/Header';
import { UploadDropzone } from './components/UploadDropzone';
import { ExtractingState } from './components/ExtractingState';
import { PasswordPrompt } from './components/PasswordPrompt';
import { ScannedNotice } from './components/ScannedNotice';
import { SearchToolbar } from './components/SearchToolbar';
import { LibrarySidebar } from './components/LibrarySidebar';
import { MarkupBar } from './components/MarkupBar';
import { CrossFileResults } from './components/CrossFileResults';
import { PageCard } from './components/PageCard';
import { OfflineIndicator } from './components/OfflineIndicator';

interface ToastNotice {
  message: string;
  tone: 'success' | 'error';
}

export default function App() {
  const [documents, setDocuments] = useState<ExtractedDocument[]>([]);
  const [selectedDocId, setSelectedDocId] = useState<string | 'all'>('all');
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTab>('search');
  const [phase, setPhase] = useState<AppPhase>({ status: 'idle' });
  const [hydrated, setHydrated] = useState(false);

  const [uploadError, setUploadError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastNotice | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeMatchIndex, setActiveMatchIndex] = useState(0);
  const [viewMode, setViewMode] = useState<ViewMode>('all');
  const [activePage, setActivePage] = useState(1);
  const [copiedAll, setCopiedAll] = useState(false);
  const [copiedPageNum, setCopiedPageNum] = useState<number | null>(null);
  const [isWorkspaceDragging, setIsWorkspaceDragging] = useState(false);
  const [activeRawPdfBlob, setActiveRawPdfBlob] = useState<Blob | null>(null);
  const [onlyPriced, setOnlyPriced] = useState(true);
  const [markupPercent, setMarkupPercent] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('matnnegar_markup_percent');
      const parsed = saved ? Number.parseFloat(saved) : 0;
      return Number.isFinite(parsed) ? parsed : 0;
    } catch {
      return 0;
    }
  });
  const [roundingStep, setRoundingStep] = useState<RoundingStep>(() => {
    try {
      const saved = localStorage.getItem('matnnegar_rounding_step');
      const parsed = saved ? Number.parseInt(saved, 10) : 0;
      return ([0, 1000, 10000, 50000, 100000].includes(parsed)
        ? parsed
        : 0) as RoundingStep;
    } catch {
      return 0;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('matnnegar_markup_percent', String(markupPercent));
    } catch {
      // ignore storage quota errors
    }
  }, [markupPercent]);

  useEffect(() => {
    try {
      localStorage.setItem('matnnegar_rounding_step', String(roundingStep));
    } catch {
      // ignore storage quota errors
    }
  }, [roundingStep]);

  const multiFileInputRef = useRef<HTMLInputElement>(null);
  const replaceFileInputRef = useRef<HTMLInputElement>(null);
  const replaceTargetDocIdRef = useRef<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const copyAllTimerRef = useRef<number | null>(null);
  const copyPageTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const shouldScrollToMatchRef = useRef(false);
  const skipObserverRef = useRef(false);
  const skipObserverTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string, tone: 'success' | 'error' = 'success') => {
    setToast({ message, tone });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3500);
  }, []);

  // Load saved monthly PDF library from IndexedDB on boot and silently upgrade outdated extractions
  useEffect(() => {
    let active = true;
    void loadSavedDocuments().then((saved) => {
      if (!active) return;
      if (saved.length > 0) {
        setDocuments(saved);
        setSelectedDocId(saved.length === 1 ? saved[0].id : 'all');
        setWorkspaceTab('search');
        setPhase({ status: 'ready' });
      }
      setHydrated(true);

      const outdated = saved.filter(
        (doc) => (doc.extractorVersion ?? 1) < CURRENT_EXTRACTOR_VERSION
      );
      if (outdated.length === 0) return;

      void (async () => {
        for (const oldDoc of outdated) {
          if (!active) break;
          try {
            const rawBlob = await loadRawPdfFromDb(oldDoc.id);
            if (!active || !rawBlob) continue;
            const upgraded = await extractPdfDocument(rawBlob, {
              id: oldDoc.id,
              fileName: oldDoc.fileName,
            });
            if (!active) break;
            const refreshed: ExtractedDocument = {
              ...upgraded,
              updatedAt: oldDoc.updatedAt,
            };
            await saveDocumentToDb(refreshed);
            if (!active) break;
            setDocuments((prev) =>
              prev.map((d) => (d.id === oldDoc.id ? refreshed : d))
            );
          } catch {
            // Skip encrypted or unreadable cached blobs without interrupting the user
          }
        }
      })();
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      if (copyAllTimerRef.current) window.clearTimeout(copyAllTimerRef.current);
      if (copyPageTimerRef.current) window.clearTimeout(copyPageTimerRef.current);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (skipObserverTimerRef.current) window.clearTimeout(skipObserverTimerRef.current);
    };
  }, []);

  const processFiles = useCallback(
    async (fileList: File[], options?: { replaceDocId?: string; password?: string }) => {
      const pdfFiles = fileList.filter(
        (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')
      );

      if (pdfFiles.length === 0) {
        const msg = 'لطفاً فقط فایل با پسوند PDF انتخاب کنید.';
        if (documents.length === 0) {
          setUploadError(msg);
          setPhase({ status: 'idle' });
        } else {
          showToast(msg, 'error');
        }
        return;
      }

      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setUploadError(null);

      let updatedCount = 0;
      let addedCount = 0;
      let lastProcessedDoc: ExtractedDocument | null = null;

      // Clone current snapshot so sequential replacements stay accurate
      const workingDocs = [...documents];

      for (let i = 0; i < pdfFiles.length; i++) {
        const file = pdfFiles[i];

        const existingById =
          options?.replaceDocId && i === 0
            ? workingDocs.find((d) => d.id === options.replaceDocId)
            : undefined;
        const existingByName = !existingById
          ? workingDocs.find(
              (d) => d.fileName.toLowerCase() === file.name.toLowerCase()
            )
          : undefined;
        const targetExisting = existingById ?? existingByName;

        setPhase({
          status: 'extracting',
          fileName: file.name,
          fileIndex: i + 1,
          totalFiles: pdfFiles.length,
          currentPage: 0,
          totalPages: 0,
        });

        try {
          const doc = await extractPdfDocument(file, {
            id: targetExisting?.id,
            password: i === 0 ? options?.password : undefined,
            signal: controller.signal,
            onProgress: (currentPage, totalPages) => {
              if (!controller.signal.aborted) {
                setPhase({
                  status: 'extracting',
                  fileName: file.name,
                  fileIndex: i + 1,
                  totalFiles: pdfFiles.length,
                  currentPage,
                  totalPages,
                });
              }
            },
          });

          if (controller.signal.aborted) return;

          await saveDocumentToDb(doc);
          void saveRawPdfToDb(doc.id, file.name, file);

          if (targetExisting) {
            const idx = workingDocs.findIndex((d) => d.id === targetExisting.id);
            if (idx >= 0) workingDocs[idx] = doc;
            updatedCount++;
          } else {
            workingDocs.unshift(doc);
            addedCount++;
          }

          lastProcessedDoc = doc;
        } catch (err: unknown) {
          if (err instanceof DOMException && err.name === 'AbortError') {
            return;
          }
          if (err instanceof PdfPasswordError) {
            setDocuments([...workingDocs]);
            setPhase({
              status: 'password',
              file,
              wrongPassword: err.wrongPassword,
              replaceDocId: targetExisting?.id,
            });
            return;
          }
          showToast(
            `خطا در خواندن فایل ${file.name}. ممکن است آسیب‌دیده باشد.`,
            'error'
          );
        }
      }

      if (controller.signal.aborted) return;

      workingDocs.sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
      setDocuments(workingDocs);

      if (workingDocs.length === 0) {
        setUploadError('خطا در خواندن فایل PDF. لطفاً دوباره تلاش کنید.');
        setPhase({ status: 'idle' });
        return;
      }

      setPhase({ status: 'ready' });
      setCopiedAll(false);
      setCopiedPageNum(null);
      setActivePage(1);

      if (options?.replaceDocId && lastProcessedDoc) {
        setSelectedDocId(lastProcessedDoc.id);
        showToast(`فایل «${lastProcessedDoc.baseName}» به‌روزرسانی شد.`);
      } else if (workingDocs.length === 1 && lastProcessedDoc) {
        setSelectedDocId(lastProcessedDoc.id);
        setWorkspaceTab('search');
      } else if (addedCount > 0 || updatedCount > 0) {
        setSelectedDocId('all');
        setWorkspaceTab('search');
        if (updatedCount > 0 && addedCount === 0) {
          showToast(
            updatedCount === 1 && lastProcessedDoc
              ? `فایل «${lastProcessedDoc.baseName}» به‌روزرسانی شد.`
              : `${toPersianDigits(updatedCount)} فایل به‌روزرسانی شد.`
          );
        } else if (addedCount > 0 && updatedCount === 0) {
          showToast(
            addedCount === 1 && lastProcessedDoc
              ? `فایل «${lastProcessedDoc.baseName}» به کتابخانه اضافه شد.`
              : `${toPersianDigits(addedCount)} فایل PDF اضافه شد.`
          );
        } else {
          showToast(
            `${toPersianDigits(addedCount)} فایل اضافه و ${toPersianDigits(updatedCount)} فایل به‌روزرسانی شد.`
          );
        }
      }
    },
    [documents, showToast]
  );

  const handleMultiFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length > 0) {
      void processFiles(files);
    }
    e.target.value = '';
  };

  const handleReplaceFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetId = replaceTargetDocIdRef.current;
    replaceTargetDocIdRef.current = null;
    if (file && targetId) {
      void processFiles([file], { replaceDocId: targetId });
    }
    e.target.value = '';
  };

  const triggerAddFiles = () => {
    multiFileInputRef.current?.click();
  };

  const triggerReplaceDoc = (docId: string) => {
    replaceTargetDocIdRef.current = docId;
    replaceFileInputRef.current?.click();
  };

  const handleDeleteDoc = (docId: string) => {
    const target = documents.find((d) => d.id === docId);
    const remaining = documents.filter((d) => d.id !== docId);
    setDocuments(remaining);
    void deleteDocumentFromDb(docId);

    if (remaining.length === 0) {
      setSelectedDocId('all');
      setWorkspaceTab('search');
      setSearchQuery('');
      setPhase({ status: 'idle' });
    } else if (selectedDocId === docId) {
      setSelectedDocId(remaining.length === 1 ? remaining[0].id : 'all');
      setWorkspaceTab('search');
      setActivePage(1);
    }

    if (target) {
      showToast(`فایل «${target.baseName}» حذف شد.`);
    }
  };

  const handleResetHome = () => {
    if (documents.length > 0) {
      setSelectedDocId('all');
      setWorkspaceTab('search');
      setPhase({ status: 'ready' });
    } else {
      abortControllerRef.current?.abort();
      setPhase({ status: 'idle' });
      setUploadError(null);
      setSearchQuery('');
    }
  };

  const activeDoc = useMemo(() => {
    if (selectedDocId === 'all') return null;
    return documents.find((d) => d.id === selectedDocId) ?? null;
  }, [documents, selectedDocId]);

  useEffect(() => {
    let mounted = true;
    if (!activeDoc) {
      setActiveRawPdfBlob(null);
      return;
    }
    void loadRawPdfFromDb(activeDoc.id).then((blob) => {
      if (mounted) setActiveRawPdfBlob(blob);
    });
    return () => {
      mounted = false;
    };
  }, [activeDoc]);

  const searchedDocs = useMemo(() => {
    if (activeDoc) return [activeDoc];
    return documents;
  }, [activeDoc, documents]);

  const frequentKeywords = useMemo(() => {
    if (workspaceTab !== 'search') return [];
    return extractFrequentKeywords(searchedDocs, 10);
  }, [workspaceTab, searchedDocs]);

  // Cross-file line results (shows search matches, or all detected rows when empty)
  const crossFileResults = useMemo(() => {
    if (workspaceTab !== 'search') return [];
    if (searchQuery.trim().length === 0) return [];
    return searchAcrossDocuments(searchedDocs, searchQuery, {
      onlyPriced,
      maxResults: 400,
    });
  }, [workspaceTab, searchedDocs, searchQuery, onlyPriced]);

  const initialRows = useMemo(() => {
    if (workspaceTab !== 'search') {
      return { items: [], totalFound: 0, totalPriced: 0 };
    }
    return listPricedLines(searchedDocs, {
      onlyPriced,
      maxResults: 400,
    });
  }, [workspaceTab, searchedDocs, onlyPriced]);

  const displayedSearchResults =
    searchQuery.trim().length > 0 ? crossFileResults : initialRows.items;

  const handleQuickKeywordClick = (word: string) => {
    setSearchQuery((prev) => {
      const parts = prev.trim().split(/\s+/).filter(Boolean);
      if (parts.includes(word)) {
        return parts.filter((p) => p !== word).join(' ');
      }
      return [...parts, word].join(' ');
    });
  };

  // Exact in-page matches (used for Pages view highlighting + prev/next jumping)
  const pageSearchResults = useMemo(() => {
    if (!activeDoc || activeDoc.isScanned || workspaceTab !== 'pages') {
      return { normalizedQuery: '', matches: [], matchesByPage: new Map() };
    }
    return findMatchesInPages(activeDoc.pages, searchQuery);
  }, [activeDoc, workspaceTab, searchQuery]);

  const totalMatches = pageSearchResults.matches.length;
  const safeActiveMatchIndex =
    totalMatches > 0 ? Math.min(activeMatchIndex, totalMatches - 1) : -1;

  // Scroll to active match inside page view
  useEffect(() => {
    if (workspaceTab !== 'pages') return;
    if (!shouldScrollToMatchRef.current) return;
    if (safeActiveMatchIndex < 0) return;

    const targetMatch = pageSearchResults.matches[safeActiveMatchIndex];
    if (!targetMatch) return;

    shouldScrollToMatchRef.current = false;

    const scrollToMark = () => {
      const el = document.querySelector(
        `mark[data-match-index="${safeActiveMatchIndex}"]`
      );
      if (el instanceof HTMLElement) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    };

    if (viewMode === 'single' && activePage !== targetMatch.pageNumber) {
      setActivePage(targetMatch.pageNumber);
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(scrollToMark);
      });
    } else {
      setActivePage(targetMatch.pageNumber);
      window.requestAnimationFrame(scrollToMark);
    }
  }, [workspaceTab, safeActiveMatchIndex, pageSearchResults.matches, viewMode, activePage]);

  const handleSearchChange = (q: string) => {
    setSearchQuery(q);
    setActiveMatchIndex(0);
    if (workspaceTab === 'pages' && q.trim().length > 0) {
      shouldScrollToMatchRef.current = true;
    }
  };

  const handleNextMatch = () => {
    if (totalMatches === 0) return;
    shouldScrollToMatchRef.current = true;
    setActiveMatchIndex((prev) => (prev + 1) % totalMatches);
  };

  const handlePrevMatch = () => {
    if (totalMatches === 0) return;
    shouldScrollToMatchRef.current = true;
    setActiveMatchIndex((prev) => (prev - 1 + totalMatches) % totalMatches);
  };

  const handleSelectPage = (pageNumber: number) => {
    setActivePage(pageNumber);
    if (viewMode === 'all') {
      skipObserverRef.current = true;
      if (skipObserverTimerRef.current) {
        window.clearTimeout(skipObserverTimerRef.current);
      }
      skipObserverTimerRef.current = window.setTimeout(() => {
        skipObserverRef.current = false;
      }, 700);

      const el = document.getElementById(`page-${pageNumber}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleOpenResultPage = (docId: string, pageNumber: number) => {
    setSelectedDocId(docId);
    setWorkspaceTab('pages');
    setActivePage(pageNumber);
    setViewMode('single');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Track visible page in sidebar while scrolling in all-pages mode
  useEffect(() => {
    if (!activeDoc || activeDoc.isScanned || workspaceTab !== 'pages' || viewMode !== 'all') {
      return;
    }

    const elements = Array.from(
      document.querySelectorAll<HTMLElement>('article[data-page-number]')
    );
    if (elements.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (skipObserverRef.current) return;
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);

        if (visible.length > 0) {
          const num = Number(visible[0].target.getAttribute('data-page-number'));
          if (!Number.isNaN(num)) {
            setActivePage(num);
          }
        }
      },
      {
        rootMargin: '-172px 0px -55% 0px',
        threshold: 0.01,
      }
    );

    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [activeDoc, workspaceTab, viewMode]);

  const handleCopyAll = async () => {
    if (!activeDoc) return;
    const ok = await copyTextToClipboard(activeDoc.fullText);
    if (ok) {
      setCopiedAll(true);
      if (copyAllTimerRef.current) window.clearTimeout(copyAllTimerRef.current);
      copyAllTimerRef.current = window.setTimeout(() => setCopiedAll(false), 2000);
    }
  };

  const handleCopyPage = async (page: ExtractedPage) => {
    if (!page.text) return;
    const copyPayload =
      page.lines && page.lines.length > 0
        ? page.lines
            .map((l) => (l.cells.length > 1 ? l.cells.join('\t') : l.text))
            .join('\n')
        : page.text;
    const ok = await copyTextToClipboard(copyPayload);
    if (ok) {
      setCopiedPageNum(page.pageNumber);
      if (copyPageTimerRef.current) window.clearTimeout(copyPageTimerRef.current);
      copyPageTimerRef.current = window.setTimeout(() => setCopiedPageNum(null), 2000);
    }
  };

  const handleDownloadTxt = () => {
    const pricing = { markupPercent, roundingStep };
    if (workspaceTab === 'search' && hasQuery && crossFileResults.length > 0) {
      downloadSearchResultsTxt(crossFileResults, searchQuery, pricing);
      return;
    }
    if (activeDoc) {
      downloadTextFile(activeDoc.fullText, activeDoc.baseName);
      return;
    }
    if (documents.length > 0) {
      downloadCombinedDocumentsTxt(documents);
    }
  };

  const handleDownloadCsv = () => {
    const pricing = { markupPercent, roundingStep };
    if (workspaceTab === 'search' && hasQuery && crossFileResults.length > 0) {
      downloadSearchResultsCsv(crossFileResults, searchQuery, pricing);
      return;
    }
    if (activeDoc) {
      downloadDocumentsCsv([activeDoc], activeDoc.baseName, pricing);
      return;
    }
    if (documents.length > 0) {
      downloadDocumentsCsv(documents, 'لیست-محصولات-و-قیمت-ها', pricing);
    }
  };

  const handleDownloadOriginalPdf = () => {
    if (!activeDoc || !activeRawPdfBlob) return;
    triggerBlobDownload(activeRawPdfBlob, activeDoc.fileName);
  };

  const handleDownloadDocTxt = (doc: ExtractedDocument) => {
    if (doc.isScanned) return;
    downloadTextFile(doc.fullText, doc.baseName);
  };

  // Workspace-level drag & drop for adding/updating PDFs effortlessly
  const handleWorkspaceDragOver = (e: DragEvent<HTMLDivElement>) => {
    if (phase.status === 'idle') return;
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    if (!isWorkspaceDragging) setIsWorkspaceDragging(true);
  };

  const handleWorkspaceDragLeave = (e: DragEvent<HTMLDivElement>) => {
    if (phase.status === 'idle') return;
    if (e.currentTarget === e.target || !e.currentTarget.contains(e.relatedTarget as Node)) {
      setIsWorkspaceDragging(false);
    }
  };

  const handleWorkspaceDrop = (e: DragEvent<HTMLDivElement>) => {
    if (phase.status === 'idle') return;
    e.preventDefault();
    setIsWorkspaceDragging(false);
    const files = Array.from(e.dataTransfer.files ?? []);
    if (files.length > 0) {
      void processFiles(files);
    }
  };

  const displayedPages = useMemo(() => {
    if (!activeDoc) return [];
    if (viewMode === 'single') {
      const target = activeDoc.pages.find((p) => p.pageNumber === activePage);
      return target ? [target] : activeDoc.pages.slice(0, 1);
    }
    return activeDoc.pages;
  }, [activeDoc, viewMode, activePage]);

  const hasQuery = searchQuery.trim().length > 0;

  return (
    <div
      className="min-h-screen bg-[#F5F6F8] text-slate-900 flex flex-col relative"
      onDragOver={handleWorkspaceDragOver}
      onDragLeave={handleWorkspaceDragLeave}
      onDrop={handleWorkspaceDrop}
    >
      <input
        ref={multiFileInputRef}
        id="pdf-file-input"
        type="file"
        multiple
        accept=".pdf,application/pdf"
        onChange={handleMultiFileInputChange}
        className="sr-only"
      />

      <input
        ref={replaceFileInputRef}
        type="file"
        accept=".pdf,application/pdf"
        onChange={handleReplaceFileInputChange}
        className="sr-only"
      />

      {isWorkspaceDragging && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-50 bg-blue-950/25 backdrop-blur-[2px] flex items-center justify-center p-6 pointer-events-none"
        >
          <div className="bg-white rounded-2xl border-2 border-dashed border-blue-600 px-10 py-8 text-center shadow-lg">
            <Upload className="w-8 h-8 text-blue-700 mx-auto mb-3" />
            <p className="text-base font-semibold text-slate-900">
              فایل‌های PDF را رها کنید تا اضافه یا به‌روزرسانی شوند
            </p>
          </div>
        </div>
      )}

      <Header
        showNewUpload={phase.status === 'ready'}
        onSelectNewFile={triggerAddFiles}
        onResetHome={handleResetHome}
      />

      {toast && (
        <div className="fixed bottom-5 start-1/2 -translate-x-1/2 z-40 max-w-md w-[calc(100%-2rem)]">
          <div
            role="status"
            className={`rounded-xl px-4 py-3 shadow-lg border flex items-center gap-2.5 text-sm font-medium ${
              toast.tone === 'success'
                ? 'bg-slate-900 text-white border-slate-800'
                : 'bg-red-50 text-red-900 border-red-200'
            }`}
          >
            {toast.tone === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
            ) : (
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" aria-hidden="true" />
            )}
            <span className="truncate">{toast.message}</span>
          </div>
        </div>
      )}

      <div className="flex-1">
        {!hydrated ? null : phase.status === 'idle' ? (
          <UploadDropzone
            onFilesSelected={(files) => void processFiles(files)}
            errorMessage={uploadError}
            onDismissError={() => setUploadError(null)}
          />
        ) : phase.status === 'extracting' ? (
          <ExtractingState
            fileName={phase.fileName}
            fileIndex={phase.fileIndex}
            totalFiles={phase.totalFiles}
            currentPage={phase.currentPage}
            totalPages={phase.totalPages}
          />
        ) : phase.status === 'password' ? (
          <PasswordPrompt
            fileName={phase.file.name}
            wrongPassword={phase.wrongPassword}
            onSubmit={(pw) =>
              void processFiles([phase.file], {
                password: pw,
                replaceDocId: phase.replaceDocId,
              })
            }
            onCancel={() => {
              if (documents.length > 0) {
                setPhase({ status: 'ready' });
              } else {
                handleResetHome();
              }
            }}
          />
        ) : (
          <>
            <SearchToolbar
              documents={documents}
              activeDoc={activeDoc}
              workspaceTab={activeDoc ? workspaceTab : 'search'}
              onWorkspaceTabChange={(tab) => {
                setWorkspaceTab(tab);
                if (tab === 'pages' && activeDoc) {
                  setActivePage(1);
                }
              }}
              searchQuery={searchQuery}
              onSearchChange={handleSearchChange}
              crossFileResultCount={crossFileResults.length}
              totalMatches={totalMatches}
              activeMatchIndex={safeActiveMatchIndex}
              onPrevMatch={handlePrevMatch}
              onNextMatch={handleNextMatch}
              viewMode={viewMode}
              onViewModeChange={(mode) => {
                setViewMode(mode);
                if (mode === 'single') {
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }
              }}
              copiedAll={copiedAll}
              onCopyAll={() => void handleCopyAll()}
              onDownloadTxt={handleDownloadTxt}
              onDownloadCsv={handleDownloadCsv}
              hasOriginalPdf={Boolean(activeRawPdfBlob)}
              onDownloadOriginalPdf={handleDownloadOriginalPdf}
            />

            <main className="max-w-[1360px] mx-auto px-4 sm:px-6 py-6 sm:py-8">
              <div className="flex flex-col lg:flex-row lg:items-start gap-6">
                <LibrarySidebar
                  documents={documents}
                  selectedDocId={selectedDocId}
                  workspaceTab={activeDoc ? workspaceTab : 'search'}
                  onSelectAllDocs={() => {
                    setSelectedDocId('all');
                    setWorkspaceTab('search');
                  }}
                  onSelectDoc={(docId) => {
                    setSelectedDocId(docId);
                    setActivePage(1);
                  }}
                  onAddFilesClick={triggerAddFiles}
                  onDownloadDoc={handleDownloadDocTxt}
                  onReplaceDoc={triggerReplaceDoc}
                  onDeleteDoc={handleDeleteDoc}
                  activeDocPages={activeDoc?.pages ?? []}
                  activePage={activePage}
                  matchesByPage={pageSearchResults.matchesByPage}
                  hasQuery={hasQuery}
                  onSelectPage={handleSelectPage}
                />

                <section
                  aria-label="نتایج و متن استخراج‌شده"
                  className="flex-1 min-w-0 space-y-5"
                >
                  {!(activeDoc && activeDoc.isScanned) && (
                    <MarkupBar
                      markupPercent={markupPercent}
                      onMarkupChange={setMarkupPercent}
                      roundingStep={roundingStep}
                      onRoundingChange={setRoundingStep}
                    />
                  )}

                  {activeDoc && activeDoc.isScanned ? (
                    <ScannedNotice
                      doc={activeDoc}
                      onSelectNewFile={() => triggerReplaceDoc(activeDoc.id)}
                    />
                  ) : !activeDoc || workspaceTab === 'search' ? (
                    <CrossFileResults
                      query={searchQuery}
                      results={displayedSearchResults}
                      totalRowsCount={
                        searchQuery.trim().length > 0
                          ? crossFileResults.length
                          : initialRows.totalFound
                      }
                      totalPricedCount={initialRows.totalPriced}
                      onlyPriced={onlyPriced}
                      onOnlyPricedChange={setOnlyPriced}
                      frequentKeywords={frequentKeywords}
                      onQuickKeywordClick={handleQuickKeywordClick}
                      searchedDocs={searchedDocs}
                      markupPercent={markupPercent}
                      roundingStep={roundingStep}
                      onOpenResultPage={handleOpenResultPage}
                    />
                  ) : (
                    <>
                      {displayedPages.map((page) => (
                        <PageCard
                          key={page.pageNumber}
                          page={page}
                          totalPages={activeDoc.pageCount}
                          pageMatches={
                            pageSearchResults.matchesByPage.get(page.pageNumber) ?? []
                          }
                          activeMatchGlobalIndex={safeActiveMatchIndex}
                          markupPercent={markupPercent}
                          roundingStep={roundingStep}
                          isCopied={copiedPageNum === page.pageNumber}
                          onCopyPage={(p) => void handleCopyPage(p)}
                        />
                      ))}

                      {viewMode === 'single' && activeDoc.pageCount > 1 && (
                        <div className="flex items-center justify-between gap-4 pt-2 pb-6">
                          <button
                            type="button"
                            onClick={() => handleSelectPage(Math.max(1, activePage - 1))}
                            disabled={activePage <= 1}
                            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed text-slate-800 rounded-lg transition-colors min-h-[42px] cursor-pointer"
                          >
                            <ChevronRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                            <span>صفحه قبلی</span>
                          </button>

                          <span className="text-sm text-slate-600 tabular-nums whitespace-nowrap">
                            صفحه {toPersianDigits(activePage)} از{' '}
                            {toPersianDigits(activeDoc.pageCount)}
                          </span>

                          <button
                            type="button"
                            onClick={() =>
                              handleSelectPage(
                                Math.min(activeDoc.pageCount, activePage + 1)
                              )
                            }
                            disabled={activePage >= activeDoc.pageCount}
                            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed text-slate-800 rounded-lg transition-colors min-h-[42px] cursor-pointer"
                          >
                            <span>صفحه بعدی</span>
                            <ChevronLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </section>
              </div>
            </main>
          </>
        )}
      </div>
      <OfflineIndicator />
    </div>
  );
}
