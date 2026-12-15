import React, { useState, useEffect, useMemo } from 'react';
import { Tag, X, Plus, Check } from 'lucide-react';
import { useLibraryStore } from '../store/useLibraryStore';
import { api } from '../api/client';

export const QuickTagModal: React.FC = () => {
  const {
    tagModalTarget,
    setTagModalTarget,
    tags: allTags,
    assets,
    refreshAll,
    notify,
  } = useLibraryStore();

  const [input, setInput] = useState('');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [applyToImages, setApplyToImages] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!tagModalTarget) {
      setInput('');
      setSelectedTags([]);
      return;
    }
    setInput('');
    setSelectedTags([]);
    setApplyToImages(true);
  }, [tagModalTarget]);

  const targetSummary = useMemo(() => {
    if (!tagModalTarget) return '';
    if (tagModalTarget.title) return tagModalTarget.title;
    if (tagModalTarget.type === 'assets') {
      return tagModalTarget.assetIds.length === 1
        ? '为所选图片添加标签'
        : `批量为已选 ${tagModalTarget.assetIds.length} 项添加标签`;
    }
    if (tagModalTarget.type === 'group_images') {
      const a = assets.find((x) => x.id === tagModalTarget.assetId);
      return `批量为组图全部 ${a?.imageCount || ''} 张照片添加标签`;
    }
    return '为当前单张照片添加标签';
  }, [tagModalTarget, assets]);

  const hasGroupInAssets = useMemo(() => {
    if (!tagModalTarget || tagModalTarget.type !== 'assets') return false;
    return tagModalTarget.assetIds.some(
      (id) => assets.find((a) => a.id === id)?.isGroup
    );
  }, [tagModalTarget, assets]);

  if (!tagModalTarget) return null;

  const filteredSuggestions = allTags.filter(
    (t) =>
      !selectedTags.some((s) => s.toLowerCase() === t.name.toLowerCase()) &&
      (!input.trim() || t.name.toLowerCase().includes(input.trim().toLowerCase()))
  );

  const commitInput = () => {
    const parts = input
      .split(/[,，\s]+/)
      .map((s) => s.trim().replace(/^#+/, ''))
      .filter(Boolean);
    if (parts.length > 0) {
      setSelectedTags((prev) => [...new Set([...prev, ...parts])]);
    }
    setInput('');
  };

  const toggleTag = (name: string) => {
    setSelectedTags((prev) =>
      prev.includes(name) ? prev.filter((x) => x !== name) : [...prev, name]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const pending = input
      .split(/[,，\s]+/)
      .map((s) => s.trim().replace(/^#+/, ''))
      .filter(Boolean);
    const finalTags = [...new Set([...selectedTags, ...pending])];
    if (finalTags.length === 0) return;

    setSubmitting(true);
    try {
      if (tagModalTarget.type === 'assets') {
        await api.batchAssets({
          assetIds: tagModalTarget.assetIds,
          action: 'add_tags',
          tags: finalTags,
          applyToImages: hasGroupInAssets ? applyToImages : false,
        });
      } else if (tagModalTarget.type === 'group_images') {
        await api.batchTagGroup(tagModalTarget.assetId, {
          addTags: finalTags,
          target: 'both',
        });
      } else if (tagModalTarget.type === 'single_image') {
        await api.updateImage(tagModalTarget.imageId, {
          addTags: finalTags,
        });
      }
      await refreshAll();
      notify(`已添加 ${finalTags.length} 个标签`, 'success');
      setTagModalTarget(null);
    } catch (err: any) {
      notify(err.message || '添加标签失败', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      onClick={() => !submitting && setTagModalTarget(null)}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
    >
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-xl border border-white/[0.1] bg-[#1E1F23] p-4 shadow-2xl"
      >
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Tag className="h-4 w-4 text-[#9CA3AF]" strokeWidth={1.7} />
            <h3 className="text-[13px] font-medium text-[#ECEEF2]">{targetSummary}</h3>
          </div>
          <button
            type="button"
            onClick={() => setTagModalTarget(null)}
            className="rounded-[5px] p-1 text-[#7E8490] hover:bg-white/[0.08] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Selected tag pills */}
        {selectedTags.length > 0 && (
          <div className="mb-2.5 flex flex-wrap gap-1.5">
            {selectedTags.map((name) => (
              <span
                key={name}
                className="inline-flex items-center gap-1 rounded-[5px] bg-[#0A84FF]/20 px-2 py-0.5 text-[11.5px] text-white ring-1 ring-[#0A84FF]/50"
              >
                <span>#{name}</span>
                <button
                  type="button"
                  onClick={() => toggleTag(name)}
                  className="text-white/70 hover:text-white"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
        )}

        {/* Input box */}
        <div className="flex gap-1.5">
          <input
            autoFocus
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && input.trim()) {
                e.preventDefault();
                commitInput();
              } else if (e.key === ',' || e.key === '，') {
                e.preventDefault();
                commitInput();
              }
            }}
            placeholder="输入标签名按回车添加（支持空格或逗号分隔多个）..."
            className="h-[32px] flex-1 rounded-[6px] border border-white/[0.08] bg-[#141518] px-2.5 text-[12px] text-white placeholder-[#5B606B] outline-none focus:border-[#0A84FF]"
          />
          <button
            type="button"
            onClick={commitInput}
            className="flex h-[32px] w-[32px] items-center justify-center rounded-[6px] bg-white/[0.08] text-[#D8DBE2] hover:bg-white/[0.15] hover:text-white"
            title="加入待添加标签"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>

        {/* Existing tag chips for quick 1-click toggle */}
        {filteredSuggestions.length > 0 && (
          <div className="mt-3">
            <div className="mb-1.5 text-[11px] text-[#6E737F]">已有标签（点击快速选择）</div>
            <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto pr-1">
              {filteredSuggestions.slice(0, 30).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => toggleTag(t.name)}
                  className="flex items-center gap-1 rounded-[5px] bg-white/[0.05] px-2 py-1 text-[11.5px] text-[#C9CDD6] transition-colors hover:bg-white/[0.12] hover:text-white"
                >
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: t.color || '#8B909B' }}
                  />
                  <span>{t.name}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Option to propagate tags down to each individual photo inside selected groups */}
        {hasGroupInAssets && (
          <label className="mt-3.5 flex cursor-pointer items-center gap-2 rounded-[6px] border border-white/[0.06] bg-[#151619] px-2.5 py-2 text-[11.5px] text-[#B4B8C2]">
            <input
              type="checkbox"
              checked={applyToImages}
              onChange={(e) => setApplyToImages(e.target.checked)}
              className="accent-[#0A84FF]"
            />
            <span>同时同步添加到所选组图内的每一张照片</span>
          </label>
        )}

        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            disabled={submitting}
            onClick={() => setTagModalTarget(null)}
            className="rounded-[6px] bg-white/[0.06] px-3.5 py-1.5 text-[12px] text-[#C9CDD6] hover:bg-white/[0.12]"
          >
            取消
          </button>
          <button
            type="submit"
            disabled={submitting || (selectedTags.length === 0 && !input.trim())}
            className="flex items-center gap-1 rounded-[6px] bg-[#0A84FF] px-3.5 py-1.5 text-[12px] font-medium text-white hover:bg-[#0071E3] disabled:opacity-45"
          >
            <Check className="h-3.5 w-3.5" />
            <span>{submitting ? '保存中...' : '确认添加'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
