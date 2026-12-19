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

  // 1. MULTI-SELECTION INSPECTOR
  if (selectedAssets.length > 1) {
    const totalPics = selectedAssets.reduce((acc, a) => acc + a.imageCount, 0);
    return (
      <aside className="flex h-full w-[268px] shrink-0 flex-col border-l border-white/[0.065] bg-[#1C1D20] p-3.5 text-[12px]">
        <div className="mb-3 flex items-center justify-between">
          <span className="text-[12.5px] font-medium text-[#ECEEF2]">
            已选 {selectedAssets.length} 项
          </span>
          <span className="text-[11px] text-[#6D727E] tabular-nums">
            共 {totalPics} 张图
          </span>
        </div>

        <button
          type="button"
          onClick={() => void mergeSelectedIntoGroup()}
          className="mb-4 flex w-full items-center justify-center gap-1.5 rounded-[6px] bg-[#0A84FF] py-2 text-[12px] font-medium text-white transition-colors hover:bg-[#0071E3]"
        >
          <Layers className="h-3.5 w-3.5" />
          <span>叠加合并为组图 ({totalPics} 张)</span>
        </button>

        <div className="mb-3.5 space-y-1.5">
          <label className="text-[11px] text-[#7D828D]">批量添加标签</label>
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
              className="flex-1 rounded-[5px] border border-white/[0.07] bg-[#141518] px-2.5 py-1.5 text-[12px] text-white outline-none focus:border-[#0A84FF]"
            />
            <button
              type="submit"
              className="rounded-[5px] bg-white/[0.08] px-2.5 text-[#E5E7EB] hover:bg-white/[0.14]"
            >
              添加
            </button>
          </form>
        </div>

        <div className="mb-4 space-y-1.5">
          <label className="text-[11px] text-[#7D828D]">批量移至文件夹</label>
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
            className="w-full rounded-[5px] border border-white/[0.07] bg-[#141518] px-2.5 py-1.5 text-[12px] text-[#E5E7EB] outline-none"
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
          className="mt-auto flex w-full items-center justify-center gap-1.5 rounded-[6px] border border-white/[0.08] bg-white/[0.04] py-1.5 text-[12px] text-rose-400 hover:bg-rose-500/15"
        >
          <Trash2 className="h-3.5 w-3.5" />
          <span>移入回收站</span>
        </button>
      </aside>
    );
  }

  // 2. EMPTY SELECTION -> CLEAN EAGLE RIGHT PANEL (Exact visual proportion!)
  if (!singleAsset) {
    const viewTotalBytes = assets.reduce((acc, a) => acc + (a.totalSize || 0), 0);
    const viewTotalImages = assets.reduce((acc, a) => acc + a.imageCount, 0);

    return (
      <aside className="flex h-full w-[268px] shrink-0 flex-col border-l border-white/[0.065] bg-[#1C1D20] p-3.5 text-[12px]">
        <div className="mb-2 flex h-[30px] items-center rounded-[5px] border border-white/[0.06] bg-[#151619] px-2.5 text-[12.5px] font-medium text-[#E5E7EB]">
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
            className="mb-4 w-full resize-none rounded-[5px] border border-white/[0.06] bg-[#151619] px-2.5 py-2 text-[12px] text-[#D8DBE2] placeholder-[#5B606B] outline-none focus:border-white/[0.16]"
          />
        ) : (
          <div className="mb-4 rounded-[5px] border border-white/[0.05] bg-[#151619]/70 px-2.5 py-2 text-[11.5px] leading-relaxed text-[#6E737F]">
            拖入图片或通过浏览器插件收藏，支持多图叠加组图与自由画布平铺。
          </div>
        )}

        <div className="border-t border-white/[0.065] pt-3.5">
          <div className="mb-2.5 text-[11.5px] font-medium text-[#A1A6B2]">基本信息</div>
          <dl className="space-y-2 text-[12px]">
            <div className="flex items-center justify-between">
              <dt className="text-[#6F7480]">文件数</dt>
              <dd className="text-[#D4D7DF] tabular-nums">{assets.length}</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-[#6F7480]">组图数</dt>
              <dd className="text-[#D4D7DF] tabular-nums">{stats.groups}</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-[#6F7480]">照片总数</dt>
              <dd className="text-[#D4D7DF] tabular-nums">{viewTotalImages}</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-[#6F7480]">占用空间</dt>
              <dd className="text-[#D4D7DF] tabular-nums">
                {formatBytes(activeFolder ? viewTotalBytes : stats.totalBytes)}
              </dd>
            </div>
            {activeFolder && (
              <div className="flex items-center justify-between">
                <dt className="text-[#6F7480]">添加日期</dt>
                <dd className="text-[#9CA1AD] tabular-nums">
                  {formatDate(activeFolder.createdAt)}
                </dd>
              </div>
            )}
          </dl>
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
    <aside className="flex h-full w-[268px] shrink-0 flex-col overflow-y-auto border-l border-white/[0.065] bg-[#1C1D20] p-3.5 text-[12px]">
      {/* Clean Borderless Thumbnail Preview */}
      <div
        onClick={() => openLightbox(singleAsset.id, 0)}
        className="group relative mb-3 flex max-h-44 cursor-pointer items-center justify-center overflow-hidden rounded-[6px] bg-[#131416] border border-white/[0.06]"
      >
        {singleAsset.coverImage && (
          <img
            src={singleAsset.coverImage.thumbUrl}
            alt={singleAsset.title}
            className="max-h-44 w-full object-contain transition-opacity group-hover:opacity-90"
          />
        )}
        {singleAsset.isGroup && (
          <span className="absolute top-1.5 right-1.5 flex items-center gap-1 rounded-[4px] bg-black/60 px-1.5 py-[2px] text-[10px] font-medium text-white backdrop-blur-md">
            <Layers className="h-[10px] w-[10px]" />
            {singleAsset.imageCount}
          </span>
        )}
      </div>

      {/* Signature Eagle Continuous Palette Bar */}
      {singleAsset.dominantColors.length > 0 && (
        <div className="mb-3 flex h-[10px] w-full overflow-hidden rounded-[4px] border border-white/[0.08]">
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
        className="mb-2 h-[30px] w-full rounded-[5px] border border-white/[0.06] bg-[#151619] px-2.5 text-[12.5px] font-medium text-[#ECEEF2] placeholder-[#5B606B] outline-none focus:border-white/[0.2]"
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
        className="mb-2.5 w-full resize-none rounded-[5px] border border-white/[0.06] bg-[#151619] px-2.5 py-1.5 text-[12px] leading-relaxed text-[#C9CDD6] placeholder-[#5B606B] outline-none focus:border-white/[0.2]"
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
                className={`h-3.5 w-3.5 ${
                  star <= singleAsset.rating
                    ? 'fill-amber-400 text-amber-400'
                    : 'text-[#434752] hover:text-amber-300'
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
            className="flex items-center gap-1 text-[11px] text-[#8E939F] hover:text-white"
          >
            <span>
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
            <ExternalLink className="h-3 w-3" />
          </a>
        )}
      </div>

      {/* Tags Section — Calm Minimal Pills */}
      <div className="mb-3 border-t border-white/[0.065] pt-3">
        <div className="mb-2 flex items-center justify-between text-[11px] text-[#7D828D]">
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
                className="inline-flex items-center gap-1 rounded-[5px] bg-white/[0.06] px-2 py-[2px] text-[11px] text-[#D4D7DF]"
              >
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: tag.color || '#8B909B' }}
                />
                <span>{tag.name}</span>
                <button
                  type="button"
                  onClick={() => void removeTagFromAsset(tag.name)}
                  className="ml-0.5 text-[#6E737F] hover:text-white"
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
          className="flex gap-1"
        >
          <input
            value={tagInput}
            onChange={(e) => setTagInput(e.target.value)}
            placeholder="添加标签..."
            className="h-[27px] flex-1 rounded-[5px] border border-white/[0.06] bg-[#151619] px-2 text-[11.5px] text-white placeholder-[#5B606B] outline-none focus:border-white/[0.2]"
          />
          <button
            type="submit"
            className="flex h-[27px] w-[27px] items-center justify-center rounded-[5px] bg-white/[0.07] text-[#B4B8C2] hover:bg-white/[0.14] hover:text-white"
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
                className="rounded-[4px] bg-white/[0.03] px-1.5 py-[1px] text-[10.5px] text-[#7D828D] hover:bg-white/[0.08] hover:text-[#ECEEF2]"
              >
                + {t.name}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Folder Assignment */}
      <div className="mb-3 border-t border-white/[0.065] pt-3">
        <div className="mb-1.5 text-[11px] text-[#7D828D]">文件夹</div>
        <select
          value={singleAsset.folderId || ''}
          onChange={async (e) => {
            await api.updateAsset(singleAsset.id, {
              folderId: e.target.value || null,
            });
            await refreshAll();
          }}
          className="h-[28px] w-full rounded-[5px] border border-white/[0.06] bg-[#151619] px-2 text-[12px] text-[#D8DBE2] outline-none focus:border-white/[0.2]"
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
      <div className="mb-3 border-t border-white/[0.065] pt-3">
        <div className="mb-2 flex items-center justify-between gap-1">
          <span className="text-[11px] text-[#7D828D]">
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
                className="flex items-center gap-0.5 rounded-[4px] bg-white/[0.06] px-1.5 py-0.5 text-[10.5px] text-[#C9CDD6] hover:bg-white/[0.12] hover:text-white"
              >
                <Tag className="h-2.5 w-2.5" />
                <span>批量打标</span>
              </button>
            )}
            <label className="flex cursor-pointer items-center gap-0.5 rounded-[4px] bg-white/[0.06] px-1.5 py-0.5 text-[10.5px] text-[#C9CDD6] hover:bg-white/[0.12] hover:text-white">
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
                className={`group relative aspect-square cursor-pointer overflow-hidden rounded-[4px] bg-[#131416] border ${
                  isFocused
                    ? 'border-[#0A84FF] ring-1 ring-[#0A84FF]/50'
                    : isCover
                      ? 'border-white/30'
                      : 'border-white/[0.07]'
                }`}
              >
                <img
                  src={img.thumbUrl}
                  alt=""
                  className="h-full w-full object-cover"
                />
                {isCover && singleAsset.images.length > 1 && (
                  <span className="pointer-events-none absolute top-1 left-1 rounded-[3px] bg-black/70 px-1 text-[9px] text-white backdrop-blur-sm">
                    封面
                  </span>
                )}
                {img.tags && img.tags.length > 0 && (
                  <span
                    title={`该单图含 ${img.tags.length} 个独立标签`}
                    className="pointer-events-none absolute top-1 right-1 rounded-[3px] bg-black/65 px-1 text-[8.5px] text-[#7CC4FF] backdrop-blur-sm"
                  >
                    #{img.tags.length}
                  </span>
                )}
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-black/75 px-1 py-0.5 opacity-0 transition-opacity group-hover:opacity-100"
                >
                  <div className="flex items-center gap-0.5">
                    {idx > 0 && (
                      <button
                        type="button"
                        onClick={() => void handleMoveImage(idx, -1)}
                        title="前移"
                        className="rounded p-0.5 text-zinc-300 hover:bg-white/20 hover:text-white"
                      >
                        <ArrowLeft className="h-2.5 w-2.5" />
                      </button>
                    )}
                    {idx < singleAsset.images.length - 1 && (
                      <button
                        type="button"
                        onClick={() => void handleMoveImage(idx, 1)}
                        title="后移"
                        className="rounded p-0.5 text-zinc-300 hover:bg-white/20 hover:text-white"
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
              <div className="mt-2.5 rounded-[6px] border border-white/[0.06] bg-[#151619] p-2">
                <div className="mb-1.5 flex items-center justify-between text-[10.5px] text-[#8E939F]">
                  <span>
                    第 {focusedIdx >= 0 ? focusedIdx + 1 : 1} 张独立标签（双击缩略图看大图）
                  </span>
                </div>
                {imgTags.length > 0 && (
                  <div className="mb-1.5 flex flex-wrap gap-1">
                    {imgTags.map((t) => (
                      <span
                        key={t.id}
                        className="inline-flex items-center gap-1 rounded-[4px] bg-white/[0.07] px-1.5 py-[1px] text-[10.5px] text-[#D8DBE2]"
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
                          className="text-[#6E737F] hover:text-white"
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
                    className="h-[24px] flex-1 rounded-[4px] border border-white/[0.06] bg-[#1C1D20] px-2 text-[11px] text-white placeholder-[#5B606B] outline-none focus:border-[#0A84FF]"
                  />
                  <button
                    type="submit"
                    className="flex h-[24px] w-[24px] items-center justify-center rounded-[4px] bg-white/[0.08] text-[#C9CDD6] hover:bg-white/[0.15] hover:text-white"
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                </form>
                {focusedImg.aiDescription && (
                  <div className="mt-2 border-t border-white/[0.06] pt-1.5 text-[10.5px] leading-relaxed text-[#9CA3AF]">
                    <span className="mr-1 inline-flex items-center gap-0.5 text-[#7CC4FF]">
                      <Sparkles className="h-2.5 w-2.5" /> AI:
                    </span>
                    {focusedImg.aiDescription}
                  </div>
                )}
              </div>
            );
          })()}

        {singleAsset.aiDescription && (
          <div className="mt-2 rounded-[6px] border border-white/[0.06] bg-[#151619] p-2 text-[11px] leading-relaxed text-[#9CA3AF]">
            <div className="mb-1 flex items-center gap-1 text-[10.5px] font-medium text-[#7CC4FF]">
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
            className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-[5px] border border-white/[0.07] bg-white/[0.03] py-1.5 text-[11px] text-[#A9AEB9] transition-colors hover:bg-white/[0.08] hover:text-white"
          >
            <Split className="h-3 w-3" />
            <span>解散组图</span>
          </button>
        )}
      </div>

      {/* Basic File Metadata */}
      <div className="mt-auto border-t border-white/[0.065] pt-3">
        <dl className="space-y-1.5 text-[11.5px]">
          {singleAsset.coverImage && (
            <div className="flex justify-between">
              <dt className="text-[#6F7480]">尺寸</dt>
              <dd className="text-[#B4B8C2] tabular-nums">
                {singleAsset.coverImage.width} × {singleAsset.coverImage.height}
              </dd>
            </div>
          )}
          <div className="flex justify-between">
            <dt className="text-[#6F7480]">大小</dt>
            <dd className="text-[#B4B8C2] tabular-nums">
              {formatBytes(singleAsset.totalSize)}
            </dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-[#6F7480]">添加日期</dt>
            <dd className="text-[#8E939F] tabular-nums">
              {formatDate(singleAsset.createdAt)}
            </dd>
          </div>
        </dl>

        {singleAsset.coverImage && (
          <a
            href={singleAsset.coverImage.url}
            download={singleAsset.coverImage.originalName || singleAsset.title}
            className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-[5px] border border-white/[0.07] bg-white/[0.04] py-1.5 text-[11.5px] text-[#C9CDD6] hover:bg-white/[0.09] hover:text-white"
          >
            <Download className="h-3 w-3" />
            <span>导出原图</span>
          </a>
        )}
      </div>
    </aside>
  );
};
