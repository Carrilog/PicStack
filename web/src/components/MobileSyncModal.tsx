import React, { useEffect, useState } from 'react';
import {
  X,
  Smartphone,
  Copy,
  Check,
  Wifi,
  Chrome,
  DownloadCloud,
  RefreshCw,
} from 'lucide-react';
import { useLibraryStore } from '../store/useLibraryStore';
import { api } from '../api/client';
import type { SyncInfo } from '../types';

export const MobileSyncModal: React.FC = () => {
  const { showSyncModal, setShowSyncModal, notify } = useLibraryStore();
  const [info, setInfo] = useState<SyncInfo | null>(null);
  const [selectedHost, setSelectedHost] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [caching, setCaching] = useState(false);
  const [cacheProgress, setCacheProgress] = useState<{ done: number; total: number } | null>(
    null
  );

  const loadInfo = async (host?: string) => {
    try {
      const data = await api.getSyncInfo(host);
      setInfo(data);
      if (!host) setSelectedHost(data.primaryIp);
    } catch (err: any) {
      notify(err.message || '获取局域网信息失败', 'error');
    }
  };

  useEffect(() => {
    if (showSyncModal) {
      void loadInfo();
    }
  }, [showSyncModal]);

  if (!showSyncModal) return null;

  const copyUrl = async () => {
    if (!info) return;
    await navigator.clipboard.writeText(info.primaryUrl);
    setCopied(true);
    notify('已复制局域网地址', 'success');
    setTimeout(() => setCopied(false), 1800);
  };

  const handleOfflineCache = async () => {
    setCaching(true);
    try {
      const res = await api.cacheAllThumbnailsOffline((done, total) => {
        setCacheProgress({ done, total });
      });
      notify(`已完成离线缓存（${res.cached} 张缩略图）`, 'success');
    } catch (err: any) {
      notify(err.message || '离线缓存失败', 'error');
    } finally {
      setCaching(false);
    }
  };

  return (
    <div
      onClick={() => setShowSyncModal(false)}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl overflow-hidden rounded-xl border border-white/[0.1] bg-[#1E1F23] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-white/[0.07] px-4 py-3">
          <div className="flex items-center gap-2">
            <Smartphone className="h-4 w-4 text-[#9CA3AF]" strokeWidth={1.7} />
            <h3 className="text-[13px] font-medium text-[#ECEEF2]">
              手机局域网扫码同步 & 浏览器插件
            </h3>
          </div>
          <button
            type="button"
            onClick={() => setShowSyncModal(false)}
            className="rounded-[5px] p-1 text-[#7E8490] hover:bg-white/[0.08] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 p-4 md:grid-cols-2">
          {/* Left: QR Code */}
          <div className="flex flex-col items-center rounded-lg border border-white/[0.07] bg-[#151619] p-4 text-center">
            <div className="mb-2 flex items-center gap-1.5 text-[11.5px] text-emerald-400">
              <Wifi className="h-3.5 w-3.5" />
              <span>同一 Wi-Fi 下手机扫码打开</span>
            </div>

            {info?.qrDataUrl ? (
              <div className="my-2 overflow-hidden rounded-lg bg-white p-2">
                <img
                  src={info.qrDataUrl}
                  alt="LAN Sync QR"
                  className="h-44 w-44 object-contain"
                />
              </div>
            ) : (
              <div className="my-2 flex h-44 w-44 items-center justify-center rounded-lg bg-white/[0.04] text-[12px] text-[#666B75]">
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
                className="mt-2 w-full rounded-[5px] border border-white/[0.08] bg-[#1E1F23] px-2.5 py-1 text-[11.5px] text-[#D4D7DF] outline-none"
              >
                {info.addresses.map((a) => (
                  <option key={a.address} value={a.address}>
                    {a.iface}: {a.address}
                  </option>
                ))}
              </select>
            )}

            {info && (
              <div className="mt-2 flex w-full items-center gap-1.5 rounded-[6px] border border-white/[0.08] bg-[#1E1F23] px-2.5 py-1 text-[11.5px]">
                <code className="flex-1 truncate text-left text-[#D8DBE2]">
                  {info.primaryUrl}
                </code>
                <button
                  type="button"
                  onClick={copyUrl}
                  className="rounded p-1 text-[#8E939F] hover:bg-white/10 hover:text-white"
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            )}
          </div>

          {/* Right: Guides */}
          <div className="flex flex-col justify-between gap-3 text-[12px]">
            <div className="space-y-2 rounded-lg border border-white/[0.07] bg-[#151619] p-3.5">
              <div className="font-medium text-[#ECEEF2]">iPhone 安装为桌面 App</div>
              <ol className="list-decimal space-y-1 pl-4 text-[11.5px] leading-relaxed text-[#8E939F]">
                <li>确保手机和 Mac 处于同一 Wi-Fi，用 iPhone 相机扫描二维码。</li>
                <li>在 Safari 点击「分享 → 添加到主屏幕」即可全屏使用（免续签）。</li>
                <li>在手机端「同步」页可一键离线缓存全库缩略图，外出无网也能浏览。</li>
              </ol>

              <button
                type="button"
                disabled={caching}
                onClick={handleOfflineCache}
                className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-[6px] border border-white/[0.09] bg-white/[0.05] py-1.5 text-[11.5px] text-[#E5E7EB] hover:bg-white/[0.1] disabled:opacity-50"
              >
                {caching ? (
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <DownloadCloud className="h-3.5 w-3.5" />
                )}
                <span>
                  {caching && cacheProgress
                    ? `缓存中 ${cacheProgress.done}/${cacheProgress.total}...`
                    : '在本设备预缓存缩略图'}
                </span>
              </button>
            </div>

            <div className="space-y-2 rounded-lg border border-white/[0.07] bg-[#151619] p-3.5">
              <div className="flex items-center gap-1.5 font-medium text-[#ECEEF2]">
                <Chrome className="h-3.5 w-3.5 text-[#8E939F]" />
                <span>Chrome / Edge 采集扩展</span>
              </div>
              <p className="text-[11.5px] leading-relaxed text-[#8E939F]">
                打开 <code className="text-[#D4D7DF]">chrome://extensions</code> 开启开发者模式，加载已解压的扩展程序并选择{' '}
                <code className="text-[#D4D7DF]">picstack/extension</code>。
              </p>
              <div className="flex items-center justify-between rounded-[5px] bg-[#1E1F23] px-2.5 py-1 text-[11px]">
                <span className="text-[#7D828D]">本地服务端口</span>
                <span className="font-mono text-emerald-400">
                  http://127.0.0.1:{info?.port || 41600}
                </span>
              </div>
              {typeof window !== 'undefined' && window.picstackDesktop?.isElectron && (
                <div className="grid grid-cols-2 gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => void window.picstackDesktop?.openExtensionFolder()}
                    className="rounded-[5px] border border-white/[0.09] bg-white/[0.05] py-1.5 text-[11px] text-[#E5E7EB] hover:bg-white/[0.1]"
                  >
                    打开插件目录
                  </button>
                  <button
                    type="button"
                    onClick={() => void window.picstackDesktop?.openDataFolder()}
                    className="rounded-[5px] border border-white/[0.09] bg-white/[0.05] py-1.5 text-[11px] text-[#E5E7EB] hover:bg-white/[0.1]"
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
