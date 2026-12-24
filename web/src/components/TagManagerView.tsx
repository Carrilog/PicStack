import React, { useState } from 'react';
import { Tag, Plus, Trash2, Edit3, Check, Search } from 'lucide-react';
import { useLibraryStore } from '../store/useLibraryStore';
import { api } from '../api/client';

const COLORS = [
  '#5E8BFF',
  '#A78BFA',
  '#F472B6',
  '#FB7185',
  '#FB923C',
  '#FBBF24',
  '#34D399',
  '#38BDF8',
  '#94A3B8',
];

export const TagManagerView: React.FC = () => {
  const { uiTheme, tags, toggleFilterTag, navigate, refreshAll, notify } = useLibraryStore();
  const isGlass = uiTheme !== 'classic-dark';

  const [search, setSearch] = useState('');
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState(COLORS[0]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');

  const filtered = tags.filter((t) =>
    t.name.toLowerCase().includes(search.trim().toLowerCase())
  );

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    try {
      await api.createTag({ name: newName.trim(), color: newColor });
      setNewName('');
      await refreshAll();
      notify(`已创建标签 ${newName.trim()}`, 'success');
    } catch (err: any) {
      notify(err.message || '创建标签失败', 'error');
    }
  };

  const handleSaveEdit = async (id: string) => {
    if (!editDraft.trim()) {
      setEditingId(null);
      return;
    }
    try {
      await api.updateTag(id, { name: editDraft.trim() });
      setEditingId(null);
      await refreshAll();
    } catch (err: any) {
      notify(err.message || '重命名失败', 'error');
    }
  };

  return (
    <div
      className={`flex-1 overflow-y-auto bg-[var(--bg-canvas)] px-6 ${
        isGlass ? 'pt-[72px] pb-24 md:pb-12' : 'py-6'
      }`}
    >
      <div className="mx-auto max-w-4xl">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-[16px] font-semibold text-[var(--text-primary)]">标签管理</h2>
            <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">
              点击任意标签即可筛选对应的图片与叠图组图，共 {tags.length} 个标签。
            </p>
          </div>

          <div
            className={`lg-well flex h-[32px] items-center gap-1.5 px-3 ${
              isGlass ? 'rounded-full' : 'rounded-[6px]'
            }`}
          >
            <Search className="h-3.5 w-3.5 text-[var(--text-faint)]" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜索标签"
              className="w-40 bg-transparent text-[12px] text-[var(--text-primary)] placeholder-[var(--text-faint)] outline-none"
            />
          </div>
        </div>

        <form
          onSubmit={handleCreate}
          className={`lg-panel relative mb-5 flex flex-wrap items-center gap-3 p-3.5 ${
            isGlass ? 'rounded-2xl' : 'rounded-lg'
          }`}
        >
          <Tag className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.75} />
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="新建标签名称..."
            className={`lg-well h-[32px] min-w-[200px] flex-1 px-3 text-[12px] text-[var(--text-primary)] placeholder-[var(--text-faint)] outline-none ${
              isGlass ? 'rounded-full' : 'rounded-[5px]'
            }`}
          />
          <div className="flex items-center gap-1.5">
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setNewColor(c)}
                className={`h-3.5 w-3.5 rounded-full transition-transform ${
                  newColor === c
                    ? 'scale-125 ring-2 ring-[var(--text-primary)]'
                    : 'hover:scale-110'
                }`}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
          <button
            type="submit"
            className={`lg-btn-accent flex h-[32px] items-center gap-1 px-4 text-[12px] font-medium ${
              isGlass ? 'rounded-full' : 'rounded-[5px]'
            }`}
          >
            <Plus className="h-3.5 w-3.5" />
            <span>添加</span>
          </button>
        </form>

        {filtered.length === 0 ? (
          <div className="lg-well rounded-2xl border-dashed py-16 text-center text-[12px] text-[var(--text-muted)]">
            暂无匹配的标签
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((tag) => (
              <div
                key={tag.id}
                className={`lg-panel group relative flex items-center justify-between gap-2 px-3.5 py-2.5 transition-transform duration-150 hover:-translate-y-[1px] ${
                  isGlass ? 'rounded-2xl' : 'rounded-lg'
                }`}
              >
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full shadow-sm"
                    style={{ backgroundColor: tag.color || '#8B909B' }}
                  />
                  {editingId === tag.id ? (
                    <input
                      autoFocus
                      value={editDraft}
                      onChange={(e) => setEditDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void handleSaveEdit(tag.id);
                        if (e.key === 'Escape') setEditingId(null);
                      }}
                      className="lg-well flex-1 rounded-lg px-2 py-0.5 text-[12px] text-[var(--text-primary)] outline-none"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        toggleFilterTag(tag.id);
                        navigate('all', null);
                      }}
                      className="truncate text-left text-[12.5px] font-medium text-[var(--text-primary)] transition-colors hover:text-[var(--accent-text)]"
                    >
                      {tag.name}
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1">
                  <span className="mr-1 text-[11px] text-[var(--text-muted)] tabular-nums">
                    {tag.count || 0}
                  </span>
                  {editingId === tag.id ? (
                    <button
                      type="button"
                      onClick={() => void handleSaveEdit(tag.id)}
                      className="rounded-full p-1 text-emerald-500 hover:bg-[var(--hover-surface)]"
                    >
                      <Check className="h-3.5 w-3.5" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(tag.id);
                        setEditDraft(tag.name);
                      }}
                      className="rounded-full p-1 text-[var(--text-muted)] opacity-0 transition-opacity hover:bg-[var(--hover-surface)] hover:text-[var(--text-primary)] group-hover:opacity-100"
                    >
                      <Edit3 className="h-3 w-3" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={async () => {
                      if (!window.confirm(`确定删除标签「${tag.name}」吗？`)) return;
                      await api.deleteTag(tag.id);
                      await refreshAll();
                    }}
                    className="rounded-full p-1 text-[var(--text-muted)] opacity-0 transition-opacity hover:bg-rose-500/20 hover:text-rose-500 group-hover:opacity-100"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
