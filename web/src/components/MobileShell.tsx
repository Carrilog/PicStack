import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Images,
  Layers,
  Waypoints,
  Tag,
  RefreshCw,
  Search,
  Plus,
  DownloadCloud,
  HardDriveDownload,
  FolderDown,
  Trash2,
  Wifi,
  WifiOff,
  Folder,
  FolderOpen,
  X,
  Sparkles,
  Sun,
  Moon,
  Info,
  SlidersHorizontal,
  Star,
  RotateCcw,
  ArrowUpDown,
  Columns2,
  LayoutGrid,
  Clock,
  Shuffle,
  PanelLeft,
  PanelRight,
  Inbox,
  BookmarkX,
  ChevronRight,
  ChevronDown,
  Check,
} from 'lucide-react';
import { useLibraryStore } from '../store/useLibraryStore';
import { api, clearOfflineMediaCache } from '../api/client';
import { StackCard } from './StackCard';
import { FreeformCanvas } from './FreeformCanvas';
import { TagManagerView } from './TagManagerView';
import type { AssetItem, FolderItem, SmartView, SortBy, UiTheme } from '../types';

type MobileTab = 'library' | 'groups' | 'canvas' | 'tags' | 'sync';

const VIEW_LABELS: Record<string, string> = {
  all: '全部图库',
  groups: '叠图组图',
  uncategorized: '未分类',
  untagged: '未标签',
  recent: '最近使用',
  random: '随机灵感',
  tags: '标签管理',
  trash: '回收站',
};

const MOBILE_THEME_OPTIONS: { id: UiTheme; label: string; icon: React.ReactNode }[] = [
  { id: 'glass-dark', label: '玻璃深色', icon: <Sparkles className="h-3.5 w-3.5" /> },
  { id: 'glass-light', label: '玻璃浅色', icon: <Sun className="h-3.5 w-3.5" /> },
  { id: 'classic-dark', label: '经典深色', icon: <Moon className="h-3.5 w-3.5" /> },
];

const COLOR_SWATCHES = [
  '#DC2626',
  '#EA580C',
  '#EAB308',
  '#16A34A',
  '#0891B2',
  '#2563EB',
  '#7C3AED',
  '#DB2777',
  '#E5E7EB',
  '#6B7280',
  '#18181B',
];

const SORT_OPTIONS: { id: SortBy; label: string }[] = [
  { id: 'created_at', label: '添加时间' },
  { id: 'updated_at', label: '更新时间' },
  { id: 'image_count', label: '组图张数' },
  { id: 'rating', label: '评分' },
  { id: 'title', label: '名称' },
];

