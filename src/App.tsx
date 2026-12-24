import {
  useState,
  useMemo,
  useRef,
  useEffect,
  useCallback,
  type ChangeEvent,
  type DragEvent,
} from 'react';
import {
  Search,
  X,
  Upload,
  ChevronRight,
  ChevronLeft,
  CheckCircle2,
  AlertCircle,
  Copy,
  Check,
  Download,
  ArrowRight,
} from 'lucide-react';
import type {
  AppPhase,
  ExtractedDocument,
  ExtractedPage,
  ViewMode,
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
import { getTextDirection, toPersianDigits } from './utils/persian';
import type { RoundingStep } from './utils/pricing';
import { Header } from './components/Header';
import { YadakLogo } from './components/YadakLogo';
import { MenuDrawer, type AppSection } from './components/MenuDrawer';
import { ProfitPanel } from './components/ProfitPanel';
import { FilesPanel } from './components/FilesPanel';
import { ExtractingState } from './components/ExtractingState';
import { PasswordPrompt } from './components/PasswordPrompt';
import { ScannedNotice } from './components/ScannedNotice';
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
  const [activeSection, setActiveSection] = useState<AppSection>('search');
  const [menuOpen, setMenuOpen] = useState(false);
  const [showAllRows, setShowAllRows] = useState(false);

  const [phase, setPhase] = useState<AppPhase>({ status: 'idle' });
  const [hydrated, setHydrated] = useState(false);

  const [uploadError, setUploadError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastNotice | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeMatchIndex, setActiveMatchIndex] = useState(0);
  const [viewMode, setViewMode] = useState<ViewMode>('single');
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

  const documentsRef = useRef<ExtractedDocument[]>([]);
  const bootUpgradeCancelledRef = useRef(false);
  const multiFileInputRef = useRef<HTMLInputElement>(null);
  const replaceFileInputRef = useRef<HTMLInputElement>(null);
  const replaceTargetDocIdRef = useRef<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const copyAllTimerRef = useRef<number | null>(null);
  const copyPageTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    documentsRef.current = documents;
  }, [documents]);

  const showToast = useCallback((message: string, tone: 'success' | 'error' = 'success') => {
    setToast({ message, tone });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 4000);
  }, []);

  // Load saved monthly PDF library from IndexedDB on boot and silently upgrade outdated extractions
  useEffect(() => {
    let active = true;
    void loadSavedDocuments().then((saved) => {
      if (!active) return;
      if (saved.length > 0 && documentsRef.current.length === 0) {
        documentsRef.current = saved;
        setDocuments(saved);
        setSelectedDocId(saved.length === 1 ? saved[0].id : 'all');
        setPhase({ status: 'ready' });
      }
      setHydrated(true);

      const outdated = saved.filter(
        (doc) => (doc.extractorVersion ?? 1) < CURRENT_EXTRACTOR_VERSION
      );
      if (outdated.length === 0) return;

      void (async () => {
        for (const oldDoc of outdated) {
          if (!active || bootUpgradeCancelledRef.current) break;
          try {
            const rawBlob = await loadRawPdfFromDb(oldDoc.id);
            if (!active || bootUpgradeCancelledRef.current || !rawBlob) continue;
            const upgraded = await extractPdfDocument(rawBlob, {
              id: oldDoc.id,
              fileName: oldDoc.fileName,
            });
            if (!active || bootUpgradeCancelledRef.current) break;
            const refreshed: ExtractedDocument = {
              ...upgraded,
              updatedAt: oldDoc.updatedAt,
            };
            await saveDocumentToDb(refreshed);
            if (!active || bootUpgradeCancelledRef.current) break;
            setDocuments((prev) => {
              const next = prev.map((d) => (d.id === oldDoc.id ? refreshed : d));
              documentsRef.current = next;
              return next;
            });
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
    };
  }, []);

  const processFiles = useCallback(
    async (fileList: File[], options?: { replaceDocId?: string; password?: string }) => {
      bootUpgradeCancelledRef.current = true;

      const pdfFiles = fileList.filter(
        (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')
      );

      if (pdfFiles.length === 0) {
        const msg = 'لطفاً فقط فایل با پسوند PDF انتخاب کنید.';
        if (documentsRef.current.length === 0) {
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
      const failedNames: string[] = [];
      let firstLocked: {
        file: File;
        wrongPassword: boolean;
        replaceDocId?: string;
      } | null = null;

      const workingDocs = [...documentsRef.current];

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
            id:
              targetExisting?.id ??
              `${Date.now()}-${i}-${Math.random().toString(36).slice(2, 9)}`,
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
            if (!firstLocked) {
              firstLocked = {
                file,
                wrongPassword: err.wrongPassword,
                replaceDocId: targetExisting?.id,
              };
            }
            continue;
          }
          console.error('PDF extraction failed for file:', file.name, err);
          failedNames.push(file.name);
        }
      }

      if (controller.signal.aborted) return;

      workingDocs.sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
      documentsRef.current = workingDocs;
      setDocuments(workingDocs);

      if (firstLocked) {
        setPhase({
          status: 'password',
          file: firstLocked.file,
          wrongPassword: firstLocked.wrongPassword,
          replaceDocId: firstLocked.replaceDocId,
        });
        return;
      }

      if (workingDocs.length === 0) {
        const msg =
          failedNames.length === 1
            ? `خطا در خواندن فایل «${failedNames[0]}». مطمئن شوید فایل سالم و بدون رمز است.`
            : `خطا در خواندن فایل‌های انتخاب‌شده (${toPersianDigits(failedNames.length)} فایل). مطمئن شوید فایل‌ها PDF سالم هستند.`;
        setUploadError(msg);
        setPhase({ status: 'idle' });
        return;
      }

      setPhase({ status: 'ready' });
      setCopiedAll(false);
      setCopiedPageNum(null);
      setActivePage(1);

      if (failedNames.length > 0 && addedCount === 0 && updatedCount === 0) {
        showToast(
          failedNames.length === 1
            ? `فایل «${failedNames[0]}» خوانده نشد.`
            : `${toPersianDigits(failedNames.length)} فایل خوانده نشد.`,
          'error'
        );
      } else if (options?.replaceDocId && lastProcessedDoc) {
        showToast(`فایل «${lastProcessedDoc.baseName}» به‌روزرسانی شد.`);
      } else if (addedCount > 0 || updatedCount > 0) {
        setSelectedDocId(workingDocs.length === 1 && lastProcessedDoc ? lastProcessedDoc.id : 'all');
        const failSuffix =
          failedNames.length > 0
            ? ` (${toPersianDigits(failedNames.length)} فایل ناموفق)`
            : '';
        if (updatedCount > 0 && addedCount === 0) {
          showToast(
            updatedCount === 1 && lastProcessedDoc
              ? `فایل «${lastProcessedDoc.baseName}» به‌روزرسانی شد.${failSuffix}`
              : `${toPersianDigits(updatedCount)} فایل به‌روزرسانی شد.${failSuffix}`,
            failedNames.length > 0 ? 'error' : 'success'
          );
        } else if (addedCount > 0 && updatedCount === 0) {
          showToast(
            addedCount === 1 && lastProcessedDoc
              ? `فایل «${lastProcessedDoc.baseName}» اضافه شد.${failSuffix}`
              : `${toPersianDigits(addedCount)} فایل PDF اضافه شد.${failSuffix}`,
            failedNames.length > 0 ? 'error' : 'success'
          );
        } else {
          showToast(
            `${toPersianDigits(addedCount)} فایل اضافه و ${toPersianDigits(updatedCount)} فایل به‌روزرسانی شد.${failSuffix}`,
            failedNames.length > 0 ? 'error' : 'success'
          );
        }
      }
    },
    [showToast]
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
    documentsRef.current = remaining;
    setDocuments(remaining);
    void deleteDocumentFromDb(docId);

    if (remaining.length === 0) {
      setSelectedDocId('all');
      setSearchQuery('');
      setShowAllRows(false);
      setPhase({ status: 'idle' });
    } else if (selectedDocId === docId) {
      setSelectedDocId(remaining.length === 1 ? remaining[0].id : 'all');
      setActivePage(1);
    }

    if (target) {
      showToast(`فایل «${target.baseName}» حذف شد.`);
    }
  };

  const handleResetHome = () => {
    setActiveSection('search');
    setMenuOpen(false);
    setUploadError(null);
    if (documentsRef.current.length > 0) {
      setPhase({ status: 'ready' });
    } else {
      setPhase({ status: 'idle' });
    }
    window.setTimeout(() => searchInputRef.current?.focus(), 60);
  };

  const activeDoc = useMemo(() => {
    if (selectedDocId === 'all') return documents[0] ?? null;
    return documents.find((d) => d.id === selectedDocId) ?? documents[0] ?? null;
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

  const frequentKeywords = useMemo(() => {
    if (activeSection !== 'search' || documents.length === 0) return [];
    return extractFrequentKeywords(documents, 8);
  }, [activeSection, documents]);

  const crossFileResults = useMemo(() => {
    if (searchQuery.trim().length === 0) return [];
    return searchAcrossDocuments(documents, searchQuery, {
      onlyPriced,
      maxResults: 400,
    });
  }, [documents, searchQuery, onlyPriced]);

  const initialRows = useMemo(() => {
    if (documents.length === 0) {
      return { items: [], totalFound: 0, totalPriced: 0 };
    }
    return listPricedLines(documents, {
      onlyPriced,
      maxResults: 400,
    });
  }, [documents, onlyPriced]);

  const hasQuery = searchQuery.trim().length > 0;
  const shouldShowTable = documents.length > 0 && (hasQuery || showAllRows);
  const displayedSearchResults = hasQuery ? crossFileResults : initialRows.items;

  const handleQuickKeywordClick = (word: string) => {
    setSearchQuery((prev) => {
      const parts = prev.trim().split(/\s+/).filter(Boolean);
      if (parts.includes(word)) {
        return parts.filter((p) => p !== word).join(' ');
      }
      return [...parts, word].join(' ');
    });
  };

  // In-page matches for Pages view
  const pageSearchResults = useMemo(() => {
    if (!activeDoc || activeDoc.isScanned || activeSection !== 'pages') {
      return { normalizedQuery: '', matches: [], matchesByPage: new Map() };
    }
    return findMatchesInPages(activeDoc.pages, searchQuery);
  }, [activeDoc, activeSection, searchQuery]);

  const totalMatches = pageSearchResults.matches.length;
  const safeActiveMatchIndex =
    totalMatches > 0 ? Math.min(activeMatchIndex, totalMatches - 1) : -1;

  const handleOpenResultPage = (docId: string, pageNumber: number) => {
    setSelectedDocId(docId);
    setActiveSection('pages');
    setActivePage(pageNumber);
    setViewMode('single');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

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
    if (hasQuery && crossFileResults.length > 0) {
      downloadSearchResultsTxt(crossFileResults, searchQuery, pricing);
      return;
    }
    if (documents.length === 1) {
      downloadTextFile(documents[0].fullText, documents[0].baseName);
      return;
    }
    if (documents.length > 0) {
      downloadCombinedDocumentsTxt(documents);
    }
  };

  const handleDownloadCsv = () => {
    const pricing = { markupPercent, roundingStep };
    if (hasQuery && crossFileResults.length > 0) {
      downloadSearchResultsCsv(crossFileResults, searchQuery, pricing);
      return;
    }
    if (documents.length > 0) {
      downloadDocumentsCsv(documents, 'یدک-مارکت-لیست-قیمت', pricing);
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

  // Global drag & drop anywhere in the app
  const handleWorkspaceDragOver = (e: DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    if (!isWorkspaceDragging) setIsWorkspaceDragging(true);
  };

  const handleWorkspaceDragLeave = (e: DragEvent<HTMLDivElement>) => {
    if (e.currentTarget === e.target || !e.currentTarget.contains(e.relatedTarget as Node)) {
      setIsWorkspaceDragging(false);
    }
  };

  const handleWorkspaceDrop = (e: DragEvent<HTMLDivElement>) => {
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

  const canExport = documents.some((d) => !d.isScanned);

  return (
    <div
      className="min-h-screen bg-[#1D4ED8] text-[#0F2A5F] flex flex-col relative"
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
          className="fixed inset-0 z-50 bg-[#0F2A5F]/45 flex items-center justify-center p-6 pointer-events-none"
        >
          <div className="bg-white rounded-2xl border-2 border-dashed border-[#1D4ED8] px-10 py-8 text-center">
            <Upload className="w-8 h-8 text-[#1D4ED8] mx-auto mb-3" />
            <p className="text-base font-semibold text-[#0F2A5F]">
              فایل‌های PDF را اینجا رها کنید
            </p>
          </div>
        </div>
      )}

      <Header
        onOpenMenu={() => setMenuOpen(true)}
        onResetHome={handleResetHome}
      />

      <MenuDrawer
        isOpen={menuOpen}
        onClose={() => setMenuOpen(false)}
        activeSection={activeSection}
        onNavigate={(section) => {
          setActiveSection(section);
          if (section === 'pages' && documents.length > 0 && !activeDoc) {
            setSelectedDocId(documents[0].id);
            setActivePage(1);
          }
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        documentCount={documents.length}
        markupPercent={markupPercent}
        canExport={canExport}
        onDownloadCsv={handleDownloadCsv}
        onDownloadTxt={handleDownloadTxt}
      />

      {toast && (
        <div className="fixed bottom-5 start-1/2 -translate-x-1/2 z-40 max-w-md w-[calc(100%-2rem)]">
          <div
            role="status"
            className={`rounded-xl px-4 py-3 border flex items-center gap-2.5 text-sm font-medium ${
              toast.tone === 'success'
                ? 'bg-[#0F2A5F] text-white border-[#0F2A5F]'
                : 'bg-red-50 text-red-900 border-red-200'
            }`}
          >
            {toast.tone === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-sky-300 shrink-0" aria-hidden="true" />
            ) : (
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" aria-hidden="true" />
            )}
            <span className="truncate">{toast.message}</span>
          </div>
        </div>
      )}

      <div className="flex-1 flex flex-col">
        {!hydrated ? null : phase.status === 'extracting' ? (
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
                setPhase({ status: 'idle' });
              }
            }}
          />
        ) : activeSection === 'profit' ? (
          <ProfitPanel
            markupPercent={markupPercent}
            onMarkupChange={setMarkupPercent}
            roundingStep={roundingStep}
            onRoundingChange={setRoundingStep}
            onBackToSearch={() => setActiveSection('search')}
          />
        ) : activeSection === 'files' ? (
          <FilesPanel
            documents={documents}
            onFilesSelected={(files) => void processFiles(files)}
            onSelectFilesClick={triggerAddFiles}
            onReplaceDoc={triggerReplaceDoc}
            onDeleteDoc={handleDeleteDoc}
            onDownloadDocTxt={handleDownloadDocTxt}
            onOpenDocPages={(docId) => {
              setSelectedDocId(docId);
              setActivePage(1);
              setViewMode('single');
              setActiveSection('pages');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onBackToSearch={() => setActiveSection('search')}
          />
        ) : activeSection === 'pages' && activeDoc ? (
          <main className="max-w-4xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-5">
            {/* Compact flat Pages header bar */}
            <div className="bg-white rounded-2xl border border-[#DBEAFE] px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => setActiveSection('search')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#1D4ED8] bg-[#EFF6FF] hover:bg-[#DBEAFE] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>سرچ</span>
                </button>

                <select
                  value={activeDoc.id}
                  onChange={(e) => {
                    setSelectedDocId(e.target.value);
                    setActivePage(1);
                  }}
                  aria-label="انتخاب فایل PDF"
                  dir={getTextDirection(activeDoc.fileName)}
                  className="text-sm font-semibold text-[#0F2A5F] bg-[#F4F7FC] border border-[#DBEAFE] rounded-lg px-2.5 py-1.5 max-w-[220px] sm:max-w-[300px] truncate cursor-pointer focus:outline-none focus:border-[#1D4ED8]"
                >
                  {documents.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.fileName}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <div className="flex items-center gap-0.5 p-0.5 bg-[#EFF6FF] border border-[#DBEAFE] rounded-lg">
                  <button
                    type="button"
                    onClick={() => setViewMode('single')}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      viewMode === 'single'
                        ? 'bg-[#1D4ED8] text-white'
                        : 'text-[#3B61A8] hover:text-[#1D4ED8]'
                    }`}
                  >
                    تک‌صفحه
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('all')}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      viewMode === 'all'
                        ? 'bg-[#1D4ED8] text-white'
                        : 'text-[#3B61A8] hover:text-[#1D4ED8]'
                    }`}
                  >
                    همه صفحات
                  </button>
                </div>

                {!activeDoc.isScanned && (
                  <button
                    type="button"
                    onClick={() => void handleCopyAll()}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                      copiedAll
                        ? 'bg-[#EFF6FF] border-[#1D4ED8] text-[#1D4ED8]'
                        : 'bg-white border-[#DBEAFE] text-[#0F2A5F] hover:bg-[#EFF6FF]'
                    }`}
                  >
                    {copiedAll ? (
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>{copiedAll ? 'کپی شد' : 'کپی کل'}</span>
                  </button>
                )}

                {activeRawPdfBlob && (
                  <button
                    type="button"
                    onClick={handleDownloadOriginalPdf}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-white border border-[#DBEAFE] text-[#0F2A5F] hover:bg-[#EFF6FF] rounded-lg transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>PDF</span>
                  </button>
                )}
              </div>
            </div>

            {activeDoc.isScanned ? (
              <ScannedNotice
                doc={activeDoc}
                onSelectNewFile={() => triggerReplaceDoc(activeDoc.id)}
              />
            ) : (
              <>
                {displayedPages.map((page) => (
                  <PageCard
                    key={page.pageNumber}
                    page={page}
                    totalPages={activeDoc.pageCount}
                    pageMatches={pageSearchResults.matchesByPage.get(page.pageNumber) ?? []}
                    activeMatchGlobalIndex={safeActiveMatchIndex}
                    markupPercent={markupPercent}
                    roundingStep={roundingStep}
                    isCopied={copiedPageNum === page.pageNumber}
                    onCopyPage={(p) => void handleCopyPage(p)}
                  />
                ))}

                {viewMode === 'single' && activeDoc.pageCount > 1 && (
                  <div className="flex items-center justify-between gap-4 pt-1 pb-4">
                    <button
                      type="button"
                      onClick={() => setActivePage((p) => Math.max(1, p - 1))}
                      disabled={activePage <= 1}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-white border border-[#DBEAFE] hover:bg-[#EFF6FF] disabled:opacity-40 disabled:cursor-not-allowed text-[#0F2A5F] rounded-xl transition-colors cursor-pointer"
                    >
                      <ChevronRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>صفحه قبلی</span>
                    </button>

                    <span className="text-sm text-white tabular-nums whitespace-nowrap">
                      صفحه {toPersianDigits(activePage)} از{' '}
                      {toPersianDigits(activeDoc.pageCount)}
                    </span>

                    <button
                      type="button"
                      onClick={() =>
                        setActivePage((p) => Math.min(activeDoc.pageCount, p + 1))
                      }
                      disabled={activePage >= activeDoc.pageCount}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-white border border-[#DBEAFE] hover:bg-[#EFF6FF] disabled:opacity-40 disabled:cursor-not-allowed text-[#0F2A5F] rounded-xl transition-colors cursor-pointer"
                    >
                      <span>صفحه بعدی</span>
                      <ChevronLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </>
            )}
          </main>
        ) : (
          /* HOME SCREEN: ONLY SEARCH + YADAK MARKET FLAT BLUE-WHITE LOGO */
          <main
            className={`w-full mx-auto px-4 sm:px-6 transition-all ${
              shouldShowTable
                ? 'max-w-5xl pt-7 sm:pt-9 pb-14'
                : 'max-w-2xl flex-1 flex flex-col justify-center pb-24 pt-10'
            }`}
          >
            {/* Brand Logo */}
            <div className={`text-center ${shouldShowTable ? 'mb-5' : 'mb-8'}`}>
              <YadakLogo
                size={shouldShowTable ? 'md' : 'lg'}
                showTagline={!shouldShowTable}
                variant="inverted"
                layout={shouldShowTable ? 'inline' : 'stacked'}
              />
            </div>

            {uploadError && (
              <div
                role="alert"
                className="mb-4 bg-white border border-red-200 rounded-xl px-4 py-3 flex items-start justify-between gap-3 text-red-900"
              >
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
                  <p className="text-sm leading-relaxed">{uploadError}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setUploadError(null)}
                  className="text-xs font-medium text-red-700 hover:text-red-900 whitespace-nowrap shrink-0 px-2 py-1 rounded hover:bg-red-50 cursor-pointer"
                >
                  بستن
                </button>
              </div>
            )}

            {/* Main Search Input */}
            <div className="relative">
              <Search
                className="w-5 h-5 text-[#1D4ED8] pointer-events-none absolute start-4 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setActiveMatchIndex(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape' && hasQuery) {
                    e.preventDefault();
                    setSearchQuery('');
                  }
                }}
                placeholder={
                  documents.length > 0
                    ? 'نام کالا را بنویسید (کلمه‌به‌کلمه)...'
                    : 'ابتدا فایل PDF را اضافه کنید یا اینجا بکشید...'
                }
                aria-label="جست‌وجوی کالا و قیمت"
                className="w-full ps-12 pe-12 py-4 text-base bg-white border-2 border-white focus:border-blue-200 rounded-2xl text-[#0F2A5F] placeholder:text-[#64748B] focus:outline-none transition-colors"
              />
              {hasQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    searchInputRef.current?.focus();
                  }}
                  aria-label="پاک کردن جست‌وجو"
                  className="absolute end-3 top-1/2 -translate-y-1/2 p-1.5 text-[#64748B] hover:text-[#1D4ED8] hover:bg-[#EFF6FF] rounded-lg transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              )}
            </div>

            {/* Minimal helper row beneath search */}
            {documents.length === 0 ? (
              <div className="mt-5 flex justify-center">
                <button
                  type="button"
                  onClick={triggerAddFiles}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-[#1D4ED8] bg-white hover:bg-blue-50 rounded-xl transition-colors cursor-pointer"
                >
                  <Upload className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>افزودن فایل PDF</span>
                </button>
              </div>
            ) : (
              <div className="mt-3.5 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-xs sm:text-sm text-blue-100">
                <button
                  type="button"
                  onClick={() => setShowAllRows((prev) => !prev)}
                  className="hover:text-white underline underline-offset-4 decoration-blue-200 transition-colors cursor-pointer"
                >
                  {shouldShowTable && !hasQuery ? 'بستن جدول' : 'نمایش همه قیمت‌ها'}
                </button>
                <span aria-hidden="true" className="text-blue-300/70">·</span>
                <button
                  type="button"
                  onClick={() => setActiveSection('files')}
                  className="hover:text-white tabular-nums transition-colors cursor-pointer"
                >
                  {toPersianDigits(documents.length)} فایل
                </button>
                {markupPercent !== 0 && (
                  <>
                    <span aria-hidden="true" className="text-blue-300/70">·</span>
                    <button
                      type="button"
                      onClick={() => setActiveSection('profit')}
                      className="font-semibold text-white tabular-nums cursor-pointer"
                    >
                      سود {markupPercent > 0 ? '+' : ''}
                      {toPersianDigits(markupPercent)}٪
                    </button>
                  </>
                )}
              </div>
            )}

            {/* Results Table (only when user searches or toggles "نمایش همه قیمت‌ها") */}
            {shouldShowTable && (
              <div className="mt-6">
                <CrossFileResults
                  query={searchQuery}
                  results={displayedSearchResults}
                  totalRowsCount={
                    hasQuery ? crossFileResults.length : initialRows.totalFound
                  }
                  totalPricedCount={initialRows.totalPriced}
                  onlyPriced={onlyPriced}
                  onOnlyPricedChange={setOnlyPriced}
                  frequentKeywords={frequentKeywords}
                  onQuickKeywordClick={handleQuickKeywordClick}
                  searchedDocs={documents}
                  markupPercent={markupPercent}
                  roundingStep={roundingStep}
                  onOpenResultPage={handleOpenResultPage}
                />
              </div>
            )}
          </main>
        )}
      </div>

      <OfflineIndicator />
    </div>
  );
}
