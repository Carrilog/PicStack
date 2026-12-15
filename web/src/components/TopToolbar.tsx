import React from 'react';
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
  Plus,
  Layers,
  X,
  WifiOff,
} from 'lucide-react';
import { useLibraryStore } from '../store/useLibraryStore';
import type { DisplayMode } from '../types';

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

export const TopToolbar: React.FC = () => {
  const {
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
    selectedIds,
    mergeSelectedIntoGroup,
    setShowSyncModal,
    setUploadModalFiles,
    filterTagIds,
    filterType,
    filterMinRating,
    filterColor,
    isOffline,
  } = useLibraryStore();

  const currentFolder = activeFolderId
    ? folders.find((f) => f.id === activeFolderId)
    : null;
  const pageTitle = currentFolder ? currentFolder.name : VIEW_LABELS[activeView] || '全部';

  const activeFilterCount =
    filterTagIds.length +
    (filterType !== 'all' ? 1 : 0) +
    (filterMinRating > 0 ? 1 : 0) +
    (filterColor ? 1 : 0);

  const modes: { id: DisplayMode; label: string; icon: React.ReactNode }[] = [
    {
      id: 'masonry',
      label: '瀑布流视图',
      icon: <Columns3 className="h-[14px] w-[14px]" strokeWidth={1.65} />,
    },
    {
      id: 'grid',
      label: '网格视图',
      icon: <LayoutGrid className="h-[14px] w-[14px]" strokeWidth={1.65} />,
    },
    {
      id: 'canvas',
      label: '自由画布视图',
      icon: <Waypoints className="h-[14px] w-[14px]" strokeWidth={1.65} />,
    },
  ];

  return (
    <header className="app-drag flex h-[42px] shrink-0 items-center justify-between gap-2 border-b border-white/[0.065] bg-[#1E1F23] px-3 select-none">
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

      {/* Center: Eagle Minimal Zoom Slider OR Merge-to-Stack Action (in-flow so never collides!) */}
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

        <button
          type="button"
          onClick={() => setShowSyncModal(true)}
          title="手机扫码同步 & 浏览器插件"
          className="flex h-7 w-7 items-center justify-center rounded-[5px] text-[#8C919D] transition-colors hover:bg-white/[0.06] hover:text-white"
        >
          <QrCode className="h-[14px] w-[14px]" strokeWidth={1.65} />
        </button>

        {/* Minimal Search Pill (Exact Eagle top-right proportion!) */}
        <div className="mx-1.5 flex h-[27px] w-40 items-center gap-1.5 rounded-[6px] border border-white/[0.07] bg-[#141517] px-2 transition-all focus-within:w-52 focus-within:border-white/[0.18]">
          <Search className="h-3 w-3 shrink-0 text-[#666B76]" strokeWidth={1.8} />
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="搜索"
            className="w-full bg-transparent text-[12px] text-[#ECEEF2] placeholder-[#5D626D] outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="text-[#666B76] hover:text-white"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>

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
