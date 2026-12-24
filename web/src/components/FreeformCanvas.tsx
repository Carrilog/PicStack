import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  ZoomIn,
  ZoomOut,
  Maximize,
  LayoutGrid,
  Layers,
  Minimize2,
  Expand,
  Rows3,
  Grid2x2,
  Maximize2,
  Sparkles,
  BoxSelect,
  Hand,
  Tag,
  X,
} from 'lucide-react';
import { useLibraryStore } from '../store/useLibraryStore';
import { api } from '../api/client';
import type { AssetItem, CanvasLayoutItem } from '../types';

interface NodeState extends CanvasLayoutItem {
  assetId: string;
}

export const FreeformCanvas: React.FC = () => {
  const {
    uiTheme,
    assets,
    activeView,
    activeFolderId,
    selectedIds,
    selectOnly,
    setSelectedIds,
    toggleSelect,
    clearSelection,
    openLightbox,
    mergeTwoAssets,
    mergeSelectedIntoGroup,
    setTagModalTarget,
    notify,
  } = useLibraryStore();

  const isGlass = uiTheme !== 'classic-dark';
  const isLight = uiTheme === 'glass-light';
  const topSafeOffset = isGlass ? 76 : 48;

  const scope = activeFolderId ? `folder:${activeFolderId}` : `view:${activeView}`;
  const containerRef = useRef<HTMLDivElement>(null);

  const [viewport, setViewport] = useState({ x: 56, y: topSafeOffset, scale: 1 });
  const [nodes, setNodes] = useState<Record<string, NodeState>>({});
  const [hoveredMergeTarget, setHoveredMergeTarget] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [canvasTool, setCanvasTool] = useState<'select' | 'pan'>('select');
  const [marquee, setMarquee] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);

  const saveTimerRef = useRef<number | null>(null);
  const nodesRef = useRef<Record<string, NodeState>>({});
  nodesRef.current = nodes;

  const scheduleSave = useCallback(
    (updatedMap: Record<string, NodeState>) => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = window.setTimeout(() => {
        const list = Object.values(updatedMap);
        if (list.length > 0) {
          void api.saveCanvasLayout(scope, list).catch(() => {});
        }
      }, 350);
    },
    [scope]
  );

  const buildAutoLayout = useCallback((list: AssetItem[]) => {
    const map: Record<string, NodeState> = {};
    const paneW = containerRef.current?.clientWidth || 720;
    const colW = 228;
    const rowH = 320;
    const fitCols = Math.max(2, Math.min(4, Math.floor((paneW - 48) / colW)));
    const cols = Math.min(fitCols, Math.max(2, Math.ceil(Math.sqrt(list.length))));
    list.forEach((asset, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      map[asset.id] = {
        assetId: asset.id,
        x: 28 + col * colW,
        y: 28 + row * rowH,
        width: 184,
        zIndex: idx + 1,
        isExpanded: false,
        spreadLayout: 'grid',
      };
    });
    return map;
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      let savedList: CanvasLayoutItem[] = [];
      try {
        const res = await api.getCanvasLayout(scope);
        savedList = res.items || [];
      } catch {
        savedList = [];
      }
      if (cancelled) return;

      const savedMap = new Map(savedList.map((i) => [i.assetId, i]));
      const next: Record<string, NodeState> = {};
      let maxZ = savedList.reduce((m, i) => Math.max(m, i.zIndex || 1), 1);

      let unplacedIndex = 0;
      const baseAuto = buildAutoLayout(assets);
      for (const asset of assets) {
        const existing = savedMap.get(asset.id);
        if (existing) {
          next[asset.id] = {
            ...existing,
            spreadLayout: existing.spreadLayout || 'grid',
          };
        } else {
          const fallback = baseAuto[asset.id];
          next[asset.id] = {
            assetId: asset.id,
            x: fallback ? fallback.x : 32 + (unplacedIndex % 4) * 248,
            y: fallback ? fallback.y : 32 + Math.floor(unplacedIndex / 4) * 300,
            width: 196,
            zIndex: ++maxZ,
            isExpanded: false,
            spreadLayout: 'grid',
          };
          unplacedIndex++;
        }
      }
      setNodes(next);
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [scope, assets, buildAutoLayout]);

  const handleWheel = (e: React.WheelEvent) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;
      const factor = e.deltaY < 0 ? 1.1 : 0.91;

      setViewport((vp) => {
        const nextScale = Math.max(0.2, Math.min(3, vp.scale * factor));
        const ratio = nextScale / vp.scale;
        return {
          scale: nextScale,
          x: mouseX - (mouseX - vp.x) * ratio,
          y: mouseY - (mouseY - vp.y) * ratio,
        };
      });
    } else {
      setViewport((vp) => ({
        ...vp,
        x: vp.x - e.deltaX,
        y: vp.y - e.deltaY,
      }));
    }
  };

  // Left-drag on empty canvas: Box-Select by default (or Pan when in Pan tool / middle-button / Alt held!)
  const startBackgroundPointer = (e: React.PointerEvent) => {
    if (e.button !== 0 && e.button !== 1) return;
    const isPanMode = canvasTool === 'pan' || e.button === 1 || e.altKey;

    if (isPanMode) {
      clearSelection();
      const startX = e.clientX;
      const startY = e.clientY;
      const origX = viewport.x;
      const origY = viewport.y;

      const onMove = (ev: PointerEvent) => {
        setViewport((vp) => ({
          ...vp,
          x: origX + (ev.clientX - startX),
          y: origY + (ev.clientY - startY),
        }));
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      return;
    }

    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const startX = e.clientX - rect.left;
    const startY = e.clientY - rect.top;
    const additive = e.metaKey || e.ctrlKey || e.shiftKey;
    const initial = additive ? [...useLibraryStore.getState().selectedIds] : [];
    let active = false;

    const onMove = (ev: PointerEvent) => {
      const curX = ev.clientX - rect.left;
      const curY = ev.clientY - rect.top;
      const dx = curX - startX;
      const dy = curY - startY;
      if (!active && Math.hypot(dx, dy) < 4) return;
      active = true;

      const left = Math.min(startX, curX);
      const top = Math.min(startY, curY);
      const width = Math.abs(dx);
      const height = Math.abs(dy);
      setMarquee({ left, top, width, height });

      const bx1 = rect.left + left;
      const by1 = rect.top + top;
      const bx2 = bx1 + width;
      const by2 = by1 + height;

      const hits = new Set<string>(initial);
      container.querySelectorAll<HTMLElement>('[data-canvas-asset-id]').forEach((el) => {
        const cr = el.getBoundingClientRect();
        if (cr.right >= bx1 && cr.left <= bx2 && cr.bottom >= by1 && cr.top <= by2) {
          if (el.dataset.canvasAssetId) hits.add(el.dataset.canvasAssetId);
        }
      });
      setSelectedIds([...hits]);
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (active) {
        setMarquee(null);
      } else {
        clearSelection();
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const bringToFront = (assetId: string) => {
    setNodes((prev) => {
      const maxZ = Object.values(prev).reduce((m, n) => Math.max(m, n.zIndex), 1);
      const cur = prev[assetId];
      if (!cur) return prev;
      return { ...prev, [assetId]: { ...cur, zIndex: maxZ + 1 } };
    });
  };

  const startDragNode = (asset: AssetItem, e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.stopPropagation();

    if (e.metaKey || e.ctrlKey) {
      toggleSelect(asset.id);
    } else {
      selectOnly(asset.id);
    }

    const node = nodesRef.current[asset.id];
    if (!node) return;
    bringToFront(asset.id);

    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const origX = node.x;
    const origY = node.y;
    const scale = viewport.scale;
    let moved = false;
    let mergeCandidate: string | null = null;

    setDraggingId(asset.id);

    const onMove = (ev: PointerEvent) => {
      const dx = (ev.clientX - startClientX) / scale;
      const dy = (ev.clientY - startClientY) / scale;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) moved = true;
      const nextX = origX + dx;
      const nextY = origY + dy;

      const centerX = nextX + node.width / 2;
      const centerY = nextY + 115;
      let foundTarget: string | null = null;
      if (!node.isExpanded) {
        for (const other of Object.values(nodesRef.current)) {
          if (other.assetId === asset.id || other.isExpanded) continue;
          const ox1 = other.x + 14;
          const oy1 = other.y + 14;
          const ox2 = other.x + other.width - 14;
          const oy2 = other.y + 220;
          if (centerX >= ox1 && centerX <= ox2 && centerY >= oy1 && centerY <= oy2) {
            foundTarget = other.assetId;
            break;
          }
        }
      }
      mergeCandidate = foundTarget;
      setHoveredMergeTarget(foundTarget);

      setNodes((prev) => ({
        ...prev,
        [asset.id]: {
          ...prev[asset.id],
          x: nextX,
          y: nextY,
        },
      }));
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      setDraggingId(null);
      setHoveredMergeTarget(null);

      if (moved && mergeCandidate) {
        void mergeTwoAssets(asset.id, mergeCandidate);
      } else if (moved) {
        scheduleSave(nodesRef.current);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const startResizeNode = (assetId: string, e: React.PointerEvent) => {
    e.stopPropagation();
    const node = nodesRef.current[assetId];
    if (!node) return;
    const startX = e.clientX;
    const origW = node.width;
    const scale = viewport.scale;

    const onMove = (ev: PointerEvent) => {
      const nextW = Math.max(130, Math.min(480, origW + (ev.clientX - startX) / scale));
      setNodes((prev) => ({
        ...prev,
        [assetId]: { ...prev[assetId], width: nextW },
      }));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      scheduleSave(nodesRef.current);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const toggleExpandGroup = (assetId: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    const cur = nodesRef.current[assetId];
    if (!cur) return;
    const willExpand = !cur.isExpanded;

    setNodes((prev) => {
      const node = prev[assetId];
      if (!node) return prev;
      const maxZ = Object.values(prev).reduce((m, n) => Math.max(m, n.zIndex), 1);
      const updated = {
        ...prev,
        [assetId]: {
          ...node,
          isExpanded: willExpand,
          zIndex: maxZ + 1,
        },
      };
      scheduleSave(updated);
      return updated;
    });

    if (willExpand && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      const asset = assets.find((a) => a.id === assetId);
      const count = asset?.images.length || 3;
      const isRow = cur.spreadLayout === 'row';
      const cols = count === 2 || count === 4 ? 2 : 3;
      const estW = isRow
        ? Math.min(860, Math.max(380, count * 165))
        : cols === 2
          ? 360
          : 500;
      setViewport((vp) => {
        const rightEdge = vp.x + (cur.x + estW) * vp.scale;
        const leftEdge = vp.x + cur.x * vp.scale;
        let nextX = vp.x;
        if (rightEdge > rect.width - 28) {
          nextX -= rightEdge - (rect.width - 28);
        }
        if (leftEdge < 28) {
          nextX += 28 - leftEdge;
        }
        return { ...vp, x: nextX };
      });
    }
  };

  const setSpreadLayout = (assetId: string, layout: 'grid' | 'row', e: React.MouseEvent) => {
    e.stopPropagation();
    setNodes((prev) => {
      const cur = prev[assetId];
      if (!cur) return prev;
      const updated = {
        ...prev,
        [assetId]: { ...cur, spreadLayout: layout },
      };
      scheduleSave(updated);
      return updated;
    });
  };

  const handleAutoArrange = async () => {
    const fresh = buildAutoLayout(assets);
    setNodes(fresh);
    setViewport({ x: 56, y: topSafeOffset, scale: 1 });
    await api.saveCanvasLayout(scope, Object.values(fresh)).catch(() => {});
    notify('已整齐排列', 'info');
  };

  const handleFitView = () => {
    const el = containerRef.current;
    const list = Object.values(nodes);
    if (!el || list.length === 0) {
      setViewport({ x: 56, y: topSafeOffset, scale: 1 });
      return;
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const n of list) {
      minX = Math.min(minX, n.x);
      minY = Math.min(minY, n.y);
      maxX = Math.max(maxX, n.x + (n.isExpanded ? 500 : n.width));
      maxY = Math.max(maxY, n.y + (n.isExpanded ? 380 : 260));
    }
    const contentW = Math.max(300, maxX - minX + 100);
    const contentH = Math.max(300, maxY - minY + 120);
    const scale = Math.max(
      0.25,
      Math.min(1.1, Math.min(el.clientWidth / contentW, (el.clientHeight - topSafeOffset) / contentH))
    );
    setViewport({
      scale,
      x: (el.clientWidth - contentW * scale) / 2 - (minX - 50) * scale,
      y: topSafeOffset / 2 + (el.clientHeight - contentH * scale) / 2 - (minY - 50) * scale,
    });
  };

  const cardRadius = isGlass ? 'rounded-[11px]' : 'rounded-[4px]';

  return (
    <div
      ref={containerRef}
      onWheel={handleWheel}
      onPointerDown={startBackgroundPointer}
      className={`canvas-dot-bg relative flex-1 overflow-hidden select-none ${
        canvasTool === 'pan' ? 'cursor-grab active:cursor-grabbing' : 'cursor-default'
      }`}
      style={{
        backgroundSize: `${24 * viewport.scale}px ${24 * viewport.scale}px`,
        backgroundPosition: `${viewport.x}px ${viewport.y}px`,
      }}
    >
      {/* Marquee Selection Rectangle on Freeform Canvas */}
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

      {/* Multi-selection Liquid Glass Action Pill above dock when 2+ cards box-selected */}
      {selectedIds.length >= 2 && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="lg-pill lg-float-in absolute bottom-[68px] left-1/2 z-40 flex -translate-x-1/2 items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[12px] text-[var(--text-primary)]"
        >
          <span className="px-2 text-[11.5px] font-medium text-[var(--text-muted)] tabular-nums">
            已选 {selectedIds.length} 项
          </span>
          <button
            type="button"
            onClick={() => void mergeSelectedIntoGroup()}
            className="lg-btn-accent flex items-center gap-1 rounded-full px-3 py-1 text-[11.5px] font-medium"
          >
            <Layers className="h-3.5 w-3.5" />
            <span>制作组图</span>
          </button>
          <button
            type="button"
            onClick={() => setTagModalTarget({ type: 'assets', assetIds: selectedIds })}
            className="lg-btn-subtle flex items-center gap-1 rounded-full px-3 py-1 text-[11.5px]"
          >
            <Tag className="h-3.5 w-3.5" />
            <span>批量打标签</span>
          </button>
          <button
            type="button"
            onClick={clearSelection}
            className="rounded-full p-1 text-[var(--text-muted)] hover:bg-[var(--hover-surface)] hover:text-[var(--text-primary)]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Sculpted Liquid Glass Bottom Control Pill */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="lg-pill absolute bottom-5 left-1/2 z-30 flex h-[38px] -translate-x-1/2 items-center gap-0.5 rounded-full px-2 text-[11.5px] text-[var(--text-secondary)]"
      >
        <button
          type="button"
          onClick={() => setCanvasTool('select')}
          title="框选模式（左键拖拽框选多图）"
          className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] transition-all ${
            canvasTool === 'select'
              ? 'lg-active-item font-medium'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          <BoxSelect className="h-3.5 w-3.5" />
          <span>框选</span>
        </button>
        <button
          type="button"
          onClick={() => setCanvasTool('pan')}
          title="抓手平移模式（或按住 Option 拖动）"
          className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] transition-all ${
            canvasTool === 'pan'
              ? 'lg-active-item font-medium'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Hand className="h-3.5 w-3.5" />
          <span>平移</span>
        </button>

        <div className="mx-1 h-3.5 w-px bg-[var(--border-hairline)]" />

        <button
          type="button"
          onClick={() =>
            setViewport((v) => ({ ...v, scale: Math.max(0.2, v.scale * 0.85) }))
          }
          title="缩小"
          className="rounded-full p-1.5 transition-colors hover:bg-[var(--hover-surface)] hover:text-[var(--text-primary)]"
        >
          <ZoomOut className="h-3.5 w-3.5" strokeWidth={1.7} />
        </button>
        <button
          type="button"
          onClick={() => setViewport((v) => ({ ...v, scale: 1 }))}
          className="min-w-[44px] rounded-full px-1.5 py-0.5 text-center text-[11px] text-[var(--text-primary)] tabular-nums transition-colors hover:bg-[var(--hover-surface)]"
        >
          {Math.round(viewport.scale * 100)}%
        </button>
        <button
          type="button"
          onClick={() =>
            setViewport((v) => ({ ...v, scale: Math.min(3, v.scale * 1.18) }))
          }
          title="放大"
          className="rounded-full p-1.5 transition-colors hover:bg-[var(--hover-surface)] hover:text-[var(--text-primary)]"
        >
          <ZoomIn className="h-3.5 w-3.5" strokeWidth={1.7} />
        </button>

        <div className="mx-1 h-3.5 w-px bg-[var(--border-hairline)]" />

        <button
          type="button"
          onClick={handleFitView}
          className="flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] transition-colors hover:bg-[var(--hover-surface)] hover:text-[var(--text-primary)]"
        >
          <Maximize className="h-3 w-3" strokeWidth={1.7} />
          <span>适配</span>
        </button>
        <button
          type="button"
          onClick={() => void handleAutoArrange()}
          className="flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] transition-colors hover:bg-[var(--hover-surface)] hover:text-[var(--text-primary)]"
        >
          <LayoutGrid className="h-3 w-3" strokeWidth={1.7} />
          <span>整理</span>
        </button>
      </div>

      {/* World Transform Layer */}
      <div
        className="absolute top-0 left-0 origin-top-left"
        style={{
          transform: `translate3d(${viewport.x}px, ${viewport.y}px, 0) scale(${viewport.scale})`,
        }}
      >
        {assets.map((asset) => {
          const node = nodes[asset.id];
          if (!node) return null;
          const isGroup = asset.isGroup && asset.images.length > 1;
          const isSelected = selectedIds.includes(asset.id);
          const isMergeTarget = hoveredMergeTarget === asset.id;
          const isDragging = draggingId === asset.id;

          const coverIdx = asset.images.findIndex((i) => i.id === asset.coverImageId);
          const orderedImages =
            coverIdx > 0
              ? [
                  asset.images[coverIdx],
                  ...asset.images.slice(0, coverIdx),
                  ...asset.images.slice(coverIdx + 1),
                ]
              : asset.images;

          // EXPANDED LIQUID GLASS GROUP BOARD ON CANVAS
          if (isGroup && node.isExpanded) {
            const isRow = node.spreadLayout === 'row';
            const gridCols =
              orderedImages.length === 2 || orderedImages.length === 4 ? 2 : 3;
            const expandedWidth = isRow
              ? Math.min(860, Math.max(380, orderedImages.length * 165))
              : gridCols === 2
                ? 360
                : 500;

            return (
              <div
                key={asset.id}
                data-canvas-asset-id={asset.id}
                onPointerDown={(e) => startDragNode(asset, e)}
                style={{
                  transform: `translate3d(${node.x}px, ${node.y}px, 0)`,
                  width: `${expandedWidth}px`,
                  zIndex: node.zIndex,
                }}
                className={`lg-popover absolute p-3 ${
                  isGlass ? 'rounded-2xl' : 'rounded-xl'
                } ${isSelected ? 'ring-2 ring-[var(--accent)]' : ''}`}
              >
                <div className="mb-2.5 flex cursor-move items-center justify-between gap-2 px-0.5">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className="flex items-center gap-1 rounded-full bg-[var(--chip-bg)] px-2 py-[2px] text-[10.5px] font-medium text-[var(--text-primary)]">
                      <Layers className="h-3 w-3 text-[var(--accent)]" />
                      {orderedImages.length}
                    </span>
                    <span className="truncate text-[12px] font-medium text-[var(--text-primary)]">
                      {asset.title || '未命名组图'}
                    </span>
                  </div>

                  <div
                    onPointerDown={(e) => e.stopPropagation()}
                    className="flex items-center gap-0.5"
                  >
                    <button
                      type="button"
                      onClick={(e) => setSpreadLayout(asset.id, 'grid', e)}
                      title="网格平铺"
                      className={`rounded-full p-1 transition-all ${
                        !isRow
                          ? 'lg-active-item'
                          : 'text-[var(--text-muted)] hover:bg-[var(--hover-surface)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <Grid2x2 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => setSpreadLayout(asset.id, 'row', e)}
                      title="横向胶片平铺"
                      className={`rounded-full p-1 transition-all ${
                        isRow
                          ? 'lg-active-item'
                          : 'text-[var(--text-muted)] hover:bg-[var(--hover-surface)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <Rows3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openLightbox(asset.id, 0);
                      }}
                      title="灯箱查看原图"
                      className="rounded-full p-1 text-[var(--text-muted)] transition-colors hover:bg-[var(--hover-surface)] hover:text-[var(--text-primary)]"
                    >
                      <Maximize2 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => toggleExpandGroup(asset.id, e)}
                      className="lg-btn-subtle ml-1 flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                    >
                      <Minimize2 className="h-3 w-3" />
                      <span>叠起</span>
                    </button>
                  </div>
                </div>

                <div
                  onPointerDown={(e) => e.stopPropagation()}
                  className={
                    isRow
                      ? 'flex gap-2 overflow-x-auto pb-1'
                      : gridCols === 2
                        ? 'grid grid-cols-2 gap-2'
                        : 'grid grid-cols-3 gap-2'
                  }
                >
                  {orderedImages.map((img, idx) => (
                    <div
                      key={img.id}
                      onClick={() => openLightbox(asset.id, idx)}
                      className={`group relative cursor-pointer overflow-hidden border border-[var(--border-hairline)] transition-all hover:border-[var(--accent-ring)] ${
                        isGlass ? 'rounded-xl' : 'rounded-[5px]'
                      } ${isRow ? 'h-40 w-32 shrink-0' : 'aspect-[4/5]'}`}
                      style={{ backgroundColor: 'var(--card-frame-bg)' }}
                    >
                      <img
                        src={img.thumbUrl}
                        alt=""
                        draggable={false}
                        className="h-full w-full object-cover"
                      />
                      <span className="lg-photo-badge absolute top-1.5 left-1.5 rounded-full px-1.5 py-[1px] text-[9.5px]">
                        {idx + 1}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            );
          }

          // COLLAPSED PHYSICAL OVERLAPPING STACK ON CANVAS
          const front = orderedImages[0];
          const back1 = orderedImages[1];
          const back2 = orderedImages[2];
          const ratio =
            front && front.width > 0 && front.height > 0
              ? Math.max(0.56, Math.min(1.65, front.width / front.height))
              : 0.78;

          return (
            <div
              key={asset.id}
              data-canvas-asset-id={asset.id}
              onPointerDown={(e) => startDragNode(asset, e)}
              onDoubleClick={(e) => {
                e.stopPropagation();
                if (isGroup) toggleExpandGroup(asset.id);
                else openLightbox(asset.id, 0);
              }}
              style={{
                transform: `translate3d(${node.x}px, ${node.y}px, 0)`,
                width: `${node.width}px`,
                zIndex: isDragging ? 9999 : node.zIndex,
              }}
              className={`group absolute cursor-move ${isDragging ? 'opacity-95' : ''}`}
            >
              <div className="relative w-full" style={{ aspectRatio: String(ratio) }}>
                {isGroup && back2 && (
                  <div
                    className={`stack-layer-transition pointer-events-none absolute inset-0 overflow-hidden border group-hover:translate-x-[8px] group-hover:rotate-[5.8deg] ${cardRadius}`}
                    style={{
                      backgroundColor: 'var(--card-back-bg)',
                      borderColor: 'var(--card-border)',
                      boxShadow: 'var(--card-shadow)',
                      transform: 'translate(5px, 2px) rotate(3.8deg) scale(0.97)',
                      zIndex: 1,
                      filter: isLight ? 'brightness(0.92)' : 'brightness(0.74)',
                    }}
                  >
                    <img
                      src={back2.thumbUrl}
                      alt=""
                      draggable={false}
                      className="h-full w-full object-cover"
                    />
                  </div>
                )}

                {isGroup && back1 && (
                  <div
                    className={`stack-layer-transition pointer-events-none absolute inset-0 overflow-hidden border group-hover:-translate-x-[8px] group-hover:-rotate-[5.4deg] ${cardRadius}`}
                    style={{
                      backgroundColor: 'var(--card-back-bg)',
                      borderColor: 'var(--card-group-border)',
                      boxShadow: 'var(--card-shadow)',
                      transform: 'translate(-4px, 2px) rotate(-3.2deg) scale(0.985)',
                      zIndex: 2,
                      filter: isLight ? 'brightness(0.96)' : 'brightness(0.84)',
                    }}
                  >
                    <img
                      src={back1.thumbUrl}
                      alt=""
                      draggable={false}
                      className="h-full w-full object-cover"
                    />
                  </div>
                )}

                <div
                  className={`relative z-10 h-full w-full overflow-hidden border ${cardRadius} ${
                    isMergeTarget
                      ? 'scale-[1.03] border-[var(--accent)] ring-2 ring-[var(--accent)] shadow-[0_0_26px_rgba(10,132,255,0.6)]'
                      : isSelected
                        ? 'eagle-selected-ring border-transparent'
                        : ''
                  }`}
                  style={
                    !isMergeTarget && !isSelected
                      ? {
                          backgroundColor: 'var(--card-frame-bg)',
                          borderColor: 'var(--card-group-border)',
                          boxShadow: 'var(--card-group-shadow)',
                        }
                      : { backgroundColor: 'var(--card-frame-bg)' }
                  }
                >
                  {front && (
                    <img
                      src={front.thumbUrl}
                      alt={asset.title}
                      draggable={false}
                      className="h-full w-full object-cover"
                    />
                  )}

                  {isGroup && (
                    <div
                      className={`pointer-events-none absolute top-2 right-2 flex items-center gap-1 text-[10px] font-medium ${
                        isGlass
                          ? 'lg-photo-badge rounded-full px-2 py-[2px]'
                          : 'rounded-[4px] bg-black/58 px-1.5 py-[2px] text-white backdrop-blur-md'
                      }`}
                    >
                      <Layers className="h-[10px] w-[10px] text-white/85" />
                      <span>{orderedImages.length}</span>
                    </div>
                  )}

                  {/* Clean hover actions */}
                  <div
                    onPointerDown={(e) => e.stopPropagation()}
                    className="absolute inset-x-2 bottom-2 flex items-center justify-between opacity-0 transition-opacity group-hover:opacity-100"
                  >
                    {isGroup ? (
                      <button
                        type="button"
                        onClick={(e) => toggleExpandGroup(asset.id, e)}
                        className="lg-photo-badge flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] font-medium transition-colors hover:bg-[#0A84FF]"
                      >
                        <Expand className="h-3 w-3" />
                        <span>展开</span>
                      </button>
                    ) : (
                      <span />
                    )}

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openLightbox(asset.id, 0);
                      }}
                      className="lg-photo-badge flex h-6 w-6 items-center justify-center rounded-full transition-colors hover:bg-[#0A84FF]"
                    >
                      <Maximize2 className="h-3 w-3" />
                    </button>
                  </div>

                  {isMergeTarget && (
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#0A84FF]/30 backdrop-blur-[3px]">
                      <span className="lg-photo-badge flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium text-white">
                        <Sparkles className="h-3 w-3 text-[#7CC4FF]" />
                        叠成组图
                      </span>
                    </div>
                  )}
                </div>

                {/* Subtle Resize Handle */}
                <div
                  onPointerDown={(e) => startResizeNode(asset.id, e)}
                  title="调整大小"
                  className="absolute -right-1 -bottom-1 z-20 h-3 w-3 cursor-nwse-resize rounded-full border border-white/70 bg-[var(--accent)] opacity-0 shadow-md transition-opacity group-hover:opacity-100"
                />
              </div>

              <div className="mt-2 px-1 text-center">
                <div className="truncate text-[11.5px] text-[var(--text-primary)]">
                  {asset.title}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
