import {
  idbClearAllMedia,
  idbHasMediaBlob,
  idbListMediaKeys,
  idbPruneMediaKeys,
  idbPutMediaBlob,
} from '../utils/offlineMedia';
import type {
  AssetItem,
  CanvasLayoutItem,
  FolderItem,
  LibraryStats,
  SyncInfo,
  TagItem,
} from '../types';

const OFFLINE_SNAPSHOT_KEY = 'picstack_offline_snapshot_v1';
export const MEDIA_CACHE_NAME = 'picstack-media-v1';
export const SHELL_CACHE_NAME = 'picstack-shell-v2';

export interface OfflineSnapshot {
  libraryName?: string;
  folders: FolderItem[];
  tags: TagItem[];
  assets: AssetItem[];
  stats: LibraryStats;
  syncVersion: number;
  savedAt: number;
}

export interface OfflineCacheStats {
  cachedThumbs: number;
  cachedOriginals: number;
  lastSyncedAt: number | null;
  estimatedBytes: number | null;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: {
      ...(init?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(init?.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export function saveOfflineSnapshot(snapshot: OfflineSnapshot) {
  try {
    localStorage.setItem(OFFLINE_SNAPSHOT_KEY, JSON.stringify(snapshot));
  } catch {
    // quota exceeded
  }
}

export function loadOfflineSnapshot(): OfflineSnapshot | null {
  try {
    const raw = localStorage.getItem(OFFLINE_SNAPSHOT_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/** Check whether a specific media URL is already saved locally (Cache API or IndexedDB fallback) */
export async function isMediaUrlCached(url: string): Promise<boolean> {
  if (!url || typeof window === 'undefined') return false;
  if ('caches' in window) {
    try {
      const cache = await caches.open(MEDIA_CACHE_NAME);
      const matched = await cache.match(url);
      if (matched) return true;
    } catch {
      // fall through to IndexedDB check
    }
  }
  return idbHasMediaBlob(url);
}

/** Inspect how many of the current library's thumbnails & originals are cached locally on this phone / iPad */
export async function getOfflineCacheStats(): Promise<OfflineCacheStats> {
  const snap = loadOfflineSnapshot();
  let cachedThumbs = 0;
  let cachedOriginals = 0;
  let estimatedBytes: number | null = null;

  const validThumbPaths = new Set<string>();
  const validOrigPaths = new Set<string>();
  if (snap) {
    for (const a of snap.assets) {
      for (const img of a.images) {
        if (img.thumbUrl) validThumbPaths.add(img.thumbUrl);
        if (img.url) validOrigPaths.add(img.url);
      }
    }
  }
  const filterByManifest = validThumbPaths.size > 0 || validOrigPaths.size > 0;
  const seenPaths = new Set<string>();

  if (typeof window !== 'undefined' && 'caches' in window) {
    try {
      const cache = await caches.open(MEDIA_CACHE_NAME);
      const keys = await cache.keys();
      for (const req of keys) {
        seenPaths.add(new URL(req.url).pathname);
      }
    } catch {
      // ignore cache read errors
    }
  }

  const idbKeys = await idbListMediaKeys();
  for (const k of idbKeys) seenPaths.add(k);

  for (const pathname of seenPaths) {
    if (pathname.startsWith('/media/thumbs/')) {
      if (!filterByManifest || validThumbPaths.has(pathname)) cachedThumbs += 1;
    } else if (pathname.startsWith('/media/originals/')) {
      if (!filterByManifest || validOrigPaths.has(pathname)) cachedOriginals += 1;
    }
  }

  if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
    try {
      const est = await navigator.storage.estimate();
      if (typeof est.usage === 'number') estimatedBytes = est.usage;
    } catch {
      // ignore estimate failures
    }
  }

  return {
    cachedThumbs,
    cachedOriginals,
    lastSyncedAt: snap?.savedAt || null,
    estimatedBytes,
  };
}

/** Clear cached offline media files on this device to free storage */
export async function clearOfflineMediaCache(): Promise<void> {
  if (typeof window !== 'undefined' && 'caches' in window) {
    await caches.delete(MEDIA_CACHE_NAME);
  }
  await idbClearAllMedia();
}

/** Lock current SPA shell (HTML + active JS/CSS + icons) into Cache API so Home Screen PWA boots offline */
async function warmShellAssetsOffline() {
  if (typeof window === 'undefined' || !('caches' in window)) return;
  try {
    await navigator.storage?.persist?.().catch(() => false);
    const shellUrls = new Set<string>([
      '/',
      '/manifest.webmanifest',
      '/icons/icon.svg',
      '/icons/icon-192.png',
      '/icons/icon-512.png',
    ]);
    document
      .querySelectorAll<HTMLScriptElement>('script[src]')
      .forEach((el) => {
        const src = el.getAttribute('src');
        if (src && src.startsWith('/')) shellUrls.add(src);
      });
    document
      .querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"][href], link[rel="modulepreload"][href]')
      .forEach((el) => {
        const href = el.getAttribute('href');
        if (href && href.startsWith('/')) shellUrls.add(href);
      });

    const shellCache = await caches.open(SHELL_CACHE_NAME);
    await Promise.all(
      [...shellUrls].map(async (u) => {
        try {
          const res = await fetch(u, { cache: 'reload' }).catch(() => fetch(u));
          if (res.ok) await shellCache.put(u, res);
        } catch {
          // skip individual failure
        }
      })
    );
  } catch {
    // ignore shell warm errors
  }
}

function collectDescendantFolderIds(folders: FolderItem[], rootFolderId: string): Set<string> {
  const childrenMap = new Map<string, string[]>();
  for (const f of folders) {
    if (!f.parentId) continue;
    const list = childrenMap.get(f.parentId) || [];
    list.push(f.id);
    childrenMap.set(f.parentId, list);
  }
  const result = new Set<string>();
  const stack = [rootFolderId];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    if (result.has(cur)) continue;
    result.add(cur);
    for (const childId of childrenMap.get(cur) || []) {
      stack.push(childId);
    }
  }
  return result;
}

export const api = {
  getHealth: () =>
    request<{
      ok: boolean;
      libraryName: string;
      syncVersion: number;
      stats: LibraryStats;
    }>('/api/v1/health'),

  getSyncInfo: (host?: string) =>
    request<SyncInfo>(
      `/api/v1/sync/info${host ? `?host=${encodeURIComponent(host)}` : ''}`
    ),

  getSyncManifest: () =>
    request<{
      ok: boolean;
      libraryName: string;
      syncVersion: number;
      stats: LibraryStats;
      folders: FolderItem[];
      tags: TagItem[];
      assets: AssetItem[];
    }>('/api/v1/sync/manifest'),

  listAssets: (params: Record<string, string | number | undefined | null>) => {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && String(v).trim() !== '') {
        sp.set(k, String(v));
      }
    }
    return request<{
      ok: boolean;
      assets: AssetItem[];
      stats: LibraryStats;
      syncVersion: number;
    }>(`/api/v1/assets?${sp.toString()}`);
  },

  getAsset: (id: string) =>
    request<{ ok: boolean; asset: AssetItem }>(`/api/v1/assets/${id}`),

  uploadFiles: (formData: FormData) =>
    request<{ ok: boolean; assets: AssetItem[]; stats: LibraryStats }>(
      '/api/v1/assets/upload',
      { method: 'POST', body: formData }
    ),

  updateAsset: (id: string, patch: Record<string, unknown>) =>
    request<{ ok: boolean; asset: AssetItem }>(`/api/v1/assets/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  updateImage: (
    imageId: string,
    patch: {
      caption?: string;
      tags?: string[];
      addTags?: string[];
      removeTags?: string[];
      aiDescription?: string;
    }
  ) =>
    request<{ ok: boolean; image: AssetItem['images'][number]; asset: AssetItem }>(
      `/api/v1/images/${imageId}`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }
    ),

  batchTagGroup: (
    assetId: string,
    payload: {
      addTags?: string[];
      removeTags?: string[];
      target?: 'asset' | 'images' | 'both';
      imageIds?: string[];
    }
  ) =>
    request<{ ok: boolean; asset: AssetItem }>(`/api/v1/assets/${assetId}/tags/batch`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  setDesktopContext: (payload: { activeFolderId?: string | null }) =>
    request<{ ok: boolean }>('/api/v1/context', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  appendImagesToAsset: (id: string, formData: FormData) =>
    request<{ ok: boolean; asset: AssetItem }>(`/api/v1/assets/${id}/images`, {
      method: 'POST',
      body: formData,
    }),

  reorderGroupImages: (id: string, imageIds: string[], syncCover = true) =>
    request<{ ok: boolean; asset: AssetItem }>(
      `/api/v1/assets/${id}/images/reorder`,
      {
        method: 'PUT',
        body: JSON.stringify({ imageIds, syncCover }),
      }
    ),

  splitImageFromGroup: (assetId: string, imageId: string) =>
    request<{ ok: boolean; asset: AssetItem; detachedAsset: AssetItem }>(
      `/api/v1/assets/${assetId}/images/${imageId}/split`,
      { method: 'POST' }
    ),

  deleteImageFromGroup: (assetId: string, imageId: string) =>
    request<{ ok: boolean; deletedAsset: boolean; asset?: AssetItem }>(
      `/api/v1/assets/${assetId}/images/${imageId}`,
      { method: 'DELETE' }
    ),

  mergeAssets: (assetIds: string[], targetAssetId?: string | null, title?: string) =>
    request<{ ok: boolean; asset: AssetItem }>('/api/v1/assets/merge', {
      method: 'POST',
      body: JSON.stringify({ assetIds, targetAssetId, title }),
    }),

  dissolveGroup: (id: string) =>
    request<{ ok: boolean; assets: AssetItem[] }>(`/api/v1/assets/${id}/dissolve`, {
      method: 'POST',
    }),

  batchAssets: (payload: {
    assetIds: string[];
    action: string;
    folderId?: string | null;
    tags?: string[];
    rating?: number;
    applyToImages?: boolean;
  }) =>
    request<{ ok: boolean; stats: LibraryStats }>('/api/v1/assets/batch', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteAsset: (id: string, permanent = false) =>
    request<{ ok: boolean; permanent: boolean }>(
      `/api/v1/assets/${id}${permanent ? '?permanent=1' : ''}`,
      { method: 'DELETE' }
    ),

  restoreAsset: (id: string) =>
    request<{ ok: boolean; asset: AssetItem }>(`/api/v1/assets/${id}/restore`, {
      method: 'POST',
    }),

  emptyTrash: () =>
    request<{ ok: boolean; deletedCount: number }>('/api/v1/trash/empty', {
      method: 'POST',
    }),

  listFolders: () =>
    request<{ ok: boolean; folders: FolderItem[] }>('/api/v1/folders'),

  createFolder: (payload: {
    name: string;
    parentId?: string | null;
    color?: string;
    description?: string;
  }) =>
    request<{ ok: boolean; folder: FolderItem; folders: FolderItem[] }>(
      '/api/v1/folders',
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  updateFolder: (id: string, patch: Record<string, unknown>) =>
    request<{ ok: boolean; folder: FolderItem; folders: FolderItem[] }>(
      `/api/v1/folders/${id}`,
      { method: 'PATCH', body: JSON.stringify(patch) }
    ),

  deleteFolder: (id: string) =>
    request<{ ok: boolean; folders: FolderItem[] }>(`/api/v1/folders/${id}`, {
      method: 'DELETE',
    }),

  listTags: () => request<{ ok: boolean; tags: TagItem[] }>('/api/v1/tags'),

  createTag: (payload: { name: string; color?: string; groupName?: string }) =>
    request<{ ok: boolean; tag: TagItem; tags: TagItem[] }>('/api/v1/tags', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateTag: (id: string, patch: { name?: string; color?: string; groupName?: string }) =>
    request<{ ok: boolean; tags: TagItem[] }>(`/api/v1/tags/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  mergeTags: (sourceTagId: string, targetTagId: string) =>
    request<{ ok: boolean; tags: TagItem[] }>('/api/v1/tags/merge', {
      method: 'POST',
      body: JSON.stringify({ sourceTagId, targetTagId }),
    }),

  deleteTag: (id: string) =>
    request<{ ok: boolean; tags: TagItem[] }>(`/api/v1/tags/${id}`, {
      method: 'DELETE',
    }),

  getCanvasLayout: (scope: string) =>
    request<{ ok: boolean; scope: string; items: CanvasLayoutItem[] }>(
      `/api/v1/canvas/${encodeURIComponent(scope)}`
    ),

  saveCanvasLayout: (scope: string, items: CanvasLayoutItem[]) =>
    request<{ ok: boolean }>(`/api/v1/canvas/${encodeURIComponent(scope)}`, {
      method: 'PUT',
      body: JSON.stringify({ items }),
    }),

  resetCanvasLayout: (scope: string) =>
    request<{ ok: boolean }>(`/api/v1/canvas/${encodeURIComponent(scope)}`, {
      method: 'DELETE',
    }),

  /** Warm Cache API with shell + thumbnails (and optionally full-res originals) for offline iPhone/iPad browsing */
  cacheOfflineLibrary: async (
    options: {
      quality?: 'thumbs' | 'originals';
      folderId?: string | null;
    } = {},
    onProgress?: (done: number, total: number) => void
  ) => {
    const quality = options.quality || 'thumbs';
    const manifest = await api.getSyncManifest();

    // Always persist the full metadata snapshot so every folder/tag works offline
    saveOfflineSnapshot({
      libraryName: manifest.libraryName,
      folders: manifest.folders,
      tags: manifest.tags,
      assets: manifest.assets,
      stats: manifest.stats,
      syncVersion: manifest.syncVersion,
      savedAt: Date.now(),
    });

    // Lock current SPA shell assets into Cache API so Home Screen PWA opens cleanly offline
    await warmShellAssetsOffline();

    const folderScope = options.folderId
      ? collectDescendantFolderIds(manifest.folders, options.folderId)
      : null;

    const targetAssets = folderScope
      ? manifest.assets.filter((a) => a.folderId && folderScope.has(a.folderId))
      : manifest.assets;

    const urls: string[] = [];
    for (const a of targetAssets) {
      for (const img of a.images) {
        if (img.thumbUrl) urls.push(img.thumbUrl);
        if (quality === 'originals' && img.url) urls.push(img.url);
      }
    }

    const uniqueUrls = [...new Set(urls)];
    const total = uniqueUrls.length;
    let done = 0;
    let failed = 0;
    onProgress?.(0, total);

    const validPaths = new Set<string>();
    for (const a of manifest.assets) {
      for (const img of a.images) {
        if (img.thumbUrl) validPaths.add(img.thumbUrl);
        if (img.url) validPaths.add(img.url);
      }
    }

    if ('caches' in window) {
      const cache = await caches.open(MEDIA_CACHE_NAME);

      // Prune orphaned media entries removed from the computer library
      const existingKeys = await cache.keys();
      await Promise.all(
        existingKeys.map((req) => {
          const pathname = new URL(req.url).pathname;
          return validPaths.has(pathname) ? Promise.resolve() : cache.delete(req);
        })
      );

      if (total > 0) {
        const batchSize = quality === 'originals' ? 4 : 6;
        for (let i = 0; i < uniqueUrls.length; i += batchSize) {
          const chunk = uniqueUrls.slice(i, i + batchSize);
          await Promise.all(
            chunk.map(async (url) => {
              try {
                const matched = await cache.match(url);
                if (!matched) {
                  const res = await fetch(url);
                  if (res.ok) await cache.put(url, res);
                  else failed += 1;
                }
              } catch {
                failed += 1;
              } finally {
                done += 1;
                onProgress?.(done, total);
              }
            })
          );
        }
      }
    } else {
      // Non-HTTPS LAN origin fallback (e.g. http://192.168.x.x on iPhone Safari): save Blobs in IndexedDB!
      await idbPruneMediaKeys(validPaths);
      if (total > 0) {
        const batchSize = quality === 'originals' ? 4 : 6;
        for (let i = 0; i < uniqueUrls.length; i += batchSize) {
          const chunk = uniqueUrls.slice(i, i + batchSize);
          await Promise.all(
            chunk.map(async (url) => {
              try {
                const hasBlob = await idbHasMediaBlob(url);
                if (!hasBlob) {
                  const res = await fetch(url);
                  if (res.ok) {
                    const blob = await res.blob();
                    await idbPutMediaBlob(url, blob);
                  } else {
                    failed += 1;
                  }
                }
              } catch {
                failed += 1;
              } finally {
                done += 1;
                onProgress?.(done, total);
              }
            })
          );
        }
      }
    }

    const stats = await getOfflineCacheStats();
    return {
      total,
      cached: done - failed,
      failed,
      syncVersion: manifest.syncVersion,
      stats,
    };
  },

  /** Backwards-compatible wrapper to cache all thumbnails offline */
  cacheAllThumbnailsOffline: async (
    onProgress?: (done: number, total: number) => void
  ) => api.cacheOfflineLibrary({ quality: 'thumbs', folderId: null }, onProgress),
};
