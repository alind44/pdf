import type { ExtractedDocument } from '../types/pdf';

const DB_NAME = 'matnnegar_pdf_library';
const DB_VERSION = 2;
const STORE_NAME = 'documents';
const RAW_STORE_NAME = 'raw_files';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('INDEXED_DB_UNAVAILABLE'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(RAW_STORE_NAME)) {
        db.createObjectStore(RAW_STORE_NAME, { keyPath: 'id' });
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      db.onclose = () => {
        dbPromise = null;
      };
      resolve(db);
    };

    request.onerror = () => {
      dbPromise = null;
      reject(request.error ?? new Error('INDEXED_DB_OPEN_FAILED'));
    };

    request.onblocked = () => {
      dbPromise = null;
      reject(new Error('INDEXED_DB_BLOCKED'));
    };
  });

  return dbPromise;
}

export async function loadSavedDocuments(): Promise<ExtractedDocument[]> {
  try {
    const db = await openDatabase();
    return await new Promise<ExtractedDocument[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();

      req.onsuccess = () => {
        const docs = (req.result as ExtractedDocument[]) ?? [];
        docs.sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
        resolve(docs);
      };
      req.onerror = () => reject(req.error ?? new Error('READ_FAILED'));
    });
  } catch {
    return [];
  }
}

export async function saveDocumentToDb(doc: ExtractedDocument): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(doc);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('WRITE_FAILED'));
    });
  } catch {
    // Non-fatal: app keeps working in memory if IndexedDB is blocked or full
  }
}

export async function saveRawPdfToDb(
  id: string,
  fileName: string,
  file: Blob
): Promise<void> {
  // Skip caching extremely large PDFs (> 40MB) so browser storage stays healthy
  if (file.size > 40 * 1024 * 1024) return;
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(RAW_STORE_NAME, 'readwrite');
      const store = tx.objectStore(RAW_STORE_NAME);
      store.put({ id, fileName, blob: file });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('RAW_WRITE_FAILED'));
    });
  } catch {
    // Quota or storage error is non-fatal
  }
}

export async function loadRawPdfFromDb(id: string): Promise<Blob | null> {
  try {
    const db = await openDatabase();
    return await new Promise<Blob | null>((resolve, reject) => {
      const tx = db.transaction(RAW_STORE_NAME, 'readonly');
      const store = tx.objectStore(RAW_STORE_NAME);
      const req = store.get(id);
      req.onsuccess = () => {
        const record = req.result as { blob?: Blob } | undefined;
        resolve(record?.blob ?? null);
      };
      req.onerror = () => reject(req.error ?? new Error('RAW_READ_FAILED'));
    });
  } catch {
    return null;
  }
}

export async function deleteDocumentFromDb(docId: string): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_NAME, RAW_STORE_NAME], 'readwrite');
      tx.objectStore(STORE_NAME).delete(docId);
      tx.objectStore(RAW_STORE_NAME).delete(docId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('DELETE_FAILED'));
    });
  } catch {
    // Non-fatal
  }
}
