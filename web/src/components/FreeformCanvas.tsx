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

  const scope = activeFolderId ? `folder:${activeFolderId}` : `view:${activeView}`;
  const containerRef = useRef<HTMLDivElement>(null);

  const [viewport, setViewport] = useState({ x: 56, y: 48, scale: 1 });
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
    const colW = 224;
    const rowH = 285;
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

    // Marquee Box-Select mode on Freeform Canvas!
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
    setViewport({ x: 56, y: 48, scale: 1 });
    await api.saveCanvasLayout(scope, Object.values(fresh)).catch(() => {});
    notify('已整齐排列', 'info');
  };

  const handleFitView = () => {
    const el = containerRef.current;
    const list = Object.values(nodes);
    if (!el || list.length === 0) {
      setViewport({ x: 56, y: 48, scale: 1 });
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
    const contentH = Math.max(300, maxY - minY + 100);
    const scale = Math.max(
      0.25,
      Math.min(1.1, Math.min(el.clientWidth / contentW, el.clientHeight / contentH))
    );
    setViewport({
      scale,
      x: (el.clientWidth - contentW * scale) / 2 - (minX - 50) * scale,
      y: (el.clientHeight - contentH * scale) / 2 - (minY - 50) * scale,
    });
  };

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
          className="pointer-events-none absolute z-40 rounded-[3px] border border-[#0A84FF]/90 bg-[#0A84FF]/15"
          style={{
            left: `${marquee.left}px`,
            top: `${marquee.top}px`,
            width: `${marquee.width}px`,
            height: `${marquee.height}px`,
          }}
        />
      )}

      {/* Multi-selection Action Pill above dock when 2+ cards box-selected */}
      {selectedIds.length >= 2 && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute bottom-16 left-1/2 z-40 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-white/[0.12] bg-[#1F2127]/95 px-2.5 py-1.5 text-[12px] text-[#E5E7EB] shadow-2xl backdrop-blur-xl"
        >
          <span className="px-2 text-[11.5px] text-[#9CA3AF] tabular-nums">
            已选 {selectedIds.length} 项
          </span>
          <button
            type="button"
            onClick={() => void mergeSelectedIntoGroup()}
            className="flex items-center gap-1 rounded-full bg-[#0A84FF] px-3 py-1 text-[11.5px] font-medium text-white hover:bg-[#0071E3]"
          >
            <Layers className="h-3.5 w-3.5" />
            <span>制作组图</span>
          </button>
          <button
            type="button"
            onClick={() => setTagModalTarget({ type: 'assets', assetIds: selectedIds })}
            className="flex items-center gap-1 rounded-full bg-white/[0.08] px-3 py-1 text-[11.5px] text-[#E5E7EB] hover:bg-white/[0.16]"
          >
            <Tag className="h-3.5 w-3.5" />
            <span>批量打标签</span>
          </button>
          <button
            type="button"
            onClick={clearSelection}
            className="rounded-full p-1 text-[#8E939F] hover:bg-white/[0.08] hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Minimal Translucent Bottom Control Pill */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="absolute bottom-5 left-1/2 z-30 flex h-[34px] -translate-x-1/2 items-center gap-0.5 rounded-full border border-white/[0.09] bg-[#1E2025]/90 px-2 text-[11.5px] text-[#C9CDD6] shadow-2xl backdrop-blur-xl"
      >
        <button
          type="button"
          onClick={() => setCanvasTool('select')}
          title="框选模式（左键拖拽框选多图）"
          className={`flex items-center gap-1 rounded-full px-2 py-1 text-[11px] ${
            canvasTool === 'select'
              ? 'bg-white/[0.14] text-white font-medium'
              : 'text-[#8E939F] hover:text-white'
          }`}
        >
          <BoxSelect className="h-3.5 w-3.5" />
          <span>框选</span>
        </button>
        <button
          type="button"
          onClick={() => setCanvasTool('pan')}
          title="抓手平移模式（或按住 Option 拖动）"
          className={`flex items-center gap-1 rounded-full px-2 py-1 text-[11px] ${
            canvasTool === 'pan'
              ? 'bg-white/[0.14] text-white font-medium'
              : 'text-[#8E939F] hover:text-white'
          }`}
        >
          <Hand className="h-3.5 w-3.5" />
          <span>平移</span>
        </button>

        <div className="mx-1 h-3.5 w-px bg-white/[0.1]" />
        <button
          type="button"
          onClick={() =>
            setViewport((v) => ({ ...v, scale: Math.max(0.2, v.scale * 0.85) }))
          }
          title="缩小"
          className="rounded-full p-1.5 hover:bg-white/[0.08] hover:text-white"
        >
          <ZoomOut className="h-3.5 w-3.5" strokeWidth={1.7} />
        </button>
        <button
          type="button"
          onClick={() => setViewport((v) => ({ ...v, scale: 1 }))}
          className="min-w-[44px] rounded-full px-1.5 py-0.5 text-center text-[11px] tabular-nums hover:bg-white/[0.08] hover:text-white"
        >
          {Math.round(viewport.scale * 100)}%
        </button>
        <button
          type="button"
          onClick={() =>
            setViewport((v) => ({ ...v, scale: Math.min(3, v.scale * 1.18) }))
          }
          title="放大"
          className="rounded-full p-1.5 hover:bg-white/[0.08] hover:text-white"
        >
          <ZoomIn className="h-3.5 w-3.5" strokeWidth={1.7} />
        </button>

        <div className="mx-1 h-3.5 w-px bg-white/[0.1]" />

        <button
          type="button"
          onClick={handleFitView}
          className="flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] hover:bg-white/[0.08] hover:text-white"
        >
          <Maximize className="h-3 w-3" strokeWidth={1.7} />
          <span>适配</span>
        </button>
        <button
          type="button"
          onClick={() => void handleAutoArrange()}
          className="flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] hover:bg-white/[0.08] hover:text-white"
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

          // EXPANDED GROUP BOARD ON CANVAS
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
                className={`absolute rounded-xl border bg-[#1B1D20]/96 p-2.5 shadow-[0_24px_64px_rgba(0,0,0,0.72)] backdrop-blur-md ${
                  isSelected
                    ? 'border-[#0A84FF]/80 ring-1 ring-[#0A84FF]/30'
                    : 'border-white/[0.1] hover:border-white/[0.18]'
                }`}
              >
                <div className="mb-2 flex items-center justify-between gap-2 cursor-move px-0.5">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className="flex items-center gap-1 rounded-[4px] bg-white/[0.08] px-1.5 py-[2px] text-[10.5px] font-medium text-[#D8DBE2]">
                      <Layers className="h-3 w-3 text-[#8E939F]" />
                      {orderedImages.length}
                    </span>
                    <span className="truncate text-[12px] font-medium text-[#ECEEF2]">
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
                      className={`rounded-[4px] p-1 ${
                        !isRow
                          ? 'bg-white/[0.12] text-white'
                          : 'text-[#7E8490] hover:bg-white/[0.07] hover:text-white'
                      }`}
                    >
                      <Grid2x2 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => setSpreadLayout(asset.id, 'row', e)}
                      title="横向胶片平铺"
                      className={`rounded-[4px] p-1 ${
                        isRow
                          ? 'bg-white/[0.12] text-white'
                          : 'text-[#7E8490] hover:bg-white/[0.07] hover:text-white'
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
                      className="rounded-[4px] p-1 text-[#7E8490] hover:bg-white/[0.07] hover:text-white"
                    >
                      <Maximize2 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => toggleExpandGroup(asset.id, e)}
                      className="ml-1 flex items-center gap-1 rounded-[5px] bg-white/[0.1] px-2 py-0.5 text-[11px] font-medium text-white hover:bg-white/[0.18]"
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
                      className={`group relative overflow-hidden rounded-[5px] bg-[#131416] border border-white/[0.07] cursor-pointer hover:border-white/[0.3] ${
                        isRow ? 'h-40 w-32 shrink-0' : 'aspect-[4/5]'
                      }`}
                    >
                      <img
                        src={img.thumbUrl}
                        alt=""
                        draggable={false}
                        className="h-full w-full object-cover"
                      />
                      <span className="absolute top-1 left-1 rounded-[3px] bg-black/60 px-1 text-[9.5px] text-white/90 backdrop-blur-sm">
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
                    className="stack-layer-transition pointer-events-none absolute inset-0 overflow-hidden rounded-[4px] border border-white/[0.14] bg-[#22242A] shadow-[0_8px_18px_rgba(0,0,0,0.55)] group-hover:translate-x-[8px] group-hover:rotate-[5.8deg]"
                    style={{
                      transform: 'translate(5px, 2px) rotate(3.8deg) scale(0.97)',
                      zIndex: 1,
                      filter: 'brightness(0.74)',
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
                    className="stack-layer-transition pointer-events-none absolute inset-0 overflow-hidden rounded-[4px] border border-white/[0.18] bg-[#25272E] shadow-[0_8px_18px_rgba(0,0,0,0.55)] group-hover:-translate-x-[8px] group-hover:-rotate-[5.4deg]"
                    style={{
                      transform: 'translate(-4px, 2px) rotate(-3.2deg) scale(0.985)',
                      zIndex: 2,
                      filter: 'brightness(0.84)',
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
                  className={`relative z-10 h-full w-full overflow-hidden rounded-[4px] bg-[#1E2025] ${
                    isMergeTarget
                      ? 'ring-2 ring-[#0A84FF] shadow-[0_0_26px_rgba(10,132,255,0.6)] scale-[1.03]'
                      : isSelected
                        ? 'eagle-selected-ring'
                        : 'border border-white/[0.18] shadow-[0_10px_26px_rgba(0,0,0,0.55)]'
                  }`}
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
                    <div className="pointer-events-none absolute top-1.5 right-1.5 flex items-center gap-1 rounded-[4px] bg-black/58 px-1.5 py-[2px] text-[10px] font-medium text-white backdrop-blur-md">
                      <Layers className="h-[10px] w-[10px] text-white/80" />
                      <span>{orderedImages.length}</span>
                    </div>
                  )}

                  {/* Clean hover actions */}
                  <div
                    onPointerDown={(e) => e.stopPropagation()}
                    className="absolute inset-x-1.5 bottom-1.5 flex items-center justify-between opacity-0 transition-opacity group-hover:opacity-100"
                  >
                    {isGroup ? (
                      <button
                        type="button"
                        onClick={(e) => toggleExpandGroup(asset.id, e)}
                        className="flex items-center gap-1 rounded-[5px] bg-black/70 px-2 py-0.5 text-[10.5px] font-medium text-white backdrop-blur-md hover:bg-[#0A84FF]"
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
                      className="flex h-6 w-6 items-center justify-center rounded-[5px] bg-black/70 text-white backdrop-blur-md hover:bg-black/90"
                    >
                      <Maximize2 className="h-3 w-3" />
                    </button>
                  </div>

                  {isMergeTarget && (
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#0A84FF]/30 backdrop-blur-[2px]">
                      <span className="flex items-center gap-1 rounded-full bg-[#141518]/92 px-2.5 py-1 text-[11px] font-medium text-white">
                        <Sparkles className="h-3 w-3 text-[#60A5FA]" />
                        叠成组图
                      </span>
                    </div>
                  )}
                </div>

                {/* Subtle Resize Handle */}
                <div
                  onPointerDown={(e) => startResizeNode(asset.id, e)}
                  title="调整大小"
                  className="absolute -right-1 -bottom-1 z-20 h-3 w-3 cursor-nwse-resize rounded-full border border-white/50 bg-[#0A84FF] opacity-0 transition-opacity group-hover:opacity-100"
                />
              </div>

              <div className="mt-1.5 px-1 text-center">
                <div className="truncate text-[11.5px] text-[#D6D9E0]">{asset.title}</div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
