import React, { useEffect, useState } from 'react';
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
    activeView,
    displayMode,
    showSidebar,
    showInspector,
    showFilterBar,
    toast,
    selectAll,
    clearSelection,
    selectedIds,
    mergeSelectedIntoGroup,
    notify,
  } = useLibraryStore();

  const [isMobile, setIsMobile] = useState(
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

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

    return () => {
      es?.close();
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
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
    <div className="relative h-full w-full overflow-hidden bg-[#141517]">
      {isMobile ? (
        <MobileShell />
      ) : (
        <div className="flex h-full w-full overflow-hidden">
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

      {/* Minimal macOS Toast Pill */}
      {toast && (
        <div className="pointer-events-none fixed bottom-6 left-1/2 z-[100] -translate-x-1/2">
          <div
            className={`rounded-full px-3.5 py-1.5 text-[12px] font-medium shadow-2xl backdrop-blur-xl border ${
              toast.tone === 'error'
                ? 'bg-rose-500/90 text-white border-rose-300/30'
                : 'bg-[#22242A]/95 text-[#ECEEF2] border-white/[0.12]'
            }`}
          >
            {toast.text}
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
