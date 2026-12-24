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
  Info,
} from 'lucide-react';
import { useLibraryStore } from '../store/useLibraryStore';
import { api, isMediaUrlCached } from '../api/client';
import { idbGetMediaObjectUrl } from '../utils/offlineMedia';

export const GroupLightbox: React.FC = () => {
  const {
    uiTheme,
    isOffline,
    assets,
    lightboxAssetId,
    lightboxImageIndex,
    closeLightbox,
    setLightboxImageIndex,
    setTagModalTarget,
    setFilterColor,
    toggleFilterTag,
    refreshAll,
    notify,
  } = useLibraryStore();

  const isGlass = uiTheme !== 'classic-dark';

  const asset = assets.find((a) => a.id === lightboxAssetId) || null;
  const [zoom, setZoom] = useState(1);
  const [sheetMode, setSheetMode] = useState(false);
  const [showInfo, setShowInfo] = useState(true);
  const [showMobileInfo, setShowMobileInfo] = useState(false);
  const [tagDraft, setTagDraft] = useState('');
  const [imgTagDraft, setImgTagDraft] = useState('');
  const [captionDraft, setCaptionDraft] = useState('');
  const [touchStartX, setTouchStartX] = useState<number | null>(null);
  const [useThumbFallback, setUseThumbFallback] = useState(false);
  const [offlineOriginalCached, setOfflineOriginalCached] = useState(false);
  const [idbResolvedUrl, setIdbResolvedUrl] = useState<string | null>(null);
  const lastTapRef = React.useRef<number>(0);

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
    setShowMobileInfo(false);
  }, [lightboxAssetId]);

  useEffect(() => {
    setZoom(1);
    setCaptionDraft(currentImg?.caption || '');
    setUseThumbFallback(false);
    setOfflineOriginalCached(false);
    setIdbResolvedUrl(null);

    if (!currentImg) return;
    let cancelled = false;

    if (isOffline) {
      void isMediaUrlCached(currentImg.url).then(async (cached) => {
        if (cancelled) return;
        setOfflineOriginalCached(cached);
        if (!cached && currentImg.thumbUrl) {
          setUseThumbFallback(true);
        }
        if (typeof window !== 'undefined' && !('caches' in window)) {
          const targetPath = cached ? currentImg.url : currentImg.thumbUrl || currentImg.url;
          const objUrl = await idbGetMediaObjectUrl(targetPath);
          if (!cancelled && objUrl) setIdbResolvedUrl(objUrl);
        }
      });
    }

    return () => {
      cancelled = true;
    };
  }, [safeIndex, lightboxAssetId, currentImg?.id, currentImg?.caption, currentImg?.url, currentImg?.thumbUrl, isOffline]);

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
  const displayImgSrc =
    idbResolvedUrl ||
    (useThumbFallback && currentImg.thumbUrl ? currentImg.thumbUrl : currentImg.url);

  const handleAddTag = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isOffline) {
      notify('当前为离线浏览模式，连上家庭 Wi-Fi 后即可编辑标签', 'info');
      return;
    }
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
    if (isOffline) {
      notify('当前为离线浏览模式，连上家庭 Wi-Fi 后即可编辑标签', 'info');
      return;
    }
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
      style={{ background: 'var(--lightbox-backdrop)' }}
      className="fixed inset-0 z-50 flex flex-col text-[var(--text-primary)] backdrop-blur-2xl select-none"
    >
      {/* Top Bar: Floating Liquid Glass Capsules OR Classic Header */}
      <div
        onClick={(e) => e.stopPropagation()}
        className={
          isGlass
            ? 'flex shrink-0 items-center justify-between gap-3 px-4 pt-3 pb-1'
            : 'flex h-12 shrink-0 items-center justify-between border-b border-[var(--border-hairline)] bg-[#141518]/80 px-4'
        }
      >
        <div
          className={`flex min-w-0 items-center gap-2 ${
            isGlass ? 'lg-pill relative h-[38px] rounded-full px-3' : ''
          }`}
        >
          {isGroup && (
            <span className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-[var(--chip-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-primary)] tabular-nums">
              <Layers className="h-3 w-3 shrink-0 text-[var(--accent)]" />
              {safeIndex + 1}/{images.length}
            </span>
          )}
          <h3 className="truncate text-[13px] font-semibold text-[var(--text-primary)]">
            {asset.title}
          </h3>
          {currentImg.width > 0 && (
            <span className="hidden text-[11.5px] text-[var(--text-muted)] tabular-nums sm:inline">
              {currentImg.width} × {currentImg.height} · {currentImg.ext}
            </span>
          )}
          {(isOffline || useThumbFallback) && (
            <span
              className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-medium ${
                offlineOriginalCached && !useThumbFallback
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                  : 'bg-amber-500/18 text-amber-700 dark:text-amber-300'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  offlineOriginalCached && !useThumbFallback
                    ? 'bg-emerald-500'
                    : 'bg-amber-400'
                }`}
              />
              {offlineOriginalCached && !useThumbFallback ? '离线原图' : '离线高清预览'}
            </span>
          )}
        </div>

        <div
          className={`flex shrink-0 items-center gap-1.5 ${
            isGlass ? 'lg-pill relative h-[38px] rounded-full px-1.5' : ''
          }`}
        >
          {isGroup && (
            <button
              type="button"
              onClick={() => setSheetMode((v) => !v)}
              className={`flex shrink-0 items-center gap-1 whitespace-nowrap px-2.5 py-1 text-[11.5px] font-medium transition-all ${
                isGlass ? 'rounded-full' : 'rounded-[6px]'
              } ${
                sheetMode
                  ? 'lg-btn-accent'
                  : 'lg-btn-subtle'
              }`}
            >
              {sheetMode ? (
                <>
                  <ImageIcon className="h-3.5 w-3.5 shrink-0" />
                  <span>单张</span>
                </>
              ) : (
                <>
                  <Grid className="h-3.5 w-3.5 shrink-0" />
                  <span className="sm:hidden">拼图</span>
                  <span className="hidden sm:inline">全组拼图</span>
                </>
              )}
            </button>
          )}

          {!sheetMode && (
            <div
              className={`hidden items-center gap-0.5 px-1 py-0.5 sm:flex ${
                isGlass ? 'lg-well rounded-full' : 'rounded-lg bg-white/8'
              }`}
            >
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))}
                className="rounded-full p-1 text-[var(--text-secondary)] hover:bg-[var(--hover-surface)] hover:text-[var(--text-primary)]"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setZoom(1)}
                className="min-w-[40px] text-center text-[11px] text-[var(--text-primary)] tabular-nums"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(4, z + 0.25))}
                className="rounded-full p-1 text-[var(--text-secondary)] hover:bg-[var(--hover-surface)] hover:text-[var(--text-primary)]"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <a
            href={displayImgSrc}
            download={currentImg.originalName || `${asset.title}.jpg`}
            title="下载当前图片"
            className={`flex h-7 w-7 items-center justify-center text-[var(--text-secondary)] transition-colors hover:bg-[var(--hover-surface)] hover:text-[var(--text-primary)] ${
              isGlass ? 'rounded-full' : 'rounded-lg bg-white/10'
            }`}
          >
            <Download className="h-3.5 w-3.5" />
          </a>

          <button
            type="button"
            onClick={() => setShowMobileInfo((v) => !v)}
            title="查看标题、注释、主色板与标签"
            className={`flex h-7 w-7 items-center justify-center md:hidden ${
              isGlass ? 'rounded-full' : 'rounded-lg'
            } ${showMobileInfo ? 'lg-active-item text-[var(--accent)]' : 'lg-btn-subtle'}`}
          >
            <Info className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setShowInfo((v) => !v)}
            className={`hidden px-2.5 py-1 text-[11.5px] transition-all md:inline-flex ${
              isGlass ? 'rounded-full' : 'rounded-lg'
            } ${showInfo ? 'lg-active-item font-medium' : 'lg-btn-subtle'}`}
          >
            {showInfo ? '隐藏详情' : '详情/标签'}
          </button>

          <button
            type="button"
            onClick={closeLightbox}
            className={`flex h-7 w-7 items-center justify-center text-[var(--text-primary)] transition-colors hover:bg-rose-500/85 hover:text-white ${
              isGlass ? 'rounded-full bg-[var(--chip-bg)]' : 'rounded-lg bg-white/10'
            }`}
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
                    className={`lg-panel group relative cursor-pointer overflow-hidden transition-all ${
                      isGlass ? 'rounded-2xl' : 'rounded-xl'
                    } ${
                      idx === safeIndex
                        ? 'ring-2 ring-[var(--accent)]'
                        : 'hover:scale-[1.015]'
                    }`}
                  >
                    <div className="aspect-[3/4] w-full overflow-hidden">
                      <img
                        src={img.thumbUrl}
                        alt=""
                        className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                      />
                    </div>
                    <div className="flex items-center justify-between px-3 py-2 text-[11px] text-[var(--text-primary)]">
                      <span className="font-medium">第 {idx + 1} 张</span>
                      <span className="text-[var(--text-muted)] tabular-nums">
                        {img.tags?.length ? `${img.tags.length} 标签 · ` : ''}
                        {img.width}×{img.height}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            /* Single High-Res Photo Stage with Touch Swipe & Liquid Glass Arrows */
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
                  className="lg-pill absolute left-2.5 z-20 flex h-9 w-9 items-center justify-center rounded-full text-[var(--text-primary)] transition-all hover:scale-105 sm:left-4 sm:h-11 sm:w-11"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
              )}

              <img
                src={displayImgSrc}
                alt={asset.title}
                draggable={false}
                onClick={() => {
                  const now = Date.now();
                  if (now - lastTapRef.current < 280) {
                    setZoom((z) => (z > 1.1 ? 1 : 2.1));
                    lastTapRef.current = 0;
                  } else {
                    lastTapRef.current = now;
                  }
                }}
                onError={() => {
                  if (!useThumbFallback && currentImg.thumbUrl && displayImgSrc !== currentImg.thumbUrl) {
                    setUseThumbFallback(true);
                    void idbGetMediaObjectUrl(currentImg.thumbUrl).then((objUrl) => {
                      if (objUrl) setIdbResolvedUrl(objUrl);
                    });
                  } else if (!idbResolvedUrl && currentImg.thumbUrl) {
                    void idbGetMediaObjectUrl(currentImg.thumbUrl).then((objUrl) => {
                      if (objUrl) setIdbResolvedUrl(objUrl);
                    });
                  }
                }}
                style={{ transform: `scale(${zoom})` }}
                className={`max-h-full max-w-full cursor-zoom-in object-contain shadow-[0_24px_64px_rgba(0,0,0,0.45)] transition-transform duration-150 ${
                  isGlass ? 'rounded-2xl' : 'rounded-lg'
                }`}
              />

              {isGroup && (
                <button
                  type="button"
                  onClick={() => setLightboxImageIndex((safeIndex + 1) % images.length)}
                  className="lg-pill absolute right-2.5 z-20 flex h-9 w-9 items-center justify-center rounded-full text-[var(--text-primary)] transition-all hover:scale-105 sm:right-4 sm:h-11 sm:w-11"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
              )}
            </div>
          )}

          {/* Floating Liquid Glass Bottom Filmstrip Capsule */}
          {isGroup && !sheetMode && (
            <div className={isGlass ? 'flex shrink-0 justify-center px-4 pb-3' : 'shrink-0'}>
              <div
                className={
                  isGlass
                    ? 'lg-pill relative flex max-w-full items-center gap-2 overflow-x-auto rounded-2xl px-3 py-2'
                    : 'flex items-center justify-center gap-2 overflow-x-auto border-t border-white/10 bg-black/45 px-4 py-2.5'
                }
              >
                {images.map((img, idx) => (
                  <button
                    key={img.id}
                    type="button"
                    onClick={() => setLightboxImageIndex(idx)}
                    className={`relative h-14 w-14 shrink-0 overflow-hidden transition-all ${
                      isGlass ? 'rounded-xl' : 'rounded-lg'
                    } ${
                      idx === safeIndex
                        ? 'scale-105 opacity-100 ring-2 ring-[var(--accent)]'
                        : 'opacity-55 ring-1 ring-[var(--border-subtle)] hover:opacity-95'
                    }`}
                  >
                    <img src={img.thumbUrl} alt="" className="h-full w-full object-cover" />
                    <span className="lg-photo-badge absolute right-1 bottom-1 rounded-full px-1 text-[8.5px]">
                      {idx + 1}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Floating Liquid Glass Info Drawer */}
        {showInfo && (
          <aside
            className={
              isGlass
                ? 'lg-panel relative my-3 mr-3 hidden w-76 shrink-0 flex-col overflow-hidden rounded-[20px] text-xs md:flex'
                : 'hidden w-72 shrink-0 flex-col overflow-hidden border-l border-white/10 bg-[#1A1C21] text-xs md:flex'
            }
          >
            <div className="flex flex-1 flex-col overflow-y-auto p-4">
              <div className="mb-1.5 text-sm font-semibold text-[var(--text-primary)]">
                {asset.title}
              </div>
              {asset.author && (
                <div className="mb-2 text-[11px] text-[var(--text-muted)]">
                  作者：{asset.author}
                </div>
              )}
              {asset.description && (
                <p className="lg-well mb-3 whitespace-pre-wrap rounded-xl p-2.5 text-[12px] leading-relaxed text-[var(--text-secondary)]">
                  {asset.description}
                </p>
              )}

              {asset.sourceUrl && (
                <a
                  href={asset.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="mb-4 flex items-center gap-1.5 text-[11px] text-[var(--accent-text)] hover:underline"
                >
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{asset.sourceUrl}</span>
                </a>
              )}

              {/* Per-Image Independent Tagging & Caption */}
              {isGroup && (
                <div className="mb-4 border-t border-[var(--border-hairline)] pt-3">
                  <div className="mb-2 flex items-center justify-between text-[11px] font-medium text-[var(--text-primary)]">
                    <span className="flex items-center gap-1.5">
                      <TagIcon className="h-3.5 w-3.5 text-[var(--accent)]" />
                      <span>
                        当前照片独立标签 ({safeIndex + 1}/{images.length})
                      </span>
                    </span>
                  </div>

                  {currentImg.tags && currentImg.tags.length > 0 && (
                    <div className="mb-2 flex flex-wrap gap-1">
                      {currentImg.tags.map((t) => (
                        <span
                          key={t.id}
                          className="inline-flex items-center gap-1 rounded-full bg-[var(--chip-bg)] px-2 py-0.5 text-[11px] text-[var(--text-primary)]"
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
                            className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                          >
                            <X className="h-2.5 w-2.5" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}

                  <form onSubmit={handleAddImageTag} className="mb-2 flex gap-1.5">
                    <input
                      value={imgTagDraft}
                      onChange={(e) => setImgTagDraft(e.target.value)}
                      placeholder="仅给当前这张照片加标签..."
                      className={`lg-well flex-1 px-2.5 py-1.5 text-xs text-[var(--text-primary)] placeholder-[var(--text-faint)] outline-none ${
                        isGlass ? 'rounded-full' : 'rounded-[5px]'
                      }`}
                    />
                    <button
                      type="submit"
                      className={`lg-btn-subtle flex h-7 w-7 items-center justify-center ${
                        isGlass ? 'rounded-full' : 'rounded-[5px]'
                      }`}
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
                    className={`lg-well w-full px-2.5 py-1.5 text-[11.5px] text-[var(--text-primary)] placeholder-[var(--text-faint)] outline-none ${
                      isGlass ? 'rounded-xl' : 'rounded-[5px]'
                    }`}
                  />

                  {currentImg.aiDescription && (
                    <div className="lg-well mt-2 rounded-xl p-2 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                      <div className="mb-0.5 flex items-center gap-1 text-[10.5px] text-[var(--accent-text)]">
                        <Sparkles className="h-3 w-3" />
                        <span>AI 画面特点</span>
                      </div>
                      {currentImg.aiDescription}
                    </div>
                  )}
                </div>
              )}

              {/* Asset / Whole-Group Tag Editor */}
              <div className="mb-4 border-t border-[var(--border-hairline)] pt-3">
                <div className="mb-2 flex items-center justify-between text-[11px] font-medium text-[var(--text-muted)]">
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
                      className="lg-btn-subtle rounded-full px-2 py-0.5 text-[10.5px]"
                    >
                      全组批量打标
                    </button>
                  )}
                </div>
                <div className="mb-2 flex flex-wrap gap-1">
                  {asset.tags.map((t) => (
                    <span
                      key={t.id}
                      className="inline-flex items-center gap-1 rounded-full bg-[var(--chip-bg)] px-2 py-0.5 text-[11px] text-[var(--text-primary)]"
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
                        className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      >
                        <X className="h-2.5 w-2.5" />
                      </button>
                    </span>
                  ))}
                </div>
                <form onSubmit={handleAddTag} className="flex gap-1.5">
                  <input
                    value={tagDraft}
                    onChange={(e) => setTagDraft(e.target.value)}
                    placeholder={isGroup ? '添加整组标签...' : '快速打标签...'}
                    className={`lg-well flex-1 px-2.5 py-1.5 text-xs text-[var(--text-primary)] placeholder-[var(--text-faint)] outline-none ${
                      isGlass ? 'rounded-full' : 'rounded-[5px]'
                    }`}
                  />
                  <button
                    type="submit"
                    className={`lg-btn-subtle flex h-7 w-7 items-center justify-center ${
                      isGlass ? 'rounded-full' : 'rounded-[5px]'
                    }`}
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </form>
              </div>

              {/* Current Image Group Actions */}
              {isGroup && !isOffline && (
                <div className="mt-auto space-y-2 border-t border-[var(--border-hairline)] pt-3">
                  {currentImg.id !== asset.coverImageId && (
                    <button
                      type="button"
                      onClick={async () => {
                        await api.updateAsset(asset.id, { coverImageId: currentImg.id });
                        await refreshAll();
                        notify('已将当前图片设为组图封面', 'success');
                      }}
                      className={`flex w-full items-center justify-center gap-1.5 bg-amber-500/18 py-2 font-medium text-amber-700 ring-1 ring-amber-500/40 transition-colors hover:bg-amber-500/28 dark:bg-amber-500/15 dark:text-amber-300 dark:hover:bg-amber-500/25 ${
                        isGlass ? 'rounded-full' : 'rounded-lg'
                      }`}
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
                    className={`lg-btn-subtle flex w-full items-center justify-center gap-1.5 py-2 ${
                      isGlass ? 'rounded-full' : 'rounded-lg'
                    }`}
                  >
                    <Split className="h-3.5 w-3.5" />
                    <span>将此图拆出为散图</span>
                  </button>
                </div>
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Mobile Liquid Glass Bottom Info Sheet (< 768px) */}
      {showMobileInfo && (
        <div
          onClick={() => setShowMobileInfo(false)}
          className="fixed inset-0 z-[60] flex items-end bg-black/35 backdrop-blur-[2px] md:hidden"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="lg-popover lg-float-in pb-safe relative max-h-[72vh] w-full overflow-y-auto rounded-t-[26px] p-4 text-xs text-[var(--text-primary)]"
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[var(--border-subtle)]" />
            <div className="mb-1 flex items-start justify-between gap-2">
              <div className="text-[14px] font-semibold text-[var(--text-primary)]">
                {asset.title || '未命名'}
              </div>
              <button
                type="button"
                onClick={() => setShowMobileInfo(false)}
                className="rounded-full p-1 text-[var(--text-muted)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mb-2.5 flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-muted)]">
              {asset.author && <span>作者：{asset.author}</span>}
              {currentImg.width > 0 && (
                <span className="tabular-nums">
                  {currentImg.width} × {currentImg.height} · {currentImg.ext}
                </span>
              )}
            </div>

            {/* Clickable Dominant Color Palette Bar (1-tap search similar colors!) */}
            {asset.dominantColors.length > 0 && (
              <div className="mb-3">
                <div className="mb-1 text-[10.5px] text-[var(--text-muted)]">
                  主色板（点击按相近色调搜图）
                </div>
                <div className="flex h-3.5 w-full overflow-hidden rounded-full border border-[var(--border-subtle)]">
                  {asset.dominantColors.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => {
                        setFilterColor(hex);
                        closeLightbox();
                      }}
                      className="h-full flex-1"
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>
            )}

            {asset.description && (
              <p className="lg-well mb-3 whitespace-pre-wrap rounded-2xl p-3 text-[12px] leading-relaxed text-[var(--text-secondary)]">
                {asset.description}
              </p>
            )}

            {asset.sourceUrl && (
              <a
                href={asset.sourceUrl}
                target="_blank"
                rel="noreferrer"
                className="mb-3 flex items-center gap-1.5 text-[11.5px] text-[var(--accent-text)]"
              >
                <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{asset.sourceUrl}</span>
              </a>
            )}

            {/* Current photo independent tags + caption */}
            {isGroup && (currentImg.tags?.length > 0 || currentImg.caption) && (
              <div className="mb-3 border-t border-[var(--border-hairline)] pt-2.5">
                <div className="mb-1.5 text-[11px] font-medium text-[var(--text-muted)]">
                  第 {safeIndex + 1} 张照片备注与标签
                </div>
                {currentImg.caption && (
                  <div className="mb-1.5 text-[11.5px] text-[var(--text-secondary)]">
                    {currentImg.caption}
                  </div>
                )}
                {currentImg.tags?.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {currentImg.tags.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          toggleFilterTag(t.id);
                          closeLightbox();
                        }}
                        className="inline-flex items-center gap-1 rounded-full bg-[var(--chip-bg)] px-2.5 py-0.5 text-[11px] text-[var(--text-primary)]"
                      >
                        <span
                          className="h-1.5 w-1.5 rounded-full"
                          style={{ backgroundColor: t.color || '#8B909B' }}
                        />
                        <span>{t.name}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Whole-group clickable tags */}
            {asset.tags.length > 0 && (
              <div className="border-t border-[var(--border-hairline)] pt-2.5">
                <div className="mb-1.5 text-[11px] font-medium text-[var(--text-muted)]">
                  {isGroup ? '整组标签（点击筛选同类）' : '标签（点击筛选同类）'}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {asset.tags.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        toggleFilterTag(t.id);
                        closeLightbox();
                      }}
                      className="inline-flex items-center gap-1 rounded-full bg-[var(--chip-bg)] px-2.5 py-1 text-[11.5px] text-[var(--text-primary)]"
                    >
                      <span
                        className="h-1.5 w-1.5 rounded-full"
                        style={{ backgroundColor: t.color || '#8B909B' }}
                      />
                      <span>{t.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
