import React, { useState, useEffect } from 'react';
import { Layers, Image as ImageIcon, X, Check } from 'lucide-react';
import { useLibraryStore } from '../store/useLibraryStore';
import { api } from '../api/client';

export const UploadGroupModal: React.FC = () => {
  const {
    uiTheme,
    uploadModalFiles,
    setUploadModalFiles,
    folders,
    activeFolderId,
    refreshAll,
    notify,
  } = useLibraryStore();

  const isGlass = uiTheme !== 'classic-dark';

  const [mode, setMode] = useState<'group' | 'single'>('group');
  const [title, setTitle] = useState('');
  const [folderId, setFolderId] = useState<string>('');
  const [tagsText, setTagsText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [previews, setPreviews] = useState<string[]>([]);

  useEffect(() => {
    if (!uploadModalFiles || uploadModalFiles.length === 0) {
      setPreviews([]);
      return;
    }
    setMode(uploadModalFiles.length > 1 ? 'group' : 'single');
    setFolderId(activeFolderId || '');
    const firstName = uploadModalFiles[0].name.replace(/\.[^.]+$/, '');
    setTitle(
      uploadModalFiles.length > 1
        ? `${firstName} 等 ${uploadModalFiles.length} 张`
        : firstName
    );
    const urls = uploadModalFiles.slice(0, 8).map((f) => URL.createObjectURL(f));
    setPreviews(urls);
    return () => {
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [uploadModalFiles, activeFolderId]);

  if (!uploadModalFiles || uploadModalFiles.length === 0) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const fd = new FormData();
      uploadModalFiles.forEach((f) => fd.append('files', f));
      fd.append('mode', mode);
      fd.append('title', title.trim());
      if (folderId) fd.append('folderId', folderId);
      if (tagsText.trim()) {
        const list = tagsText
          .split(/[,，\s]+/)
          .map((s) => s.trim())
          .filter(Boolean);
        fd.append('tags', JSON.stringify(list));
      }
      await api.uploadFiles(fd);
      setUploadModalFiles(null);
      setTagsText('');
      await refreshAll();
      notify(
        mode === 'group' && uploadModalFiles.length > 1
          ? `已创建叠图组图（${uploadModalFiles.length} 张）`
          : `已导入 ${uploadModalFiles.length} 张图片`,
        'success'
      );
    } catch (err: any) {
      notify(err.message || '导入失败', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const inputRadius = isGlass ? 'rounded-xl' : 'rounded-[6px]';
  const btnRadius = isGlass ? 'rounded-full' : 'rounded-[6px]';

  return (
    <div
      onClick={() => !submitting && setUploadModalFiles(null)}
      style={{ background: 'var(--modal-backdrop)' }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-md"
    >
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
        className={`lg-popover lg-float-in relative w-full max-w-md p-5 text-[var(--text-primary)] ${
          isGlass ? 'rounded-[24px]' : 'rounded-xl'
        }`}
      >
        <div className="mb-3.5 flex items-center justify-between">
          <h3 className="text-[13.5px] font-semibold text-[var(--text-primary)]">
            导入 {uploadModalFiles.length} 张图片
          </h3>
          <button
            type="button"
            onClick={() => setUploadModalFiles(null)}
            className="rounded-full p-1 text-[var(--text-muted)] transition-colors hover:bg-[var(--hover-surface)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mb-3.5 flex gap-2 overflow-x-auto pb-1">
          {previews.map((url, idx) => (
            <div
              key={idx}
              className={`relative h-14 w-14 shrink-0 overflow-hidden border border-[var(--border-subtle)] ${
                isGlass ? 'rounded-xl' : 'rounded-[5px]'
              }`}
              style={{ backgroundColor: 'var(--card-frame-bg)' }}
            >
              <img src={url} alt="" className="h-full w-full object-cover" />
              <span className="lg-photo-badge absolute right-1 bottom-1 rounded-full px-1 text-[8.5px]">
                {idx + 1}
              </span>
            </div>
          ))}
          {uploadModalFiles.length > 8 && (
            <div
              className={`lg-well flex h-14 w-14 shrink-0 items-center justify-center text-[11px] font-medium text-[var(--text-muted)] ${
                isGlass ? 'rounded-xl' : 'rounded-[5px]'
              }`}
            >
              +{uploadModalFiles.length - 8}
            </div>
          )}
        </div>

        {uploadModalFiles.length > 1 && (
          <div className="mb-3.5 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setMode('group')}
              className={`flex items-start gap-2 border p-2.5 text-left transition-all ${
                isGlass ? 'rounded-2xl' : 'rounded-lg'
              } ${
                mode === 'group'
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                  : 'lg-well text-[var(--text-secondary)] hover:border-[var(--border-subtle)]'
              }`}
            >
              <Layers className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
              <div>
                <div className="text-[12px] font-medium text-[var(--text-primary)]">
                  存为叠图组图
                </div>
                <div className="mt-0.5 text-[10.5px] text-[var(--text-muted)]">
                  叠加展示，统一打标
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setMode('single')}
              className={`flex items-start gap-2 border p-2.5 text-left transition-all ${
                isGlass ? 'rounded-2xl' : 'rounded-lg'
              } ${
                mode === 'single'
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                  : 'lg-well text-[var(--text-secondary)] hover:border-[var(--border-subtle)]'
              }`}
            >
              <ImageIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
              <div>
                <div className="text-[12px] font-medium text-[var(--text-primary)]">
                  作为散图导入
                </div>
                <div className="mt-0.5 text-[10.5px] text-[var(--text-muted)]">
                  生成 {uploadModalFiles.length} 张独立卡片
                </div>
              </div>
            </button>
          </div>
        )}

        <div className="space-y-2.5 text-[12px]">
          <div>
            <label className="mb-1 block text-[11px] text-[var(--text-muted)]">标题</label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className={`lg-well h-[32px] w-full px-3 text-[var(--text-primary)] outline-none ${inputRadius}`}
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block text-[11px] text-[var(--text-muted)]">文件夹</label>
              <select
                value={folderId}
                onChange={(e) => setFolderId(e.target.value)}
                className={`lg-well h-[32px] w-full px-2.5 text-[var(--text-primary)] outline-none ${inputRadius}`}
              >
                <option value="">未分类</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] text-[var(--text-muted)]">标签</label>
              <input
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
                placeholder="空格或逗号分隔"
                className={`lg-well h-[32px] w-full px-3 text-[var(--text-primary)] placeholder-[var(--text-faint)] outline-none ${inputRadius}`}
              />
            </div>
          </div>
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            disabled={submitting}
            onClick={() => setUploadModalFiles(null)}
            className={`lg-btn-subtle px-4 py-1.5 text-[12px] ${btnRadius}`}
          >
            取消
          </button>
          <button
            type="submit"
            disabled={submitting}
            className={`lg-btn-accent flex items-center gap-1 px-4 py-1.5 text-[12px] font-medium disabled:opacity-50 ${btnRadius}`}
          >
            <Check className="h-3.5 w-3.5" />
            <span>{submitting ? '导入中...' : '确认'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
