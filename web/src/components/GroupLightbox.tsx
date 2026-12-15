import React, { useEffect, useState } from 'react';
import {
  X,
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  Grid,
  Image as ImageIcon,
  Download,
  Crown,
  Split,
  ExternalLink,
  Layers,
  Tag as TagIcon,
  Plus,
  Sparkles,
} from 'lucide-react';
import { useLibraryStore } from '../store/useLibraryStore';
import { api } from '../api/client';

export const GroupLightbox: React.FC = () => {
  const {
    assets,
    lightboxAssetId,
    lightboxImageIndex,
    closeLightbox,
    setLightboxImageIndex,
    setTagModalTarget,
    refreshAll,
    notify,
  } = useLibraryStore();

  const asset = assets.find((a) => a.id === lightboxAssetId) || null;
  const [zoom, setZoom] = useState(1);
  const [sheetMode, setSheetMode] = useState(false);
  const [showInfo, setShowInfo] = useState(true);
  const [tagDraft, setTagDraft] = useState('');
  const [imgTagDraft, setImgTagDraft] = useState('');
  const [captionDraft, setCaptionDraft] = useState('');
  const [touchStartX, setTouchStartX] = useState<number | null>(null);

  // Order images with cover first to match stack card order
  const images = React.useMemo(() => {
    if (!asset) return [];
    const idx = asset.images.findIndex((i) => i.id === asset.coverImageId);
    if (idx <= 0) return asset.images;
    return [
      asset.images[idx],
      ...asset.images.slice(0, idx),
      ...asset.images.slice(idx + 1),
    ];
  }, [asset]);

  const safeIndex = Math.max(0, Math.min(lightboxImageIndex, Math.max(0, images.length - 1)));
  const currentImg = images[safeIndex] || null;

  useEffect(() => {
    setZoom(1);
    setCaptionDraft(currentImg?.caption || '');
  }, [safeIndex, lightboxAssetId, currentImg?.id, currentImg?.caption]);

  useEffect(() => {
    if (!asset) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        document.activeElement instanceof HTMLInputElement ||
        document.activeElement instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (e.key === 'Escape') {
        closeLightbox();
      } else if (e.key === 'ArrowRight') {
        setLightboxImageIndex((safeIndex + 1) % images.length);
      } else if (e.key === 'ArrowLeft') {
        setLightboxImageIndex((safeIndex - 1 + images.length) % images.length);
      } else if (e.key === 'g' || e.key === 'G') {
        setSheetMode((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [asset, safeIndex, images.length, closeLightbox, setLightboxImageIndex]);

  if (!asset || !currentImg) return null;

  const isGroup = images.length > 1;

  const handleAddTag = async (e: React.FormEvent) => {
    e.preventDefault();
    const parts = tagDraft
      .split(/[,，\s]+/)
      .map((s) => s.trim().replace(/^#+/, ''))
      .filter(Boolean);
    if (parts.length === 0) return;
    const next = [...new Set([...asset.tags.map((t) => t.name), ...parts])];
    setTagDraft('');
    await api.updateAsset(asset.id, { tags: next });
    await refreshAll();
  };

  const handleAddImageTag = async (e: React.FormEvent) => {
    e.preventDefault();
    const parts = imgTagDraft
      .split(/[,，\s]+/)
      .map((s) => s.trim().replace(/^#+/, ''))
      .filter(Boolean);
    if (parts.length === 0) return;
    setImgTagDraft('');
    await api.updateImage(currentImg.id, { addTags: parts });
    await refreshAll();
  };

  return (
    <div
      onClick={closeLightbox}
      className="fixed inset-0 z-50 flex flex-col bg-[#0C0D0F]/96 backdrop-blur-xl select-none"
    >
      {/* Top Bar */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex h-12 shrink-0 items-center justify-between border-b border-white/[0.07] bg-[#141518]/80 px-4"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          {isGroup && (
            <span className="flex items-center gap-1 rounded-[5px] bg-white/[0.08] px-2 py-0.5 text-[11px] font-medium text-[#E5E7EB]">
              <Layers className="h-3 w-3 text-[#9CA3AF]" />
              {safeIndex + 1} / {images.length}
            </span>
          )}
          <h3 className="truncate text-[13px] font-medium text-[#ECEEF2]">{asset.title}</h3>
          {currentImg.width > 0 && (
            <span className="hidden text-[11.5px] text-[#7D828D] tabular-nums sm:inline">
              {currentImg.width} × {currentImg.height} · {currentImg.ext}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          {isGroup && (
            <button
              type="button"
              onClick={() => setSheetMode((v) => !v)}
              className={`flex items-center gap-1.5 rounded-[6px] px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
                sheetMode
                  ? 'bg-white text-[#141517]'
                  : 'bg-white/[0.07] text-[#D8DBE2] hover:bg-white/[0.14]'
              }`}
            >
              {sheetMode ? (
                <>
                  <ImageIcon className="h-3.5 w-3.5" />
                  <span>单张</span>
                </>
              ) : (
                <>
                  <Grid className="h-3.5 w-3.5" />
                  <span>全组拼图</span>
                </>
              )}
            </button>
          )}

          {!sheetMode && (
            <div className="hidden items-center gap-1 rounded-lg bg-white/8 px-1.5 py-1 sm:flex">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))}
                className="rounded p-1 text-zinc-300 hover:bg-white/10"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setZoom(1)}
                className="min-w-[42px] text-center text-[11px] text-zinc-200 tabular-nums"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(4, z + 0.25))}
                className="rounded p-1 text-zinc-300 hover:bg-white/10"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <a
            href={currentImg.url}
            download={currentImg.originalName || `${asset.title}.jpg`}
            title="下载当前原图"
            className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 text-zinc-200 hover:bg-white/20"
          >
            <Download className="h-4 w-4" />
          </a>

          <button
            type="button"
            onClick={() => setShowInfo((v) => !v)}
            className="hidden rounded-lg bg-white/10 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-white/20 md:inline-flex"
          >
            {showInfo ? '隐藏详情' : '详情/标签'}
          </button>

          <button
            type="button"
            onClick={closeLightbox}
            className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 text-white hover:bg-rose-500/80"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Main Content Area */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex min-h-0 flex-1 overflow-hidden"
      >
        {/* Left / Center Stage */}
        <div className="relative flex min-w-0 flex-1 flex-col">
          {sheetMode ? (
            /* Contact Sheet All-Photos View */
            <div className="flex-1 overflow-y-auto p-6">
              <div className="mx-auto grid max-w-6xl grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
                {images.map((img, idx) => (
                  <div
                    key={img.id}
                    onClick={() => {
                      setLightboxImageIndex(idx);
                      setSheetMode(false);
                    }}
                    className={`group relative cursor-pointer overflow-hidden rounded-xl bg-[#1A1C22] ring-2 transition-all ${
                      idx === safeIndex
                        ? 'ring-[#3B82F6]'
                        : 'ring-white/10 hover:ring-white/35'
                    }`}
                  >
                    <div className="aspect-[3/4] w-full overflow-hidden">
                      <img
                        src={img.thumbUrl}
                        alt=""
                        className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                      />
                    </div>
                    <div className="flex items-center justify-between px-2.5 py-1.5 text-[11px] text-zinc-300">
                      <span>第 {idx + 1} 张</span>
                      <span className="text-zinc-500 tabular-nums">
                        {img.tags?.length ? `${img.tags.length} 标签 · ` : ''}
                        {img.width}×{img.height}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            /* Single High-Res Photo Stage with Touch Swipe & Arrows */
            <div
              onTouchStart={(e) => setTouchStartX(e.touches[0].clientX)}
              onTouchEnd={(e) => {
                if (touchStartX === null || !isGroup) return;
                const diff = e.changedTouches[0].clientX - touchStartX;
                if (diff < -45) {
                  setLightboxImageIndex((safeIndex + 1) % images.length);
                } else if (diff > 45) {
                  setLightboxImageIndex((safeIndex - 1 + images.length) % images.length);
                }
                setTouchStartX(null);
              }}
              onWheel={(e) => {
                if (e.ctrlKey || e.metaKey) {
                  e.preventDefault();
                  setZoom((z) =>
                    Math.max(0.5, Math.min(4, z + (e.deltaY < 0 ? 0.15 : -0.15)))
                  );
                }
              }}
              className="relative flex flex-1 items-center justify-center overflow-auto p-6"
            >
              {isGroup && (
                <button
                  type="button"
                  onClick={() =>
                    setLightboxImageIndex((safeIndex - 1 + images.length) % images.length)
                  }
                  className="absolute left-4 z-20 flex h-11 w-11 items-center justify-center rounded-full bg-black/55 text-white ring-1 ring-white/15 backdrop-blur-md transition-colors hover:bg-[#3B82F6]"
                >
                  <ChevronLeft className="h-6 w-6" />
                </button>
              )}

              <img
                src={currentImg.url}
                alt={asset.title}
                draggable={false}
                style={{ transform: `scale(${zoom})` }}
                className="max-h-full max-w-full rounded-lg object-contain shadow-2xl transition-transform duration-150"
              />

              {isGroup && (
                <button
                  type="button"
                  onClick={() => setLightboxImageIndex((safeIndex + 1) % images.length)}
                  className="absolute right-4 z-20 flex h-11 w-11 items-center justify-center rounded-full bg-black/55 text-white ring-1 ring-white/15 backdrop-blur-md transition-colors hover:bg-[#3B82F6]"
                >
                  <ChevronRight className="h-6 w-6" />
                </button>
              )}
            </div>
          )}

          {/* Bottom Filmstrip for Stacked Groups */}
          {isGroup && !sheetMode && (
            <div className="flex shrink-0 items-center justify-center gap-2 overflow-x-auto border-t border-white/10 bg-black/45 px-4 py-2.5">
              {images.map((img, idx) => (
                <button
                  key={img.id}
                  type="button"
                  onClick={() => setLightboxImageIndex(idx)}
                  className={`relative h-14 w-14 shrink-0 overflow-hidden rounded-lg transition-all ${
                    idx === safeIndex
                      ? 'scale-105 ring-2 ring-[#3B82F6] opacity-100'
                      : 'opacity-55 ring-1 ring-white/15 hover:opacity-90'
                  }`}
                >
                  <img src={img.thumbUrl} alt="" className="h-full w-full object-cover" />
                  <span className="absolute right-0.5 bottom-0.5 rounded bg-black/70 px-1 text-[9px] text-white">
                    {idx + 1}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Optional Side Info Drawer */}
        {showInfo && (
          <aside className="hidden w-72 shrink-0 flex-col overflow-y-auto border-l border-white/10 bg-[#1A1C21] p-4 text-xs md:flex">
            <div className="mb-2 text-sm font-semibold text-white">{asset.title}</div>
            {asset.author && (
              <div className="mb-2 text-[11px] text-[#9CA3AF]">作者：{asset.author}</div>
            )}
            {asset.description && (
              <p className="mb-3 whitespace-pre-wrap rounded-lg bg-white/[0.04] p-2.5 text-[12px] leading-relaxed text-zinc-300">
                {asset.description}
              </p>
            )}

            {asset.sourceUrl && (
              <a
                href={asset.sourceUrl}
                target="_blank"
                rel="noreferrer"
                className="mb-4 flex items-center gap-1.5 text-[11px] text-[#60A5FA] hover:underline"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span className="truncate">{asset.sourceUrl}</span>
              </a>
            )}

            {/* Per-Image Independent Tagging & Caption (when viewing a photo inside a group) */}
            {isGroup && (
              <div className="mb-4 border-t border-white/10 pt-3">
                <div className="mb-2 flex items-center justify-between text-[11px] font-medium text-[#E5E7EB]">
                  <span className="flex items-center gap-1.5">
                    <TagIcon className="h-3.5 w-3.5 text-[#0A84FF]" />
                    <span>当前照片独立标签 ({safeIndex + 1}/{images.length})</span>
                  </span>
                </div>

                {currentImg.tags && currentImg.tags.length > 0 && (
                  <div className="mb-2 flex flex-wrap gap-1">
                    {currentImg.tags.map((t) => (
                      <span
                        key={t.id}
                        className="inline-flex items-center gap-1 rounded-[5px] bg-white/[0.08] px-2 py-0.5 text-[11px] text-[#E5E7EB]"
                      >
                        <span
                          className="h-1.5 w-1.5 rounded-full"
                          style={{ backgroundColor: t.color || '#8B909B' }}
                        />
                        <span>{t.name}</span>
                        <button
                          type="button"
                          onClick={async () => {
                            await api.updateImage(currentImg.id, { removeTags: [t.name] });
                            await refreshAll();
                          }}
                          className="text-zinc-400 hover:text-white"
                        >
                          <X className="h-2.5 w-2.5" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                <form onSubmit={handleAddImageTag} className="mb-2 flex gap-1">
                  <input
                    value={imgTagDraft}
                    onChange={(e) => setImgTagDraft(e.target.value)}
                    placeholder="仅给当前这张照片加标签..."
                    className="flex-1 rounded-[5px] bg-[#121418] px-2.5 py-1.5 text-xs text-white outline-none ring-1 ring-white/10 focus:ring-[#0A84FF]"
                  />
                  <button
                    type="submit"
                    className="flex h-7 w-7 items-center justify-center rounded-[5px] bg-white/10 text-white hover:bg-[#0A84FF]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </form>

                <input
                  value={captionDraft}
                  onChange={(e) => setCaptionDraft(e.target.value)}
                  onBlur={async () => {
                    if (captionDraft !== (currentImg.caption || '')) {
                      await api.updateImage(currentImg.id, { caption: captionDraft });
                      await refreshAll();
                    }
                  }}
                  placeholder="单张照片备注..."
                  className="w-full rounded-[5px] bg-[#121418] px-2.5 py-1.5 text-[11.5px] text-zinc-200 placeholder-zinc-600 outline-none ring-1 ring-white/10 focus:ring-[#0A84FF]"
                />

                {currentImg.aiDescription && (
                  <div className="mt-2 rounded-md bg-white/[0.04] p-2 text-[11px] leading-relaxed text-zinc-300">
                    <div className="mb-0.5 flex items-center gap-1 text-[10.5px] text-[#7CC4FF]">
                      <Sparkles className="h-3 w-3" />
                      <span>AI 画面特点</span>
                    </div>
                    {currentImg.aiDescription}
                  </div>
                )}
              </div>
            )}

            {/* Asset / Whole-Group Tag Editor */}
            <div className="mb-4 border-t border-white/10 pt-3">
              <div className="mb-2 flex items-center justify-between text-[11px] font-medium text-zinc-400">
                <span className="flex items-center gap-1.5">
                  <TagIcon className="h-3.5 w-3.5" />
                  <span>{isGroup ? '整组共用标签' : '照片标签'}</span>
                </span>
                {isGroup && (
                  <button
                    type="button"
                    onClick={() =>
                      setTagModalTarget({ type: 'group_images', assetId: asset.id })
                    }
                    className="rounded bg-white/[0.08] px-1.5 py-0.5 text-[10.5px] text-zinc-200 hover:bg-white/[0.16]"
                  >
                    全组批量打标
                  </button>
                )}
              </div>
              <div className="mb-2 flex flex-wrap gap-1">
                {asset.tags.map((t) => (
                  <span
                    key={t.id}
                    className="inline-flex items-center gap-1 rounded-[5px] bg-white/[0.07] px-2 py-0.5 text-[11px] text-[#D8DBE2]"
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: t.color || '#8B909B' }}
                    />
                    <span>{t.name}</span>
                    <button
                      type="button"
                      onClick={async () => {
                        const next = asset.tags
                          .map((x) => x.name)
                          .filter((n) => n !== t.name);
                        await api.updateAsset(asset.id, { tags: next });
                        await refreshAll();
                      }}
                      className="text-zinc-500 hover:text-white"
                    >
                      <X className="h-2.5 w-2.5" />
                    </button>
                  </span>
                ))}
              </div>
              <form onSubmit={handleAddTag} className="flex gap-1">
                <input
                  value={tagDraft}
                  onChange={(e) => setTagDraft(e.target.value)}
                  placeholder={isGroup ? '添加整组标签...' : '快速打标签...'}
                  className="flex-1 rounded-[5px] bg-[#121418] px-2.5 py-1.5 text-xs text-white outline-none ring-1 ring-white/10 focus:ring-[#0A84FF]"
                />
                <button
                  type="submit"
                  className="flex h-7 w-7 items-center justify-center rounded-[5px] bg-white/10 text-white hover:bg-[#0A84FF]"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </form>
            </div>

            {/* Current Image Group Actions */}
            {isGroup && (
              <div className="mt-auto space-y-2 border-t border-white/10 pt-3">
                {currentImg.id !== asset.coverImageId && (
                  <button
                    type="button"
                    onClick={async () => {
                      await api.updateAsset(asset.id, { coverImageId: currentImg.id });
                      await refreshAll();
                      notify('已将当前图片设为组图封面', 'success');
                    }}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-amber-500/15 py-2 text-amber-300 ring-1 ring-amber-500/30 hover:bg-amber-500/25"
                  >
                    <Crown className="h-3.5 w-3.5" />
                    <span>将此图设为组图封面</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={async () => {
                    await api.splitImageFromGroup(asset.id, currentImg.id);
                    await refreshAll();
                    notify('已将此图拆出为独立散图', 'info');
                    if (safeIndex > 0) setLightboxImageIndex(safeIndex - 1);
                  }}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-white/8 py-2 text-zinc-200 hover:bg-white/15"
                >
                  <Split className="h-3.5 w-3.5" />
                  <span>将此图拆出为散图</span>
                </button>
              </div>
            )}
          </aside>
        )}
      </div>
    </div>
  );
};
