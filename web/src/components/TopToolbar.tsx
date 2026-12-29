import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  PanelLeft,
  PanelRight,
  LayoutGrid,
  Columns3,
  Waypoints,
  SlidersHorizontal,
  Search,
  QrCode,
  DownloadCloud,
  Plus,
  Layers,
  X,
  WifiOff,
  Sparkles,
  Sun,
  Moon,
  Check,
  Palette,
  ChevronDown,
} from 'lucide-react';
import { useLibraryStore } from '../store/useLibraryStore';
import type { DisplayMode, SearchScope, UiTheme } from '../types';

const VIEW_LABELS: Record<string, string> = {
  all: '全部',
  groups: '叠图组图',
  uncategorized: '未分类',
  untagged: '未标签',
  recent: '最近使用',
  random: '随机模式',
  tags: '标签管理',
  trash: '回收站',
};

const SEARCH_SCOPE_OPTIONS: {
  id: SearchScope;
  shortLabel: string;
  label: string;
  placeholder: string;
  desc: string;
}[] = [
  {
    id: 'title',
    shortLabel: '标题',
    label: '仅搜标题',
    placeholder: '仅搜标题...',
    desc: '只匹配素材标题，避免误命中描述或标签',
  },
  {
    id: 'tags',
    shortLabel: '标签',
    label: '仅搜标签',
    placeholder: '仅搜标签...',
    desc: '只匹配整组与组内单张照片的标签',
  },
  {
    id: 'title_tags',
    shortLabel: '标+签',
    label: '标题 + 标签',
    placeholder: '搜标题/标签...',
    desc: '同时匹配标题与标签，忽略长描述噪声',
  },
  {
    id: 'all',
    shortLabel: '全部',
    label: '全部内容',
    placeholder: '搜标题/标签/描述...',
    desc: '全文搜索标题、标签、描述、AI 特点与作者',
  },
];

const THEME_OPTIONS: {
  id: UiTheme;
  label: string;
  desc: string;
  swatchClass: string;
  icon: React.ReactNode;
}[] = [
  {
    id: 'glass-dark',
    label: '液态玻璃 · 深色',
    desc: '通透深邃镜面与折射高光',
    swatchClass:
      'bg-gradient-to-br from-[#2B3750] via-[#171C28] to-[#0B0E14] ring-1 ring-white/30',
    icon: <Sparkles className="h-3.5 w-3.5 text-[#6EC0FF]" strokeWidth={1.8} />,
  },
  {
    id: 'glass-light',
    label: '液态玻璃 · 浅色',
    desc: '清透珠光雾面与明快光影',
    swatchClass:
      'bg-gradient-to-br from-white via-[#EDF3FD] to-[#D8E5F8] ring-1 ring-slate-900/15',
    icon: <Sun className="h-3.5 w-3.5 text-amber-500" strokeWidth={1.85} />,
  },
  {
    id: 'classic-dark',
    label: '经典深色',
    desc: 'Eagle 紧凑贴边极简暗色',
    swatchClass: 'bg-[#1C1D20] ring-1 ring-white/15',
    icon: <Moon className="h-3.5 w-3.5 text-[#9CA3AF]" strokeWidth={1.8} />,
  },
];

