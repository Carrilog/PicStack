import { create } from 'zustand';
import { api, loadOfflineSnapshot, saveOfflineSnapshot } from '../api/client';
import type {
  AssetItem,
  DisplayMode,
  FolderItem,
  LibraryStats,
  SmartView,
  SortBy,
  TagItem,
} from '../types';

interface NavState {
  view: SmartView;
  folderId: string | null;
}

interface ToastMessage {
  id: number;
  text: string;
  tone?: 'info' | 'success' | 'error';
}

export type TagModalTarget =
  | { type: 'assets'; assetIds: string[]; title?: string }
  | { type: 'group_images'; assetId: string; title?: string }
  | { type: 'single_image'; assetId: string; imageId: string; title?: string }
  | null;

interface LibraryState {
  libraryName: string;
  isOffline: boolean;
  isLoading: boolean;
  syncVersion: number;

  // Navigation
  activeView: SmartView;
  activeFolderId: string | null;
  history: NavState[];
  historyIndex: number;

  // Display & Filters
  displayMode: DisplayMode;
  cardScale: number; // 140..360 px
  showFilterBar: boolean;
  showSidebar: boolean;
  showInspector: boolean;
  searchQuery: string;
  filterTagIds: string[];
  filterType: 'all' | 'group' | 'single';
  filterMinRating: number;
  filterColor: string;
  filterExt: string;
  sortBy: SortBy;
  sortDir: 'asc' | 'desc';

  // Data
  assets: AssetItem[];
  folders: FolderItem[];
  tags: TagItem[];
  stats: LibraryStats;

  // Selection & Overlays
  selectedIds: string[];
  lightboxAssetId: string | null;
  lightboxImageIndex: number;
  showSyncModal: boolean;
  uploadModalFiles: File[] | null;
  tagModalTarget: TagModalTarget;
  toast: ToastMessage | null;

  // Actions
  bootstrap: () => Promise<void>;
  refreshAssets: () => Promise<void>;
  refreshMeta: () => Promise<void>;
  refreshAll: () => Promise<void>;

  navigate: (view: SmartView, folderId?: string | null) => void;
  goBack: () => void;
  goForward: () => void;

  setDisplayMode: (mode: DisplayMode) => void;
  setCardScale: (scale: number) => void;
  toggleFilterBar: () => void;
  toggleSidebar: () => void;
  toggleInspector: () => void;
  setSearchQuery: (q: string) => void;
  toggleFilterTag: (tagId: string) => void;
  clearFilters: () => void;
  setFilterType: (t: 'all' | 'group' | 'single') => void;
  setFilterMinRating: (r: number) => void;
  setFilterColor: (c: string) => void;
  setFilterExt: (ext: string) => void;
  setSort: (by: SortBy, dir?: 'asc' | 'desc') => void;

  selectOnly: (id: string) => void;
  setSelectedIds: (ids: string[]) => void;
  toggleSelect: (id: string) => void;
  selectRange: (targetId: string) => void;
  clearSelection: () => void;
  selectAll: () => void;

  openLightbox: (assetId: string, imageIndex?: number) => void;
  closeLightbox: () => void;
  setLightboxImageIndex: (index: number) => void;

  setShowSyncModal: (open: boolean) => void;
  setUploadModalFiles: (files: File[] | null) => void;
  setTagModalTarget: (target: TagModalTarget) => void;
  notify: (text: string, tone?: 'info' | 'success' | 'error') => void;

  // Mutations
  mergeSelectedIntoGroup: (targetId?: string) => Promise<void>;
  mergeTwoAssets: (sourceId: string, targetId: string) => Promise<void>;
  dissolveAssetGroup: (assetId: string) => Promise<void>;
  moveAssetsToFolder: (assetIds: string[], folderId: string | null) => Promise<void>;
}

const emptyStats: LibraryStats = {
  all: 0,
  groups: 0,
  uncategorized: 0,
  untagged: 0,
  trash: 0,
  totalImages: 0,
  totalBytes: 0,
  tags: 0,
};

let toastSeq = 1;

