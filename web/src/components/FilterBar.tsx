import React from 'react';
import { Star, RotateCcw, ArrowUpDown, Tag, Palette, Search } from 'lucide-react';
import { useLibraryStore } from '../store/useLibraryStore';
import type { SearchScope, SortBy } from '../types';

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

export const FilterBar: React.FC = () => {
  const {
    uiTheme,
    tags,
    filterTagIds,
    toggleFilterTag,
    filterType,
    setFilterType,
    filterMinRating,
    setFilterMinRating,
    filterColor,
    setFilterColor,
    searchScope,
    setSearchScope,
    searchByColor,
    setSearchByColor,
    sortBy,
    sortDir,
    setSort,
    clearFilters,
  } = useLibraryStore();

  const isGlass = uiTheme !== 'classic-dark';

  const sortOptions: { id: SortBy; label: string }[] = [
    { id: 'created_at', label: '添加时间' },
    { id: 'updated_at', label: '更新时间' },
    { id: 'image_count', label: '组图张数' },
    { id: 'rating', label: '评分' },
    { id: 'title', label: '名称' },
  ];

  const scopeOptions: { id: SearchScope; label: string; title: string }[] = [
    { id: 'title', label: '仅标题', title: '搜索框仅匹配素材标题' },
    { id: 'tags', label: '仅标签', title: '搜索框仅匹配整组与单图标签' },
    { id: 'title_tags', label: '标题+标签', title: '搜索框匹配标题与标签，忽略长描述' },
    { id: 'all', label: '全部', title: '匹配标题、标签、描述、AI 画面特点与作者' },
  ];

  const innerContent = (
    <>
      {/* Type filter */}
      <div
        className={`lg-well flex items-center gap-0.5 p-0.5 ${
          isGlass ? 'rounded-full' : 'rounded-[6px]'
        }`}
      >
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
            className={`px-2.5 py-0.5 text-[11px] transition-all ${
              isGlass ? 'rounded-full' : 'rounded-[4px]'
            } ${
              filterType === val
                ? 'lg-active-item font-medium'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Search Scope Filter */}
      <div className="flex items-center gap-1.5">
        <Search className="h-3 w-3 text-[var(--text-muted)]" />
        <span className="text-[11px] text-[var(--text-muted)]">搜索</span>
        <div
          className={`lg-well flex items-center gap-0.5 p-0.5 ${
            isGlass ? 'rounded-full' : 'rounded-[6px]'
          }`}
        >
          {scopeOptions.map((opt) => (
            <button
              key={opt.id}
              type="button"
              title={opt.title}
              onClick={() => setSearchScope(opt.id)}
              className={`px-2 py-0.5 text-[11px] transition-all ${
                isGlass ? 'rounded-full' : 'rounded-[4px]'
              } ${
                searchScope === opt.id
                  ? 'lg-active-item font-medium'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Color Search Toggle + Swatch Filter */}
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setSearchByColor(!searchByColor)}
          title={
            searchByColor
              ? '已开启按颜色搜索：支持搜颜色词（如咖啡色/绿色）及色板筛选；点击关闭'
              : '已关闭按颜色搜索：仅按文字搜，不会匹配画面颜色或「XX色」；点击开启'
          }
          className={`flex items-center gap-1 px-2 py-0.5 text-[11px] transition-all ${
            isGlass ? 'rounded-full' : 'rounded-[5px]'
          } ${
            searchByColor
              ? 'bg-[var(--accent-soft)] font-medium text-[var(--accent-text)] ring-1 ring-[var(--accent-ring)]'
              : 'lg-well text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Palette className="h-3 w-3" />
          <span>按颜色{searchByColor ? ' · 开' : ' · 关'}</span>
        </button>
        <div
          className={`flex items-center gap-1.5 transition-opacity ${
            searchByColor ? 'opacity-100' : 'opacity-45 hover:opacity-80'
          }`}
        >
          {COLOR_SWATCHES.map((hex) => (
            <button
              key={hex}
              type="button"
              onClick={() => setFilterColor(filterColor === hex ? '' : hex)}
              title={
                searchByColor
                  ? `按颜色 ${hex} 筛选`
                  : `点击按颜色 ${hex} 筛选（将自动开启按颜色搜索）`
              }
              className={`h-3 w-3 rounded-full transition-transform ${
                searchByColor && filterColor === hex
                  ? 'scale-125 ring-2 ring-[var(--accent)] ring-offset-1 ring-offset-transparent'
                  : 'ring-1 ring-black/20 hover:scale-115 dark:ring-white/20'
              }`}
              style={{ backgroundColor: hex }}
            />
          ))}
        </div>
      </div>

      {/* Min Rating Filter */}
      <div className="flex items-center gap-0.5">
        <span className="mr-1 text-[11px] text-[var(--text-muted)]">评分</span>
        {[1, 2, 3, 4, 5].map((star) => (
          <button
            key={star}
            type="button"
            onClick={() => setFilterMinRating(filterMinRating === star ? 0 : star)}
            className="p-0.5"
          >
            <Star
              className={`h-3 w-3 transition-colors ${
                star <= filterMinRating
                  ? 'fill-amber-400 text-amber-400'
                  : 'text-[var(--text-faint)] hover:text-amber-400'
              }`}
            />
          </button>
        ))}
      </div>

      {/* Sort Selector */}
      <div className="flex items-center gap-1.5">
        <ArrowUpDown className="h-3 w-3 text-[var(--text-muted)]" />
        <select
          value={sortBy}
          onChange={(e) => setSort(e.target.value as SortBy, sortDir)}
          className={`lg-well px-2.5 py-0.5 text-[11px] text-[var(--text-primary)] outline-none ${
            isGlass ? 'rounded-full' : 'rounded-[5px]'
          }`}
        >
          {sortOptions.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => setSort(sortBy, sortDir === 'desc' ? 'asc' : 'desc')}
          className={`lg-btn-subtle px-2 py-0.5 text-[11px] ${
            isGlass ? 'rounded-full' : 'rounded-[5px]'
          }`}
        >
          {sortDir === 'desc' ? '降序' : '升序'}
        </button>
      </div>

      {/* Subtle Tag Chips */}
      {tags.length > 0 && (
        <div className="flex flex-wrap items-center gap-1">
          <Tag className="h-3 w-3 text-[var(--text-muted)]" />
          {tags.slice(0, 14).map((tag) => {
            const active = filterTagIds.includes(tag.id);
            return (
              <button
                key={tag.id}
                type="button"
                onClick={() => toggleFilterTag(tag.id)}
                className={`flex items-center gap-1 px-2.5 py-0.5 text-[11px] transition-all ${
                  isGlass ? 'rounded-full' : 'rounded-[5px]'
                } ${
                  active
                    ? 'bg-[var(--accent-soft)] font-medium text-[var(--accent-text)] ring-1 ring-[var(--accent-ring)]'
                    : 'bg-[var(--chip-bg)] text-[var(--text-secondary)] hover:bg-[var(--chip-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: tag.color || '#8B909B' }}
                />
                <span>{tag.name}</span>
              </button>
            );
          })}
        </div>
      )}

      <button
        type="button"
        onClick={clearFilters}
        className={`ml-auto flex items-center gap-1 px-2.5 py-0.5 text-[11px] text-[var(--text-muted)] transition-colors hover:bg-[var(--hover-surface)] hover:text-[var(--text-primary)] ${
          isGlass ? 'rounded-full' : 'rounded-[5px]'
        }`}
      >
        <RotateCcw className="h-3 w-3" />
        重置
      </button>
    </>
  );

  if (isGlass) {
    return (
      <div className="pointer-events-auto relative z-10 px-3 pt-1 pb-1">
        <div className="lg-pill lg-float-in relative flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl px-3.5 py-2 text-[11.5px] select-none">
          {innerContent}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-[var(--border-hairline)] bg-[#1A1B1F] px-4 py-2 text-[11.5px] select-none">
      {innerContent}
    </div>
  );
};