export const TopToolbar: React.FC = () => {
  const {
    uiTheme,
    setUiTheme,
    activeView,
    activeFolderId,
    folders,
    history,
    historyIndex,
    goBack,
    goForward,
    displayMode,
    setDisplayMode,
    cardScale,
    setCardScale,
    showFilterBar,
    toggleFilterBar,
    showSidebar,
    toggleSidebar,
    showInspector,
    toggleInspector,
    searchQuery,
    setSearchQuery,
    searchScope,
    setSearchScope,
    searchByColor,
    setSearchByColor,
    selectedIds,
    mergeSelectedIntoGroup,
    setShowSyncModal,
    setUploadModalFiles,
    filterTagIds,
    filterType,
    filterMinRating,
    filterColor,
    isOffline,
    offlineCacheStats,
    refreshAll,
  } = useLibraryStore();

  const isGlass = uiTheme !== 'classic-dark';
  const isElectron =
    typeof window !== 'undefined' && Boolean(window.picstackDesktop?.isElectron);
  const isMacDesktop =
    typeof window !== 'undefined' && window.picstackDesktop?.platform === 'darwin';
  const hasOfflineCache = (offlineCacheStats?.cachedThumbs || 0) > 0;

  const [showThemeMenu, setShowThemeMenu] = useState(false);
  const themeMenuRef = useRef<HTMLDivElement>(null);
  const [showSearchMenu, setShowSearchMenu] = useState(false);
  const searchMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showThemeMenu && !showSearchMenu) return;
    const onPointerDown = (e: PointerEvent) => {
      if (showThemeMenu && e.target instanceof Node && !themeMenuRef.current?.contains(e.target)) {
        setShowThemeMenu(false);
      }
      if (showSearchMenu && e.target instanceof Node && !searchMenuRef.current?.contains(e.target)) {
        setShowSearchMenu(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowThemeMenu(false);
        setShowSearchMenu(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [showThemeMenu, showSearchMenu]);

  const currentScopeOption =
    SEARCH_SCOPE_OPTIONS.find((o) => o.id === searchScope) || SEARCH_SCOPE_OPTIONS[0];

  const renderSearchBox = () => (
    <div ref={searchMenuRef} className="relative mx-1">
      <div
        className={
          isGlass
            ? 'lg-well flex h-[28px] w-40 items-center gap-1 rounded-full pr-2 pl-2 transition-all duration-200 focus-within:w-52 lg:w-44 xl:w-48 xl:focus-within:w-60'
            : 'flex h-[27px] w-48 items-center gap-1 rounded-[6px] border border-white/[0.07] bg-[#141517] pr-2 pl-2 transition-all focus-within:w-60 focus-within:border-white/[0.18]'
        }
      >
        <Search
          className="h-3 w-3 shrink-0 text-[var(--text-faint)]"
          strokeWidth={1.85}
        />
        <input
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder={
            searchByColor
              ? `${currentScopeOption.placeholder.replace('...', '')} · 含颜色`
              : currentScopeOption.placeholder
          }
          className="min-w-0 flex-1 bg-transparent text-[12px] text-[var(--text-primary)] placeholder-[var(--text-faint)] outline-none"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            className="shrink-0 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            <X className="h-3 w-3" />
          </button>
        )}
        <button
          type="button"
          onClick={() => setShowSearchMenu((v) => !v)}
          title="搜索范围与颜色搜索过滤"
          className={`flex shrink-0 items-center gap-0.5 px-1.5 py-[1px] text-[10.5px] font-medium transition-colors ${
            isGlass ? 'rounded-full' : 'rounded-[4px]'
          } ${
            showSearchMenu || searchByColor
              ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
              : 'bg-[var(--chip-bg)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <span>{currentScopeOption.shortLabel}</span>
          {searchByColor && (
            <Palette className="h-2.5 w-2.5 text-[var(--accent)]" strokeWidth={2.2} />
          )}
          <ChevronDown className="h-2.5 w-2.5 opacity-70" />
        </button>
      </div>

      {showSearchMenu && (
        <div className="lg-popover lg-float-in absolute top-9 right-0 z-[60] w-[268px] rounded-2xl p-2">
          <div className="px-2 pt-0.5 pb-1.5 text-[10.5px] font-medium tracking-[0.02em] text-[var(--text-muted)]">
            搜索匹配范围
          </div>
          <div className="space-y-0.5">
            {SEARCH_SCOPE_OPTIONS.map((opt) => {
              const active = searchScope === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSearchScope(opt.id)}
                  className={`flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left transition-all ${
                    active
                      ? 'lg-active-item'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--hover-surface)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-[12px] font-medium text-[var(--text-primary)]">
                      {opt.label}
                    </div>
                    <div className="text-[10.5px] text-[var(--text-muted)]">{opt.desc}</div>
                  </div>
                  {active && (
                    <Check
                      className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]"
                      strokeWidth={2.4}
                    />
                  )}
                </button>
              );
            })}
          </div>

          <div className="mt-2 border-t border-[var(--border-hairline)] pt-2">
            <button
              type="button"
              onClick={() => setSearchByColor(!searchByColor)}
              className="flex w-full items-center justify-between gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-[var(--hover-surface)]"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-[12px] font-medium text-[var(--text-primary)]">
                  <Palette className="h-3.5 w-3.5 text-[var(--accent)]" />
                  <span>允许按颜色搜索</span>
                </div>
                <div className="mt-0.5 text-[10.5px] leading-snug text-[var(--text-muted)]">
                  {searchByColor
                    ? '已开启：可按颜色词（如咖啡色/绿色）或色板匹配画面主色'
                    : '已关闭：仅搜文字，不会匹配画面颜色或「咖啡色」等色词'}
                </div>
              </div>
              <span
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                  searchByColor ? 'bg-[var(--accent)]' : 'bg-[var(--chip-bg)]'
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${
                    searchByColor ? 'translate-x-[18px]' : 'translate-x-[3px]'
                  }`}
                />
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  );

  const currentFolder = activeFolderId
    ? folders.find((f) => f.id === activeFolderId)
    : null;
  const pageTitle = currentFolder ? currentFolder.name : VIEW_LABELS[activeView] || '全部';

  const activeFilterCount =
    filterTagIds.length +
    (filterType !== 'all' ? 1 : 0) +
    (filterMinRating > 0 ? 1 : 0) +
    (searchByColor && filterColor ? 1 : 0);

  const modes: { id: DisplayMode; label: string; icon: React.ReactNode }[] = [
    {
      id: 'masonry',
      label: '瀑布流视图',
      icon: <Columns3 className="h-[14px] w-[14px]" strokeWidth={1.7} />,
    },
    {
      id: 'grid',
      label: '网格视图',
      icon: <LayoutGrid className="h-[14px] w-[14px]" strokeWidth={1.7} />,
    },
    {
      id: 'canvas',
      label: '自由画布视图',
      icon: <Waypoints className="h-[14px] w-[14px]" strokeWidth={1.7} />,
    },
  ];

  const currentThemeIcon =
    uiTheme === 'glass-light' ? (
      <Sun className="h-[14px] w-[14px]" strokeWidth={1.75} />
    ) : uiTheme === 'classic-dark' ? (
      <Moon className="h-[14px] w-[14px]" strokeWidth={1.7} />
    ) : (
      <Sparkles className="h-[14px] w-[14px]" strokeWidth={1.7} />
    );

  const renderThemeButton = () => (
    <div ref={themeMenuRef} className="relative">
      <button
        type="button"
        onClick={() => setShowThemeMenu((v) => !v)}
        title="切换界面外观（液态玻璃深色 / 浅色 / 经典深色）"
        className={`flex h-7 w-7 items-center justify-center transition-all ${
          isGlass ? 'rounded-full' : 'rounded-[5px]'
        } ${
          showThemeMenu
            ? 'lg-active-item text-[var(--accent)]'
            : 'text-[var(--text-secondary)] hover:bg-[var(--hover-surface)] hover:text-[var(--text-primary)]'
        }`}
      >
        {currentThemeIcon}
      </button>

      {showThemeMenu && (
        <div className="lg-popover lg-float-in absolute top-10 right-0 z-[60] w-[256px] rounded-2xl p-1.5">
          <div className="px-2.5 pt-1 pb-1.5 text-[10.5px] font-medium tracking-[0.02em] text-[var(--text-muted)]">
            界面外观风格
          </div>
          <div className="space-y-0.5">
            {THEME_OPTIONS.map((opt) => {
              const active = uiTheme === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setUiTheme(opt.id);
                    setShowThemeMenu(false);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-all ${
                    active
                      ? 'lg-active-item'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--hover-surface)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${opt.swatchClass}`}
                  >
                    {opt.icon}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[12px] font-medium text-[var(--text-primary)]">
                      {opt.label}
                    </div>
                    <div className="truncate text-[10.5px] text-[var(--text-muted)]">
                      {opt.desc}
                    </div>
                  </div>
                  {active && (
                    <Check
                      className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]"
                      strokeWidth={2.4}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );

  // =========================================================================
  // LIQUID GLASS FLOATING CAPSULE TOOLBAR (macOS 26 Tahoe)
  // =========================================================================
  if (isGlass) {
    return (
      <header
        className={`app-drag pointer-events-auto relative z-20 flex h-[56px] shrink-0 items-center justify-between gap-2.5 px-3 pt-2.5 pb-1 select-none ${
          isMacDesktop && !showSidebar ? 'pl-[86px]' : ''
        }`}
      >
        {/* Left Navigation & Title Glass Capsule */}
        <div className="lg-pill app-no-drag relative flex h-[38px] min-w-0 shrink items-center gap-0.5 rounded-full px-1.5">
          <button
            type="button"
            onClick={toggleSidebar}
            title="切换左侧边栏"
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-all ${
              showSidebar
                ? 'text-[var(--text-secondary)] hover:bg-[var(--hover-surface)] hover:text-[var(--text-primary)]'
                : 'lg-active-item text-[var(--accent)]'
            }`}
          >
            <PanelLeft className="h-[15px] w-[15px]" strokeWidth={1.65} />
          </button>

          <div className="flex shrink-0 items-center">
            <button
              type="button"
              disabled={historyIndex <= 0}
              onClick={goBack}
              className="flex h-7 w-6 items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors hover:bg-[var(--hover-surface)] hover:text-[var(--text-primary)] disabled:opacity-25"
            >
              <ChevronLeft className="h-[15px] w-[15px]" strokeWidth={1.75} />
            </button>
            <button
              type="button"
              disabled={historyIndex >= history.length - 1}
              onClick={goForward}
              className="flex h-7 w-6 items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors hover:bg-[var(--hover-surface)] hover:text-[var(--text-primary)] disabled:opacity-25"
            >
              <ChevronRight className="h-[15px] w-[15px]" strokeWidth={1.75} />
            </button>
          </div>

          <div className="mx-1 h-4 w-px shrink-0 bg-[var(--border-hairline)]" />

          <h1 className="truncate px-1.5 pr-2.5 text-[13px] font-semibold tracking-[-0.012em] text-[var(--text-primary)]">
            {pageTitle}
          </h1>

          {isOffline && (
            <button
              type="button"
              onClick={() => void refreshAll()}
              title="点击尝试重新连接电脑端 PicStack"
              className="mr-1.5 inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-500/20 px-2 py-0.5 text-[10.5px] font-medium text-amber-500 transition-colors hover:bg-amber-500/30 dark:text-amber-300"
            >
              <WifiOff className="h-3 w-3" />
              离线浏览
            </button>
          )}
        </div>

        {/* Center Floating Zoom Slider Capsule OR Merge Action Pill */}
        <div
          className={`hidden flex-1 items-center justify-center px-1 ${
            !showSidebar || !showInspector ? 'lg:flex' : 'xl:flex'
          }`}
        >
          {selectedIds.length >= 2 ? (
            <button
              type="button"
              onClick={() => void mergeSelectedIntoGroup()}
              className="lg-btn-accent app-no-drag flex h-[34px] items-center gap-1.5 rounded-full px-4 text-[12px] font-medium"
            >
              <Layers className="h-3.5 w-3.5" strokeWidth={2} />
              <span>合并所选 {selectedIds.length} 项为叠图</span>
            </button>
          ) : (
            activeView !== 'tags' &&
            displayMode !== 'canvas' && (
              <div className="lg-pill app-no-drag relative flex h-[34px] items-center gap-2.5 rounded-full px-3.5 text-[var(--text-muted)]">
                <span className="text-[12px] leading-none">−</span>
                <input
                  type="range"
                  min={130}
                  max={320}
                  step={5}
                  value={cardScale}
                  onChange={(e) => setCardScale(Number(e.target.value))}
                  className="eagle-slider w-20 cursor-pointer xl:w-28"
                />
                <span className="text-[12px] leading-none">+</span>
              </div>
            )
          )}
        </div>

        {/* Right Floating Glass Capsules (View Switcher + Tools & Search) */}
        <div className="app-no-drag flex shrink-0 items-center gap-2">
          {activeView !== 'tags' && (
            <div className="lg-pill relative flex h-[38px] items-center gap-0.5 rounded-full p-1">
              {modes.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setDisplayMode(m.id)}
                  title={m.label}
                  className={`flex h-7 w-7 items-center justify-center rounded-full transition-all duration-150 ${
                    displayMode === m.id
                      ? 'lg-active-item'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--hover-surface)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {m.icon}
                </button>
              ))}
            </div>
          )}

          <div className="lg-pill relative flex h-[38px] items-center gap-0.5 rounded-full px-1.5">
            <label
              title="导入图片或组图"
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors hover:bg-[var(--hover-surface)] hover:text-[var(--text-primary)]"
            >
              <Plus className="h-[15px] w-[15px]" strokeWidth={1.75} />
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

            {activeView !== 'tags' && (
              <button
                type="button"
                onClick={toggleFilterBar}
                title="筛选器（组图 / 标签 / 色彩 / 评分）"
                className={`relative flex h-7 w-7 items-center justify-center rounded-full transition-all ${
                  showFilterBar || activeFilterCount > 0
                    ? 'lg-active-item text-[var(--accent)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--hover-surface)] hover:text-[var(--text-primary)]'
                }`}
              >
                <SlidersHorizontal className="h-[14px] w-[14px]" strokeWidth={1.7} />
                {activeFilterCount > 0 && (
                  <span className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-[var(--accent)] shadow-[0_0_6px_var(--accent)]" />
                )}
              </button>
            )}

            {!isElectron && (
              <button
                type="button"
                onClick={() => setShowSyncModal(true)}
                title="本机离线缓存与同步（iPad / 浏览器离线看图）"
                className="relative flex h-7 w-7 items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors hover:bg-[var(--hover-surface)] hover:text-[var(--text-primary)]"
              >
                <DownloadCloud className="h-[14px] w-[14px]" strokeWidth={1.7} />
                {(hasOfflineCache || isOffline) && (
                  <span
                    className={`absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full ${
                      isOffline ? 'bg-amber-400' : 'bg-emerald-400'
                    }`}
                  />
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowSyncModal(true)}
              title="手机 / iPad 扫码同步 & 离线缓存"
              className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors hover:bg-[var(--hover-surface)] hover:text-[var(--text-primary)]"
            >
              <QrCode className="h-[14px] w-[14px]" strokeWidth={1.7} />
            </button>

            {renderThemeButton()}

            {/* Recessed Liquid Glass Search Pill + Scope/Color Filter */}
            {renderSearchBox()}

            <button
              type="button"
              onClick={toggleInspector}
              title="切换右侧属性检查器"
              className={`flex h-7 w-7 items-center justify-center rounded-full transition-all ${
                showInspector
                  ? 'text-[var(--text-secondary)] hover:bg-[var(--hover-surface)] hover:text-[var(--text-primary)]'
                  : 'lg-active-item text-[var(--accent)]'
              }`}
            >
              <PanelRight className="h-[15px] w-[15px]" strokeWidth={1.65} />
            </button>
          </div>
        </div>
      </header>
    );
  }

  // =========================================================================
  // CLASSIC EAGLE DOCKED TOOLBAR
  // =========================================================================
  return (
    <header
      className={`app-drag relative z-20 flex h-[42px] shrink-0 items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[#1E1F23] px-3 select-none ${
        isMacDesktop && !showSidebar ? 'pl-[80px]' : ''
      }`}
    >
      {/* Left: Minimal macOS Navigation */}
      <div className="app-no-drag flex min-w-0 shrink items-center gap-1">
        <button
          type="button"
          onClick={toggleSidebar}
          title="切换左侧边栏"
          className={`flex h-7 w-7 items-center justify-center rounded-[5px] transition-colors ${
            showSidebar
              ? 'text-[#8C919D] hover:bg-white/[0.06] hover:text-[#ECEEF2]'
              : 'bg-white/[0.09] text-white'
          }`}
        >
          <PanelLeft className="h-[15px] w-[15px]" strokeWidth={1.6} />
        </button>

        <div className="flex items-center">
          <button
            type="button"
            disabled={historyIndex <= 0}
            onClick={goBack}
            className="flex h-7 w-6 items-center justify-center rounded-[5px] text-[#8C919D] hover:bg-white/[0.06] hover:text-white disabled:opacity-25"
          >
            <ChevronLeft className="h-[15px] w-[15px]" strokeWidth={1.7} />
          </button>
          <button
            type="button"
            disabled={historyIndex >= history.length - 1}
            onClick={goForward}
            className="flex h-7 w-6 items-center justify-center rounded-[5px] text-[#8C919D] hover:bg-white/[0.06] hover:text-white disabled:opacity-25"
          >
            <ChevronRight className="h-[15px] w-[15px]" strokeWidth={1.7} />
          </button>
        </div>

        <h1 className="ml-1 truncate text-[13px] font-medium text-[#E8EAEE]">
          {pageTitle}
        </h1>

        {isOffline && (
          <span className="ml-2 inline-flex items-center gap-1 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10.5px] text-amber-300">
            <WifiOff className="h-3 w-3" />
            离线
          </span>
        )}
      </div>

      {/* Center: Eagle Minimal Zoom Slider OR Merge-to-Stack Action */}
      <div className="hidden flex-1 items-center justify-center px-2 md:flex">
        {selectedIds.length >= 2 ? (
          <button
            type="button"
            onClick={() => void mergeSelectedIntoGroup()}
            className="app-no-drag flex h-[26px] items-center gap-1.5 rounded-full bg-[#0A84FF] px-3 text-[11.5px] font-medium text-white shadow-sm transition-colors hover:bg-[#0071E3]"
          >
            <Layers className="h-3.5 w-3.5" strokeWidth={1.9} />
            <span>合并所选 {selectedIds.length} 项为叠图</span>
          </button>
        ) : (
          activeView !== 'tags' &&
          displayMode !== 'canvas' && (
            <div className="app-no-drag flex items-center gap-2 text-[#6F7480]">
              <span className="text-[12px] leading-none">−</span>
              <input
                type="range"
                min={130}
                max={320}
                step={5}
                value={cardScale}
                onChange={(e) => setCardScale(Number(e.target.value))}
                className="eagle-slider w-20 cursor-pointer xl:w-28"
              />
              <span className="text-[12px] leading-none">+</span>
            </div>
          )
        )}
      </div>

      {/* Right: Featherlight Monochrome macOS Icon Strip + Clean Search */}
      <div className="app-no-drag flex shrink-0 items-center gap-0.5">
        {activeView !== 'tags' && (
          <div className="mr-1 flex items-center gap-0.5">
            {modes.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setDisplayMode(m.id)}
                title={m.label}
                className={`flex h-7 w-7 items-center justify-center rounded-[5px] transition-colors ${
                  displayMode === m.id
                    ? 'bg-white/[0.1] text-white'
                    : 'text-[#8C919D] hover:bg-white/[0.06] hover:text-[#ECEEF2]'
                }`}
              >
                {m.icon}
              </button>
            ))}
          </div>
        )}

        <label
          title="导入图片或组图"
          className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[5px] text-[#8C919D] transition-colors hover:bg-white/[0.06] hover:text-white"
        >
          <Plus className="h-[15px] w-[15px]" strokeWidth={1.7} />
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

        {activeView !== 'tags' && (
          <button
            type="button"
            onClick={toggleFilterBar}
            title="筛选器（组图 / 标签 / 色彩 / 评分）"
            className={`relative flex h-7 w-7 items-center justify-center rounded-[5px] transition-colors ${
              showFilterBar || activeFilterCount > 0
                ? 'bg-white/[0.1] text-[#0A84FF]'
                : 'text-[#8C919D] hover:bg-white/[0.06] hover:text-white'
            }`}
          >
            <SlidersHorizontal className="h-[14px] w-[14px]" strokeWidth={1.65} />
            {activeFilterCount > 0 && (
              <span className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-[#0A84FF]" />
            )}
          </button>
        )}

        {!isElectron && (
          <button
            type="button"
            onClick={() => setShowSyncModal(true)}
            title="本机离线缓存与同步（iPad / 浏览器离线看图）"
            className="relative flex h-7 w-7 items-center justify-center rounded-[5px] text-[#8C919D] transition-colors hover:bg-white/[0.06] hover:text-white"
          >
            <DownloadCloud className="h-[14px] w-[14px]" strokeWidth={1.65} />
            {(hasOfflineCache || isOffline) && (
              <span
                className={`absolute top-1 right-1 h-1.5 w-1.5 rounded-full ${
                  isOffline ? 'bg-amber-400' : 'bg-emerald-400'
                }`}
              />
            )}
          </button>
        )}

        <button
          type="button"
          onClick={() => setShowSyncModal(true)}
          title="手机 / iPad 扫码同步 & 浏览器插件"
          className="flex h-7 w-7 items-center justify-center rounded-[5px] text-[#8C919D] transition-colors hover:bg-white/[0.06] hover:text-white"
        >
          <QrCode className="h-[14px] w-[14px]" strokeWidth={1.65} />
        </button>

        {renderThemeButton()}

        {renderSearchBox()}

        <button
          type="button"
          onClick={toggleInspector}
          title="切换右侧属性检查器"
          className={`flex h-7 w-7 items-center justify-center rounded-[5px] transition-colors ${
            showInspector
              ? 'text-[#8C919D] hover:bg-white/[0.06] hover:text-white'
              : 'bg-white/[0.09] text-white'
          }`}
        >
          <PanelRight className="h-[15px] w-[15px]" strokeWidth={1.6} />
        </button>
      </div>
    </header>
  );
};
