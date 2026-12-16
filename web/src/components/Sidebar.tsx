import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import {
  Images,
  Layers,
  FolderOpen,
  Folder,
  FolderPlus,
  Tag,
  Clock,
  Shuffle,
  Trash2,
  Inbox,
  BookmarkX,
  ChevronRight,
  ChevronDown,
  Search,
  Plus,
  MoreHorizontal,
  Edit3,
  X,
} from 'lucide-react';
import { useLibraryStore } from '../store/useLibraryStore';
import { api } from '../api/client';
import type { FolderItem, SmartView } from '../types';

const FOLDER_COLORS = [
  '',
  '#7C8594',
  '#5E8BFF',
  '#A78BFA',
  '#F472B6',
  '#FB923C',
  '#34D399',
  '#38BDF8',
];

export const Sidebar: React.FC = () => {
  const {
    libraryName,
    activeView,
    activeFolderId,
    folders,
    stats,
    navigate,
    refreshAll,
    moveAssetsToFolder,
    notify,
    setUploadModalFiles,
  } = useLibraryStore();

  const [folderSearch, setFolderSearch] = useState('');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [creatingParentId, setCreatingParentId] = useState<string | null | undefined>(
    undefined
  );
  const [newFolderName, setNewFolderName] = useState('');
  const [newFolderColor, setNewFolderColor] = useState('');
  const [editingFolderId, setEditingFolderId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [menuFolderId, setMenuFolderId] = useState<string | null>(null);
  const [dragOverFolderId, setDragOverFolderId] = useState<string | null>(null);

  const sidebarRef = useRef<HTMLElement | null>(null);
  const createFormRef = useRef<HTMLFormElement | null>(null);
  const createInputRef = useRef<HTMLInputElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const newFolderNameRef = useRef('');
  const pointerDownOutsideCreateRef = useRef(false);

  newFolderNameRef.current = newFolderName;

  const closeCreateFolderForm = useCallback(() => {
    setCreatingParentId(undefined);
    setNewFolderName('');
    setNewFolderColor('');
  }, []);

  useEffect(() => {
    if (creatingParentId === undefined) return;
    const rafId = requestAnimationFrame(() => {
      createInputRef.current?.focus();
      createFormRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
    return () => cancelAnimationFrame(rafId);
  }, [creatingParentId]);

  useEffect(() => {
    if (creatingParentId && !folders.some((f) => f.id === creatingParentId)) {
      closeCreateFolderForm();
    }
  }, [creatingParentId, folders, closeCreateFolderForm]);

  useEffect(() => {
    if (creatingParentId === undefined) return;
    pointerDownOutsideCreateRef.current = false;

    const isInsideCreateFormOrTrigger = (target: EventTarget | null) => {
      if (!(target instanceof Node)) return false;
      if (createFormRef.current?.contains(target)) return true;
      if (target instanceof Element && target.closest('[data-folder-create-trigger="true"]')) {
        return true;
      }
      return false;
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (isInsideCreateFormOrTrigger(e.target)) {
        pointerDownOutsideCreateRef.current = false;
        return;
      }
      pointerDownOutsideCreateRef.current = true;
      // Clicking/dragging outside the sidebar won't cause layout shift inside the sidebar,
      // so close immediately (covers canvas panning, marquee selection, card dragging, etc.).
      const isOutsideSidebar =
        !(e.target instanceof Node) || !sidebarRef.current?.contains(e.target);
      if (isOutsideSidebar && !newFolderNameRef.current.trim()) {
        closeCreateFolderForm();
      }
    };

    const handleClick = (e: MouseEvent) => {
      const startedOutside = e.detail === 0 || pointerDownOutsideCreateRef.current;
      pointerDownOutsideCreateRef.current = false;
      if (!startedOutside) return;
      if (isInsideCreateFormOrTrigger(e.target)) return;
      if (!newFolderNameRef.current.trim()) {
        closeCreateFolderForm();
      }
    };

    const handleContextMenu = (e: MouseEvent) => {
      if (isInsideCreateFormOrTrigger(e.target)) return;
      if (!newFolderNameRef.current.trim()) {
        closeCreateFolderForm();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('click', handleClick, true);
    document.addEventListener('contextmenu', handleContextMenu, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('click', handleClick, true);
      document.removeEventListener('contextmenu', handleContextMenu, true);
    };
  }, [creatingParentId, closeCreateFolderForm]);

  useEffect(() => {
    if (!menuFolderId) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target;
      if (target instanceof Node && menuRef.current?.contains(target)) return;
      if (target instanceof Element && target.closest('[data-folder-menu-trigger="true"]')) {
        return;
      }
      setMenuFolderId(null);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuFolderId(null);
    };
    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [menuFolderId]);

  const { childrenMap, totalCountMap } = useMemo(() => {
    const cMap = new Map<string | null, FolderItem[]>();
    for (const f of folders) {
      const key = f.parentId || null;
      const list = cMap.get(key) || [];
      list.push(f);
      cMap.set(key, list);
    }

    const tMap = new Map<string, number>();
    const calcTotal = (id: string, visited = new Set<string>()): number => {
      if (tMap.has(id)) return tMap.get(id)!;
      if (visited.has(id)) return 0;
      visited.add(id);
      const node = folders.find((f) => f.id === id);
      let sum = node?.directCount || 0;
      for (const child of cMap.get(id) || []) {
        sum += calcTotal(child.id, visited);
      }
      tMap.set(id, sum);
      return sum;
    };
    for (const f of folders) calcTotal(f.id);

    return { childrenMap: cMap, totalCountMap: tMap };
  }, [folders]);

  const smartItems: {
    id: SmartView;
    label: string;
    icon: React.ReactNode;
    count?: number;
  }[] = [
    {
      id: 'all',
      label: '全部',
      icon: <Images className="h-[14px] w-[14px]" strokeWidth={1.65} />,
      count: stats.all,
    },
    {
      id: 'groups',
      label: '叠图组图',
      icon: <Layers className="h-[14px] w-[14px]" strokeWidth={1.65} />,
      count: stats.groups,
    },
    {
      id: 'uncategorized',
      label: '未分类',
      icon: <Inbox className="h-[14px] w-[14px]" strokeWidth={1.65} />,
      count: stats.uncategorized,
    },
    {
      id: 'untagged',
      label: '未标签',
      icon: <BookmarkX className="h-[14px] w-[14px]" strokeWidth={1.65} />,
      count: stats.untagged,
    },
    {
      id: 'recent',
      label: '最近使用',
      icon: <Clock className="h-[14px] w-[14px]" strokeWidth={1.65} />,
    },
    {
      id: 'random',
      label: '随机模式',
      icon: <Shuffle className="h-[14px] w-[14px]" strokeWidth={1.65} />,
    },
    {
      id: 'tags',
      label: '标签管理',
      icon: <Tag className="h-[14px] w-[14px]" strokeWidth={1.65} />,
      count: stats.tags,
    },
    {
      id: 'trash',
      label: '回收站',
      icon: <Trash2 className="h-[14px] w-[14px]" strokeWidth={1.65} />,
      count: stats.trash || undefined,
    },
  ];

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newFolderName.trim();
    if (!trimmed) return;
    try {
      await api.createFolder({
        name: trimmed,
        parentId: creatingParentId || null,
        color: newFolderColor,
      });
      if (creatingParentId) {
        setExpandedIds((prev) => ({ ...prev, [creatingParentId]: true }));
      }
      closeCreateFolderForm();
      await refreshAll();
      notify(`已创建文件夹「${trimmed}」`, 'success');
    } catch (err: any) {
      notify(err.message || '创建文件夹失败', 'error');
    }
  };

  const handleRenameFolder = async (folderId: string) => {
    const trimmed = editingName.trim();
    setEditingFolderId(null);
    if (!trimmed) return;
    try {
      await api.updateFolder(folderId, { name: trimmed });
      await refreshAll();
    } catch (err: any) {
      notify(err.message || '重命名失败', 'error');
    }
  };

  const handleDeleteFolder = async (folder: FolderItem) => {
    setMenuFolderId(null);
    if (!window.confirm(`确定删除文件夹「${folder.name}」吗？（文件夹内的图片不会被删除）`)) {
      return;
    }
    try {
      await api.deleteFolder(folder.id);
      if (activeFolderId === folder.id) {
        navigate('all', null);
      }
      await refreshAll();
      notify(`已删除文件夹「${folder.name}」`, 'info');
    } catch (err: any) {
      notify(err.message || '删除失败', 'error');
    }
  };

  const handleDropOnFolder = (e: React.DragEvent, folderId: string | null) => {
    e.preventDefault();
    setDragOverFolderId(null);
    const draggedAssetId = e.dataTransfer.getData('application/x-picstack-asset');
    if (draggedAssetId) {
      const selected = useLibraryStore.getState().selectedIds;
      const ids = selected.includes(draggedAssetId) ? selected : [draggedAssetId];
      void moveAssetsToFolder(ids, folderId);
    }
  };

  const folderMatchesSearch = (folder: FolderItem, query: string): boolean => {
    if (!query) return true;
    if (folder.name.toLowerCase().includes(query)) return true;
    const kids = childrenMap.get(folder.id) || [];
    return kids.some((k) => folderMatchesSearch(k, query));
  };

  const renderCreateFolderForm = (depth = 0) => {
    const parentName = creatingParentId
      ? folders.find((f) => f.id === creatingParentId)?.name || ''
      : '';
    const indentPx = creatingParentId ? Math.min(depth * 12, 36) : 0;

    return (
      <form
        key={creatingParentId ?? '__root__'}
        ref={createFormRef}
        onSubmit={handleCreateFolder}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            closeCreateFolderForm();
          }
        }}
        style={indentPx > 0 ? { marginLeft: `${indentPx}px` } : undefined}
        className={`${
          creatingParentId ? 'my-1' : 'mb-2'
        } rounded-lg border border-white/[0.1] bg-[#151619] p-2`}
      >
        <div className="mb-1.5 flex items-center justify-between gap-1 text-[11px] text-[#8E939F]">
          <span className="truncate">
            {creatingParentId ? `子文件夹 · ${parentName}` : '新建文件夹'}
          </span>
          <button
            type="button"
            onClick={closeCreateFolderForm}
            className="shrink-0 text-[#6B707B] hover:text-white"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
        <input
          ref={createInputRef}
          autoFocus
          value={newFolderName}
          onChange={(e) => setNewFolderName(e.target.value)}
          placeholder="文件夹名称"
          className="w-full rounded-[5px] bg-[#1E2025] px-2 py-1 text-[12px] text-white outline-none ring-1 ring-white/[0.08] focus:ring-[#0A84FF]"
        />
        <div className="mt-2 flex items-center justify-between">
          <div className="flex items-center gap-1">
            {FOLDER_COLORS.slice(0, 6).map((c, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setNewFolderColor(c)}
                className={`h-3 w-3 rounded-full border border-white/20 ${
                  newFolderColor === c ? 'scale-125 ring-1 ring-white' : ''
                }`}
                style={{ backgroundColor: c || '#6B707B' }}
              />
            ))}
          </div>
          <button
            type="submit"
            className="rounded-[5px] bg-[#0A84FF] px-2.5 py-0.5 text-[11px] font-medium text-white hover:bg-[#0071E3]"
          >
            创建
          </button>
        </div>
      </form>
    );
  };

  const renderFolderNode = (folder: FolderItem, depth = 0) => {
    const searchLower = folderSearch.trim().toLowerCase();
    if (searchLower && !folderMatchesSearch(folder, searchLower)) {
      return null;
    }

    const children = childrenMap.get(folder.id) || [];
    const hasChildren = children.length > 0;
    const isExpanded = expandedIds[folder.id] ?? true;
    const isActive = activeFolderId === folder.id;
    const isDragOver = dragOverFolderId === folder.id;
    const totalCount = totalCountMap.get(folder.id) || 0;

    return (
      <div key={folder.id}>
        <div
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes('application/x-picstack-asset')) {
              e.preventDefault();
              setDragOverFolderId(folder.id);
            }
          }}
          onDragLeave={() => setDragOverFolderId(null)}
          onDrop={(e) => handleDropOnFolder(e, folder.id)}
          onClick={() => {
            if (!isActive) {
              navigate('all', folder.id);
              if (hasChildren && !isExpanded) {
                setExpandedIds((prev) => ({ ...prev, [folder.id]: true }));
              }
            } else if (hasChildren) {
              setExpandedIds((prev) => ({ ...prev, [folder.id]: !isExpanded }));
            }
          }}
          style={{ paddingLeft: `${8 + depth * 14}px` }}
          className={`group relative flex h-[28px] cursor-pointer items-center gap-1.5 rounded-[6px] pr-2 text-[12.5px] transition-colors ${
            isDragOver
              ? 'bg-[#0A84FF]/20 text-white ring-1 ring-[#0A84FF]/70'
              : isActive
                ? 'bg-white/[0.09] text-white font-medium'
                : 'text-[#B4B8C2] hover:bg-white/[0.045] hover:text-[#ECEEF2]'
          }`}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setExpandedIds((prev) => ({ ...prev, [folder.id]: !isExpanded }));
            }}
            className={`flex h-4 w-3.5 shrink-0 items-center justify-center text-[#5D626D] hover:text-[#D1D5DB] ${
              hasChildren ? 'opacity-100' : 'opacity-0 pointer-events-none'
            }`}
          >
            {isExpanded ? (
              <ChevronDown className="h-3 w-3" strokeWidth={1.8} />
            ) : (
              <ChevronRight className="h-3 w-3" strokeWidth={1.8} />
            )}
          </button>

          {isActive ? (
            <FolderOpen
              className="h-[14px] w-[14px] shrink-0 text-[#D4D7DF]"
              strokeWidth={1.65}
            />
          ) : (
            <Folder
              className="h-[14px] w-[14px] shrink-0 text-[#7E8490]"
              strokeWidth={1.65}
            />
          )}

          {editingFolderId === folder.id ? (
            <input
              autoFocus
              value={editingName}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => setEditingName(e.target.value)}
              onBlur={() => handleRenameFolder(folder.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleRenameFolder(folder.id);
                if (e.key === 'Escape') setEditingFolderId(null);
              }}
              className="h-[22px] flex-1 rounded bg-[#141517] px-1.5 text-[12px] text-white outline-none ring-1 ring-[#0A84FF]"
            />
          ) : (
            <span className="flex-1 truncate">{folder.name}</span>
          )}

          <div className="flex items-center gap-1">
            <button
              type="button"
              data-folder-menu-trigger="true"
              onClick={(e) => {
                e.stopPropagation();
                setMenuFolderId(menuFolderId === folder.id ? null : folder.id);
              }}
              className="hidden h-5 w-5 items-center justify-center rounded text-[#7E8490] hover:bg-white/10 hover:text-white group-hover:flex"
            >
              <MoreHorizontal className="h-3.5 w-3.5" />
            </button>
            <span className="min-w-[14px] text-right text-[11px] text-[#5F646F] tabular-nums">
              {totalCount > 0 ? totalCount : ''}
            </span>
          </div>

          {menuFolderId === folder.id && (
            <div
              ref={menuRef}
              onClick={(e) => e.stopPropagation()}
              className="absolute top-7 right-2 z-50 w-36 rounded-lg border border-white/[0.1] bg-[#24262B]/95 p-1 shadow-2xl backdrop-blur-xl"
            >
              <button
                type="button"
                data-folder-create-trigger="true"
                onClick={() => {
                  setMenuFolderId(null);
                  setExpandedIds((prev) => ({ ...prev, [folder.id]: true }));
                  setCreatingParentId(folder.id);
                  setNewFolderName('');
                  setNewFolderColor('');
                  requestAnimationFrame(() => createInputRef.current?.focus());
                }}
                className="flex w-full items-center gap-2 rounded-[5px] px-2 py-1.5 text-left text-[12px] text-[#D8DBE2] hover:bg-white/[0.08]"
              >
                <FolderPlus className="h-3.5 w-3.5 text-[#8E939F]" />
                新建子文件夹
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuFolderId(null);
                  setEditingFolderId(folder.id);
                  setEditingName(folder.name);
                }}
                className="flex w-full items-center gap-2 rounded-[5px] px-2 py-1.5 text-left text-[12px] text-[#D8DBE2] hover:bg-white/[0.08]"
              >
                <Edit3 className="h-3.5 w-3.5 text-[#8E939F]" />
                重命名
              </button>
              <button
                type="button"
                onClick={() => handleDeleteFolder(folder)}
                className="flex w-full items-center gap-2 rounded-[5px] px-2 py-1.5 text-left text-[12px] text-rose-400 hover:bg-rose-500/15"
              >
                <Trash2 className="h-3.5 w-3.5" />
                删除文件夹
              </button>
            </div>
          )}
        </div>

        {creatingParentId === folder.id && renderCreateFolderForm(depth + 1)}

        {hasChildren && isExpanded && (
          <div>{children.map((child) => renderFolderNode(child, depth + 1))}</div>
        )}
      </div>
    );
  };

  const rootFolders = childrenMap.get(null) || [];
  const isMacDesktop =
    typeof window !== 'undefined' && window.picstackDesktop?.platform === 'darwin';

  return (
    <aside
      ref={sidebarRef}
      onClick={() => menuFolderId && setMenuFolderId(null)}
      className="flex h-full w-[224px] shrink-0 flex-col border-r border-white/[0.065] bg-[#1C1D20] select-none"
    >
      {/* macOS Electron Traffic-Light Safe Drag Bar (matches Eagle screenshot!) */}
      {isMacDesktop && (
        <div className="app-drag flex h-[38px] shrink-0 items-center justify-end pr-2.5">
          <label
            title="导入图片或创建叠图组图"
            className="app-no-drag flex h-6 w-6 cursor-pointer items-center justify-center rounded-[5px] text-[#8A8F9B] transition-colors hover:bg-white/[0.07] hover:text-white"
          >
            <Plus className="h-[15px] w-[15px]" strokeWidth={1.7} />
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
        </div>
      )}

      {/* Library Title Row — clean native macOS Eagle style */}
      <div
        className={`flex items-center justify-between px-3 ${
          isMacDesktop ? 'h-[34px] pb-1' : 'h-[42px]'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2">
          <div className="flex h-[20px] w-[20px] shrink-0 items-center justify-center rounded-[5px] bg-[#0A84FF]/90 text-white shadow-sm">
            <Layers className="h-3 w-3" strokeWidth={2.2} />
          </div>
          <span className="truncate text-[13px] font-medium text-[#ECEEF2]">
            {libraryName}
          </span>
        </div>

        {!isMacDesktop && (
          <label
            title="导入图片或创建叠图组图"
            className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-[5px] text-[#8A8F9B] transition-colors hover:bg-white/[0.07] hover:text-white"
          >
            <Plus className="h-[15px] w-[15px]" strokeWidth={1.7} />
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

      {/* Scrollable Navigation */}
      <div className="flex-1 overflow-y-auto px-2 pb-2">
        {/* Smart Views */}
        <div className="space-y-[1px]">
          {smartItems.map((item) => {
            const isActive = !activeFolderId && activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id, null)}
                className={`flex h-[28px] w-full items-center gap-2.5 rounded-[6px] px-2.5 text-[12.5px] transition-colors ${
                  isActive
                    ? 'bg-white/[0.09] text-white font-medium'
                    : 'text-[#B4B8C2] hover:bg-white/[0.045] hover:text-[#ECEEF2]'
                }`}
              >
                <span className={isActive ? 'text-[#ECEEF2]' : 'text-[#7E8490]'}>
                  {item.icon}
                </span>
                <span className="flex-1 truncate text-left">{item.label}</span>
                {item.count !== undefined && item.count > 0 && (
                  <span className="text-[11px] text-[#5F646F] tabular-nums">
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Folders Tree Section */}
        <div className="mt-5">
          <div className="mb-1 flex items-center justify-between px-2.5">
            <span className="text-[11px] font-medium text-[#666B75]">
              文件夹 ({folders.length})
            </span>
            <button
              type="button"
              data-folder-create-trigger="true"
              onClick={() => {
                setMenuFolderId(null);
                setCreatingParentId(null);
                setNewFolderName('');
                setNewFolderColor('');
                requestAnimationFrame(() => createInputRef.current?.focus());
              }}
              title="新建文件夹"
              className="flex h-5 w-5 items-center justify-center rounded text-[#6D727E] hover:bg-white/[0.07] hover:text-[#ECEEF2]"
            >
              <FolderPlus className="h-3.5 w-3.5" strokeWidth={1.6} />
            </button>
          </div>

          {creatingParentId === null && renderCreateFolderForm(0)}

          <div className="space-y-[1px]">
            {rootFolders.map((f) => renderFolderNode(f, 0))}
          </div>
        </div>
      </div>

      {/* Bottom Filter Box (Exact Eagle macOS bottom-left!) */}
      <div className="p-2">
        <div className="flex h-[27px] items-center gap-1.5 rounded-[6px] border border-white/[0.06] bg-[#151619] px-2 focus-within:border-white/[0.16]">
          <Search className="h-3 w-3 text-[#656A75]" strokeWidth={1.8} />
          <input
            value={folderSearch}
            onChange={(e) => setFolderSearch(e.target.value)}
            placeholder="筛选"
            className="w-full bg-transparent text-[12px] text-[#E5E7EB] placeholder-[#5A5F6A] outline-none"
          />
          {folderSearch && (
            <button
              type="button"
              onClick={() => setFolderSearch('')}
              className="text-[#656A75] hover:text-white"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>
    </aside>
  );
};
