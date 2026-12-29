import { create } from 'zustand';
import {
  api,
  getOfflineCacheStats,
  loadOfflineSnapshot,
  saveOfflineSnapshot,
  type OfflineCacheStats,
  type OfflineSnapshot,
} from '../api/client';
import type {
  AssetItem,
  DisplayMode,
  FolderItem,
  LibraryStats,
  SearchScope,
  SmartView,
  SortBy,
  TagItem,
  UiTheme,
} from '../types';

function hexToRgb(hex: string): [number, number, number] | null {
  if (!hex || typeof hex !== 'string') return null;
  const clean = hex.replace('#', '').trim();
  if (clean.length !== 6) return null;
  const num = parseInt(clean, 16);
  if (Number.isNaN(num)) return null;
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function colorDistance(hexA: string, hexB: string): number {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  if (!a || !b) return Infinity;
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

function hexToHsl(hex: string): [number, number, number] | null {
  const rgb = hexToRgb(hex);
  if (!rgb) return null;
  const r = rgb[0] / 255;
  const g = rgb[1] / 255;
  const b = rgb[2] / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
    else if (max === g) h = ((b - r) / d + 2) * 60;
    else h = ((r - g) / d + 4) * 60;
  }
  return [h, s * 100, l * 100];
}

interface ColorPaletteRule {
  keywords: string[];
  topN: number;
  matchHsl: (hsl: [number, number, number]) => boolean;
}

const COLOR_KEYWORD_PALETTES: ColorPaletteRule[] = [
  { keywords: ['咖啡色', '咖啡', '咖色', '棕色', '棕', '褐色', '褐', '焦糖', '木质', 'brown', 'coffee'], topN: 2, matchHsl: ([h, s, l]) => h >= 15 && h <= 38 && s >= 24 && l >= 16 && l <= 50 },
  { keywords: ['红色', '红', '正红', '暗红', '酒红', 'red', 'crimson'], topN: 3, matchHsl: ([h, s, l]) => (h >= 345 || h <= 14) && s >= 26 && l >= 14 && l <= 62 },
  { keywords: ['橙色', '橙', '橘色', '橘', '橘红', 'orange'], topN: 2, matchHsl: ([h, s, l]) => h > 14 && h <= 40 && s >= 45 && l > 42 && l <= 70 },
  { keywords: ['黄色', '黄', '金黄', '鹅黄', '金色', '金', 'yellow', 'gold'], topN: 3, matchHsl: ([h, s, l]) => h > 40 && h <= 65 && s >= 26 && l >= 30 && l <= 82 },
  { keywords: ['绿色', '绿', '翠绿', '墨绿', '绿意', 'green'], topN: 2, matchHsl: ([h, s, l]) => h > 65 && h <= 160 && s >= 20 && l >= 15 && l <= 75 },
  { keywords: ['青色', '青', '青蓝', '青绿', 'cyan', 'teal'], topN: 2, matchHsl: ([h, s, l]) => h > 160 && h <= 198 && s >= 22 && l >= 18 && l <= 75 },
  { keywords: ['蓝色', '蓝', '深蓝', '天蓝', '藏蓝', 'blue'], topN: 2, matchHsl: ([h, s, l]) => h > 198 && h <= 255 && s >= 22 && l >= 15 && l <= 75 },
  { keywords: ['紫色', '紫', '紫红', 'purple', 'violet'], topN: 3, matchHsl: ([h, s, l]) => h > 255 && h <= 310 && s >= 22 && l >= 18 && l <= 75 },
  { keywords: ['粉色', '粉', '粉红', '浅粉', 'pink'], topN: 3, matchHsl: ([h, s, l]) => h > 310 && h < 352 && s >= 20 && l >= 45 && l <= 88 },
  { keywords: ['白色', '白', '米白', '奶油白', 'white', 'cream'], topN: 2, matchHsl: ([, s, l]) => l >= 82 && s <= 25 },
  { keywords: ['灰色', '灰', '冷灰', 'gray', 'grey'], topN: 2, matchHsl: ([, s, l]) => s <= 12 && l >= 28 && l <= 76 },
  { keywords: ['黑色', '黑', '暗调', 'black', 'dark'], topN: 2, matchHsl: ([, , l]) => l <= 16 },
];

function resolveColorKeywordPalette(query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return null;
  for (const entry of COLOR_KEYWORD_PALETTES) {
    if (entry.keywords.some((kw) => kw === q || (q.length >= 2 && kw.includes(q)))) {
      return entry;
    }
  }
  return null;
}

function matchesNonColorText(text: string | undefined, qLower: string): boolean {
  if (!text || !qLower) return false;
  let normalized = text.toLowerCase();
  if (!qLower.endsWith('色')) {
    normalized = normalized.replaceAll(`${qLower}色`, '');
  }
  return normalized.includes(qLower);
}

function getSubtreeFolderIds(folders: FolderItem[], rootId: string): Set<string> {
  const childrenMap = new Map<string, string[]>();
  for (const f of folders) {
    if (!f.parentId) continue;
    const list = childrenMap.get(f.parentId) || [];
    list.push(f.id);
    childrenMap.set(f.parentId, list);
  }
  const visited = new Set<string>();
  const stack = [rootId];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    if (visited.has(cur)) continue;
    visited.add(cur);
    for (const kid of childrenMap.get(cur) || []) {
      stack.push(kid);
    }
  }
  return visited;
}

