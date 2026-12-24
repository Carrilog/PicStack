import { useEffect, useState } from 'react';

/**
 * IndexedDB media Blob fallback for non-HTTPS LAN origins (e.g. http://192.168.x.x on iOS Safari)
 * where window.caches / Service Worker are disabled by browser Secure Context rules.
 */

const IDB_NAME = 'picstack-offline-media-v1';
const IDB_STORE = 'blobs';

let dbPromise: Promise<IDBDatabase> | null = null;
const memoryObjectUrls = new Map<string, string>();

function openMediaDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
  });
  return dbPromise;
}

export async function idbPutMediaBlob(pathname: string, blob: Blob): Promise<void> {
  const db = await openMediaDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put(blob, pathname);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function idbHasMediaBlob(pathname: string): Promise<boolean> {
  try {
    const db = await openMediaDb();
    return await new Promise<boolean>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).count(pathname);
      req.onsuccess = () => resolve((req.result || 0) > 0);
      req.onerror = () => resolve(false);
    });
  } catch {
    return false;
  }
}

export async function idbGetMediaObjectUrl(pathname: string): Promise<string | null> {
  if (!pathname) return null;
  const existing = memoryObjectUrls.get(pathname);
  if (existing) return existing;
  try {
    const db = await openMediaDb();
    const blob = await new Promise<Blob | undefined>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(pathname);
      req.onsuccess = () => resolve(req.result as Blob | undefined);
      req.onerror = () => resolve(undefined);
    });
    if (!blob) return null;
    const objUrl = URL.createObjectURL(blob);
    memoryObjectUrls.set(pathname, objUrl);
    return objUrl;
  } catch {
    return null;
  }
}

export async function idbListMediaKeys(): Promise<string[]> {
  try {
    const db = await openMediaDb();
    return await new Promise<string[]>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).getAllKeys();
      req.onsuccess = () => resolve((req.result || []).map(String));
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function idbPruneMediaKeys(validPaths: Set<string>): Promise<void> {
  try {
    const keys = await idbListMediaKeys();
    const stale = keys.filter((k) => !validPaths.has(k));
    if (stale.length === 0) return;
    const db = await openMediaDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      for (const k of stale) {
        store.delete(k);
        const oldUrl = memoryObjectUrls.get(k);
        if (oldUrl) {
          URL.revokeObjectURL(oldUrl);
          memoryObjectUrls.delete(k);
        }
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

export async function idbClearAllMedia(): Promise<void> {
  for (const url of memoryObjectUrls.values()) {
    URL.revokeObjectURL(url);
  }
  memoryObjectUrls.clear();
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

/**
 * Resolves a media path to an IndexedDB object URL when offline without Cache API
 * (or when a direct network load fails on non-HTTPS LAN origins).
 */
export function useOfflineMediaSrc(
  url: string | null | undefined,
  isOffline: boolean
): { src: string; handleMediaError: () => void } {
  const [resolved, setResolved] = useState<string>(url || '');

  useEffect(() => {
    let cancelled = false;
    setResolved(url || '');
    if (!url) return;

    // When offline without Cache API (e.g. HTTP LAN IP on iOS Safari), resolve immediately from IndexedDB
    if (isOffline && typeof window !== 'undefined' && !('caches' in window)) {
      void idbGetMediaObjectUrl(url).then((objUrl) => {
        if (!cancelled && objUrl) setResolved(objUrl);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [url, isOffline]);

  const handleMediaError = () => {
    if (!url || resolved.startsWith('blob:')) return;
    void idbGetMediaObjectUrl(url).then((objUrl) => {
      if (objUrl) setResolved(objUrl);
    });
  };

  return { src: resolved, handleMediaError };
}
