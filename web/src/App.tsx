import React, { useEffect, useMemo, useState } from 'react';
import { useLibraryStore } from './store/useLibraryStore';
import { Sidebar } from './components/Sidebar';
import { TopToolbar } from './components/TopToolbar';
import { FilterBar } from './components/FilterBar';
import { MasonryView } from './components/MasonryView';
import { FreeformCanvas } from './components/FreeformCanvas';
import { InspectorPanel } from './components/InspectorPanel';
import { TagManagerView } from './components/TagManagerView';
import { GroupLightbox } from './components/GroupLightbox';
import { MobileSyncModal } from './components/MobileSyncModal';
import { UploadGroupModal } from './components/UploadGroupModal';
import { QuickTagModal } from './components/QuickTagModal';
import { MobileShell } from './components/MobileShell';
import { api } from './api/client';

export function App() {
  const {
    bootstrap,
    refreshAll,
    uiTheme,
    setUiTheme,
    activeView,
    displayMode,
    showSidebar,
    showInspector,
    showFilterBar,
    toast,
    selectAll,
    clearSelection,
    assets,
    selectedIds,
    mergeSelectedIntoGroup,
    notify,
  } = useLibraryStore();

  const isGlass = uiTheme !== 'classic-dark';

  const [isMobile, setIsMobile] = useState(
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Sync Electron native window vibrancy & macOS menu bar theme commands
  useEffect(() => {
    void window.picstackDesktop?.setTheme?.(uiTheme).catch(() => {});
  }, [uiTheme]);

  useEffect(() => {
    const unsubscribe = window.picstackDesktop?.onThemeCommand?.((nextTheme) => {
      setUiTheme(nextTheme);
    });
    return () => {
      unsubscribe?.();
    };
  }, [setUiTheme]);

  // Subtle ambient chroma derived from currently selected photo's dominant palette
  const ambientColors = useMemo(() => {
    if (!isGlass || selectedIds.length === 0) return null;
    const active = assets.find((a) => a.id === selectedIds[0]);
    if (!active || !active.dominantColors || active.dominantColors.length === 0) return null;
    return [
      active.dominantColors[0],
      active.dominantColors[1] || active.dominantColors[0],
    ] as const;
  }, [isGlass, selectedIds, assets]);

  // Bootstrap library & connect real-time SSE sync stream
  useEffect(() => {
    void bootstrap();

    let es: EventSource | null = null;
    let reconnectTimer: number | null = null;

    const connect = () => {
      try {
        es = new EventSource('/api/v1/events');
        es.addEventListener('library-updated', () => {
          void refreshAll();
        });
        es.onerror = () => {
          es?.close();
          reconnectTimer = window.setTimeout(connect, 5000);
        };
      } catch {
        // ignore in offline mode
      }
    };
    connect();

    const handleOnline = () => {
      void refreshAll();
    };
    window.addEventListener('online', handleOnline);

    return () => {
      es?.close();
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      window.removeEventListener('online', handleOnline);
    };
  }, [bootstrap, refreshAll]);

  // Desktop keyboard shortcuts (Eagle-style!)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        document.activeElement instanceof HTMLInputElement ||
        document.activeElement instanceof HTMLTextAreaElement ||
        document.activeElement instanceof HTMLSelectElement
      ) {
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        selectAll();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'g') {
        if (selectedIds.length >= 2) {
          e.preventDefault();
          void mergeSelectedIntoGroup();
        }
      } else if (e.key === 'Escape') {
        clearSelection();
      } else if (
        (e.key === 'Delete' || e.key === 'Backspace') &&
        selectedIds.length > 0 &&
        !useLibraryStore.getState().lightboxAssetId
      ) {
        e.preventDefault();
        const isTrash = useLibraryStore.getState().activeView === 'trash';
        void api
          .batchAssets({
            assetIds: selectedIds,
            action: isTrash ? 'delete_permanent' : 'trash',
          })
          .then(async () => {
            await refreshAll();
            notify(
              isTrash ? `已彻底删除 ${selectedIds.length} 项` : `已移入回收站`,
              'info'
            );
          });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectAll, clearSelection, selectedIds, mergeSelectedIntoGroup, refreshAll, notify]);

  return (
    <div className="relative h-full w-full overflow-hidden bg-[var(--bg-root)] text-[var(--text-primary)]">
      {/* Atmospheric Liquid Glass Ambient Stage + Subtle Selected-Photo Chromatic Refraction */}
      {isGlass && (
        <div className="lg-ambient-stage" aria-hidden="true">
          <div
            className="absolute -top-24 -left-16 h-[420px] w-[420px] rounded-full blur-[120px] transition-all duration-700"
            style={{
              backgroundColor: ambientColors ? ambientColors[0] : 'transparent',
              opacity: ambientColors ? (uiTheme === 'glass-light' ? 0.14 : 0.16) : 0,
            }}
          />
          <div
            className="absolute -right-20 -bottom-24 h-[460px] w-[460px] rounded-full blur-[130px] transition-all duration-700"
            style={{
              backgroundColor: ambientColors ? ambientColors[1] : 'transparent',
              opacity: ambientColors ? (uiTheme === 'glass-light' ? 0.13 : 0.15) : 0,
            }}
          />
        </div>
      )}

      {isMobile ? (
        <div className="relative z-10 h-full w-full">
          <MobileShell />
        </div>
      ) : isGlass ? (
        /* macOS 26 Tahoe Floating Liquid Glass Architecture */
        <div className="relative z-10 flex h-full w-full overflow-hidden">
          {showSidebar && <Sidebar />}

          <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
            {/* Soft Top Scrim & Floating Liquid Glass Toolbar + Filter Ribbon */}
            <div className="pointer-events-none absolute inset-x-0 top-0 z-30 flex flex-col">
              <div className="lg-top-scrim pointer-events-none absolute inset-x-0 top-0 h-24" />
              <TopToolbar />
              {showFilterBar && activeView !== 'tags' && <FilterBar />}
            </div>

            {/* Full-Bleed Content Viewport (scrolls seamlessly behind floating glass pills!) */}
            <div className="flex min-h-0 flex-1 overflow-hidden">
              {activeView === 'tags' ? (
                <TagManagerView />
              ) : displayMode === 'canvas' ? (
                <FreeformCanvas />
              ) : (
                <MasonryView />
              )}
            </div>
          </div>

          {showInspector && activeView !== 'tags' && <InspectorPanel />}
        </div>
      ) : (
        /* Classic Eagle Compact Docked Layout */
        <div className="relative z-10 flex h-full w-full overflow-hidden">
          {showSidebar && <Sidebar />}

          <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
            <TopToolbar />
            {showFilterBar && activeView !== 'tags' && <FilterBar />}

            <div className="flex min-h-0 flex-1 overflow-hidden">
              {activeView === 'tags' ? (
                <TagManagerView />
              ) : displayMode === 'canvas' ? (
                <FreeformCanvas />
              ) : (
                <MasonryView />
              )}
              {showInspector && activeView !== 'tags' && <InspectorPanel />}
            </div>
          </div>
        </div>
      )}

      {/* Global Overlays */}
      <GroupLightbox />
      <MobileSyncModal />
      <UploadGroupModal />
      <QuickTagModal />

      {/* Sculpted Liquid Glass Toast Pill */}
      {toast && (
        <div className="pointer-events-none fixed bottom-[88px] left-1/2 z-[100] -translate-x-1/2 md:bottom-6">
          <div
            className={`lg-float-in relative flex items-center gap-2 rounded-full px-4 py-1.5 text-[12px] font-medium ${
              toast.tone === 'error'
                ? 'border border-rose-300/35 bg-rose-500/88 text-white shadow-[0_14px_36px_-6px_rgba(244,63,94,0.55)] backdrop-blur-2xl'
                : 'lg-pill text-[var(--text-primary)]'
            }`}
          >
            {toast.tone === 'success' && (
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.75)]" />
            )}
            <span>{toast.text}</span>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
