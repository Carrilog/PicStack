import React, { useState, useRef } from 'react';
import { Layers, Sparkles } from 'lucide-react';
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
              className="stack-layer-transition pointer-events-none absolute inset-0 overflow-hidden rounded-[4px] border border-white/[0.14] bg-[#22242A] shadow-[0_6px_16px_rgba(0,0,0,0.55)]"
              style={{
                transform: hovered
                  ? 'translate(7px, 2px) rotate(5.6deg) scale(0.965)'
                  : 'translate(5px, 2px) rotate(3.6deg) scale(0.972)',
                zIndex: 1,
                filter: hovered ? 'brightness(0.84)' : 'brightness(0.74)',
              }}
            >
              <img
                src={backImage2.thumbUrl}
                alt=""
                loading="lazy"
                draggable={false}
                className="h-full w-full object-cover"
              />
            </div>
          )}

          {/* Back Print Layer 1 (2nd photo peeking out behind front cover) */}
          {isGroup && backImage1 && (
            <div
              className="stack-layer-transition pointer-events-none absolute inset-0 overflow-hidden rounded-[4px] border border-white/[0.18] bg-[#25272E] shadow-[0_6px_16px_rgba(0,0,0,0.55)]"
              style={{
                transform: hovered
                  ? 'translate(-7px, 2px) rotate(-5.2deg) scale(0.978)'
                  : 'translate(-4px, 2px) rotate(-2.9deg) scale(0.985)',
                zIndex: 2,
                filter: hovered ? 'brightness(0.92)' : 'brightness(0.84)',
              }}
            >
              <img
                src={backImage1.thumbUrl}
                alt=""
                loading="lazy"
                draggable={false}
                className="h-full w-full object-cover"
              />
            </div>
          )}

          {/* Front Cover Print */}
          <div
            className={`stack-layer-transition relative z-10 h-full w-full overflow-hidden rounded-[4px] bg-[#1E2025] ${
              isDragTarget
                ? 'ring-2 ring-[#0A84FF] shadow-[0_0_24px_rgba(10,132,255,0.5)] scale-[1.02]'
                : selected
                  ? 'eagle-selected-ring'
                  : isGroup
                    ? 'border border-white/[0.2] shadow-[0_8px_22px_rgba(0,0,0,0.55)]'
                    : 'border border-white/[0.06] hover:border-white/[0.18] shadow-[0_3px_10px_rgba(0,0,0,0.3)]'
            }`}
          >
            {frontImage ? (
              <img
                src={frontImage.thumbUrl}
                alt={asset.title}
                loading="lazy"
                draggable={false}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-[11px] text-[#5C616B]">
                无预览
              </div>
            )}

            {/* Ultra-subtle format tag for single images (matches Eagle screenshot!) */}
            {!isGroup && frontImage?.ext && (
              <span className="pointer-events-none absolute top-1.5 left-1.5 rounded-[3px] bg-black/45 px-1.5 py-[1px] text-[9.5px] font-medium tracking-wider text-white/85 backdrop-blur-sm opacity-0 transition-opacity group-hover:opacity-100">
                {frontImage.ext}
              </span>
            )}

            {/* Minimal Frosted Stack Counter Pill */}
            {isGroup && (
              <div className="pointer-events-none absolute top-1.5 right-1.5 flex items-center gap-1 rounded-[4px] bg-black/58 px-1.5 py-[2px] text-[10px] font-medium text-white/95 backdrop-blur-md">
                <Layers className="h-[10px] w-[10px] text-white/80" strokeWidth={2} />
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
                className={`pointer-events-none absolute inset-x-1.5 bottom-1.5 flex gap-[3px] transition-opacity duration-150 ${
                  hovered ? 'opacity-100' : 'opacity-0'
                }`}
              >
                {orderedImages.slice(0, 12).map((img, idx) => (
                  <div
                    key={img.id}
                    className={`h-[2px] flex-1 rounded-full transition-colors ${
                      idx === frontIndex ? 'bg-white' : 'bg-white/30'
                    }`}
                  />
                ))}
              </div>
            )}

            {/* Drag-to-stack drop overlay */}
            {isDragTarget && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#0A84FF]/30 backdrop-blur-[2px]">
                <div className="flex items-center gap-1.5 rounded-full bg-[#141518]/92 px-3 py-1 text-[11px] font-medium text-white shadow-lg ring-1 ring-white/20">
                  <Sparkles className="h-3 w-3 text-[#60A5FA]" />
                  <span>松开叠加为组图</span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Pure Eagle-style Minimal Metadata underneath */}
      {showMeta && (
        <div className="mt-1.5 px-1 text-center">
          <div
            className={`truncate text-[12px] leading-[1.35] ${
              selected ? 'text-[#4DA3FF] font-medium' : 'text-[#D6D9E0]'
            }`}
            title={asset.title}
          >
            {asset.title || '未命名'}
          </div>
          <div className="mt-0.5 text-[11px] leading-tight text-[#666B75] tabular-nums">
            {isGroup
              ? `${asset.imageCount} 张组图${dimsLabel ? ` · ${dimsLabel}` : ''}`
              : dimsLabel}
          </div>
        </div>
      )}
    </div>
  );
};
