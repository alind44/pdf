export interface ExtractedLine {
  text: string;
  /** Structured column cells when horizontal gaps indicate a table/price-list row */
  cells: string[];
  /** Number of blank vertical breaks before this line (0 = normal, 1 = paragraph gap) */
  gapBefore: number;
}

export interface ExtractedPage {
  pageNumber: number;
  text: string;
  lines?: ExtractedLine[];
  wordCount: number;
  charCount: number;
}

export interface ExtractedDocument {
  id: string;
  fileName: string;
  baseName: string;
  fileSize: number;
  pageCount: number;
  pages: ExtractedPage[];
  fullText: string;
  totalWords: number;
  totalChars: number;
  isScanned: boolean;
  updatedAt: number;
  extractorVersion?: number;
}

export interface SearchMatch {
  globalIndex: number;
  pageNumber: number;
  start: number;
  end: number;
}

export interface CrossFileResult {
  id: string;
  docId: string;
  docFileName: string;
  pageNumber: number;
  lineIndex: number;
  productName: string;
  lineText: string;
  cells: string[];
  detectedPrice: string | null;
  priceAmount: number | null;
  priceUnit: string;
  matchRanges: Array<{ start: number; end: number }>;
  score: number;
}

export type ViewMode = 'all' | 'single';

export type WorkspaceTab = 'search' | 'pages';

export type AppPhase =
  | { status: 'idle' }
  | {
      status: 'extracting';
      fileName: string;
      fileIndex: number;
      totalFiles: number;
      currentPage: number;
      totalPages: number;
    }
  | { status: 'password'; file: File; wrongPassword: boolean; replaceDocId?: string }
  | { status: 'ready' };
