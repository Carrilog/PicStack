import React, { useMemo, useRef, useState, useEffect } from 'react';
import {
  Layers,
  Upload,
  FolderInput,
  Trash2,
  RotateCcw,
  Split,
  Maximize2,
  Sparkles,
  Tag,
  X,
} from 'lucide-react';
import { useLibraryStore } from '../store/useLibraryStore';
import { api } from '../api/client';
import { StackCard } from './StackCard';
import type { AssetItem } from '../types';

interface ContextMenuState {
  x: number;
  y: number;
  asset: AssetItem;
}

interface MarqueeRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export const MasonryView: React.FC = () => {
  const {
    assets,
    activeView,
    displayMode,
    cardScale,
    selectedIds,
    folders,
    selectOnly,
    setSelectedIds,
    toggleSelect,
    selectRange,
    clearSelection,
    openLightbox,
    mergeTwoAssets,
    mergeSelectedIntoGroup,
    dissolveAssetGroup,
    moveAssetsToFolder,
    setUploadModalFiles,
    setTagModalTarget,
    refreshAll,
    notify,
  } = useLibraryStore();

  const containerRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState(960);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const [marquee, setMarquee] = useState<MarqueeRect | null>(null);
  const justFinishedMarqueeRef = useRef(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setContainerWidth(entry.contentRect.width);
      }
    });
    ro.observe(el);
    setContainerWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const close = () => setContextMenu(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, []);

  const gap = 22;
  const paddingX = 28;
  const colCount = Math.max(
    2,
    Math.floor((containerWidth - paddingX * 2 + gap) / (cardScale + gap))
  );

  const masonryColumns = useMemo(() => {
    const cols: AssetItem[][] = Array.from({ length: colCount }, () => []);
    const heights = new Array<number>(colCount).fill(0);

    for (const asset of assets) {
      let minIdx = 0;
      for (let i = 1; i < colCount; i++) {
        if (heights[i] < heights[minIdx]) minIdx = i;
      }
      cols[minIdx].push(asset);

      const cover = asset.coverImage || asset.images[0];
      const ratio =
        cover && cover.width > 0 && cover.height > 0
          ? Math.max(0.54, Math.min(1.7, cover.width / cover.height))
          : 0.78;
      heights[minIdx] += cardScale / ratio + 52;
    }
    return cols;
  }, [assets, colCount, cardScale]);

  // Left-click hold + drag rubber-band marquee selection across central canvas!
  const handleContainerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    // Allow normal click / drag-to-stack when starting directly on a card's image or interactive control
    if (target.closest('[data-card-interactive="true"]') || target.closest('button, a, input, select')) {
      return;
    }

    const container = containerRef.current;
    if (!container) return;

    const containerRect = container.getBoundingClientRect();
    const startX = e.clientX - containerRect.left + container.scrollLeft;
    const startY = e.clientY - containerRect.top + container.scrollTop;
    const additive = e.metaKey || e.ctrlKey || e.shiftKey;
    const initialSelection = additive ? [...useLibraryStore.getState().selectedIds] : [];
    let isBoxActive = false;

    const onMove = (ev: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      const curX = ev.clientX - rect.left + container.scrollLeft;
      const curY = ev.clientY - rect.top + container.scrollTop;
      const dx = curX - startX;
      const dy = curY - startY;

      if (!isBoxActive && Math.hypot(dx, dy) < 5) return;
      isBoxActive = true;

      const left = Math.min(startX, curX);
      const top = Math.min(startY, curY);
      const width = Math.abs(dx);
      const height = Math.abs(dy);
      setMarquee({ left, top, width, height });

      // Viewport-space intersection box for crisp real-time hit testing
      const boxLeft = rect.left + left - container.scrollLeft;
      const boxTop = rect.top + top - container.scrollTop;
      const boxRight = boxLeft + width;
      const boxBottom = boxTop + height;

      const hitIds = new Set<string>(initialSelection);
      const cardEls = container.querySelectorAll<HTMLElement>('[data-asset-id]');
      cardEls.forEach((el) => {
        const cr = el.getBoundingClientRect();
        const intersects =
          cr.right >= boxLeft &&
          cr.left <= boxRight &&
          cr.bottom >= boxTop &&
          cr.top <= boxBottom;
        const id = el.dataset.assetId;
        if (intersects && id) hitIds.add(id);
      });
      setSelectedIds([...hitIds]);
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (isBoxActive) {
        justFinishedMarqueeRef.current = true;
        setMarquee(null);
        setTimeout(() => {
          justFinishedMarqueeRef.current = false;
        }, 60);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleCardSelect = (asset: AssetItem, e: React.MouseEvent) => {
    e.stopPropagation();
    if (e.shiftKey) {
      selectRange(asset.id);
    } else if (e.metaKey || e.ctrlKey) {
      toggleSelect(asset.id);
    } else {
      selectOnly(asset.id);
    }
  };

  const handleTrashSelected = async (targetAsset: AssetItem) => {
    const ids = selectedIds.includes(targetAsset.id) ? selectedIds : [targetAsset.id];
    setContextMenu(null);
    try {
      if (activeView === 'trash') {
        await api.batchAssets({ assetIds: ids, action: 'delete_permanent' });
        notify(`已彻底删除 ${ids.length} 项素材`, 'info');
      } else {
        await api.batchAssets({ assetIds: ids, action: 'trash' });
        notify(`已移入回收站`, 'info');
      }
      await refreshAll();
    } catch (err: any) {
      notify(err.message || '操作失败', 'error');
    }
  };

  const handleRestoreSelected = async (targetAsset: AssetItem) => {
    const ids = selectedIds.includes(targetAsset.id) ? selectedIds : [targetAsset.id];
    setContextMenu(null);
    try {
      await api.batchAssets({ assetIds: ids, action: 'restore' });
      await refreshAll();
      notify(`已恢复 ${ids.length} 项素材`, 'success');
    } catch (err: any) {
      notify(err.message || '恢复失败', 'error');
    }
  };

  const handleFileDragOver = (e: React.DragEvent) => {
    if (e.dataTransfer.types.includes('Files')) {
      e.preventDefault();
      setIsDraggingFiles(true);
    }
  };

  const handleFileDrop = (e: React.DragEvent) => {
    if (e.dataTransfer.types.includes('Files')) {
      e.preventDefault();
      setIsDraggingFiles(false);
      const dropped = Array.from(e.dataTransfer.files).filter((f) =>
        f.type.startsWith('image/')
      );
      if (dropped.length > 0) {
        setUploadModalFiles(dropped);
      }
    }
  };

  if (assets.length === 0) {
    return (
      <div
        ref={containerRef}
        onDragOver={handleFileDragOver}
        onDragLeave={() => setIsDraggingFiles(false)}
        onDrop={handleFileDrop}
        className={`relative flex flex-1 flex-col items-center justify-center p-8 text-center transition-colors ${
          isDraggingFiles ? 'bg-[#0A84FF]/[0.06]' : 'bg-[#141517]'
        }`}
      >
        <div className="relative mb-5 h-16 w-14">
          <div className="absolute inset-0 translate-x-[5px] translate-y-[2px] rotate-[6deg] rounded-[5px] border border-white/[0.1] bg-white/[0.02]" />
          <div className="absolute inset-0 -translate-x-[5px] translate-y-[2px] -rotate-[5deg] rounded-[5px] border border-white/[0.12] bg-white/[0.03]" />
          <div className="relative flex h-full w-full items-center justify-center rounded-[5px] border border-white/[0.18] bg-[#1C1D20]">
            <Layers className="h-5 w-5 text-[#7A808C]" strokeWidth={1.5} />
          </div>
        </div>

        <h2 className="text-[14px] font-medium text-[#D8DBE2]">
          {activeView === 'trash' ? '回收站为空' : '拖入图片，或通过浏览器插件收藏组图'}
        </h2>
        <p className="mt-1.5 max-w-sm text-[12px] leading-relaxed text-[#656A75]">
          {activeView === 'trash'
            ? '删除的图片与叠图会保留在此处，随时可恢复。'
            : '一次拖入多张照片即可打包为叠加组图；也可在小红书帖子中使用扩展一键存图。'}
        </p>

        {activeView !== 'trash' && (
          <label className="mt-5 flex cursor-pointer items-center gap-1.5 rounded-[7px] border border-white/[0.1] bg-white/[0.06] px-3.5 py-1.5 text-[12px] font-medium text-[#E5E7EB] transition-colors hover:bg-white/[0.11] hover:text-white">
            <Upload className="h-3.5 w-3.5 text-[#9CA3AF]" strokeWidth={1.7} />
            <span>选择本地图片</span>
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
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      onPointerDown={handleContainerPointerDown}
      onClick={() => {
        if (!justFinishedMarqueeRef.current) clearSelection();
      }}
      onDragOver={handleFileDragOver}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDraggingFiles(false);
      }}
      onDrop={handleFileDrop}
      className="relative flex-1 overflow-y-auto bg-[#141517] px-7 py-6 select-none"
    >
      {/* Marquee Selection Box (macOS Finder / Eagle rubber-band!) */}
      {marquee && (
        <div
          className="pointer-events-none absolute z-40 rounded-[3px] border border-[#0A84FF]/90 bg-[#0A84FF]/15"
          style={{
            left: `${marquee.left}px`,
            top: `${marquee.top}px`,
            width: `${marquee.width}px`,
            height: `${marquee.height}px`,
          }}
        />
      )}

      {/* Trash Banner */}
      {activeView === 'trash' && (
        <div className="mb-5 flex items-center justify-between rounded-lg border border-white/[0.08] bg-[#1C1D20] px-3.5 py-2 text-[12px] text-[#B4B8C2]">
          <span>回收站中的素材可右键恢复，或一键彻底清空。</span>
          <button
            type="button"
            onClick={async (e) => {
              e.stopPropagation();
              if (!window.confirm('确定永久清空回收站吗？此操作无法撤销。')) return;
              await api.emptyTrash();
              await refreshAll();
              notify('已清空回收站', 'info');
            }}
            className="rounded-[5px] bg-rose-500/85 px-2.5 py-1 text-[11.5px] font-medium text-white hover:bg-rose-500"
          >
            清空回收站
          </button>
        </div>
      )}

      {/* Drag Files Drop Curtain */}
      {isDraggingFiles && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-2.5 rounded-xl border border-dashed border-white/30 bg-[#1C1D20]/95 px-10 py-8 shadow-2xl">
            <Sparkles className="h-7 w-7 text-[#0A84FF]" strokeWidth={1.6} />
            <div className="text-[14px] font-medium text-white">松开导入到当前视图</div>
            <div className="text-[12px] text-[#8E939F]">
              多张图片可选择打包存为叠图组图或分别保存
            </div>
          </div>
        </div>
      )}

      {/* Grid Mode OR Balanced Waterfall Masonry Mode */}
      {displayMode === 'grid' ? (
        <div
          className="grid gap-6"
          style={{
            gridTemplateColumns: `repeat(${colCount}, minmax(0, 1fr))`,
          }}
        >
          {assets.map((asset) => (
            <div key={asset.id} data-asset-id={asset.id} data-card-interactive="true">
              <StackCard
                asset={asset}
                uniformAspect
                selected={selectedIds.includes(asset.id)}
                onSelect={(e) => handleCardSelect(asset, e)}
                onOpen={(idx) => openLightbox(asset.id, idx)}
                onDropMerge={(src, dst) => void mergeTwoAssets(src, dst)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  if (!selectedIds.includes(asset.id)) selectOnly(asset.id);
                  setContextMenu({ x: e.clientX, y: e.clientY, asset });
                }}
              />
            </div>
          ))}
        </div>
      ) : (
        <div className="flex items-start" style={{ gap: `${gap}px` }}>
          {masonryColumns.map((col, colIdx) => (
            <div
              key={colIdx}
              className="flex min-w-0 flex-1 flex-col"
              style={{ gap: `${gap}px` }}
            >
              {col.map((asset) => (
                <div key={asset.id} data-asset-id={asset.id} data-card-interactive="true">
                  <StackCard
                    asset={asset}
                    selected={selectedIds.includes(asset.id)}
                    onSelect={(e) => handleCardSelect(asset, e)}
                    onOpen={(idx) => openLightbox(asset.id, idx)}
                    onDropMerge={(src, dst) => void mergeTwoAssets(src, dst)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      if (!selectedIds.includes(asset.id)) selectOnly(asset.id);
                      setContextMenu({ x: e.clientX, y: e.clientY, asset });
                    }}
                  />
                </div>
              ))}
            </div>
          ))}
        </div>
      )}

      {/* Floating Multi-Selection Batch Action Bar (appears after box-selecting 2+ photos!) */}
      {selectedIds.length >= 2 && activeView !== 'trash' && (
        <div
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          className="fixed bottom-6 left-1/2 z-40 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-white/[0.12] bg-[#1F2127]/95 px-2.5 py-1.5 text-[12px] text-[#E5E7EB] shadow-2xl backdrop-blur-xl"
        >
          <span className="px-2 text-[11.5px] font-medium text-[#9CA3AF] tabular-nums">
            已选 {selectedIds.length} 项
          </span>
          <button
            type="button"
            onClick={() => void mergeSelectedIntoGroup()}
            className="flex items-center gap-1.5 rounded-full bg-[#0A84FF] px-3 py-1 text-[11.5px] font-medium text-white hover:bg-[#0071E3]"
          >
            <Layers className="h-3.5 w-3.5" />
            <span>制作组图</span>
          </button>
          <button
            type="button"
            onClick={() =>
              setTagModalTarget({
                type: 'assets',
                assetIds: selectedIds,
              })
            }
            className="flex items-center gap-1.5 rounded-full bg-white/[0.08] px-3 py-1 text-[11.5px] text-[#E5E7EB] hover:bg-white/[0.16]"
          >
            <Tag className="h-3.5 w-3.5" />
            <span>批量打标签</span>
          </button>
          <button
            type="button"
            onClick={clearSelection}
            title="取消选择"
            className="ml-0.5 rounded-full p-1 text-[#8E939F] hover:bg-white/[0.08] hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Native macOS Context Menu */}
      {contextMenu && (
        <div
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          style={{
            left: Math.min(contextMenu.x, window.innerWidth - 210),
            top: Math.min(contextMenu.y, window.innerHeight - 300),
          }}
          className="fixed z-50 w-52 rounded-lg border border-white/[0.11] bg-[#24262B]/96 p-1 text-[12px] text-[#E5E7EB] shadow-2xl backdrop-blur-xl"
        >
          <button
            type="button"
            onClick={() => {
              openLightbox(contextMenu.asset.id, 0);
              setContextMenu(null);
            }}
            className="flex w-full items-center gap-2 rounded-[5px] px-2.5 py-1.5 hover:bg-white/[0.08]"
          >
            <Maximize2 className="h-3.5 w-3.5 text-[#8E939F]" />
            <span>{contextMenu.asset.isGroup ? '打开组图灯箱' : '查看大图'}</span>
          </button>

          {selectedIds.length >= 2 && activeView !== 'trash' && (
            <button
              type="button"
              onClick={() => {
                setContextMenu(null);
                void mergeSelectedIntoGroup(contextMenu.asset.id);
              }}
              className="flex w-full items-center gap-2 rounded-[5px] px-2.5 py-1.5 text-[#4DA3FF] hover:bg-[#0A84FF]/15"
            >
              <Layers className="h-3.5 w-3.5" />
              <span>合并所选 {selectedIds.length} 项为叠图</span>
            </button>
          )}

          {activeView !== 'trash' && (
            <button
              type="button"
              onClick={() => {
                const ids = selectedIds.includes(contextMenu.asset.id)
                  ? selectedIds
                  : [contextMenu.asset.id];
                setContextMenu(null);
                setTagModalTarget({ type: 'assets', assetIds: ids });
              }}
              className="flex w-full items-center gap-2 rounded-[5px] px-2.5 py-1.5 hover:bg-white/[0.08]"
            >
              <Tag className="h-3.5 w-3.5 text-[#8E939F]" />
              <span>
                {selectedIds.length >= 2
                  ? `批量添加标签 (${selectedIds.length} 项)…`
                  : '添加标签…'}
              </span>
            </button>
          )}

          {contextMenu.asset.isGroup && activeView !== 'trash' && (
            <button
              type="button"
              onClick={() => {
                setContextMenu(null);
                void dissolveAssetGroup(contextMenu.asset.id);
              }}
              className="flex w-full items-center gap-2 rounded-[5px] px-2.5 py-1.5 hover:bg-white/[0.08]"
            >
              <Split className="h-3.5 w-3.5 text-[#8E939F]" />
              <span>解散为 {contextMenu.asset.imageCount} 张散图</span>
            </button>
          )}

          {activeView !== 'trash' && folders.length > 0 && (
            <div className="my-1 border-t border-white/[0.08] pt-1">
              <div className="px-2.5 py-1 text-[10.5px] text-[#6A6F7A]">移至文件夹</div>
              <div className="max-h-32 overflow-y-auto">
                {folders.slice(0, 8).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      const ids = selectedIds.includes(contextMenu.asset.id)
                        ? selectedIds
                        : [contextMenu.asset.id];
                      setContextMenu(null);
                      void moveAssetsToFolder(ids, f.id);
                    }}
                    className="flex w-full items-center gap-2 rounded-[5px] px-2.5 py-1 hover:bg-white/[0.08]"
                  >
                    <FolderInput className="h-3.5 w-3.5 shrink-0 text-[#7E8490]" />
                    <span className="truncate">{f.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="my-1 border-t border-white/[0.08] pt-1">
            {activeView === 'trash' ? (
              <>
                <button
                  type="button"
                  onClick={() => void handleRestoreSelected(contextMenu.asset)}
                  className="flex w-full items-center gap-2 rounded-[5px] px-2.5 py-1.5 text-emerald-400 hover:bg-emerald-500/15"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>恢复</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleTrashSelected(contextMenu.asset)}
                  className="flex w-full items-center gap-2 rounded-[5px] px-2.5 py-1.5 text-rose-400 hover:bg-rose-500/15"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>彻底删除</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => void handleTrashSelected(contextMenu.asset)}
                className="flex w-full items-center gap-2 rounded-[5px] px-2.5 py-1.5 text-rose-400 hover:bg-rose-500/15"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>移入回收站</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