function filterAssetsOffline(snap: OfflineSnapshot, s: LibraryState): AssetItem[] {
  let list = [...snap.assets];

  if (s.activeFolderId) {
    const folderIds = getSubtreeFolderIds(snap.folders, s.activeFolderId);
    list = list.filter((a) => a.folderId && folderIds.has(a.folderId));
  } else if (s.activeView === 'trash') {
    return [];
  } else if (s.activeView === 'groups') {
    list = list.filter((a) => a.isGroup);
  } else if (s.activeView === 'uncategorized') {
    list = list.filter((a) => !a.folderId);
  } else if (s.activeView === 'untagged') {
    list = list.filter(
      (a) =>
        a.tags.length === 0 &&
        a.images.every((img) => !img.tags || img.tags.length === 0)
    );
  }

  if (s.filterType === 'group') {
    list = list.filter((a) => a.isGroup);
  } else if (s.filterType === 'single') {
    list = list.filter((a) => !a.isGroup);
  }

  if (s.filterMinRating > 0) {
    list = list.filter((a) => (a.rating || 0) >= s.filterMinRating);
  }

  if (s.filterExt.trim()) {
    const extLower = s.filterExt.trim().toLowerCase();
    list = list.filter((a) =>
      a.images.some((img) => (img.ext || '').toLowerCase() === extLower)
    );
  }

  if (s.searchQuery.trim()) {
    const q = s.searchQuery.trim().toLowerCase();
    const allowColor = s.searchByColor;
    const palette = allowColor ? resolveColorKeywordPalette(q) : null;
    list = list.filter((a) => {
      const matchTag = (t: TagItem) => {
        if (!allowColor && t.groupName === '光影色调') return false;
        return allowColor
          ? t.name.toLowerCase().includes(q)
          : matchesNonColorText(t.name, q);
      };
      const matchText = (val?: string) =>
        allowColor
          ? (val || '').toLowerCase().includes(q)
          : matchesNonColorText(val, q);

      const titleHit = matchText(a.title);
      const tagsHit =
        a.tags.some(matchTag) ||
        a.images.some((img) => (img.tags || []).some(matchTag));

      let textHit = false;
      if (s.searchScope === 'title') {
        textHit = titleHit;
      } else if (s.searchScope === 'tags') {
        textHit = tagsHit;
      } else if (s.searchScope === 'title_tags') {
        textHit = titleHit || tagsHit;
      } else {
        textHit =
          titleHit ||
          tagsHit ||
          matchText(a.description) ||
          matchText(a.author) ||
          matchText(a.aiDescription) ||
          a.images.some(
            (img) =>
              matchText(img.originalName) ||
              matchText(img.caption) ||
              matchText(img.aiDescription)
          );
      }

      if (textHit) return true;
      if (!palette) return false;
      const primaryPool =
        a.dominantColors && a.dominantColors.length > 0
          ? a.dominantColors
          : a.images[0]?.colors || [];
      return primaryPool.slice(0, palette.topN).some((c) => {
        const hsl = hexToHsl(c);
        return hsl ? palette.matchHsl(hsl) : false;
      });
    });
  }

  if (s.filterTagIds.length > 0) {
    list = list.filter((a) => {
      const assetTagSet = new Set<string>(a.tags.map((t) => t.id));
      for (const img of a.images) {
        for (const t of img.tags || []) assetTagSet.add(t.id);
      }
      return s.filterTagIds.every((tid) => assetTagSet.has(tid));
    });
  }

  if (s.searchByColor && s.filterColor.trim()) {
    const target = s.filterColor.trim();
    return list
      .map((asset) => {
        const allColors = [
          ...(asset.dominantColors || []),
          ...asset.images.flatMap((img) => img.colors || []),
        ];
        let minDist = Infinity;
        for (const c of allColors) {
          const d = colorDistance(c, target);
          if (d < minDist) minDist = d;
        }
        return { asset, minDist };
      })
      .filter((x) => x.minDist <= 85)
      .sort((a, b) => a.minDist - b.minDist)
      .map((x) => x.asset);
  }

  if (s.activeView === 'random') {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }

  if (s.activeView === 'recent') {
    return list.sort(
      (a, b) =>
        (b.lastViewedAt || b.updatedAt || b.createdAt) -
        (a.lastViewedAt || a.updatedAt || a.createdAt)
    );
  }

  const dir = s.sortDir === 'asc' ? 1 : -1;
  list.sort((a, b) => {
    switch (s.sortBy) {
      case 'title':
        return (a.title || '').localeCompare(b.title || '', 'zh-CN') * dir;
      case 'rating':
        return ((a.rating || 0) - (b.rating || 0)) * dir;
      case 'image_count':
        return ((a.imageCount || 0) - (b.imageCount || 0)) * dir;
      case 'updated_at':
        return ((a.updatedAt || 0) - (b.updatedAt || 0)) * dir;
      case 'created_at':
      default:
        return ((a.createdAt || 0) - (b.createdAt || 0)) * dir;
    }
  });

  return list;
}

