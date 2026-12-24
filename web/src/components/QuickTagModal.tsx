import React, { useState, useEffect, useMemo } from 'react';
import { Tag, X, Plus, Check } from 'lucide-react';
import { useLibraryStore } from '../store/useLibraryStore';
import { api } from '../api/client';

export const QuickTagModal: React.FC = () => {
  const {
    uiTheme,
    tagModalTarget,
    setTagModalTarget,
    tags: allTags,
    assets,
    refreshAll,
    notify,
  } = useLibraryStore();

  const isGlass = uiTheme !== 'classic-dark';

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

  const btnRadius = isGlass ? 'rounded-full' : 'rounded-[6px]';

  return (
    <div
      onClick={() => !submitting && setTagModalTarget(null)}
      style={{ background: 'var(--modal-backdrop)' }}
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 backdrop-blur-md"
    >
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
        className={`lg-popover lg-float-in relative w-full max-w-md p-5 text-[var(--text-primary)] ${
          isGlass ? 'rounded-[24px]' : 'rounded-xl'
        }`}
      >
        <div className="mb-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Tag className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.75} />
            <h3 className="text-[13.5px] font-semibold text-[var(--text-primary)]">
              {targetSummary}
            </h3>
          </div>
          <button
            type="button"
            onClick={() => setTagModalTarget(null)}
            className="rounded-full p-1 text-[var(--text-muted)] transition-colors hover:bg-[var(--hover-surface)] hover:text-[var(--text-primary)]"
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
                className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11.5px] font-medium text-[var(--accent-text)] ring-1 ring-[var(--accent-ring)]"
              >
                <span>#{name}</span>
                <button
                  type="button"
                  onClick={() => toggleTag(name)}
                  className="opacity-70 hover:opacity-100"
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
            className={`lg-well h-[34px] flex-1 px-3 text-[12px] text-[var(--text-primary)] placeholder-[var(--text-faint)] outline-none ${
              isGlass ? 'rounded-full' : 'rounded-[6px]'
            }`}
          />
          <button
            type="button"
            onClick={commitInput}
            className={`lg-btn-subtle flex h-[34px] w-[34px] items-center justify-center ${
              isGlass ? 'rounded-full' : 'rounded-[6px]'
            }`}
            title="加入待添加标签"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>

        {/* Existing tag chips for quick 1-click toggle */}
        {filteredSuggestions.length > 0 && (
          <div className="mt-3.5">
            <div className="mb-1.5 text-[11px] text-[var(--text-muted)]">
              已有标签（点击快速选择）
            </div>
            <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto pr-1">
              {filteredSuggestions.slice(0, 30).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => toggleTag(t.name)}
                  className={`flex items-center gap-1.5 bg-[var(--chip-bg)] px-2.5 py-1 text-[11.5px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--chip-hover)] hover:text-[var(--text-primary)] ${
                    isGlass ? 'rounded-full' : 'rounded-[5px]'
                  }`}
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
          <label
            className={`lg-well mt-3.5 flex cursor-pointer items-center gap-2 px-3 py-2 text-[11.5px] text-[var(--text-secondary)] ${
              isGlass ? 'rounded-xl' : 'rounded-[6px]'
            }`}
          >
            <input
              type="checkbox"
              checked={applyToImages}
              onChange={(e) => setApplyToImages(e.target.checked)}
              className="accent-[var(--accent)]"
            />
            <span>同时同步添加到所选组图内的每一张照片</span>
          </label>
        )}

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            disabled={submitting}
            onClick={() => setTagModalTarget(null)}
            className={`lg-btn-subtle px-4 py-1.5 text-[12px] ${btnRadius}`}
          >
            取消
          </button>
          <button
            type="submit"
            disabled={submitting || (selectedTags.length === 0 && !input.trim())}
            className={`lg-btn-accent flex items-center gap-1 px-4 py-1.5 text-[12px] font-medium disabled:opacity-45 ${btnRadius}`}
          >
            <Check className="h-3.5 w-3.5" />
            <span>{submitting ? '保存中...' : '确认添加'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
