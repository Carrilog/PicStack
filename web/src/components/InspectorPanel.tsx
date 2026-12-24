import React, { useState, useEffect } from 'react';
import {
  Star,
  ExternalLink,
  Layers,
  Plus,
  X,
  Split,
  Crown,
  Trash2,
  ArrowLeft,
  ArrowRight,
  Download,
  Tag,
  Sparkles,
} from 'lucide-react';
import { useLibraryStore } from '../store/useLibraryStore';
import { api } from '../api/client';

function formatBytes(bytes: number) {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

function formatDate(ts: number) {
  if (!ts) return '-';
  const d = new Date(ts);
  return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(
    d.getDate()
  ).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(
    d.getMinutes()
  ).padStart(2, '0')}`;
}

export const InspectorPanel: React.FC = () => {
  const {
    uiTheme,
    assets,
    folders,
    tags: allTags,
    stats,
    activeFolderId,
    selectedIds,
    refreshAll,
    setFilterColor,
    openLightbox,
    mergeSelectedIntoGroup,
    dissolveAssetGroup,
    setTagModalTarget,
    notify,
  } = useLibraryStore();

  const isGlass = uiTheme !== 'classic-dark';

  const selectedAssets = assets.filter((a) => selectedIds.includes(a.id));
  const singleAsset = selectedAssets.length === 1 ? selectedAssets[0] : null;
  const activeFolder = activeFolderId
    ? folders.find((f) => f.id === activeFolderId)
    : null;

  const [titleDraft, setTitleDraft] = useState('');
  const [descDraft, setDescDraft] = useState('');
  const [tagInput, setTagInput] = useState('');
  const [batchTagInput, setBatchTagInput] = useState('');
  const [folderDescDraft, setFolderDescDraft] = useState('');
  const [focusedImageId, setFocusedImageId] = useState<string | null>(null);
  const [singleImgTagInput, setSingleImgTagInput] = useState('');

  useEffect(() => {
    if (singleAsset) {
      setTitleDraft(singleAsset.title || '');
      setDescDraft(singleAsset.description || '');
      setFocusedImageId((prev) =>
        singleAsset.images.some((i) => i.id === prev)
          ? prev
          : singleAsset.coverImageId || singleAsset.images[0]?.id || null
      );
    } else {
      setFocusedImageId(null);
    }
  }, [singleAsset?.id, singleAsset?.title, singleAsset?.description]);

  useEffect(() => {
    if (activeFolder) {
      setFolderDescDraft(activeFolder.description || '');
    }
  }, [activeFolder?.id, activeFolder?.description]);

  const panelClassName = isGlass
    ? 'lg-panel relative z-20 m-2.5 ml-0 flex h-[calc(100%-20px)] w-[274px] shrink-0 flex-col overflow-hidden rounded-[20px] text-[12px]'
    : 'relative flex h-full w-[268px] shrink-0 flex-col overflow-hidden border-l border-[var(--border-hairline)] bg-[#1C1D20] text-[12px]';

  const inputRadius = isGlass ? 'rounded-xl' : 'rounded-[5px]';
  const btnRadius = isGlass ? 'rounded-full' : 'rounded-[6px]';

  // 1. MULTI-SELECTION INSPECTOR
  if (selectedAssets.length > 1) {
    const totalPics = selectedAssets.reduce((acc, a) => acc + a.imageCount, 0);
    return (
      <aside className={panelClassName}>
        <div className="flex flex-1 flex-col overflow-y-auto p-3.5">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-[13px] font-semibold text-[var(--text-primary)]">
              已选 {selectedAssets.length} 项
            </span>
            <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
              共 {totalPics} 张图
            </span>
          </div>

          <button
            type="button"
            onClick={() => void mergeSelectedIntoGroup()}
            className={`lg-btn-accent mb-4 flex w-full items-center justify-center gap-1.5 py-2 text-[12px] font-medium ${btnRadius}`}
          >
            <Layers className="h-3.5 w-3.5" />
            <span>叠加合并为组图 ({totalPics} 张)</span>
          </button>

          <div className="mb-3.5 space-y-1.5">
            <label className="text-[11px] text-[var(--text-muted)]">批量添加标签</label>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!batchTagInput.trim()) return;
                await api.batchAssets({
                  assetIds: selectedIds,
                  action: 'add_tags',
                  tags: batchTagInput.split(/[,，\s]+/).filter(Boolean),
                });
                setBatchTagInput('');
                await refreshAll();
                notify('已批量添加标签', 'success');
              }}
              className="flex gap-1.5"
            >
              <input
                value={batchTagInput}
                onChange={(e) => setBatchTagInput(e.target.value)}
                placeholder="输入标签回车"
                className={`lg-well flex-1 px-2.5 py-1.5 text-[12px] text-[var(--text-primary)] placeholder-[var(--text-faint)] outline-none ${inputRadius}`}
              />
              <button
                type="submit"
                className={`lg-btn-subtle px-3 text-[12px] ${inputRadius}`}
              >
                添加
              </button>
            </form>
          </div>

          <div className="mb-4 space-y-1.5">
            <label className="text-[11px] text-[var(--text-muted)]">批量移至文件夹</label>
            <select
              defaultValue=""
              onChange={async (e) => {
                const fid = e.target.value === '__none__' ? null : e.target.value;
                if (!e.target.value) return;
                await api.batchAssets({
                  assetIds: selectedIds,
                  action: 'move_folder',
                  folderId: fid,
                });
                await refreshAll();
                notify('已批量移动文件夹', 'success');
                e.target.value = '';
              }}
              className={`lg-well w-full px-2.5 py-1.5 text-[12px] text-[var(--text-primary)] outline-none ${inputRadius}`}
            >
              <option value="">选择目标文件夹...</option>
              <option value="__none__">未分类</option>
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={async () => {
              await api.batchAssets({ assetIds: selectedIds, action: 'trash' });
              await refreshAll();
              notify(`已移入回收站`, 'info');
            }}
            className={`mt-auto flex w-full items-center justify-center gap-1.5 border border-rose-500/25 bg-rose-500/10 py-1.5 text-[12px] font-medium text-rose-500 transition-colors hover:bg-rose-500/20 ${btnRadius}`}
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>移入回收站</span>
          </button>
        </div>
      </aside>
    );
  }

  // 2. EMPTY SELECTION -> CLEAN SUMMARY INSPECTOR
  if (!singleAsset) {
    const viewTotalBytes = assets.reduce((acc, a) => acc + (a.totalSize || 0), 0);
    const viewTotalImages = assets.reduce((acc, a) => acc + a.imageCount, 0);

    return (
      <aside className={panelClassName}>
        <div className="flex flex-1 flex-col overflow-y-auto p-3.5">
          <div
            className={`lg-well mb-2.5 flex h-[32px] items-center px-3 text-[12.5px] font-semibold text-[var(--text-primary)] ${inputRadius}`}
          >
            {activeFolder ? activeFolder.name : '全部'}
          </div>

          {activeFolder ? (
            <textarea
              value={folderDescDraft}
              onChange={(e) => setFolderDescDraft(e.target.value)}
              onBlur={async () => {
                if (folderDescDraft !== activeFolder.description) {
                  await api.updateFolder(activeFolder.id, { description: folderDescDraft });
                  await refreshAll();
                }
              }}
              placeholder="描述"
              rows={3}
              className={`lg-well mb-4 w-full resize-none px-3 py-2 text-[12px] text-[var(--text-primary)] placeholder-[var(--text-faint)] outline-none ${inputRadius}`}
            />
          ) : (
            <div
              className={`lg-well mb-4 px-3 py-2.5 text-[11.5px] leading-relaxed text-[var(--text-muted)] ${inputRadius}`}
            >
              拖入图片或通过浏览器插件收藏，支持多图叠加组图与自由画布平铺。
            </div>
          )}

          <div className="border-t border-[var(--border-hairline)] pt-3.5">
            <div className="mb-2.5 text-[11.5px] font-medium text-[var(--text-secondary)]">
              基本信息
            </div>
            <dl className="space-y-2 text-[12px]">
              <div className="flex items-center justify-between">
                <dt className="text-[var(--text-muted)]">文件数</dt>
                <dd className="text-[var(--text-primary)] tabular-nums">{assets.length}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-[var(--text-muted)]">组图数</dt>
                <dd className="text-[var(--text-primary)] tabular-nums">{stats.groups}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-[var(--text-muted)]">照片总数</dt>
                <dd className="text-[var(--text-primary)] tabular-nums">{viewTotalImages}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-[var(--text-muted)]">占用空间</dt>
                <dd className="text-[var(--text-primary)] tabular-nums">
                  {formatBytes(activeFolder ? viewTotalBytes : stats.totalBytes)}
                </dd>
              </div>
              {activeFolder && (
                <div className="flex items-center justify-between">
                  <dt className="text-[var(--text-muted)]">添加日期</dt>
                  <dd className="text-[var(--text-secondary)] tabular-nums">
                    {formatDate(activeFolder.createdAt)}
                  </dd>
                </div>
              )}
            </dl>
          </div>
        </div>
      </aside>
    );
  }

  // 3. SINGLE ASSET OR STACKED GROUP INSPECTOR
  const currentTagNames = singleAsset.tags.map((t) => t.name);
  const tagSuggestions = allTags
    .filter(
      (t) =>
        !currentTagNames.some((n) => n.toLowerCase() === t.name.toLowerCase()) &&
        (!tagInput.trim() ||
          t.name.toLowerCase().includes(tagInput.trim().toLowerCase()))
    )
    .slice(0, 5);

  const addTagToAsset = async (rawName: string) => {
    const clean = rawName.trim().replace(/^#+/, '');
    if (!clean) return;
    const next = [...new Set([...currentTagNames, clean])];
    setTagInput('');
    await api.updateAsset(singleAsset.id, { tags: next });
    await refreshAll();
  };

  const removeTagFromAsset = async (tagName: string) => {
    const next = currentTagNames.filter((n) => n !== tagName);
    await api.updateAsset(singleAsset.id, { tags: next });
    await refreshAll();
  };

  const handleMoveImage = async (index: number, delta: number) => {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= singleAsset.images.length) return;
    const ids = singleAsset.images.map((i) => i.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(nextIdx, 0, moved);
    await api.reorderGroupImages(singleAsset.id, ids, nextIdx === 0 || index === 0);
    await refreshAll();
  };

  return (
    <aside className={panelClassName}>
      <div className="flex flex-1 flex-col overflow-y-auto p-3.5">
        {/* Clean Thumbnail Preview */}
        <div
          onClick={() => openLightbox(singleAsset.id, 0)}
          className={`lg-well group relative mb-3 flex max-h-44 shrink-0 cursor-pointer items-center justify-center overflow-hidden ${
            isGlass ? 'rounded-2xl' : 'rounded-[6px]'
          }`}
        >
          {singleAsset.coverImage && (
            <img
              src={singleAsset.coverImage.thumbUrl}
              alt={singleAsset.title}
              className="max-h-44 w-full object-contain transition-transform duration-200 group-hover:scale-[1.02]"
            />
          )}
          {singleAsset.isGroup && (
            <span
              className={`absolute top-2 right-2 flex items-center gap-1 text-[10px] font-medium ${
                isGlass
                  ? 'lg-photo-badge rounded-full px-2 py-[2px]'
                  : 'rounded-[4px] bg-black/60 px-1.5 py-[2px] text-white backdrop-blur-md'
              }`}
            >
              <Layers className="h-[10px] w-[10px]" />
              {singleAsset.imageCount}
            </span>
          )}
        </div>

        {/* Signature Continuous Dominant Palette Bar */}
        {singleAsset.dominantColors.length > 0 && (
          <div
            className={`mb-3 flex w-full shrink-0 overflow-hidden border border-[var(--border-subtle)] shadow-inner ${
              isGlass ? 'h-[12px] rounded-full' : 'h-[10px] rounded-[4px]'
            }`}
          >
            {singleAsset.dominantColors.map((hex) => (
              <button
                key={hex}
                type="button"
                onClick={() => setFilterColor(hex)}
                title={`按主色 ${hex} 筛选`}
                className="h-full flex-1 transition-opacity hover:opacity-80"
                style={{ backgroundColor: hex }}
              />
            ))}
          </div>
        )}

        {/* Title Input */}
        <input
          value={titleDraft}
          onChange={(e) => setTitleDraft(e.target.value)}
          onBlur={async () => {
            if (titleDraft !== singleAsset.title) {
              await api.updateAsset(singleAsset.id, { title: titleDraft });
              await refreshAll();
            }
          }}
          placeholder="名称"
          className={`lg-well mb-2 h-[32px] w-full shrink-0 px-2.5 text-[12.5px] font-medium text-[var(--text-primary)] placeholder-[var(--text-faint)] outline-none ${inputRadius}`}
        />

        {/* Description / Xiaohongshu Post Copy */}
        <textarea
          value={descDraft}
          onChange={(e) => setDescDraft(e.target.value)}
          onBlur={async () => {
            if (descDraft !== singleAsset.description) {
              await api.updateAsset(singleAsset.id, { description: descDraft });
              await refreshAll();
            }
          }}
          rows={3}
          placeholder="添加注释"
          className={`lg-well mb-2.5 min-h-[72px] w-full shrink-0 resize-none px-2.5 py-2 text-[12px] leading-relaxed text-[var(--text-secondary)] placeholder-[var(--text-faint)] outline-none ${inputRadius}`}
        />

        {/* Rating & Source Link */}
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-0.5">
            {[1, 2, 3, 4, 5].map((star) => (
              <button
                key={star}
                type="button"
                onClick={async () => {
                  const next = singleAsset.rating === star ? 0 : star;
                  await api.updateAsset(singleAsset.id, { rating: next });
                  await refreshAll();
                }}
                className="p-0.5"
              >
                <Star
                  className={`h-3.5 w-3.5 transition-colors ${
                    star <= singleAsset.rating
                      ? 'fill-amber-400 text-amber-400'
                      : 'text-[var(--text-faint)] hover:text-amber-400'
                  }`}
                />
              </button>
            ))}
          </div>

          {singleAsset.sourceUrl && (
            <a
              href={singleAsset.sourceUrl}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1 text-[11px] text-[var(--accent-text)] transition-opacity hover:opacity-80"
            >
              <span className="max-w-[125px] truncate">
                {singleAsset.sourceType === 'xiaohongshu'
                  ? singleAsset.author
                    ? `小红书 · ${singleAsset.author}`
                    : '小红书原帖'
                  : singleAsset.sourceType === 'instagram'
                    ? singleAsset.author
                      ? `Instagram · ${singleAsset.author}`
                      : 'Instagram 原帖'
                    : '来源链接'}
              </span>
              <ExternalLink className="h-3 w-3 shrink-0" />
            </a>
          )}
        </div>

        {/* Tags Section */}
        <div className="mb-3 border-t border-[var(--border-hairline)] pt-3">
          <div className="mb-2 flex items-center justify-between text-[11px] text-[var(--text-muted)]">
            <span>标签</span>
            {singleAsset.tags.length > 0 && (
              <span className="tabular-nums">{singleAsset.tags.length}</span>
            )}
          </div>

          {singleAsset.tags.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-1">
              {singleAsset.tags.map((tag) => (
                <span
                  key={tag.id}
                  className={`inline-flex items-center gap-1 bg-[var(--chip-bg)] px-2 py-[2px] text-[11px] text-[var(--text-primary)] ${
                    isGlass ? 'rounded-full' : 'rounded-[5px]'
                  }`}
                >
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: tag.color || '#8B909B' }}
                  />
                  <span>{tag.name}</span>
                  <button
                    type="button"
                    onClick={() => void removeTagFromAsset(tag.name)}
                    className="ml-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                </span>
              ))}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void addTagToAsset(tagInput);
            }}
            className="flex gap-1.5"
          >
            <input
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              placeholder="添加标签..."
              className={`lg-well h-[28px] flex-1 px-2.5 text-[11.5px] text-[var(--text-primary)] placeholder-[var(--text-faint)] outline-none ${
                isGlass ? 'rounded-full' : 'rounded-[5px]'
              }`}
            />
            <button
              type="submit"
              className={`lg-btn-subtle flex h-[28px] w-[28px] items-center justify-center ${
                isGlass ? 'rounded-full' : 'rounded-[5px]'
              }`}
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </form>

          {tagSuggestions.length > 0 && (
            <div className="mt-1.5 flex flex-wrap gap-1">
              {tagSuggestions.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => void addTagToAsset(t.name)}
                  className={`bg-[var(--chip-bg)] px-2 py-[1.5px] text-[10.5px] text-[var(--text-muted)] transition-colors hover:bg-[var(--chip-hover)] hover:text-[var(--text-primary)] ${
                    isGlass ? 'rounded-full' : 'rounded-[4px]'
                  }`}
                >
                  + {t.name}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Folder Assignment */}
        <div className="mb-3 border-t border-[var(--border-hairline)] pt-3">
          <div className="mb-1.5 text-[11px] text-[var(--text-muted)]">文件夹</div>
          <select
            value={singleAsset.folderId || ''}
            onChange={async (e) => {
              await api.updateAsset(singleAsset.id, {
                folderId: e.target.value || null,
              });
              await refreshAll();
            }}
            className={`lg-well h-[30px] w-full px-2.5 text-[12px] text-[var(--text-primary)] outline-none ${inputRadius}`}
          >
            <option value="">未分类</option>
            {folders.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </div>

        {/* Stacked Group Photo Strip & Per-Image Tagging */}
        <div className="mb-3 border-t border-[var(--border-hairline)] pt-3">
          <div className="mb-2 flex items-center justify-between gap-1">
            <span className="text-[11px] text-[var(--text-muted)]">
              {singleAsset.isGroup ? `组图照片 (${singleAsset.imageCount})` : '叠加成组'}
            </span>

            <div className="flex items-center gap-1">
              {singleAsset.isGroup && (
                <button
                  type="button"
                  onClick={() =>
                    setTagModalTarget({
                      type: 'group_images',
                      assetId: singleAsset.id,
                    })
                  }
                  title="一键给组内所有照片批量添加标签"
                  className={`lg-btn-subtle flex items-center gap-0.5 px-2 py-0.5 text-[10.5px] ${
                    isGlass ? 'rounded-full' : 'rounded-[4px]'
                  }`}
                >
                  <Tag className="h-2.5 w-2.5" />
                  <span>批量打标</span>
                </button>
              )}
              <label
                className={`lg-btn-subtle flex cursor-pointer items-center gap-0.5 px-2 py-0.5 text-[10.5px] ${
                  isGlass ? 'rounded-full' : 'rounded-[4px]'
                }`}
              >
                <Plus className="h-3 w-3" />
                <span>加图</span>
                <input
                  type="file"
                  multiple
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const files = Array.from(e.target.files || []);
                    if (!files.length) return;
                    const fd = new FormData();
                    files.forEach((f) => fd.append('files', f));
                    await api.appendImagesToAsset(singleAsset.id, fd);
                    await refreshAll();
                    notify(`已向该组图添加 ${files.length} 张照片`, 'success');
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {singleAsset.images.map((img, idx) => {
              const isCover = img.id === singleAsset.coverImageId;
              const isFocused = singleAsset.isGroup && img.id === focusedImageId;
              return (
                <div
                  key={img.id}
                  onClick={() => {
                    if (singleAsset.isGroup) setFocusedImageId(img.id);
                    else openLightbox(singleAsset.id, idx);
                  }}
                  onDoubleClick={() => openLightbox(singleAsset.id, idx)}
                  className={`group relative aspect-square cursor-pointer overflow-hidden border transition-all ${
                    isGlass ? 'rounded-lg' : 'rounded-[4px]'
                  } ${
                    isFocused
                      ? 'border-[var(--accent)] ring-1 ring-[var(--accent-ring)]'
                      : isCover
                        ? 'border-[var(--border-subtle)]'
                        : 'border-[var(--border-hairline)]'
                  }`}
                  style={{ backgroundColor: 'var(--card-frame-bg)' }}
                >
                  <img
                    src={img.thumbUrl}
                    alt=""
                    className="h-full w-full object-cover"
                  />
                  {isCover && singleAsset.images.length > 1 && (
                    <span className="lg-photo-badge pointer-events-none absolute top-1 left-1 rounded-full px-1.5 text-[8.5px]">
                      封面
                    </span>
                  )}
                  {img.tags && img.tags.length > 0 && (
                    <span
                      title={`该单图含 ${img.tags.length} 个独立标签`}
                      className="lg-photo-badge pointer-events-none absolute top-1 right-1 rounded-full px-1 text-[8.5px] text-[#7CC4FF]"
                    >
                      #{img.tags.length}
                    </span>
                  )}
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-black/72 px-1 py-0.5 opacity-0 backdrop-blur-sm transition-opacity group-hover:opacity-100"
                  >
                    <div className="flex items-center gap-0.5">
                      {idx > 0 && (
                        <button
                          type="button"
                          onClick={() => void handleMoveImage(idx, -1)}
                          title="前移"
                          className="rounded p-0.5 text-zinc-200 hover:bg-white/20 hover:text-white"
                        >
                          <ArrowLeft className="h-2.5 w-2.5" />
                        </button>
                      )}
                      {idx < singleAsset.images.length - 1 && (
                        <button
                          type="button"
                          onClick={() => void handleMoveImage(idx, 1)}
                          title="后移"
                          className="rounded p-0.5 text-zinc-200 hover:bg-white/20 hover:text-white"
                        >
                          <ArrowRight className="h-2.5 w-2.5" />
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-0.5">
                      {!isCover && singleAsset.images.length > 1 && (
                        <button
                          type="button"
                          onClick={async () => {
                            await api.updateAsset(singleAsset.id, { coverImageId: img.id });
                            await refreshAll();
                            notify('已设为封面', 'success');
                          }}
                          title="设为封面"
                          className="rounded p-0.5 text-amber-300 hover:bg-white/20"
                        >
                          <Crown className="h-2.5 w-2.5" />
                        </button>
                      )}
                      {singleAsset.images.length > 1 && (
                        <button
                          type="button"
                          onClick={async () => {
                            await api.splitImageFromGroup(singleAsset.id, img.id);
                            await refreshAll();
                            notify('已拆出为散图', 'info');
                          }}
                          title="拆出为散图"
                          className="rounded p-0.5 text-zinc-200 hover:bg-white/20"
                        >
                          <Split className="h-2.5 w-2.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Selected single photo independent tags editor inside group */}
          {singleAsset.isGroup &&
            (() => {
              const focusedIdx = singleAsset.images.findIndex((i) => i.id === focusedImageId);
              const focusedImg =
                focusedIdx >= 0 ? singleAsset.images[focusedIdx] : singleAsset.images[0];
              if (!focusedImg) return null;
              const imgTags = focusedImg.tags || [];
              return (
                <div
                  className={`lg-well mt-2.5 p-2.5 ${
                    isGlass ? 'rounded-xl' : 'rounded-[6px]'
                  }`}
                >
                  <div className="mb-1.5 flex items-center justify-between text-[10.5px] text-[var(--text-muted)]">
                    <span>
                      第 {focusedIdx >= 0 ? focusedIdx + 1 : 1} 张独立标签（双击缩略图看大图）
                    </span>
                  </div>
                  {imgTags.length > 0 && (
                    <div className="mb-1.5 flex flex-wrap gap-1">
                      {imgTags.map((t) => (
                        <span
                          key={t.id}
                          className={`inline-flex items-center gap-1 bg-[var(--chip-bg)] px-2 py-[1px] text-[10.5px] text-[var(--text-primary)] ${
                            isGlass ? 'rounded-full' : 'rounded-[4px]'
                          }`}
                        >
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{ backgroundColor: t.color || '#8B909B' }}
                          />
                          <span>{t.name}</span>
                          <button
                            type="button"
                            onClick={async () => {
                              await api.updateImage(focusedImg.id, { removeTags: [t.name] });
                              await refreshAll();
                            }}
                            className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                          >
                            <X className="h-2.5 w-2.5" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const names = singleImgTagInput
                        .split(/[,，\s]+/)
                        .map((s) => s.trim().replace(/^#+/, ''))
                        .filter(Boolean);
                      if (names.length === 0) return;
                      setSingleImgTagInput('');
                      await api.updateImage(focusedImg.id, { addTags: names });
                      await refreshAll();
                    }}
                    className="flex gap-1"
                  >
                    <input
                      value={singleImgTagInput}
                      onChange={(e) => setSingleImgTagInput(e.target.value)}
                      placeholder="为这张照片单独打标..."
                      className={`lg-well h-[25px] flex-1 px-2 text-[11px] text-[var(--text-primary)] placeholder-[var(--text-faint)] outline-none ${
                        isGlass ? 'rounded-full' : 'rounded-[4px]'
                      }`}
                    />
                    <button
                      type="submit"
                      className={`lg-btn-subtle flex h-[25px] w-[25px] items-center justify-center ${
                        isGlass ? 'rounded-full' : 'rounded-[4px]'
                      }`}
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </form>
                  {focusedImg.aiDescription && (
                    <div className="mt-2 border-t border-[var(--border-hairline)] pt-1.5 text-[10.5px] leading-relaxed text-[var(--text-secondary)]">
                      <span className="mr-1 inline-flex items-center gap-0.5 text-[var(--accent-text)]">
                        <Sparkles className="h-2.5 w-2.5" /> AI:
                      </span>
                      {focusedImg.aiDescription}
                    </div>
                  )}
                </div>
              );
            })()}

          {singleAsset.aiDescription && (
            <div
              className={`lg-well mt-2 p-2.5 text-[11px] leading-relaxed text-[var(--text-secondary)] ${
                isGlass ? 'rounded-xl' : 'rounded-[6px]'
              }`}
            >
              <div className="mb-1 flex items-center gap-1 text-[10.5px] font-medium text-[var(--accent-text)]">
                <Sparkles className="h-3 w-3" />
                <span>AI 画面特点</span>
              </div>
              <div>{singleAsset.aiDescription}</div>
            </div>
          )}

          {singleAsset.isGroup && (
            <button
              type="button"
              onClick={() => void dissolveAssetGroup(singleAsset.id)}
              className={`lg-btn-subtle mt-2.5 flex w-full items-center justify-center gap-1.5 py-1.5 text-[11px] ${btnRadius}`}
            >
              <Split className="h-3 w-3" />
              <span>解散组图</span>
            </button>
          )}
        </div>

        {/* Basic File Metadata */}
        <div className="mt-auto border-t border-[var(--border-hairline)] pt-3">
          <dl className="space-y-1.5 text-[11.5px]">
            {singleAsset.coverImage && (
              <div className="flex justify-between">
                <dt className="text-[var(--text-muted)]">尺寸</dt>
                <dd className="text-[var(--text-secondary)] tabular-nums">
                  {singleAsset.coverImage.width} × {singleAsset.coverImage.height}
                </dd>
              </div>
            )}
            <div className="flex justify-between">
              <dt className="text-[var(--text-muted)]">大小</dt>
              <dd className="text-[var(--text-secondary)] tabular-nums">
                {formatBytes(singleAsset.totalSize)}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[var(--text-muted)]">添加日期</dt>
              <dd className="text-[var(--text-muted)] tabular-nums">
                {formatDate(singleAsset.createdAt)}
              </dd>
            </div>
          </dl>

          {singleAsset.coverImage && (
            <a
              href={singleAsset.coverImage.url}
              download={singleAsset.coverImage.originalName || singleAsset.title}
              className={`lg-btn-subtle mt-3 flex w-full items-center justify-center gap-1.5 py-1.5 text-[11.5px] font-medium ${btnRadius}`}
            >
              <Download className="h-3 w-3" />
              <span>导出原图</span>
            </a>
          )}
        </div>
      </div>
    </aside>
  );
};