const UI_THEME_STORAGE_KEY = 'picstack:ui-theme';
const SEARCH_SCOPE_STORAGE_KEY = 'picstack:search-scope';
const SEARCH_BY_COLOR_STORAGE_KEY = 'picstack:search-by-color';

function loadInitialSearchScope(): SearchScope {
  if (typeof window === 'undefined') return 'title';
  try {
    const saved = window.localStorage.getItem(SEARCH_SCOPE_STORAGE_KEY);
    if (saved === 'title' || saved === 'tags' || saved === 'title_tags' || saved === 'all') {
      return saved;
    }
  } catch {
    // ignore
  }
  return 'title';
}

function loadInitialSearchByColor(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(SEARCH_BY_COLOR_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function loadInitialUiTheme(): UiTheme {
  if (typeof window === 'undefined') return 'glass-dark';
  try {
    const saved = window.localStorage.getItem(UI_THEME_STORAGE_KEY);
    if (saved === 'glass-dark' || saved === 'glass-light' || saved === 'classic-dark') {
      return saved;
    }
  } catch {
    // ignore storage access errors
  }
  return 'glass-dark';
}

export function applyDocumentTheme(theme: UiTheme) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.dataset.electron = window.picstackDesktop?.isElectron ? 'true' : 'false';
  root.classList.toggle('dark', theme !== 'glass-light');

  const metaTheme = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.content =
      theme === 'glass-light' ? '#edf1f8' : theme === 'glass-dark' ? '#0b0e14' : '#141517';
  }
}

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
  offlineCacheStats: OfflineCacheStats | null;

  // Navigation
  activeView: SmartView;
  activeFolderId: string | null;
  history: NavState[];
  historyIndex: number;

  // Display & Filters
  uiTheme: UiTheme;
  displayMode: DisplayMode;
  cardScale: number; // 140..360 px
  showFilterBar: boolean;
  showSidebar: boolean;
  showInspector: boolean;
  searchQuery: string;
  searchScope: SearchScope;
  searchByColor: boolean;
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
  refreshOfflineStats: () => Promise<void>;

  navigate: (view: SmartView, folderId?: string | null) => void;
  goBack: () => void;
  goForward: () => void;

  setUiTheme: (theme: UiTheme) => void;
  setDisplayMode: (mode: DisplayMode) => void;
  setCardScale: (scale: number) => void;
  toggleFilterBar: () => void;
  toggleSidebar: () => void;
  toggleInspector: () => void;
  setSearchQuery: (q: string) => void;
  setSearchScope: (scope: SearchScope) => void;
  setSearchByColor: (enabled: boolean) => void;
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

