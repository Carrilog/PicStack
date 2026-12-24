import React, { useState, useRef } from 'react';
import { Layers, Sparkles } from 'lucide-react';
import { useLibraryStore } from '../store/useLibraryStore';
import { useOfflineMediaSrc } from '../utils/offlineMedia';
import type { AssetItem } from '../types';

interface StackCardProps {
  asset: AssetItem;
  selected: boolean;
  uniformAspect?: boolean;
  showMeta?: boolean;
  draggableCard?: boolean;
  onSelect: (e: React.MouseEvent) => void;
  onOpen: (imageIndex?: number) => void;
  onContextMenu?: (e: React.MouseEvent) => void;
  onDropMerge?: (sourceAssetId: string, targetAssetId: string) => void;
}

export const StackCard: React.FC<StackCardProps> = ({
  asset,
  selected,
  uniformAspect = false,
  showMeta = true,
  draggableCard = true,
  onSelect,
  onOpen,
  onContextMenu,
  onDropMerge,
}) => {
  const uiTheme = useLibraryStore((s) => s.uiTheme);
  const isOffline = useLibraryStore((s) => s.isOffline);
  const isGlass = uiTheme !== 'classic-dark';
  const isLight = uiTheme === 'glass-light';

  const [hovered, setHovered] = useState(false);
  const [scrubIndex, setScrubIndex] = useState<number | null>(null);
  const [isDragTarget, setIsDragTarget] = useState(false);
  const coverBoxRef = useRef<HTMLDivElement>(null);

  const isGroup = asset.isGroup && asset.images.length > 1;
  const images = asset.images;

  const orderedImages = React.useMemo(() => {
    if (!images.length) return [];
    if (!asset.coverImageId) return images;
    const coverIdx = images.findIndex((i) => i.id === asset.coverImageId);
    if (coverIdx <= 0) return images;
    return [images[coverIdx], ...images.slice(0, coverIdx), ...images.slice(coverIdx + 1)];
  }, [images, asset.coverImageId]);

  const frontIndex = scrubIndex !== null ? scrubIndex : 0;
  const frontImage = orderedImages[frontIndex] || orderedImages[0] || null;
  const backImage1 = orderedImages[1] || null;
  const backImage2 = orderedImages[2] || null;

  const frontMedia = useOfflineMediaSrc(frontImage?.thumbUrl, isOffline);
  const back1Media = useOfflineMediaSrc(backImage1?.thumbUrl, isOffline);
  const back2Media = useOfflineMediaSrc(backImage2?.thumbUrl, isOffline);

  const aspectRatio = React.useMemo(() => {
    if (uniformAspect) return 0.82;
    const cover = orderedImages[0];
    if (cover && cover.width > 0 && cover.height > 0) {
      const ratio = cover.width / cover.height;
      return Math.max(0.54, Math.min(1.7, ratio));
    }
    return 0.78;
  }, [uniformAspect, orderedImages]);

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isGroup || orderedImages.length <= 1 || !coverBoxRef.current) return;
    const rect = coverBoxRef.current.getBoundingClientRect();
    const relX = Math.max(0, Math.min(0.999, (e.clientX - rect.left) / rect.width));
    const idx = Math.floor(relX * orderedImages.length);
    if (idx !== scrubIndex) {
      setScrubIndex(idx);
    }
  };

  const handleMouseLeave = () => {
    setHovered(false);
    setScrubIndex(null);
  };

  const handleDragStart = (e: React.DragEvent) => {
    if (!draggableCard) return;
    e.dataTransfer.setData('application/x-picstack-asset', asset.id);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e: React.DragEvent) => {
    if (e.dataTransfer.types.includes('application/x-picstack-asset')) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      if (!isDragTarget) setIsDragTarget(true);
    }
  };

  const handleDragLeave = () => {
    if (isDragTarget) setIsDragTarget(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    const sourceId = e.dataTransfer.getData('application/x-picstack-asset');
    setIsDragTarget(false);
    if (sourceId && sourceId !== asset.id && onDropMerge) {
      e.preventDefault();
      e.stopPropagation();
      onDropMerge(sourceId, asset.id);
    }
  };

  const dimsLabel =
    frontImage && frontImage.width && frontImage.height
      ? `${frontImage.width} × ${frontImage.height}`
      : '';

  const cardRadius = isGlass ? 'rounded-[11px]' : 'rounded-[4px]';

  return (
    <div
      className="group relative flex flex-col select-none"
      draggable={draggableCard}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      onClick={onSelect}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onOpen(frontIndex);
      }}
      onContextMenu={onContextMenu}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={handleMouseLeave}
    >
      {/* Photo Frame — tight subtle padding on groups for authentic physical print stack */}
      <div className={`relative w-full ${isGroup ? 'px-2 pt-1.5 pb-2' : 'p-0'}`}>
        <div
          ref={coverBoxRef}
          onMouseMove={handleMouseMove}
          className="relative w-full cursor-pointer"
          style={{ aspectRatio: String(aspectRatio) }}
        >
          {/* Back Print Layer 2 (3rd photo peeking out cleanly) */}
          {isGroup && backImage2 && (
            <div
              className={`stack-layer-transition pointer-events-none absolute inset-0 overflow-hidden border ${cardRadius}`}
              style={{
                backgroundColor: 'var(--card-back-bg)',
                borderColor: 'var(--card-border)',
                boxShadow: 'var(--card-shadow)',
                transform: hovered
                  ? 'translate(7px, 2px) rotate(5.6deg) scale(0.965)'
                  : 'translate(5px, 2px) rotate(3.6deg) scale(0.972)',
                zIndex: 1,
                filter: isLight
                  ? hovered
                    ? 'brightness(0.96)'
                    : 'brightness(0.91)'
                  : hovered
                    ? 'brightness(0.84)'
                    : 'brightness(0.74)',
              }}
            >
              <img
                src={back2Media.src}
                alt=""
                loading="lazy"
                draggable={false}
                onError={back2Media.handleMediaError}
                className="h-full w-full object-cover"
              />
            </div>
          )}

          {/* Back Print Layer 1 (2nd photo peeking out behind front cover) */}
          {isGroup && backImage1 && (
            <div
              className={`stack-layer-transition pointer-events-none absolute inset-0 overflow-hidden border ${cardRadius}`}
              style={{
                backgroundColor: 'var(--card-back-bg)',
                borderColor: 'var(--card-group-border)',
                boxShadow: 'var(--card-shadow)',
                transform: hovered
                  ? 'translate(-7px, 2px) rotate(-5.2deg) scale(0.978)'
                  : 'translate(-4px, 2px) rotate(-2.9deg) scale(0.985)',
                zIndex: 2,
                filter: isLight
                  ? hovered
                    ? 'brightness(0.98)'
                    : 'brightness(0.95)'
                  : hovered
                    ? 'brightness(0.92)'
                    : 'brightness(0.84)',
              }}
            >
              <img
                src={back1Media.src}
                alt=""
                loading="lazy"
                draggable={false}
                onError={back1Media.handleMediaError}
                className="h-full w-full object-cover"
              />
            </div>
          )}

          {/* Front Cover Print */}
          <div
            className={`stack-layer-transition relative z-10 h-full w-full overflow-hidden border ${cardRadius} ${
              isDragTarget
                ? 'scale-[1.02] border-[var(--accent)] ring-2 ring-[var(--accent)] shadow-[0_0_26px_rgba(10,132,255,0.5)]'
                : selected
                  ? 'eagle-selected-ring border-transparent'
                  : isGlass
                    ? 'group-hover:-translate-y-[1.5px]'
                    : ''
            }`}
            style={
              !isDragTarget && !selected
                ? {
                    backgroundColor: 'var(--card-frame-bg)',
                    borderColor: hovered
                      ? 'var(--card-hover-border)'
                      : isGroup
                        ? 'var(--card-group-border)'
                        : 'var(--card-border)',
                    boxShadow: isGroup ? 'var(--card-group-shadow)' : 'var(--card-shadow)',
                  }
                : { backgroundColor: 'var(--card-frame-bg)' }
            }
          >
            {frontImage ? (
              <img
                src={frontMedia.src}
                alt={asset.title}
                loading="lazy"
                draggable={false}
                onError={frontMedia.handleMediaError}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-[11px] text-[var(--text-faint)]">
                无预览
              </div>
            )}

            {/* Subtle top glass specular glint on hover in Liquid Glass mode */}
            {isGlass && (
              <div className="pointer-events-none absolute inset-x-0 top-0 h-10 bg-gradient-to-b from-white/15 to-transparent opacity-0 transition-opacity duration-200 group-hover:opacity-100" />
            )}

            {/* Ultra-subtle format tag for single images */}
            {!isGroup && frontImage?.ext && (
              <span
                className={`pointer-events-none absolute top-2 left-2 px-1.5 py-[1.5px] text-[9.5px] font-medium tracking-wider opacity-0 transition-opacity group-hover:opacity-100 ${
                  isGlass
                    ? 'lg-photo-badge rounded-full px-2'
                    : 'rounded-[3px] bg-black/45 text-white/85 backdrop-blur-sm'
                }`}
              >
                {frontImage.ext}
              </span>
            )}

            {/* Sculpted Liquid Glass Stack Counter Droplet */}
            {isGroup && (
              <div
                className={`pointer-events-none absolute top-2 right-2 flex items-center gap-1 text-[10px] font-medium ${
                  isGlass
                    ? 'lg-photo-badge rounded-full px-2 py-[2px]'
                    : 'rounded-[4px] bg-black/58 px-1.5 py-[2px] text-white/95 backdrop-blur-md'
                }`}
              >
                <Layers className="h-[10px] w-[10px] text-white/85" strokeWidth={2} />
                <span className="tabular-nums">
                  {scrubIndex !== null
                    ? `${scrubIndex + 1}/${orderedImages.length}`
                    : `${orderedImages.length}`}
                </span>
              </div>
            )}

            {/* Whisper-thin Bottom Scrub Indicator Bars on Hover */}
            {isGroup && (
              <div
                className={`pointer-events-none absolute inset-x-2 bottom-2 flex gap-[3px] transition-opacity duration-150 ${
                  hovered ? 'opacity-100' : 'opacity-0'
                }`}
              >
                {orderedImages.slice(0, 12).map((img, idx) => (
                  <div
                    key={img.id}
                    className={`h-[2.5px] flex-1 rounded-full shadow-sm transition-colors ${
                      idx === frontIndex ? 'bg-white' : 'bg-white/35'
                    }`}
                  />
                ))}
              </div>
            )}

            {/* Drag-to-stack drop overlay */}
            {isDragTarget && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#0A84FF]/30 backdrop-blur-[3px]">
                <div className="lg-photo-badge flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-medium text-white">
                  <Sparkles className="h-3 w-3 text-[#7CC4FF]" />
                  <span>松开叠加为组图</span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Pure Minimal Metadata underneath */}
      {showMeta && (
        <div className="mt-2 px-1 text-center">
          <div
            className={`truncate text-[12px] leading-[1.35] ${
              selected
                ? 'font-medium text-[var(--accent-text)]'
                : 'text-[var(--text-primary)]'
            }`}
            title={asset.title}
          >
            {asset.title || '未命名'}
          </div>
          <div className="mt-0.5 text-[11px] leading-tight text-[var(--text-muted)] tabular-nums">
            {isGroup
              ? `${asset.imageCount} 张组图${dimsLabel ? ` · ${dimsLabel}` : ''}`
              : dimsLabel}
          </div>
        </div>
      )}
    </div>
  );
};
