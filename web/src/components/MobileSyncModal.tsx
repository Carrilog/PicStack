import React, { useEffect, useState } from 'react';
import {
  X,
  Smartphone,
  Copy,
  Check,
  Wifi,
  WifiOff,
  Chrome,
  DownloadCloud,
  HardDriveDownload,
  FolderDown,
  Trash2,
  RefreshCw,
} from 'lucide-react';
import { useLibraryStore } from '../store/useLibraryStore';
import { api, clearOfflineMediaCache } from '../api/client';
import type { SyncInfo } from '../types';

function formatSyncTime(ts: number | null | undefined) {
  if (!ts) return '尚未同步';
  const d = new Date(ts);
  return `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(
    2,
    '0'
  )} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export const MobileSyncModal: React.FC = () => {
  const {
    uiTheme,
    isOffline,
    stats,
    folders,
    activeFolderId,
    offlineCacheStats,
    refreshOfflineStats,
    showSyncModal,
    setShowSyncModal,
    notify,
  } = useLibraryStore();

  const isGlass = uiTheme !== 'classic-dark';
  const isElectron =
    typeof window !== 'undefined' && Boolean(window.picstackDesktop?.isElectron);
  const activeFolder = activeFolderId
    ? folders.find((f) => f.id === activeFolderId) || null
    : null;

  const [info, setInfo] = useState<SyncInfo | null>(null);
  const [selectedHost, setSelectedHost] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [cachingMode, setCachingMode] = useState<'thumbs' | 'originals' | 'folder' | null>(null);
  const [cacheProgress, setCacheProgress] = useState<{ done: number; total: number } | null>(
    null
  );

  const loadInfo = async (host?: string) => {
    try {
      const data = await api.getSyncInfo(host);
      setInfo(data);
      if (!host) setSelectedHost(data.primaryIp);
    } catch (err: any) {
      if (!isOffline) {
        notify(err.message || '获取局域网信息失败', 'error');
      }
    }
  };

  useEffect(() => {
    if (!showSyncModal) return;
    void refreshOfflineStats();
    if (!isOffline) {
      void loadInfo();
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowSyncModal(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showSyncModal, isOffline, refreshOfflineStats, setShowSyncModal]);

  if (!showSyncModal) return null;

  const copyUrl = async () => {
    if (!info) return;
    await navigator.clipboard.writeText(info.primaryUrl);
    setCopied(true);
    notify('已复制局域网地址', 'success');
    setTimeout(() => setCopied(false), 1800);
  };

  const handleOfflineCache = async (mode: 'thumbs' | 'originals' | 'folder') => {
    if (isOffline) {
      notify('当前处于离线模式，请回家连上家庭 Wi-Fi 后再缓存新内容', 'info');
      return;
    }
    setCachingMode(mode);
    setCacheProgress(null);
    try {
      const quality = mode === 'thumbs' ? 'thumbs' : 'originals';
      const folderId = mode === 'folder' ? activeFolderId : null;
      const res = await api.cacheOfflineLibrary(
        { quality, folderId },
        (done, total) => {
          setCacheProgress({ done, total });
        }
      );
      await refreshOfflineStats();
      if (mode === 'folder' && activeFolder) {
        notify(`已缓存「${activeFolder.name}」高清原图（${res.cached} 项）`, 'success');
      } else if (mode === 'originals') {
        notify(`已完成全库高清原图离线缓存（${res.cached} 个文件）`, 'success');
      } else {
        notify(`已完成全库缩略图离线缓存（${res.cached} 张）`, 'success');
      }
    } catch (err: any) {
      notify(err.message || '离线缓存失败', 'error');
    } finally {
      setCachingMode(null);
    }
  };

  const handleClearCache = async () => {
    if (!window.confirm('确定清理本设备已缓存的离线图片吗？（不会删除电脑端原图）')) return;
    await clearOfflineMediaCache();
    await refreshOfflineStats();
    notify('已清理本机离线缓存', 'info');
  };

  const btnRadius = isGlass ? 'rounded-full' : 'rounded-[6px]';
  const progressPct =
    cacheProgress && cacheProgress.total > 0
      ? Math.min(100, Math.round((cacheProgress.done / cacheProgress.total) * 100))
      : 0;

  return (
    <div
      onClick={() => setShowSyncModal(false)}
      style={{ background: 'var(--modal-backdrop)' }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-md"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`lg-popover lg-float-in relative w-full max-w-2xl overflow-hidden text-[var(--text-primary)] ${
          isGlass ? 'rounded-[24px]' : 'rounded-xl'
        }`}
      >
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Smartphone className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.75} />
            <h3 className="text-[13.5px] font-semibold text-[var(--text-primary)]">
              {isElectron
                ? '手机 / iPad 扫码同步 & 浏览器插件'
                : '本设备离线缓存 & 局域网同步'}
            </h3>
          </div>
          <button
            type="button"
            onClick={() => setShowSyncModal(false)}
            className="rounded-full p-1 text-[var(--text-muted)] transition-colors hover:bg-[var(--hover-surface)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 p-5 md:grid-cols-2">
          {/* Left: QR Code or Offline Status */}
          <div
            className={`lg-well flex flex-col items-center justify-center p-4 text-center ${
              isGlass ? 'rounded-2xl' : 'rounded-lg'
            }`}
          >
            {isOffline ? (
              <div className="flex flex-col items-center gap-2 py-8">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-500/15 text-amber-500">
                  <WifiOff className="h-6 w-6" />
                </div>
                <div className="text-[13px] font-semibold text-[var(--text-primary)]">
                  当前处于离线模式
                </div>
                <p className="max-w-[210px] text-[11.5px] leading-relaxed text-[var(--text-muted)]">
                  你正在浏览本设备已缓存的图库；回家连上同一 Wi-Fi 后刷新即可自动同步最新照片。
                </p>
              </div>
            ) : (
              <>
                <div className="mb-2 flex items-center gap-1.5 text-[11.5px] font-medium text-emerald-500">
                  <Wifi className="h-3.5 w-3.5" />
                  <span>同一 Wi-Fi 下手机 / iPad 扫码打开</span>
                </div>

                {info?.qrDataUrl ? (
                  <div className="my-2 overflow-hidden rounded-2xl bg-white p-2.5 shadow-md ring-1 ring-black/5">
                    <img
                      src={info.qrDataUrl}
                      alt="LAN Sync QR"
                      className="h-44 w-44 object-contain"
                    />
                  </div>
                ) : (
                  <div className="my-2 flex h-44 w-44 items-center justify-center rounded-2xl bg-[var(--chip-bg)] text-[12px] text-[var(--text-muted)]">
                    生成二维码中...
                  </div>
                )}

                {info && info.addresses.length > 1 && (
                  <select
                    value={selectedHost}
                    onChange={(e) => {
                      setSelectedHost(e.target.value);
                      void loadInfo(e.target.value);
                    }}
                    className={`lg-well mt-2 w-full px-3 py-1.5 text-[11.5px] text-[var(--text-primary)] outline-none ${
                      isGlass ? 'rounded-full' : 'rounded-[5px]'
                    }`}
                  >
                    {info.addresses.map((a) => (
                      <option key={a.address} value={a.address}>
                        {a.iface}: {a.address}
                      </option>
                    ))}
                  </select>
                )}

                {info && (
                  <div
                    className={`lg-well mt-2 flex w-full items-center gap-1.5 px-3 py-1 text-[11.5px] ${
                      isGlass ? 'rounded-full' : 'rounded-[6px]'
                    }`}
                  >
                    <code className="flex-1 truncate text-left text-[var(--text-primary)]">
                      {info.primaryUrl}
                    </code>
                    <button
                      type="button"
                      onClick={copyUrl}
                      className="rounded-full p-1 text-[var(--text-muted)] hover:bg-[var(--hover-surface)] hover:text-[var(--text-primary)]"
                    >
                      {copied ? (
                        <Check className="h-3.5 w-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Right: Device Offline Cache Center & Guides */}
          <div className="flex flex-col justify-between gap-3 text-[12px]">
            <div
              className={`lg-well space-y-2.5 p-3.5 ${
                isGlass ? 'rounded-2xl' : 'rounded-lg'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span className="whitespace-nowrap font-semibold text-[var(--text-primary)]">
                  iPhone / iPad 离线缓存
                </span>
                <span className="whitespace-nowrap text-[10.5px] text-[var(--text-muted)] tabular-nums">
                  缩略图 {offlineCacheStats?.cachedThumbs ?? 0}/{stats.totalImages} · 原图{' '}
                  {offlineCacheStats?.cachedOriginals ?? 0}
                </span>
              </div>

              <ol className="list-decimal space-y-1 pl-4 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                <li>手机 / iPad 在 Safari 扫码后，先点「分享 → 添加到主屏幕」。</li>
                <li>从桌面图标打开后点下方缓存，出门断网也可看全库与组图大图。</li>
              </ol>

              {cachingMode && cacheProgress && (
                <div className="space-y-1 pt-0.5">
                  <div className="flex justify-between text-[10.5px] text-[var(--text-muted)] tabular-nums">
                    <span>正在缓存...</span>
                    <span>
                      {cacheProgress.done}/{cacheProgress.total} ({progressPct}%)
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--chip-bg)]">
                    <div
                      className="h-full rounded-full bg-[var(--accent)] transition-all duration-200"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </div>
              )}

              <div className="space-y-1.5 pt-0.5">
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    disabled={Boolean(cachingMode) || isOffline}
                    onClick={() => void handleOfflineCache('thumbs')}
                    className={`lg-btn-accent flex items-center justify-center gap-1 py-1.5 text-[11px] font-medium disabled:opacity-45 ${btnRadius}`}
                  >
                    {cachingMode === 'thumbs' ? (
                      <RefreshCw className="h-3 w-3 animate-spin" />
                    ) : (
                      <DownloadCloud className="h-3 w-3" />
                    )}
                    <span>缓存全库缩略图</span>
                  </button>

                  <button
                    type="button"
                    disabled={Boolean(cachingMode) || isOffline}
                    onClick={() => void handleOfflineCache('originals')}
                    className={`lg-btn-subtle flex items-center justify-center gap-1 py-1.5 text-[11px] font-medium disabled:opacity-45 ${btnRadius}`}
                  >
                    {cachingMode === 'originals' ? (
                      <RefreshCw className="h-3 w-3 animate-spin" />
                    ) : (
                      <HardDriveDownload className="h-3 w-3 text-[var(--accent)]" />
                    )}
                    <span>缓存全库原图</span>
                  </button>
                </div>

                {activeFolder && (
                  <button
                    type="button"
                    disabled={Boolean(cachingMode) || isOffline}
                    onClick={() => void handleOfflineCache('folder')}
                    className={`lg-btn-subtle flex w-full items-center justify-center gap-1.5 py-1.5 text-[11px] font-medium disabled:opacity-45 ${btnRadius}`}
                  >
                    <FolderDown className="h-3.5 w-3.5 text-[var(--accent)]" />
                    <span className="truncate">
                      仅缓存当前文件夹「{activeFolder.name}」高清原图
                    </span>
                  </button>
                )}

                <div className="flex items-center justify-between pt-0.5 text-[10.5px] text-[var(--text-muted)]">
                  <span>上次同步：{formatSyncTime(offlineCacheStats?.lastSyncedAt)}</span>
                  {((offlineCacheStats?.cachedThumbs || 0) > 0 ||
                    (offlineCacheStats?.cachedOriginals || 0) > 0) && (
                    <button
                      type="button"
                      disabled={Boolean(cachingMode)}
                      onClick={() => void handleClearCache()}
                      className="inline-flex items-center gap-0.5 text-rose-500 hover:underline"
                    >
                      <Trash2 className="h-3 w-3" />
                      <span>清理缓存</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div
              className={`lg-well space-y-2 p-3.5 ${
                isGlass ? 'rounded-2xl' : 'rounded-lg'
              }`}
            >
              <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                <Chrome className="h-3.5 w-3.5 text-[var(--accent)]" />
                <span>Chrome / Edge 采集扩展</span>
              </div>
              <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
                打开 <code className="text-[var(--text-primary)]">chrome://extensions</code>{' '}
                开启开发者模式，加载已解压的扩展程序并选择{' '}
                <code className="text-[var(--text-primary)]">picstack/extension</code>。
              </p>
              <div
                className={`flex items-center justify-between gap-2 bg-[var(--chip-bg)] px-3 py-1.5 text-[11px] ${
                  isGlass ? 'rounded-full' : 'rounded-[5px]'
                }`}
              >
                <span className="shrink-0 whitespace-nowrap text-[var(--text-muted)]">
                  本地服务端口
                </span>
                <span className="truncate font-mono text-emerald-500">
                  http://127.0.0.1:{info?.port || 41600}
                </span>
              </div>
              {isElectron && (
                <div className="grid grid-cols-2 gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => void window.picstackDesktop?.openExtensionFolder()}
                    className={`lg-btn-subtle py-1.5 text-[11px] font-medium ${btnRadius}`}
                  >
                    打开插件目录
                  </button>
                  <button
                    type="button"
                    onClick={() => void window.picstackDesktop?.openDataFolder()}
                    className={`lg-btn-subtle py-1.5 text-[11px] font-medium ${btnRadius}`}
                  >
                    打开本地图库
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
