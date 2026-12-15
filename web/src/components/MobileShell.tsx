import React, { useState } from 'react';
import {
  Images,
  Layers,
  Waypoints,
  Tag,
  RefreshCw,
  Search,
  Plus,
  DownloadCloud,
  Wifi,
  WifiOff,
  Folder,
  X,
} from 'lucide-react';
import { useLibraryStore } from '../store/useLibraryStore';
import { api } from '../api/client';
import { StackCard } from './StackCard';
import { FreeformCanvas } from './FreeformCanvas';
import { TagManagerView } from './TagManagerView';

type MobileTab = 'library' | 'groups' | 'canvas' | 'tags' | 'sync';

export const MobileShell: React.FC = () => {
  const {
    assets,
    folders,
    tags,
    stats,
    activeFolderId,
    searchQuery,
    setSearchQuery,
    navigate,
    openLightbox,
    setUploadModalFiles,
    refreshAll,
    isOffline,
    notify,
    filterTagIds,
    toggleFilterTag,
  } = useLibraryStore();

  const [tab, setTab] = useState<MobileTab>('library');
  const [caching, setCaching] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  const switchTab = (next: MobileTab) => {
    setTab(next);
    if (next === 'library') navigate('all', activeFolderId);
    else if (next === 'groups') navigate('groups', null);
    else if (next === 'canvas') navigate('all', activeFolderId);
    else if (next === 'tags') navigate('tags', null);
  };

  const handleOfflineSync = async () => {
    setCaching(true);
    try {
      const res = await api.cacheAllThumbnailsOffline((done, total) => {
        setProgress({ done, total });
      });
      await refreshAll();
      notify(`同步完成，已离线缓存 ${res.cached} 张缩略图`, 'success');
    } catch (err: any) {
      notify(err.message || '同步失败，请确认处于同一 Wi-Fi', 'error');
    } finally {
      setCaching(false);
    }
  };

  return (
    <div className="flex h-full w-full flex-col bg-[#141517] text-[#E8EAEE]">
      <header className="pt-safe shrink-0 border-b border-white/[0.065] bg-[#1C1D20]/95 px-3.5 py-2.5 backdrop-blur-xl">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex h-6 w-6 items-center justify-center rounded-[6px] bg-[#0A84FF] text-white">
              <Layers className="h-3.5 w-3.5" strokeWidth={2} />
            </div>
            <span className="text-[14px] font-medium text-white">PicStack</span>
            {isOffline && (
              <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] text-amber-300">
                离线
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void refreshAll()}
              className="flex h-7 w-7 items-center justify-center rounded-full bg-white/[0.07] text-[#C9CDD6]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
            <label className="flex h-7 cursor-pointer items-center gap-1 rounded-full bg-[#0A84FF] px-2.5 text-[11.5px] font-medium text-white">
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
          </div>
        </div>

        {(tab === 'library' || tab === 'groups') && (
          <div className="mt-2.5 space-y-2">
            <div className="flex h-8 items-center gap-2 rounded-lg border border-white/[0.06] bg-[#131416] px-2.5">
              <Search className="h-3.5 w-3.5 text-[#666B75]" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="搜索标题、标签、作者"
                className="flex-1 bg-transparent text-[12px] text-white placeholder-[#5B606B] outline-none"
              />
              {searchQuery && (
                <button type="button" onClick={() => setSearchQuery('')}>
                  <X className="h-3.5 w-3.5 text-[#7E8490]" />
                </button>
              )}
            </div>

            {tab === 'library' && (
              <div className="flex gap-1.5 overflow-x-auto pb-0.5">
                <button
                  type="button"
                  onClick={() => navigate('all', null)}
                  className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-medium ${
                    !activeFolderId
                      ? 'bg-white text-[#141517]'
                      : 'bg-white/[0.07] text-[#C9CDD6]'
                  }`}
                >
                  全部 {stats.all > 0 ? stats.all : ''}
                </button>
                {folders.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => navigate('all', f.id)}
                    className={`flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium ${
                      activeFolderId === f.id
                        ? 'bg-white text-[#141517]'
                        : 'bg-white/[0.07] text-[#C9CDD6]'
                    }`}
                  >
                    <Folder className="h-3 w-3 opacity-70" />
                    <span>{f.name}</span>
                  </button>
                ))}
              </div>
            )}

            {filterTagIds.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {filterTagIds.map((tid) => {
                  const tag = tags.find((t) => t.id === tid);
                  if (!tag) return null;
                  return (
                    <button
                      key={tid}
                      type="button"
                      onClick={() => toggleFilterTag(tid)}
                      className="flex items-center gap-1 rounded-full bg-[#0A84FF]/25 px-2 py-0.5 text-[11px] text-[#7CC4FF]"
                    >
                      {tag.name} <X className="h-3 w-3" />
                    </button>
                  );
                })}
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
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            <div className="rounded-xl border border-white/[0.07] bg-[#1C1D20] p-4">
              <div className="flex items-center gap-2.5">
                {isOffline ? (
                  <WifiOff className="h-4 w-4 text-amber-400" />
                ) : (
                  <Wifi className="h-4 w-4 text-emerald-400" />
                )}
                <div>
                  <div className="text-[13px] font-medium text-white">
                    {isOffline ? '离线缓存模式' : '已连接电脑端 PicStack'}
                  </div>
                  <div className="text-[11.5px] text-[#7D828D]">
                    {stats.all} 项 · {stats.groups} 组叠图 · {stats.totalImages} 张照片
                  </div>
                </div>
              </div>

              <button
                type="button"
                disabled={caching}
                onClick={handleOfflineSync}
                className="mt-4 flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#0A84FF] py-2.5 text-[12.5px] font-medium text-white disabled:opacity-50"
              >
                {caching ? (
                  <RefreshCw className="h-4 w-4 animate-spin" />
                ) : (
                  <DownloadCloud className="h-4 w-4" />
                )}
                <span>
                  {caching && progress
                    ? `正在缓存 ${progress.done}/${progress.total}...`
                    : '一键离线缓存全库缩略图'}
                </span>
              </button>
            </div>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto px-3 py-3">
            {assets.length === 0 ? (
              <div className="py-20 text-center text-[12px] text-[#666B75]">
                暂无图片，点击右上角「传图」可多选存为叠图组图
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3.5">
                {assets.map((asset) => (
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
            )}
          </div>
        )}
      </main>

      <nav className="pb-safe shrink-0 border-t border-white/[0.065] bg-[#1B1C20]/95 px-2 pt-1.5 backdrop-blur-xl">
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
                  active ? 'text-[#0A84FF] font-medium' : 'text-[#7D828D]'
                }`}
              >
                <Icon className="h-[19px] w-[19px]" strokeWidth={1.7} />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