const initialUiTheme = loadInitialUiTheme();
applyDocumentTheme(initialUiTheme);

export const useLibraryStore = create<LibraryState>((set, get) => ({
  libraryName: 'PicStack 叠图库',
  isOffline: false,
  isLoading: true,
  syncVersion: 1,
  offlineCacheStats: null,

  activeView: 'all',
  activeFolderId: null,
  history: [{ view: 'all', folderId: null }],
  historyIndex: 0,

  uiTheme: initialUiTheme,
  displayMode: 'masonry',
  cardScale: 170,
  showFilterBar: false,
  showSidebar: true,
  showInspector:
    typeof window !== 'undefined' ? window.innerWidth >= 1180 : true,
  searchQuery: '',
  searchScope: loadInitialSearchScope(),
  searchByColor: loadInitialSearchByColor(),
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

  refreshOfflineStats: async () => {
    try {
      const stats = await getOfflineCacheStats();
      set({ offlineCacheStats: stats });
    } catch {
      // ignore
    }
  },

  bootstrap: async () => {
    set({ isLoading: true });
    void get().refreshOfflineStats();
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
          libraryName: st.libraryName,
          folders: st.folders,
          tags: st.tags,
          assets: st.assets,
          stats: st.stats,
          syncVersion: st.syncVersion,
          savedAt: Date.now(),
        });
        void get().refreshOfflineStats();
      }
    } catch {
      const snap = loadOfflineSnapshot();
      if (snap) {
        set({
          libraryName: snap.libraryName || get().libraryName,
          folders: snap.folders,
          tags: snap.tags,
          assets: snap.assets,
          stats: snap.stats,
          syncVersion: snap.syncVersion,
          isOffline: true,
          isLoading: false,
        });
        get().notify('当前处于离线模式，正在浏览本机已缓存图库', 'info');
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
        searchScope: s.searchScope,
        searchByColor: s.searchByColor ? '1' : '0',
        type: s.filterType,
        minRating: s.filterMinRating || undefined,
        color: s.searchByColor ? s.filterColor || undefined : undefined,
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
        const filtered = filterAssetsOffline(snap, s);
        const existingSet = new Set(filtered.map((a) => a.id));
        const keptSelection = s.selectedIds.filter((id) => existingSet.has(id));
        set({
          assets: filtered,
          selectedIds: keptSelection,
          isOffline: true,
          isLoading: false,
        });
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

  setUiTheme: (theme) => {
    try {
      window.localStorage.setItem(UI_THEME_STORAGE_KEY, theme);
    } catch {
      // ignore
    }
    applyDocumentTheme(theme);
    void window.picstackDesktop?.setTheme?.(theme).catch(() => {});
    set({ uiTheme: theme });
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

  setSearchScope: (scope) => {
    try {
      window.localStorage.setItem(SEARCH_SCOPE_STORAGE_KEY, scope);
    } catch {
      // ignore
    }
    set({ searchScope: scope });
    if (get().searchQuery.trim()) {
      void get().refreshAssets();
    }
  },

  setSearchByColor: (enabled) => {
    try {
      window.localStorage.setItem(SEARCH_BY_COLOR_STORAGE_KEY, enabled ? '1' : '0');
    } catch {
      // ignore
    }
    set((s) => ({
      searchByColor: enabled,
      filterColor: enabled ? s.filterColor : '',
    }));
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
    const clean = c.trim();
    if (clean) {
      try {
        window.localStorage.setItem(SEARCH_BY_COLOR_STORAGE_KEY, '1');
      } catch {
        // ignore
      }
      set({ filterColor: clean, searchByColor: true });
    } else {
      set({ filterColor: '' });
    }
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