function formatBytesShort(bytes: number | null | undefined) {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

function formatSyncTime(ts: number | null | undefined) {
  if (!ts) return '尚未同步';
  const d = new Date(ts);
  return `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(
    2,
    '0'
  )} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export const MobileShell: React.FC = () => {
  const {
    libraryName,
    uiTheme,
    setUiTheme,
    activeView,
    assets,
    folders,
    tags,
    stats,
    activeFolderId,
    searchQuery,
    setSearchQuery,
    searchScope,
    setSearchScope,
    searchByColor,
    setSearchByColor,
    navigate,
    openLightbox,
    lightboxAssetId,
    setUploadModalFiles,
    refreshAll,
    refreshOfflineStats,
    offlineCacheStats,
    isOffline,
    notify,
    filterTagIds,
    toggleFilterTag,
    filterType,
    setFilterType,
    filterMinRating,
    setFilterMinRating,
    filterColor,
    setFilterColor,
    sortBy,
    sortDir,
    setSort,
    clearFilters,
  } = useLibraryStore();

  const isGlass = uiTheme !== 'classic-dark';

  const [tab, setTab] = useState<MobileTab>('library');
  const [mobileLayout, setMobileLayout] = useState<'masonry' | 'grid'>('masonry');
  const [leftDrawerOpen, setLeftDrawerOpen] = useState(false);
  const [rightDrawerOpen, setRightDrawerOpen] = useState(false);
  const [folderSearch, setFolderSearch] = useState('');
  const [tagSearch, setTagSearch] = useState('');
  const [expandedFolderIds, setExpandedFolderIds] = useState<Record<string, boolean>>({});
  const [cachingMode, setCachingMode] = useState<'thumbs' | 'originals' | 'folder' | null>(null);
  const [selectedCacheFolderId, setSelectedCacheFolderId] = useState<string>('');
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  const edgeTouchRef = useRef<{ x: number; y: number; side: 'left' | 'right' } | null>(null);
  const drawerTouchRef = useRef<{ x: number; y: number } | null>(null);

  const isStandalonePwa =
    typeof window !== 'undefined' &&
    (window.matchMedia('(display-mode: standalone)').matches ||
      Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone));

  const isSecureContext =
    typeof window !== 'undefined' ? Boolean(window.isSecureContext) : true;

  // Keep mobile tab synced when user selects a tag from TagManagerView or Lightbox
  useEffect(() => {
    if (tab === 'tags' && activeView !== 'tags') {
      setTab('library');
    }
  }, [activeView, tab]);

  useEffect(() => {
    if (tab === 'sync') {
      void refreshOfflineStats();
    }
  }, [tab, refreshOfflineStats]);

  useEffect(() => {
    if (!selectedCacheFolderId && folders.length > 0) {
      setSelectedCacheFolderId(activeFolderId || folders[0].id);
    }
  }, [folders, activeFolderId, selectedCacheFolderId]);

  useEffect(() => {
    if (!leftDrawerOpen && !rightDrawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLeftDrawerOpen(false);
        setRightDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [leftDrawerOpen, rightDrawerOpen]);

  // Nested folder tree & recursive counts (matches desktop Sidebar!)
  const { childrenMap, totalCountMap } = useMemo(() => {
    const cMap = new Map<string | null, FolderItem[]>();
    for (const f of folders) {
      const key = f.parentId || null;
      const list = cMap.get(key) || [];
      list.push(f);
      cMap.set(key, list);
    }
    const tMap = new Map<string, number>();
    const calcTotal = (id: string, visited = new Set<string>()): number => {
      if (tMap.has(id)) return tMap.get(id)!;
      if (visited.has(id)) return 0;
      visited.add(id);
      const node = folders.find((f) => f.id === id);
      let sum = node?.directCount || 0;
      for (const child of cMap.get(id) || []) {
        sum += calcTotal(child.id, visited);
      }
      tMap.set(id, sum);
      return sum;
    };
    for (const f of folders) calcTotal(f.id);
    return { childrenMap: cMap, totalCountMap: tMap };
  }, [folders]);

  const rootFolders = childrenMap.get(null) || [];

  const folderMatchesSearch = (folder: FolderItem, query: string): boolean => {
    if (!query) return true;
    if (folder.name.toLowerCase().includes(query)) return true;
    return (childrenMap.get(folder.id) || []).some((k) => folderMatchesSearch(k, query));
  };

  const filteredDrawerTags = useMemo(() => {
    const q = tagSearch.trim().toLowerCase();
    if (!q) return tags;
    return tags.filter((t) => t.name.toLowerCase().includes(q));
  }, [tags, tagSearch]);

  const activeFilterCount =
    filterTagIds.length +
    (filterType !== 'all' ? 1 : 0) +
    (filterMinRating > 0 ? 1 : 0) +
    (filterColor ? 1 : 0);

  const currentFolder = activeFolderId
    ? folders.find((f) => f.id === activeFolderId) || null
    : null;
  const headerTitle =
    tab === 'sync'
      ? '同步与离线'
      : tab === 'tags'
        ? '标签管理'
        : tab === 'canvas'
          ? currentFolder
            ? `${currentFolder.name} · 画布`
            : '自由画布'
          : currentFolder
            ? currentFolder.name
            : VIEW_LABELS[activeView] || '全部图库';

  // Balanced 2-column waterfall layout
  const masonryCols = useMemo(() => {
    const cols: [AssetItem[], AssetItem[]] = [[], []];
    const heights = [0, 0];
    for (const asset of assets) {
      const idx = heights[0] <= heights[1] ? 0 : 1;
      cols[idx].push(asset);
      const cover = asset.coverImage || asset.images[0];
      const ratio =
        cover && cover.width > 0 && cover.height > 0
          ? Math.max(0.54, Math.min(1.7, cover.width / cover.height))
          : 0.78;
      heights[idx] += 1 / ratio + 0.34;
    }
    return cols;
  }, [assets]);

  const cycleTheme = () => {
    const order: UiTheme[] = ['glass-dark', 'glass-light', 'classic-dark'];
    const next = order[(order.indexOf(uiTheme) + 1) % order.length];
    setUiTheme(next);
  };

  const switchTab = (next: MobileTab) => {
    setTab(next);
    setLeftDrawerOpen(false);
    setRightDrawerOpen(false);
    if (next === 'library') navigate('all', activeFolderId);
    else if (next === 'groups') navigate('groups', null);
    else if (next === 'canvas') navigate('all', activeFolderId);
    else if (next === 'tags') navigate('tags', null);
  };

  const selectFromLeftDrawer = (view: SmartView, folderId: string | null) => {
    navigate(view, folderId);
    setTab(view === 'groups' ? 'groups' : 'library');
    setLeftDrawerOpen(false);
  };

  // Screen edge swipe gestures: swipe right from left edge -> Folders; swipe left from right edge -> Tags & Filters
  const handleRootTouchStart = (e: React.TouchEvent) => {
    if (lightboxAssetId || tab === 'canvas' || leftDrawerOpen || rightDrawerOpen) return;
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    const w = window.innerWidth;
    if (t.clientX <= 28) {
      edgeTouchRef.current = { x: t.clientX, y: t.clientY, side: 'left' };
    } else if (t.clientX >= w - 28) {
      edgeTouchRef.current = { x: t.clientX, y: t.clientY, side: 'right' };
    } else {
      edgeTouchRef.current = null;
    }
  };

  const handleRootTouchEnd = (e: React.TouchEvent) => {
    const start = edgeTouchRef.current;
    edgeTouchRef.current = null;
    if (!start || e.changedTouches.length === 0) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) < 46 || Math.abs(dx) < Math.abs(dy) * 1.35) return;
    if (start.side === 'left' && dx > 0) {
      setRightDrawerOpen(false);
      setLeftDrawerOpen(true);
    } else if (start.side === 'right' && dx < 0) {
      setLeftDrawerOpen(false);
      setRightDrawerOpen(true);
    }
  };

  const handleOfflineSync = async (
    mode: 'thumbs' | 'originals' | 'folder',
    folderId?: string | null
  ) => {
    if (isOffline) {
      notify('当前处于离线模式，请连接家庭 Wi-Fi 或热点后同步', 'info');
      return;
    }
    setCachingMode(mode);
    setProgress(null);
    try {
      const quality = mode === 'thumbs' ? 'thumbs' : 'originals';
      const targetFolderId = mode === 'folder' ? folderId || null : null;
      const res = await api.cacheOfflineLibrary(
        { quality, folderId: targetFolderId },
        (done, total) => {
          setProgress({ done, total });
        }
      );
      await refreshAll();
      await refreshOfflineStats();
      if (mode === 'folder') {
        const folderName = folders.find((f) => f.id === targetFolderId)?.name || '所选文件夹';
        notify(`已离线缓存「${folderName}」高清原图（${res.cached} 项）`, 'success');
      } else if (mode === 'originals') {
        notify(`已离线缓存全库缩略图与高清原图（共 ${res.cached} 个文件）`, 'success');
      } else {
        notify(`同步完成，已离线缓存 ${res.cached} 张缩略图`, 'success');
      }
    } catch (err: any) {
      notify(err.message || '同步失败，请确认与电脑处于同一局域网', 'error');
    } finally {
      setCachingMode(null);
    }
  };

  const handleClearCache = async () => {
    if (!window.confirm('确定清理本机已缓存的离线图片吗？（不会影响电脑端原图）')) return;
    await clearOfflineMediaCache();
    await refreshOfflineStats();
    notify('已清理本机离线图片缓存', 'info');
  };

  const progressPct =
    progress && progress.total > 0
      ? Math.min(100, Math.round((progress.done / progress.total) * 100))
      : 0;

  const smartViews: {
    id: SmartView;
    label: string;
    icon: React.ReactNode;
    count?: number;
  }[] = [
    {
      id: 'all',
      label: '全部图库',
      icon: <Images className="h-[15px] w-[15px]" strokeWidth={1.75} />,
      count: stats.all,
    },
    {
      id: 'groups',
      label: '叠图组图',
      icon: <Layers className="h-[15px] w-[15px]" strokeWidth={1.75} />,
      count: stats.groups,
    },
    {
      id: 'recent',
      label: '最近使用',
      icon: <Clock className="h-[15px] w-[15px]" strokeWidth={1.75} />,
    },
    {
      id: 'random',
      label: '随机灵感',
      icon: <Shuffle className="h-[15px] w-[15px]" strokeWidth={1.75} />,
    },
    {
      id: 'uncategorized',
      label: '未分类',
      icon: <Inbox className="h-[15px] w-[15px]" strokeWidth={1.75} />,
      count: stats.uncategorized,
    },
    {
      id: 'untagged',
      label: '未标签',
      icon: <BookmarkX className="h-[15px] w-[15px]" strokeWidth={1.75} />,
      count: stats.untagged,
    },
  ];

  const renderFolderTreeItem = (folder: FolderItem, depth = 0) => {
    const q = folderSearch.trim().toLowerCase();
    if (q && !folderMatchesSearch(folder, q)) return null;
    const kids = childrenMap.get(folder.id) || [];
    const hasKids = kids.length > 0;
    const isExpanded = expandedFolderIds[folder.id] ?? true;
    const isActive = activeFolderId === folder.id;
    const count = totalCountMap.get(folder.id) || 0;

    return (
      <div key={folder.id}>
        <div
          onClick={() => selectFromLeftDrawer('all', folder.id)}
          style={{ paddingLeft: `${10 + depth * 16}px` }}
          className={`flex h-9 cursor-pointer items-center gap-2 rounded-xl pr-2.5 text-[13px] transition-all ${
            isActive
              ? 'lg-active-item font-medium'
              : 'text-[var(--text-secondary)] active:bg-[var(--hover-surface)]'
          }`}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setExpandedFolderIds((prev) => ({ ...prev, [folder.id]: !isExpanded }));
            }}
            className={`flex h-5 w-4 shrink-0 items-center justify-center text-[var(--text-faint)] ${
              hasKids ? 'opacity-100' : 'pointer-events-none opacity-0'
            }`}
          >
            {isExpanded ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" />
            )}
          </button>

          {isActive ? (
            <FolderOpen
              className="h-[15px] w-[15px] shrink-0"
              style={{ color: folder.color || 'var(--accent)' }}
              strokeWidth={1.8}
            />
          ) : (
            <Folder
              className="h-[15px] w-[15px] shrink-0"
              style={{ color: folder.color || 'var(--text-muted)' }}
              strokeWidth={1.75}
            />
          )}

          <span className="flex-1 truncate">{folder.name}</span>
          {count > 0 && (
            <span className="text-[11px] text-[var(--text-faint)] tabular-nums">{count}</span>
          )}
        </div>

        {hasKids && isExpanded && (
          <div className="space-y-0.5">
            {kids.map((child) => renderFolderTreeItem(child, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      onTouchStart={handleRootTouchStart}
      onTouchEnd={handleRootTouchEnd}
      className="relative flex h-full w-full flex-col bg-transparent text-[var(--text-primary)]"
    >
      {/* Top Floating Liquid Glass Header */}
      <header
        className={`pt-safe relative z-20 shrink-0 px-3 py-2.5 ${
          isGlass
            ? 'lg-panel mx-2.5 mt-2 rounded-[22px]'
            : 'border-b border-[var(--border-hairline)] bg-[#1C1D20]/95 backdrop-blur-xl'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          {/* Left: Folder Drawer Trigger + Active Title */}
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setRightDrawerOpen(false);
                setLeftDrawerOpen(true);
              }}
              aria-label="打开左侧文件夹栏"
              title="呼出左侧文件夹边栏（或从屏幕左边缘右滑）"
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-all ${
                leftDrawerOpen || activeFolderId
                  ? 'lg-active-item text-[var(--accent)]'
                  : 'lg-btn-subtle'
              }`}
            >
              <PanelLeft className="h-[16px] w-[16px]" strokeWidth={1.8} />
            </button>

            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="truncate text-[14px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
                  {headerTitle}
                </span>
                {isOffline && (
                  <button
                    type="button"
                    onClick={() => void refreshAll()}
                    className="shrink-0 rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[9.5px] font-medium text-amber-500 dark:text-amber-300"
                  >
                    离线
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Right: Layout Toggle + Theme + Right Tag/Filter Drawer Trigger */}
          <div className="flex shrink-0 items-center gap-1.5">
            {(tab === 'library' || tab === 'groups') && (
              <button
                type="button"
                onClick={() =>
                  setMobileLayout((m) => (m === 'masonry' ? 'grid' : 'masonry'))
                }
                title={mobileLayout === 'masonry' ? '切换等比网格' : '切换瀑布流'}
                className="lg-btn-subtle flex h-8 w-8 items-center justify-center rounded-full"
              >
                {mobileLayout === 'masonry' ? (
                  <LayoutGrid className="h-3.5 w-3.5" />
                ) : (
                  <Columns2 className="h-3.5 w-3.5" />
                )}
              </button>
            )}

            <button
              type="button"
              onClick={cycleTheme}
              title="切换液态玻璃主题"
              className="lg-btn-subtle flex h-8 w-8 items-center justify-center rounded-full"
            >
              {uiTheme === 'glass-light' ? (
                <Sun className="h-3.5 w-3.5" />
              ) : uiTheme === 'classic-dark' ? (
                <Moon className="h-3.5 w-3.5" />
              ) : (
                <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" />
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setLeftDrawerOpen(false);
                setRightDrawerOpen(true);
              }}
              aria-label="打开右侧标签与筛选栏"
              title="呼出右侧标签与筛选边栏（或从屏幕右边缘左滑）"
              className={`relative flex h-8 items-center gap-1 rounded-full px-2.5 text-[11.5px] font-medium transition-all ${
                rightDrawerOpen || activeFilterCount > 0
                  ? 'lg-active-item text-[var(--accent)]'
                  : 'lg-btn-subtle'
              }`}
            >
              <PanelRight className="h-[15px] w-[15px]" strokeWidth={1.8} />
              <span>标签</span>
              {activeFilterCount > 0 && (
                <span className="flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[var(--accent)] px-1 text-[9.5px] font-semibold text-white tabular-nums">
                  {activeFilterCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {(tab === 'library' || tab === 'groups') && (
          <div className="mt-2 space-y-2">
            {/* Clean Full-Width Search Pill */}
            <div
              className={`lg-well flex h-8 items-center gap-2 px-3 ${
                isGlass ? 'rounded-full' : 'rounded-lg'
              }`}
            >
              <Search className="h-3.5 w-3.5 shrink-0 text-[var(--text-faint)]" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  searchScope === 'title'
                    ? '仅搜索标题...'
                    : searchScope === 'tags'
                      ? '仅搜索标签...'
                      : searchScope === 'title_tags'
                        ? '搜索标题与标签...'
                        : '搜索标题、标签、描述、作者...'
                }
                className="w-full bg-transparent text-[12px] text-[var(--text-primary)] placeholder-[var(--text-faint)] outline-none"
              />
              {searchQuery && (
                <button type="button" onClick={() => setSearchQuery('')}>
                  <X className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                </button>
              )}
            </div>

            {/* Compact Search Scope & Color-Search Filter Row */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {(
                [
                  ['title', '仅标题'],
                  ['tags', '仅标签'],
                  ['title_tags', '标题+标签'],
                  ['all', '全部'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setSearchScope(val)}
                  className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10.5px] transition-all ${
                    searchScope === val
                      ? 'lg-active-item font-medium text-[var(--text-primary)]'
                      : 'bg-[var(--chip-bg)] text-[var(--text-muted)]'
                  }`}
                >
                  {label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setSearchByColor(!searchByColor)}
                className={`ml-auto shrink-0 rounded-full px-2.5 py-0.5 text-[10.5px] transition-all ${
                  searchByColor
                    ? 'bg-[var(--accent-soft)] font-medium text-[var(--accent-text)] ring-1 ring-[var(--accent-ring)]'
                    : 'bg-[var(--chip-bg)] text-[var(--text-muted)]'
                }`}
              >
                按颜色{searchByColor ? ' · 开' : ' · 关'}
              </button>
            </div>

            {/* Active Filter Summary Pills (when any folder/tag/color/rating/type is active) */}
            {(activeFilterCount > 0 || activeFolderId) && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                {activeFolderId && currentFolder && (
                  <button
                    type="button"
                    onClick={() => navigate('all', null)}
                    className="flex shrink-0 items-center gap-1 rounded-full bg-[var(--chip-bg)] px-2.5 py-0.5 text-[10.5px] text-[var(--text-primary)]"
                  >
                    <Folder
                      className="h-3 w-3"
                      style={{ color: currentFolder.color || 'var(--accent)' }}
                    />
                    <span>{currentFolder.name}</span>
                    <X className="h-3 w-3 text-[var(--text-muted)]" />
                  </button>
                )}
                {filterType !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setFilterType('all')}
                    className="flex shrink-0 items-center gap-1 rounded-full bg-[var(--chip-bg)] px-2.5 py-0.5 text-[10.5px] text-[var(--text-primary)]"
                  >
                    <span>{filterType === 'group' ? '仅组图' : '仅散图'}</span>
                    <X className="h-3 w-3 text-[var(--text-muted)]" />
                  </button>
                )}
                {filterColor && (
                  <button
                    type="button"
                    onClick={() => setFilterColor('')}
                    className="flex shrink-0 items-center gap-1 rounded-full bg-[var(--chip-bg)] px-2 py-0.5 text-[10.5px] text-[var(--text-primary)]"
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full ring-1 ring-white/30"
                      style={{ backgroundColor: filterColor }}
                    />
                    <span>同色</span>
                    <X className="h-3 w-3 text-[var(--text-muted)]" />
                  </button>
                )}
                {filterMinRating > 0 && (
                  <button
                    type="button"
                    onClick={() => setFilterMinRating(0)}
                    className="flex shrink-0 items-center gap-1 rounded-full bg-amber-500/18 px-2 py-0.5 text-[10.5px] text-amber-600 dark:text-amber-300"
                  >
                    <span>≥ {filterMinRating} 星</span>
                    <X className="h-3 w-3" />
                  </button>
                )}
                {filterTagIds.map((tid) => {
                  const tag = tags.find((t) => t.id === tid);
                  if (!tag) return null;
                  return (
                    <button
                      key={tid}
                      type="button"
                      onClick={() => toggleFilterTag(tid)}
                      className="flex shrink-0 items-center gap-1 rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[10.5px] text-[var(--accent-text)] ring-1 ring-[var(--accent-ring)]"
                    >
                      <span>{tag.name}</span>
                      <X className="h-3 w-3" />
                    </button>
                  );
                })}
                {activeFilterCount > 1 && (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="shrink-0 rounded-full px-2 py-0.5 text-[10.5px] text-[var(--text-muted)]"
                  >
                    清除全部
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </header>

      <main className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {tab === 'canvas' ? (
          <FreeformCanvas />
        ) : tab === 'tags' ? (
          <TagManagerView />
        ) : tab === 'sync' ? (
          <div className="flex-1 space-y-3 overflow-y-auto p-4 pb-28">
            {/* Home Screen PWA Tip Banner */}
            {!isStandalonePwa && (
              <div
                className={`lg-panel relative flex items-start gap-2.5 p-3.5 text-[11.5px] leading-relaxed text-[var(--text-secondary)] ${
                  isGlass ? 'rounded-[20px]' : 'rounded-xl'
                }`}
              >
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" />
                <div>
                  <span className="font-semibold text-[var(--text-primary)]">
                    添加到主屏幕：
                  </span>
                  点 Safari 底部「分享 → 添加到主屏幕」，再从桌面图标打开并点下方同步，可获得全屏 App 体验（左右边缘滑出文件夹和标签栏）。
                </div>
              </div>
            )}

            {/* Non-HTTPS Secure Context Honest Note */}
            {!isSecureContext && (
              <div
                className={`lg-well flex items-start gap-2 rounded-[18px] p-3 text-[11px] leading-relaxed text-[var(--text-muted)]`}
              >
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
                <div>
                  当前通过局域网 HTTP 访问，已启用 IndexedDB 本地图片缓存（保持应用在后台不杀进程即可离线浏览）；如需彻底关闭网页后仍能离线冷启动，建议配 HTTPS（如 Tailscale）或使用原生 iOS 客户端。
                </div>
              </div>
            )}

            {/* Offline Sync & Cache Center Card */}
            <div
              className={`lg-panel relative p-4 ${
                isGlass ? 'rounded-[22px]' : 'rounded-xl'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  {isOffline ? (
                    <WifiOff className="h-4 w-4 text-amber-500" />
                  ) : (
                    <Wifi className="h-4 w-4 text-emerald-500" />
                  )}
                  <div>
                    <div className="text-[13px] font-semibold text-[var(--text-primary)]">
                      {isOffline ? '离线浏览模式' : '已连接电脑端 PicStack'}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {stats.all} 项 · {stats.groups} 组叠图 · {stats.totalImages} 张照片
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  {!isOffline && (
                    <label
                      title="从手机相册传图到电脑"
                      className="lg-btn-subtle flex h-7 cursor-pointer items-center gap-1 rounded-full px-2.5 text-[11px]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>传图</span>
                      <input
                        type="file"
                        multiple
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const files = Array.from(e.target.files || []);
                          if (files.length > 0) setUploadModalFiles(files);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  )}
                  <button
                    type="button"
                    onClick={() => void refreshAll()}
                    className="lg-btn-subtle rounded-full px-2.5 py-1 text-[11px]"
                  >
                    {isOffline ? '重连' : '刷新'}
                  </button>
                </div>
              </div>

              {/* Local Offline Cache Stats Grid */}
              <div className="mt-3.5 grid grid-cols-3 gap-2">
                <div className="lg-well rounded-2xl px-2.5 py-2 text-center">
                  <div className="text-[13px] font-semibold text-[var(--text-primary)] tabular-nums">
                    {offlineCacheStats?.cachedThumbs ?? 0}
                    <span className="text-[10.5px] font-normal text-[var(--text-muted)]">
                      /{stats.totalImages}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[10px] text-[var(--text-muted)]">离线缩略图</div>
                </div>
                <div className="lg-well rounded-2xl px-2.5 py-2 text-center">
                  <div className="text-[13px] font-semibold text-[var(--text-primary)] tabular-nums">
                    {offlineCacheStats?.cachedOriginals ?? 0}
                    <span className="text-[10.5px] font-normal text-[var(--text-muted)]">
                      /{stats.totalImages}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[10px] text-[var(--text-muted)]">离线原图</div>
                </div>
                <div className="lg-well rounded-2xl px-2.5 py-2 text-center">
                  <div className="truncate text-[11.5px] font-semibold text-[var(--text-primary)] tabular-nums">
                    {formatSyncTime(offlineCacheStats?.lastSyncedAt)}
                  </div>
                  <div className="mt-0.5 text-[10px] text-[var(--text-muted)]">
                    {formatBytesShort(offlineCacheStats?.estimatedBytes) || '上次同步'}
                  </div>
                </div>
              </div>

              {/* Active Progress Bar */}
              {cachingMode && progress && (
                <div className="mt-3.5 space-y-1">
                  <div className="flex justify-between text-[11px] text-[var(--text-muted)] tabular-nums">
                    <span>
                      正在同步
                      {cachingMode === 'thumbs'
                        ? '图库索引与缩略图'
                        : cachingMode === 'originals'
                          ? '全库高清原图'
                          : '文件夹原图'}
                      ...
                    </span>
                    <span>
                      {progress.done}/{progress.total} ({progressPct}%)
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--chip-bg)]">
                    <div
                      className="h-full rounded-full bg-[var(--accent)] transition-all duration-200"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Primary Sync Actions */}
              <div className="mt-4 space-y-2">
                <button
                  type="button"
                  disabled={Boolean(cachingMode) || isOffline}
                  onClick={() => void handleOfflineSync('thumbs')}
                  className="lg-btn-accent flex w-full items-center justify-center gap-1.5 rounded-full py-2.5 text-[12.5px] font-medium disabled:opacity-45"
                >
                  {cachingMode === 'thumbs' ? (
                    <RefreshCw className="h-4 w-4 animate-spin" />
                  ) : (
                    <DownloadCloud className="h-4 w-4" />
                  )}
                  <span>同步全库到手机（轻量快速）</span>
                </button>

                <button
                  type="button"
                  disabled={Boolean(cachingMode) || isOffline}
                  onClick={() => void handleOfflineSync('originals')}
                  className="lg-btn-subtle flex w-full items-center justify-center gap-1.5 rounded-full py-2.5 text-[12px] font-medium disabled:opacity-45"
                >
                  {cachingMode === 'originals' ? (
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <HardDriveDownload className="h-3.5 w-3.5 text-[var(--accent)]" />
                  )}
                  <span>同步全库含无损原图（放大更清）</span>
                </button>
              </div>

              {/* Per-Folder Original Caching */}
              {folders.length > 0 && (
                <div className="mt-3.5 border-t border-[var(--border-hairline)] pt-3.5">
                  <div className="mb-1.5 text-[11px] text-[var(--text-muted)]">
                    按文件夹同步高清原图（适合外拍/精选参考）
                  </div>
                  <div className="flex gap-1.5">
                    <select
                      value={selectedCacheFolderId}
                      onChange={(e) => setSelectedCacheFolderId(e.target.value)}
                      className="lg-well h-8 flex-1 rounded-full px-3 text-[11.5px] text-[var(--text-primary)] outline-none"
                    >
                      {folders.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={Boolean(cachingMode) || isOffline || !selectedCacheFolderId}
                      onClick={() => void handleOfflineSync('folder', selectedCacheFolderId)}
                      className="lg-btn-subtle flex h-8 shrink-0 items-center gap-1 rounded-full px-3 text-[11.5px] font-medium disabled:opacity-45"
                    >
                      <FolderDown className="h-3.5 w-3.5 text-[var(--accent)]" />
                      <span>同步原图</span>
                    </button>
                  </div>
                </div>
              )}

              {((offlineCacheStats?.cachedThumbs || 0) > 0 ||
                (offlineCacheStats?.cachedOriginals || 0) > 0) && (
                <button
                  type="button"
                  disabled={Boolean(cachingMode)}
                  onClick={() => void handleClearCache()}
                  className="mt-3 flex w-full items-center justify-center gap-1 rounded-full py-1.5 text-[11px] text-[var(--text-muted)] transition-colors hover:bg-rose-500/10 hover:text-rose-500"
                >
                  <Trash2 className="h-3 w-3" />
                  <span>清理本机离线缓存</span>
                </button>
              )}
            </div>

            {/* Mobile Appearance Switcher Card */}
            <div
              className={`lg-panel relative p-4 ${
                isGlass ? 'rounded-[22px]' : 'rounded-xl'
              }`}
            >
              <div className="mb-2.5 text-[12.5px] font-semibold text-[var(--text-primary)]">
                界面外观风格
              </div>
              <div className="lg-well grid grid-cols-3 gap-1 rounded-full p-1">
                {MOBILE_THEME_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setUiTheme(opt.id)}
                    className={`flex items-center justify-center gap-1 rounded-full py-1.5 text-[11px] font-medium transition-all ${
                      uiTheme === opt.id
                        ? 'lg-active-item'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {opt.icon}
                    <span>{opt.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className={`flex-1 overflow-y-auto px-3 py-3 ${isGlass ? 'pb-24' : ''}`}>
            {assets.length === 0 ? (
              <div className="py-20 text-center text-[12px] text-[var(--text-muted)]">
                {activeFilterCount > 0 || searchQuery
                  ? '没有匹配当前筛选条件的素材'
                  : isOffline
                    ? '暂无匹配的本地离线图片'
                    : '暂无图片，可在电脑端采集后一键同步到手机'}
              </div>
            ) : mobileLayout === 'grid' ? (
              <div className="grid grid-cols-2 gap-3.5">
                {assets.map((asset) => (
                  <StackCard
                    key={asset.id}
                    asset={asset}
                    uniformAspect
                    selected={false}
                    draggableCard={false}
                    onSelect={() => openLightbox(asset.id, 0)}
                    onOpen={(idx) => openLightbox(asset.id, idx)}
                  />
                ))}
              </div>
            ) : (
              <div className="flex items-start gap-3">
                {masonryCols.map((col, colIdx) => (
                  <div key={colIdx} className="flex min-w-0 flex-1 flex-col gap-3.5">
                    {col.map((asset) => (
                      <StackCard
                        key={asset.id}
                        asset={asset}
                        selected={false}
                        draggableCard={false}
                        onSelect={() => openLightbox(asset.id, 0)}
                        onOpen={(idx) => openLightbox(asset.id, idx)}
                      />
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      {/* =====================================================================
          LEFT SLIDE-OUT LIQUID GLASS DRAWER: FOLDERS & SMART VIEWS
         ===================================================================== */}
      <div
        className={`fixed inset-0 z-40 ${
          leftDrawerOpen ? 'pointer-events-auto' : 'pointer-events-none'
        }`}
      >
        <div
          onClick={() => setLeftDrawerOpen(false)}
          className={`absolute inset-0 bg-black/45 backdrop-blur-[3px] transition-opacity duration-200 ${
            leftDrawerOpen ? 'opacity-100' : 'opacity-0'
          }`}
        />
        <aside
          onTouchStart={(e) => {
            if (e.touches.length === 1) {
              drawerTouchRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
            }
          }}
          onTouchEnd={(e) => {
            const st = drawerTouchRef.current;
            drawerTouchRef.current = null;
            if (!st || e.changedTouches.length === 0) return;
            const dx = e.changedTouches[0].clientX - st.x;
            const dy = e.changedTouches[0].clientY - st.y;
            if (dx < -48 && Math.abs(dx) > Math.abs(dy) * 1.2) {
              setLeftDrawerOpen(false);
            }
          }}
          className={`pt-safe pb-safe absolute top-2.5 bottom-2.5 left-2.5 flex w-[282px] max-w-[84vw] flex-col overflow-hidden transition-transform duration-260 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            isGlass ? 'lg-popover rounded-[24px]' : 'rounded-xl border border-white/10 bg-[#1C1D20]'
          } ${leftDrawerOpen ? 'translate-x-0' : '-translate-x-[115%]'}`}
        >
          {/* Drawer Header */}
          <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-4 py-3">
            <div className="flex min-w-0 items-center gap-2">
              <div className="lg-btn-accent flex h-6 w-6 shrink-0 items-center justify-center rounded-[7px] text-white">
                <Layers className="h-3.5 w-3.5" strokeWidth={2.2} />
              </div>
              <div className="min-w-0">
                <div className="truncate text-[13.5px] font-semibold text-[var(--text-primary)]">
                  {libraryName}
                </div>
                <div className="text-[10.5px] text-[var(--text-muted)]">
                  {isOffline ? '离线模式' : '局域网在线'} · {stats.totalImages} 张照片
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setLeftDrawerOpen(false)}
              className="rounded-full p-1.5 text-[var(--text-muted)] hover:bg-[var(--hover-surface)] hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Scrollable Smart Views + Nested Folders Tree */}
          <div className="flex-1 overflow-y-auto px-2.5 py-2.5">
            <div className="space-y-0.5">
              {smartViews.map((item) => {
                const isActive = !activeFolderId && activeView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectFromLeftDrawer(item.id, null)}
                    className={`flex h-9 w-full items-center gap-2.5 rounded-xl px-3 text-[13px] transition-all ${
                      isActive
                        ? 'lg-active-item font-medium'
                        : 'text-[var(--text-secondary)] active:bg-[var(--hover-surface)]'
                    }`}
                  >
                    <span className={isActive ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'}>
                      {item.icon}
                    </span>
                    <span className="flex-1 truncate text-left">{item.label}</span>
                    {item.count !== undefined && item.count > 0 && (
                      <span className="text-[11px] text-[var(--text-faint)] tabular-nums">
                        {item.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="mt-4 border-t border-[var(--border-hairline)] pt-3">
              <div className="mb-1.5 flex items-center justify-between px-3">
                <span className="text-[11px] font-medium text-[var(--text-muted)]">
                  文件夹 ({folders.length})
                </span>
              </div>
              {rootFolders.length === 0 ? (
                <div className="px-3 py-4 text-[11.5px] text-[var(--text-faint)]">
                  暂无文件夹
                </div>
              ) : (
                <div className="space-y-0.5">
                  {rootFolders.map((f) => renderFolderTreeItem(f, 0))}
                </div>
              )}
            </div>
          </div>

          {/* Folder Filter Box */}
          <div className="border-t border-[var(--border-hairline)] p-3">
            <div className="lg-well flex h-8 items-center gap-2 rounded-full px-3">
              <Search className="h-3.5 w-3.5 shrink-0 text-[var(--text-faint)]" />
              <input
                value={folderSearch}
                onChange={(e) => setFolderSearch(e.target.value)}
                placeholder="筛选文件夹..."
                className="w-full bg-transparent text-[12px] text-[var(--text-primary)] placeholder-[var(--text-faint)] outline-none"
              />
              {folderSearch && (
                <button type="button" onClick={() => setFolderSearch('')}>
                  <X className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                </button>
              )}
            </div>
          </div>
        </aside>
      </div>

      {/* =====================================================================
          RIGHT SLIDE-OUT LIQUID GLASS DRAWER: TAGS & MULTI-DIMENSIONAL FILTERS
         ===================================================================== */}
      <div
        className={`fixed inset-0 z-40 ${
          rightDrawerOpen ? 'pointer-events-auto' : 'pointer-events-none'
        }`}
      >
        <div
          onClick={() => setRightDrawerOpen(false)}
          className={`absolute inset-0 bg-black/45 backdrop-blur-[3px] transition-opacity duration-200 ${
            rightDrawerOpen ? 'opacity-100' : 'opacity-0'
          }`}
        />
        <aside
          onTouchStart={(e) => {
            if (e.touches.length === 1) {
              drawerTouchRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
            }
          }}
          onTouchEnd={(e) => {
            const st = drawerTouchRef.current;
            drawerTouchRef.current = null;
            if (!st || e.changedTouches.length === 0) return;
            const dx = e.changedTouches[0].clientX - st.x;
            const dy = e.changedTouches[0].clientY - st.y;
            if (dx > 48 && Math.abs(dx) > Math.abs(dy) * 1.2) {
              setRightDrawerOpen(false);
            }
          }}
          className={`pt-safe pb-safe absolute top-2.5 right-2.5 bottom-2.5 flex w-[296px] max-w-[86vw] flex-col overflow-hidden transition-transform duration-260 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            isGlass ? 'lg-popover rounded-[24px]' : 'rounded-xl border border-white/10 bg-[#1C1D20]'
          } ${rightDrawerOpen ? 'translate-x-0' : 'translate-x-[115%]'}`}
        >
          {/* Drawer Header */}
          <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-4 py-3">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.85} />
              <span className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                标签与筛选
              </span>
            </div>
            <div className="flex items-center gap-1">
              {activeFilterCount > 0 && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="flex items-center gap-1 rounded-full px-2 py-1 text-[11px] text-[var(--text-muted)] hover:bg-[var(--hover-surface)] hover:text-[var(--text-primary)]"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>重置</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setRightDrawerOpen(false)}
                className="rounded-full p-1.5 text-[var(--text-muted)] hover:bg-[var(--hover-surface)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Scrollable Filter Sections & Tag Cloud */}
          <div className="flex-1 space-y-4 overflow-y-auto px-4 py-3.5 text-[12px]">
            {/* Tags Section (Top Priority!) */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[11.5px] font-medium text-[var(--text-secondary)]">
                  <Tag className="h-3.5 w-3.5 text-[var(--accent)]" />
                  <span>全部标签 ({tags.length})</span>
                </span>
                {filterTagIds.length > 0 && (
                  <span className="text-[10.5px] font-medium text-[var(--accent-text)]">
                    已选 {filterTagIds.length} 个
                  </span>
                )}
              </div>

              <div className="lg-well mb-2.5 flex h-8 items-center gap-1.5 rounded-full px-3">
                <Search className="h-3.5 w-3.5 shrink-0 text-[var(--text-faint)]" />
                <input
                  value={tagSearch}
                  onChange={(e) => setTagSearch(e.target.value)}
                  placeholder="快速查找标签..."
                  className="w-full bg-transparent text-[11.5px] text-[var(--text-primary)] placeholder-[var(--text-faint)] outline-none"
                />
                {tagSearch && (
                  <button type="button" onClick={() => setTagSearch('')}>
                    <X className="h-3 w-3 text-[var(--text-muted)]" />
                  </button>
                )}
              </div>

              {filteredDrawerTags.length === 0 ? (
                <div className="py-3 text-center text-[11.5px] text-[var(--text-faint)]">
                  暂无匹配标签
                </div>
              ) : (
                <div className="flex max-h-52 flex-wrap gap-1.5 overflow-y-auto pr-0.5">
                  {filteredDrawerTags.map((tag) => {
                    const active = filterTagIds.includes(tag.id);
                    return (
                      <button
                        key={tag.id}
                        type="button"
                        onClick={() => {
                          toggleFilterTag(tag.id);
                          if (tab === 'sync' || tab === 'tags') setTab('library');
                        }}
                        className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] transition-all ${
                          active
                            ? 'bg-[var(--accent-soft)] font-medium text-[var(--accent-text)] ring-1 ring-[var(--accent-ring)]'
                            : 'bg-[var(--chip-bg)] text-[var(--text-secondary)]'
                        }`}
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: tag.color || '#8B909B' }}
                        />
                        <span>{tag.name}</span>
                        {tag.count !== undefined && tag.count > 0 && (
                          <span className="text-[10px] opacity-60 tabular-nums">
                            {tag.count}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Color Palette Filter */}
            <div className="border-t border-[var(--border-hairline)] pt-3.5">
              <div className="mb-2 flex items-center justify-between text-[11.5px] font-medium text-[var(--text-secondary)]">
                <span>按主色调搜图</span>
                {filterColor && (
                  <button
                    type="button"
                    onClick={() => setFilterColor('')}
                    className="text-[10.5px] text-[var(--accent-text)]"
                  >
                    清除颜色
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {COLOR_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => {
                      setFilterColor(filterColor === hex ? '' : hex);
                      if (tab === 'sync' || tab === 'tags') setTab('library');
                    }}
                    className={`h-5 w-5 rounded-full transition-transform ${
                      filterColor === hex
                        ? 'scale-120 ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-transparent'
                        : 'ring-1 ring-black/20 dark:ring-white/25'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>

            {/* Asset Type Filter */}
            <div className="border-t border-[var(--border-hairline)] pt-3.5">
              <div className="mb-2 text-[11.5px] font-medium text-[var(--text-secondary)]">
                类型
              </div>
              <div className="lg-well grid grid-cols-3 gap-1 rounded-full p-1">
                {(
                  [
                    ['all', '全部'],
                    ['group', '仅组图'],
                    ['single', '仅散图'],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setFilterType(val)}
                    className={`rounded-full py-1 text-[11.5px] transition-all ${
                      filterType === val
                        ? 'lg-active-item font-medium'
                        : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Rating Filter */}
            <div className="border-t border-[var(--border-hairline)] pt-3.5">
              <div className="mb-2 flex items-center justify-between text-[11.5px] font-medium text-[var(--text-secondary)]">
                <span>最低评分</span>
                {filterMinRating > 0 && (
                  <span className="text-[10.5px] text-amber-500">≥ {filterMinRating} 星</span>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setFilterMinRating(filterMinRating === star ? 0 : star)}
                    className="lg-well flex h-8 w-8 items-center justify-center rounded-full"
                  >
                    <Star
                      className={`h-4 w-4 ${
                        star <= filterMinRating
                          ? 'fill-amber-400 text-amber-400'
                          : 'text-[var(--text-faint)]'
                      }`}
                    />
                  </button>
                ))}
              </div>
            </div>

            {/* Sort Options */}
            <div className="border-t border-[var(--border-hairline)] pt-3.5">
              <div className="mb-2 flex items-center gap-1.5 text-[11.5px] font-medium text-[var(--text-secondary)]">
                <ArrowUpDown className="h-3.5 w-3.5" />
                <span>排序方式</span>
              </div>
              <div className="flex gap-1.5">
                <select
                  value={sortBy}
                  onChange={(e) => setSort(e.target.value as SortBy, sortDir)}
                  className="lg-well h-8 flex-1 rounded-full px-3 text-[11.5px] text-[var(--text-primary)] outline-none"
                >
                  {SORT_OPTIONS.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setSort(sortBy, sortDir === 'desc' ? 'asc' : 'desc')}
                  className="lg-btn-subtle h-8 rounded-full px-3 text-[11.5px]"
                >
                  {sortDir === 'desc' ? '降序' : '升序'}
                </button>
              </div>
            </div>
          </div>

          {/* Drawer Footer CTA */}
          <div className="border-t border-[var(--border-hairline)] p-3">
            <button
              type="button"
              onClick={() => setRightDrawerOpen(false)}
              className="lg-btn-accent flex w-full items-center justify-center gap-1.5 rounded-full py-2 text-[12.5px] font-medium"
            >
              <Check className="h-3.5 w-3.5" />
              <span>查看匹配结果（{assets.length} 项）</span>
            </button>
          </div>
        </aside>
      </div>

      {/* iOS 26 Floating Liquid Glass Bottom Tab Bar Capsule OR Classic Docked Bar */}
      {isGlass ? (
        <div className="pb-safe pointer-events-none fixed inset-x-3 bottom-2 z-30 flex justify-center">
          <nav className="lg-popover pointer-events-auto relative w-full max-w-md rounded-full px-1.5 py-1.5">
            <div className="grid grid-cols-5 gap-1">
              {(
                [
                  ['library', '图库', Images],
                  ['groups', '组图', Layers],
                  ['canvas', '画布', Waypoints],
                  ['tags', '标签', Tag],
                  ['sync', '同步', RefreshCw],
                ] as const
              ).map(([id, label, Icon]) => {
                const active = tab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => switchTab(id)}
                    className={`flex flex-col items-center gap-0.5 rounded-full py-1.5 text-[10px] transition-all ${
                      active
                        ? 'lg-active-item font-semibold text-[var(--accent)]'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    <Icon className="h-[18px] w-[18px]" strokeWidth={active ? 2 : 1.7} />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </nav>
        </div>
      ) : (
        <nav className="pb-safe shrink-0 border-t border-[var(--border-hairline)] bg-[#1B1C20]/95 px-2 pt-1.5 backdrop-blur-xl">
          <div className="grid grid-cols-5">
            {(
              [
                ['library', '图库', Images],
                ['groups', '组图', Layers],
                ['canvas', '画布', Waypoints],
                ['tags', '标签', Tag],
                ['sync', '同步', RefreshCw],
              ] as const
            ).map(([id, label, Icon]) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => switchTab(id)}
                  className={`flex flex-col items-center gap-0.5 py-1 text-[10px] ${
                    active ? 'font-medium text-[#0A84FF]' : 'text-[#7D828D]'
                  }`}
                >
                  <Icon className="h-[19px] w-[19px]" strokeWidth={1.7} />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      )}
    </div>
  );
};