export const useLibraryStore = create<LibraryState>((set, get) => ({
  libraryName: 'PicStack 叠图库',
  isOffline: false,
  isLoading: true,
  syncVersion: 1,

  activeView: 'all',
  activeFolderId: null,
  history: [{ view: 'all', folderId: null }],
  historyIndex: 0,

  displayMode: 'masonry',
  cardScale: 170,
  showFilterBar: false,
  showSidebar: true,
  showInspector: true,
  searchQuery: '',
  filterTagIds: [],
  filterType: 'all',
  filterMinRating: 0,
  filterColor: '',
  filterExt: '',
  sortBy: 'created_at',
  sortDir: 'desc',

  assets: [],
  folders: [],
  tags: [],
  stats: emptyStats,

  selectedIds: [],
  lightboxAssetId: null,
  lightboxImageIndex: 0,
  showSyncModal: false,
  uploadModalFiles: null,
  tagModalTarget: null,
  toast: null,

  notify: (text, tone = 'info') => {
    const id = toastSeq++;
    set({ toast: { id, text, tone } });
    setTimeout(() => {
      if (get().toast?.id === id) {
        set({ toast: null });
      }
    }, 3200);
  },

  bootstrap: async () => {
    set({ isLoading: true });
    try {
      const [health, foldersRes, tagsRes] = await Promise.all([
        api.getHealth(),
        api.listFolders(),
        api.listTags(),
      ]);
      set({
        libraryName: health.libraryName,
        syncVersion: health.syncVersion,
        stats: health.stats,
        folders: foldersRes.folders,
        tags: tagsRes.tags,
        isOffline: false,
      });
      await get().refreshAssets();

      // Save fresh offline snapshot when viewing 'all' with no active filters
      const st = get();
      if (st.activeView === 'all' && !st.activeFolderId && !st.searchQuery) {
        saveOfflineSnapshot({
          folders: st.folders,
          tags: st.tags,
          assets: st.assets,
          stats: st.stats,
          syncVersion: st.syncVersion,
          savedAt: Date.now(),
        });
      }
    } catch {
      const snap = loadOfflineSnapshot();
      if (snap) {
        set({
          folders: snap.folders,
          tags: snap.tags,
          assets: snap.assets,
          stats: snap.stats,
          syncVersion: snap.syncVersion,
          isOffline: true,
          isLoading: false,
        });
        get().notify('当前处于离线模式，正在浏览手机本地缓存图库', 'info');
      } else {
        set({ isOffline: true, isLoading: false });
      }
    }
  },

  refreshMeta: async () => {
    try {
      const [foldersRes, tagsRes, health] = await Promise.all([
        api.listFolders(),
        api.listTags(),
        api.getHealth(),
      ]);
      set({
        folders: foldersRes.folders,
        tags: tagsRes.tags,
        stats: health.stats,
        syncVersion: health.syncVersion,
        isOffline: false,
      });
    } catch {
      // ignore offline
    }
  },

  refreshAssets: async () => {
    const s = get();
    if (s.activeView === 'tags') {
      set({ isLoading: false });
      return;
    }
    try {
      const res = await api.listAssets({
        view: s.activeFolderId ? 'all' : s.activeView,
        folderId: s.activeFolderId,
        tagIds: s.filterTagIds.join(','),
        search: s.searchQuery,
        type: s.filterType,
        minRating: s.filterMinRating || undefined,
        color: s.filterColor || undefined,
        ext: s.filterExt || undefined,
        sortBy: s.sortBy,
        sortDir: s.sortDir,
      });

      // Prune selection of removed assets
      const existingSet = new Set(res.assets.map((a) => a.id));
      const keptSelection = s.selectedIds.filter((id) => existingSet.has(id));

      set({
        assets: res.assets,
        stats: res.stats,
        syncVersion: res.syncVersion,
        selectedIds: keptSelection,
        isLoading: false,
        isOffline: false,
      });
    } catch {
      const snap = loadOfflineSnapshot();
      if (snap) {
        // Basic client-side offline filter
        let filtered = snap.assets;
        if (s.activeFolderId) {
          filtered = filtered.filter((a) => a.folderId === s.activeFolderId);
        } else if (s.activeView === 'groups') {
          filtered = filtered.filter((a) => a.isGroup);
        } else if (s.activeView === 'uncategorized') {
          filtered = filtered.filter((a) => !a.folderId);
        } else if (s.activeView === 'untagged') {
          filtered = filtered.filter((a) => a.tags.length === 0);
        }
        if (s.searchQuery.trim()) {
          const q = s.searchQuery.toLowerCase();
          filtered = filtered.filter(
            (a) =>
              a.title.toLowerCase().includes(q) ||
              a.description.toLowerCase().includes(q) ||
              a.tags.some((t) => t.name.toLowerCase().includes(q))
          );
        }
        if (s.filterTagIds.length > 0) {
          filtered = filtered.filter((a) =>
            s.filterTagIds.every((tid) => a.tags.some((t) => t.id === tid))
          );
        }
        set({ assets: filtered, isOffline: true, isLoading: false });
      } else {
        set({ isLoading: false, isOffline: true });
      }
    }
  },

  refreshAll: async () => {
    await Promise.all([get().refreshMeta(), get().refreshAssets()]);
  },

  navigate: (view, folderId = null) => {
    const { history, historyIndex } = get();
    const nextEntry: NavState = { view, folderId };
    const trimmed = history.slice(0, historyIndex + 1);
    trimmed.push(nextEntry);
    set({
      activeView: view,
      activeFolderId: folderId,
      history: trimmed,
      historyIndex: trimmed.length - 1,
      selectedIds: [],
    });
    void api.setDesktopContext({ activeFolderId: folderId }).catch(() => {});
    void get().refreshAssets();
  },

  goBack: () => {
    const { history, historyIndex } = get();
    if (historyIndex <= 0) return;
    const prev = history[historyIndex - 1];
    set({
      activeView: prev.view,
      activeFolderId: prev.folderId,
      historyIndex: historyIndex - 1,
      selectedIds: [],
    });
    void get().refreshAssets();
  },

  goForward: () => {
    const { history, historyIndex } = get();
    if (historyIndex >= history.length - 1) return;
    const next = history[historyIndex + 1];
    set({
      activeView: next.view,
      activeFolderId: next.folderId,
      historyIndex: historyIndex + 1,
      selectedIds: [],
    });
    void get().refreshAssets();
  },

  setDisplayMode: (mode) => set({ displayMode: mode }),
  setCardScale: (scale) => set({ cardScale: Math.max(135, Math.min(360, scale)) }),
  toggleFilterBar: () => set((s) => ({ showFilterBar: !s.showFilterBar })),
  toggleSidebar: () => set((s) => ({ showSidebar: !s.showSidebar })),
  toggleInspector: () => set((s) => ({ showInspector: !s.showInspector })),

  setSearchQuery: (q) => {
    set({ searchQuery: q });
    void get().refreshAssets();
  },

  toggleFilterTag: (tagId) => {
    set((s) => {
      const exists = s.filterTagIds.includes(tagId);
      return {
        filterTagIds: exists
          ? s.filterTagIds.filter((id) => id !== tagId)
          : [...s.filterTagIds, tagId],
        activeView: s.activeView === 'tags' ? 'all' : s.activeView,
      };
    });
    void get().refreshAssets();
  },

  clearFilters: () => {
    set({
      searchQuery: '',
      filterTagIds: [],
      filterType: 'all',
      filterMinRating: 0,
      filterColor: '',
      filterExt: '',
    });
    void get().refreshAssets();
  },

  setFilterType: (t) => {
    set({ filterType: t });
    void get().refreshAssets();
  },
  setFilterMinRating: (r) => {
    set({ filterMinRating: r });
    void get().refreshAssets();
  },
  setFilterColor: (c) => {
    set({ filterColor: c });
    void get().refreshAssets();
  },
  setFilterExt: (ext) => {
    set({ filterExt: ext });
    void get().refreshAssets();
  },
  setSort: (by, dir) => {
    set((s) => ({
      sortBy: by,
      sortDir: dir || (s.sortBy === by && s.sortDir === 'desc' ? 'asc' : 'desc'),
    }));
    void get().refreshAssets();
  },

  selectOnly: (id) => set({ selectedIds: [id] }),
  setSelectedIds: (ids) => set({ selectedIds: ids }),
  toggleSelect: (id) =>
    set((s) => ({
      selectedIds: s.selectedIds.includes(id)
        ? s.selectedIds.filter((x) => x !== id)
        : [...s.selectedIds, id],
    })),
  selectRange: (targetId) =>
    set((s) => {
      if (s.selectedIds.length === 0) return { selectedIds: [targetId] };
      const lastId = s.selectedIds[s.selectedIds.length - 1];
      const idxA = s.assets.findIndex((a) => a.id === lastId);
      const idxB = s.assets.findIndex((a) => a.id === targetId);
      if (idxA === -1 || idxB === -1) return { selectedIds: [targetId] };
      const [start, end] = idxA < idxB ? [idxA, idxB] : [idxB, idxA];
      const rangeIds = s.assets.slice(start, end + 1).map((a) => a.id);
      return { selectedIds: [...new Set([...s.selectedIds, ...rangeIds])] };
    }),
  clearSelection: () => set({ selectedIds: [] }),
  selectAll: () => set((s) => ({ selectedIds: s.assets.map((a) => a.id) })),

  openLightbox: (assetId, imageIndex = 0) => {
    set({ lightboxAssetId: assetId, lightboxImageIndex: imageIndex });
    void api.updateAsset(assetId, { markViewed: true }).catch(() => {});
  },
  closeLightbox: () => set({ lightboxAssetId: null, lightboxImageIndex: 0 }),
  setLightboxImageIndex: (index) => set({ lightboxImageIndex: index }),

  setShowSyncModal: (open) => set({ showSyncModal: open }),
  setUploadModalFiles: (files) => set({ uploadModalFiles: files }),
  setTagModalTarget: (target) => set({ tagModalTarget: target }),

  mergeSelectedIntoGroup: async (targetId) => {
    const { selectedIds, notify, refreshAll } = get();
    if (selectedIds.length < 2) return;
    try {
      const res = await api.mergeAssets(selectedIds, targetId || selectedIds[0]);
      set({ selectedIds: [res.asset.id] });
      await refreshAll();
      notify(`已合并为叠图组图（共 ${res.asset.imageCount} 张）`, 'success');
    } catch (err: any) {
      notify(err.message || '合并组图失败', 'error');
    }
  },

  mergeTwoAssets: async (sourceId, targetId) => {
    if (!sourceId || !targetId || sourceId === targetId) return;
    try {
      const res = await api.mergeAssets([targetId, sourceId], targetId);
      set({ selectedIds: [res.asset.id] });
      await get().refreshAll();
      get().notify(`已叠加合并为组图（共 ${res.asset.imageCount} 张）`, 'success');
    } catch (err: any) {
      get().notify(err.message || '叠加合并失败', 'error');
    }
  },

  dissolveAssetGroup: async (assetId) => {
    try {
      const res = await api.dissolveGroup(assetId);
      set({ selectedIds: res.assets.map((a) => a.id) });
      await get().refreshAll();
      get().notify(`已将组图解散为 ${res.assets.length} 张散图`, 'success');
    } catch (err: any) {
      get().notify(err.message || '解散组图失败', 'error');
    }
  },

  moveAssetsToFolder: async (assetIds, folderId) => {
    if (assetIds.length === 0) return;
    try {
      await api.batchAssets({ assetIds, action: 'move_folder', folderId });
      await get().refreshAll();
      const folder = get().folders.find((f) => f.id === folderId);
      get().notify(
        folder ? `已移至文件夹「${folder.name}」` : '已移出文件夹',
        'success'
      );
    } catch (err: any) {
      get().notify(err.message || '移动失败', 'error');
    }
  },
}));
