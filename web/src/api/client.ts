import type {
  AssetItem,
  CanvasLayoutItem,
  FolderItem,
  LibraryStats,
  SyncInfo,
  TagItem,
} from '../types';

const OFFLINE_SNAPSHOT_KEY = 'picstack_offline_snapshot_v1';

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

export function saveOfflineSnapshot(snapshot: {
  folders: FolderItem[];
  tags: TagItem[];
  assets: AssetItem[];
  stats: LibraryStats;
  syncVersion: number;
  savedAt: number;
}) {
  try {
    localStorage.setItem(OFFLINE_SNAPSHOT_KEY, JSON.stringify(snapshot));
  } catch {
    // quota exceeded
  }
}

export function loadOfflineSnapshot(): {
  folders: FolderItem[];
  tags: TagItem[];
  assets: AssetItem[];
  stats: LibraryStats;
  syncVersion: number;
  savedAt: number;
} | null {
  try {
    const raw = localStorage.getItem(OFFLINE_SNAPSHOT_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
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

  /** Warm Cache API with all thumbnails for offline iPhone PWA browsing */
  cacheAllThumbnailsOffline: async (
    onProgress?: (done: number, total: number) => void
  ) => {
    const manifest = await api.getSyncManifest();
    saveOfflineSnapshot({
      folders: manifest.folders,
      tags: manifest.tags,
      assets: manifest.assets,
      stats: manifest.stats,
      syncVersion: manifest.syncVersion,
      savedAt: Date.now(),
    });

    const thumbUrls: string[] = [];
    for (const a of manifest.assets) {
      for (const img of a.images) {
        if (img.thumbUrl) thumbUrls.push(img.thumbUrl);
      }
    }

    const total = thumbUrls.length;
    let done = 0;
    onProgress?.(0, total);

    if ('caches' in window) {
      const cache = await caches.open('picstack-media-v1');
      const batchSize = 6;
      for (let i = 0; i < thumbUrls.length; i += batchSize) {
        const chunk = thumbUrls.slice(i, i + batchSize);
        await Promise.all(
          chunk.map(async (url) => {
            try {
              const matched = await cache.match(url);
              if (!matched) {
                const res = await fetch(url);
                if (res.ok) await cache.put(url, res);
              }
            } catch {
              // skip single failed thumb
            } finally {
              done += 1;
              onProgress?.(done, total);
            }
          })
        );
      }
    } else {
      done = total;
      onProgress?.(done, total);
    }

    return { total, cached: done, syncVersion: manifest.syncVersion };
  },
};
