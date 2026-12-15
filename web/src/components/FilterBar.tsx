import React from 'react';
import { Star, RotateCcw, ArrowUpDown, Tag } from 'lucide-react';
import { useLibraryStore } from '../store/useLibraryStore';
import type { SortBy } from '../types';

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
    tags,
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

  const sortOptions: { id: SortBy; label: string }[] = [
    { id: 'created_at', label: '添加时间' },
    { id: 'updated_at', label: '更新时间' },
    { id: 'image_count', label: '组图张数' },
    { id: 'rating', label: '评分' },
    { id: 'title', label: '名称' },
  ];

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-white/[0.06] bg-[#1A1B1F] px-4 py-2 text-[11.5px] select-none">
      {/* Type filter */}
      <div className="flex items-center gap-0.5 rounded-[6px] bg-[#131417] p-0.5 border border-white/[0.06]">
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
            className={`rounded-[4px] px-2 py-0.5 text-[11px] transition-colors ${
              filterType === val
                ? 'bg-white/[0.12] text-white font-medium'
                : 'text-[#848995] hover:text-[#E5E7EB]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Color Swatch Filter */}
      <div className="flex items-center gap-1.5">
        <span className="text-[11px] text-[#686D78]">色彩</span>
        <div className="flex items-center gap-1">
          {COLOR_SWATCHES.map((hex) => (
            <button
              key={hex}
              type="button"
              onClick={() => setFilterColor(filterColor === hex ? '' : hex)}
              title={`按颜色 ${hex} 筛选`}
              className={`h-3 w-3 rounded-full transition-transform ${
                filterColor === hex
                  ? 'scale-125 ring-2 ring-white ring-offset-1 ring-offset-[#1A1B1F]'
                  : 'ring-1 ring-white/15 hover:scale-110'
              }`}
              style={{ backgroundColor: hex }}
            />
          ))}
        </div>
      </div>

      {/* Min Rating Filter */}
      <div className="flex items-center gap-0.5">
        <span className="mr-1 text-[11px] text-[#686D78]">评分</span>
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
                  : 'text-[#484D57] hover:text-amber-300'
              }`}
            />
          </button>
        ))}
      </div>

      {/* Sort Selector */}
      <div className="flex items-center gap-1.5">
        <ArrowUpDown className="h-3 w-3 text-[#686D78]" />
        <select
          value={sortBy}
          onChange={(e) => setSort(e.target.value as SortBy, sortDir)}
          className="rounded-[5px] border border-white/[0.07] bg-[#141517] px-2 py-0.5 text-[11px] text-[#D4D7DF] outline-none"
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
          className="rounded-[5px] border border-white/[0.07] bg-[#141517] px-1.5 py-0.5 text-[11px] text-[#8E939F] hover:text-white"
        >
          {sortDir === 'desc' ? '降序' : '升序'}
        </button>
      </div>

      {/* Subtle Tag Chips */}
      {tags.length > 0 && (
        <div className="flex flex-wrap items-center gap-1">
          <Tag className="h-3 w-3 text-[#686D78]" />
          {tags.slice(0, 14).map((tag) => {
            const active = filterTagIds.includes(tag.id);
            return (
              <button
                key={tag.id}
                type="button"
                onClick={() => toggleFilterTag(tag.id)}
                className={`flex items-center gap-1 rounded-[5px] px-2 py-0.5 text-[11px] transition-colors ${
                  active
                    ? 'bg-[#0A84FF]/25 text-white ring-1 ring-[#0A84FF]/60'
                    : 'bg-white/[0.05] text-[#A9AEB9] hover:bg-white/[0.09] hover:text-white'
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
        className="ml-auto flex items-center gap-1 rounded-[5px] px-2 py-0.5 text-[11px] text-[#7D828D] hover:bg-white/[0.06] hover:text-white"
      >
        <RotateCcw className="h-3 w-3" />
        重置
      </button>
    </div>
  );
};
