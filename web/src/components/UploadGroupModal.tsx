import React, { useState, useEffect } from 'react';
import { Layers, Image as ImageIcon, X, Check } from 'lucide-react';
import { useLibraryStore } from '../store/useLibraryStore';
import { api } from '../api/client';

export const UploadGroupModal: React.FC = () => {
  const {
    uploadModalFiles,
    setUploadModalFiles,
    folders,
    activeFolderId,
    refreshAll,
    notify,
  } = useLibraryStore();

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

  return (
    <div
      onClick={() => !submitting && setUploadModalFiles(null)}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
    >
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-xl border border-white/[0.1] bg-[#1E1F23] p-4 shadow-2xl"
      >
        <div className="mb-3.5 flex items-center justify-between">
          <h3 className="text-[13px] font-medium text-[#ECEEF2]">
            导入 {uploadModalFiles.length} 张图片
          </h3>
          <button
            type="button"
            onClick={() => setUploadModalFiles(null)}
            className="rounded-[5px] p-1 text-[#7E8490] hover:bg-white/[0.08] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mb-3.5 flex gap-1.5 overflow-x-auto pb-1">
          {previews.map((url, idx) => (
            <div
              key={idx}
              className="relative h-14 w-14 shrink-0 overflow-hidden rounded-[5px] border border-white/[0.08] bg-[#141517]"
            >
              <img src={url} alt="" className="h-full w-full object-cover" />
              <span className="absolute right-1 bottom-0.5 rounded bg-black/70 px-1 text-[9px] text-white">
                {idx + 1}
              </span>
            </div>
          ))}
          {uploadModalFiles.length > 8 && (
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-[5px] border border-white/[0.08] bg-[#141517] text-[11px] text-[#8E939F]">
              +{uploadModalFiles.length - 8}
            </div>
          )}
        </div>

        {uploadModalFiles.length > 1 && (
          <div className="mb-3.5 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setMode('group')}
              className={`flex items-start gap-2 rounded-lg border p-2.5 text-left transition-colors ${
                mode === 'group'
                  ? 'border-[#0A84FF] bg-[#0A84FF]/12 text-white'
                  : 'border-white/[0.08] bg-[#151619] text-[#B4B8C2] hover:border-white/[0.16]'
              }`}
            >
              <Layers className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#4DA3FF]" />
              <div>
                <div className="text-[12px] font-medium">存为叠图组图</div>
                <div className="mt-0.5 text-[10.5px] text-[#7D828D]">
                  叠加展示，统一打标
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setMode('single')}
              className={`flex items-start gap-2 rounded-lg border p-2.5 text-left transition-colors ${
                mode === 'single'
                  ? 'border-[#0A84FF] bg-[#0A84FF]/12 text-white'
                  : 'border-white/[0.08] bg-[#151619] text-[#B4B8C2] hover:border-white/[0.16]'
              }`}
            >
              <ImageIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#8E939F]" />
              <div>
                <div className="text-[12px] font-medium">作为散图导入</div>
                <div className="mt-0.5 text-[10.5px] text-[#7D828D]">
                  生成 {uploadModalFiles.length} 张独立卡片
                </div>
              </div>
            </button>
          </div>
        )}

        <div className="space-y-2.5 text-[12px]">
          <div>
            <label className="mb-1 block text-[11px] text-[#7D828D]">标题</label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="h-[30px] w-full rounded-[6px] border border-white/[0.08] bg-[#141518] px-2.5 text-white outline-none focus:border-[#0A84FF]"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block text-[11px] text-[#7D828D]">文件夹</label>
              <select
                value={folderId}
                onChange={(e) => setFolderId(e.target.value)}
                className="h-[30px] w-full rounded-[6px] border border-white/[0.08] bg-[#141518] px-2 text-white outline-none"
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
              <label className="mb-1 block text-[11px] text-[#7D828D]">标签</label>
              <input
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
                placeholder="空格或逗号分隔"
                className="h-[30px] w-full rounded-[6px] border border-white/[0.08] bg-[#141518] px-2.5 text-white outline-none focus:border-[#0A84FF]"
              />
            </div>
          </div>
        </div>

        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            disabled={submitting}
            onClick={() => setUploadModalFiles(null)}
            className="rounded-[6px] bg-white/[0.06] px-3.5 py-1.5 text-[12px] text-[#C9CDD6] hover:bg-white/[0.12]"
          >
            取消
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="flex items-center gap-1 rounded-[6px] bg-[#0A84FF] px-3.5 py-1.5 text-[12px] font-medium text-white hover:bg-[#0071E3] disabled:opacity-50"
          >
            <Check className="h-3.5 w-3.5" />
            <span>{submitting ? '导入中...' : '确认'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
