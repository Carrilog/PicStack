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
    uiTheme,
    showFilterBar,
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

  const isGlass = uiTheme !== 'classic-dark';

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
    if (
      target.closest('[data-card-interactive="true"]') ||
      target.closest('button, a, input, select')
    ) {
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
          isGlass ? 'pt-[72px]' : ''
        } ${isDraggingFiles ? 'bg-[var(--accent-soft)]' : 'bg-[var(--bg-canvas)]'}`}
      >
        <div className="relative mb-6 h-18 w-16">
          <div
            className={`absolute inset-0 translate-x-[6px] translate-y-[2px] rotate-[7deg] border border-[var(--border-subtle)] bg-[var(--chip-bg)] backdrop-blur-md ${
              isGlass ? 'rounded-xl' : 'rounded-[5px]'
            }`}
          />
          <div
            className={`absolute inset-0 -translate-x-[6px] translate-y-[2px] -rotate-[6deg] border border-[var(--border-subtle)] bg-[var(--chip-bg)] backdrop-blur-md ${
              isGlass ? 'rounded-xl' : 'rounded-[5px]'
            }`}
          />
          <div
            className={`lg-panel relative flex h-full w-full items-center justify-center ${
              isGlass ? 'rounded-xl' : 'rounded-[5px]'
            }`}
          >
            <Layers className="h-5 w-5 text-[var(--text-muted)]" strokeWidth={1.6} />
          </div>
        </div>

        <h2 className="text-[14.5px] font-medium text-[var(--text-primary)]">
          {activeView === 'trash' ? '回收站为空' : '拖入图片，或通过浏览器插件收藏组图'}
        </h2>
        <p className="mt-1.5 max-w-sm text-[12px] leading-relaxed text-[var(--text-muted)]">
          {activeView === 'trash'
            ? '删除的图片与叠图会保留在此处，随时可恢复。'
            : '一次拖入多张照片即可打包为叠加组图；也可在小红书或 Instagram 帖子中使用扩展一键存图。'}
        </p>

        {activeView !== 'trash' && (
          <label
            className={`mt-5 flex cursor-pointer items-center gap-1.5 px-4 py-2 text-[12px] font-medium transition-all ${
              isGlass
                ? 'lg-pill relative rounded-full text-[var(--text-primary)] hover:scale-[1.02]'
                : 'lg-btn-subtle rounded-[7px]'
            }`}
          >
            <Upload className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={1.8} />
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
      className={`relative flex-1 overflow-y-auto bg-[var(--bg-canvas)] px-7 select-none ${
        isGlass
          ? showFilterBar
            ? 'pt-[148px] pb-16'
            : 'pt-[68px] pb-16'
          : 'py-6'
      }`}
    >
      {/* Marquee Selection Box (macOS Finder / Eagle rubber-band!) */}
      {marquee && (
        <div
          className={`pointer-events-none absolute z-40 border border-[var(--accent)] bg-[var(--accent-soft)] backdrop-blur-[2px] ${
            isGlass ? 'rounded-lg' : 'rounded-[3px]'
          }`}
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
        <div
          className={`relative mb-5 flex items-center justify-between px-4 py-2.5 text-[12px] text-[var(--text-secondary)] ${
            isGlass
              ? 'lg-pill rounded-2xl'
              : 'rounded-lg border border-[var(--border-hairline)] bg-[#1C1D20]'
          }`}
        >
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
            className={`bg-rose-500/88 px-3 py-1 text-[11.5px] font-medium text-white shadow-sm transition-colors hover:bg-rose-500 ${
              isGlass ? 'rounded-full' : 'rounded-[5px]'
            }`}
          >
            清空回收站
          </button>
        </div>
      )}

      {/* Drag Files Drop Curtain */}
      {isDraggingFiles && (
        <div
          className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center backdrop-blur-md"
          style={{ background: 'var(--modal-backdrop)' }}
        >
          <div className="lg-popover lg-float-in relative flex flex-col items-center gap-2.5 rounded-3xl px-12 py-9">
            <Sparkles className="h-7 w-7 text-[var(--accent)]" strokeWidth={1.7} />
            <div className="text-[14.5px] font-semibold text-[var(--text-primary)]">
              松开导入到当前视图
            </div>
            <div className="text-[12px] text-[var(--text-muted)]">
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

      {/* Floating Multi-Selection Liquid Glass Action Dock */}
      {selectedIds.length >= 2 && activeView !== 'trash' && (
        <div
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          className="lg-pill lg-float-in fixed bottom-6 left-1/2 z-40 flex -translate-x-1/2 items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[12px] text-[var(--text-primary)]"
        >
          <span className="px-2 text-[11.5px] font-medium text-[var(--text-muted)] tabular-nums">
            已选 {selectedIds.length} 项
          </span>
          <button
            type="button"
            onClick={() => void mergeSelectedIntoGroup()}
            className="lg-btn-accent flex items-center gap-1.5 rounded-full px-3.5 py-1 text-[11.5px] font-medium"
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
            className="lg-btn-subtle flex items-center gap-1.5 rounded-full px-3 py-1 text-[11.5px]"
          >
            <Tag className="h-3.5 w-3.5" />
            <span>批量打标签</span>
          </button>
          <button
            type="button"
            onClick={clearSelection}
            title="取消选择"
            className="ml-0.5 rounded-full p-1 text-[var(--text-muted)] transition-colors hover:bg-[var(--hover-surface)] hover:text-[var(--text-primary)]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Native macOS Liquid Glass Context Menu */}
      {contextMenu && (
        <div
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          style={{
            left: Math.min(contextMenu.x, window.innerWidth - 220),
            top: Math.min(contextMenu.y, window.innerHeight - 310),
          }}
          className={`lg-popover lg-float-in fixed z-50 w-52 p-1.5 text-[12px] text-[var(--text-primary)] ${
            isGlass ? 'rounded-2xl' : 'rounded-lg'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              openLightbox(contextMenu.asset.id, 0);
              setContextMenu(null);
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 transition-colors hover:bg-[var(--hover-surface)]"
          >
            <Maximize2 className="h-3.5 w-3.5 text-[var(--text-muted)]" />
            <span>{contextMenu.asset.isGroup ? '打开组图灯箱' : '查看大图'}</span>
          </button>

          {selectedIds.length >= 2 && activeView !== 'trash' && (
            <button
              type="button"
              onClick={() => {
                setContextMenu(null);
                void mergeSelectedIntoGroup(contextMenu.asset.id);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-[var(--accent-text)] transition-colors hover:bg-[var(--accent-soft)]"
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
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 transition-colors hover:bg-[var(--hover-surface)]"
            >
              <Tag className="h-3.5 w-3.5 text-[var(--text-muted)]" />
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
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 transition-colors hover:bg-[var(--hover-surface)]"
            >
              <Split className="h-3.5 w-3.5 text-[var(--text-muted)]" />
              <span>解散为 {contextMenu.asset.imageCount} 张散图</span>
            </button>
          )}

          {activeView !== 'trash' && folders.length > 0 && (
            <div className="my-1 border-t border-[var(--border-hairline)] pt-1">
              <div className="px-2.5 py-1 text-[10.5px] text-[var(--text-faint)]">
                移至文件夹
              </div>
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
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1 transition-colors hover:bg-[var(--hover-surface)]"
                  >
                    <FolderInput className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                    <span className="truncate">{f.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="my-1 border-t border-[var(--border-hairline)] pt-1">
            {activeView === 'trash' ? (
              <>
                <button
                  type="button"
                  onClick={() => void handleRestoreSelected(contextMenu.asset)}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-emerald-500 transition-colors hover:bg-emerald-500/15"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>恢复</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleTrashSelected(contextMenu.asset)}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-rose-500 transition-colors hover:bg-rose-500/15"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>彻底删除</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => void handleTrashSelected(contextMenu.asset)}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-rose-500 transition-colors hover:bg-rose-500/15"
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
