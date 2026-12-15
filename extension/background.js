const DEFAULT_SERVER = 'http://127.0.0.1:41600';

async function getConfig() {
  const data = await chrome.storage.sync.get({
    serverUrl: DEFAULT_SERVER,
    defaultFolderId: '',
    defaultTags: '',
    dragCollectEnabled: true,
  });
  return {
    serverUrl: (data.serverUrl || DEFAULT_SERVER).replace(/\/+$/, ''),
    defaultFolderId: data.defaultFolderId || '',
    defaultTags: data.defaultTags || '',
    dragCollectEnabled: data.dragCollectEnabled !== false,
  };
}

async function fetchJson(path, options = {}) {
  const { serverUrl } = await getConfig();
  const res = await fetch(`${serverUrl}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.ok === false) {
    throw new Error(json.error || `HTTP ${res.status}`);
  }
  return json;
}

// Convert image URL to base64 dataUrl using browser context as fallback for strict CDNs
async function fetchImageAsDataUrl(url) {
  const res = await fetch(url, { credentials: 'include' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const blob = await res.blob();
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  const mime = blob.type || 'image/jpeg';
  return `data:${mime};base64,${btoa(binary)}`;
}

async function ingestToServer(payload) {
  // First attempt fast direct server-side download (works for XHS & almost all sites)
  try {
    return await fetchJson('/api/v1/ingest', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  } catch (firstErr) {
    // Fallback: fetch images inside extension worker (with browser session/cookies) and upload as dataUrls
    if (!Array.isArray(payload.images) || payload.images.length === 0) {
      throw firstErr;
    }
    const hydrated = [];
    for (const item of payload.images) {
      const url = typeof item === 'string' ? item : item.url;
      if (item.dataUrl) {
        hydrated.push(item);
        continue;
      }
      try {
        const dataUrl = await fetchImageAsDataUrl(url);
        hydrated.push({
          ...(typeof item === 'object' ? item : { url }),
          dataUrl,
        });
      } catch {
        // skip failed item
      }
    }
    if (hydrated.length === 0) throw firstErr;
    return await fetchJson('/api/v1/ingest', {
      method: 'POST',
      body: JSON.stringify({ ...payload, images: hydrated }),
    });
  }
}

function showNotification(title, message) {
  try {
    chrome.notifications.create({
      type: 'basic',
      iconUrl: 'icons/icon-128.png',
      title,
      message,
    });
  } catch {
    // ignore
  }
}

// Register context menus
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'picstack-save-image',
      title: 'PicStack：保存此图片到叠图库',
      contexts: ['image'],
    });
    chrome.contextMenus.create({
      id: 'picstack-batch-page',
      title: 'PicStack：批量抓取本页图片（可打包组图）',
      contexts: ['page', 'image', 'selection'],
    });
    chrome.contextMenus.create({
      id: 'picstack-save-xhs',
      title: 'PicStack：将本篇小红书帖子存为叠图组图',
      contexts: ['page', 'image'],
      documentUrlPatterns: ['https://www.xiaohongshu.com/*', 'https://xiaohongshu.com/*'],
    });
  });
});

async function openBatchPickerInTab(tabId) {
  await chrome.scripting.executeScript({
    target: { tabId },
    files: ['content/batch-picker.js'],
  });
}

// Extract Xiaohongshu __INITIAL_STATE__ cleanly from MAIN world
async function readXhsMainWorldState(tabId) {
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId },
      world: 'MAIN',
      func: () => {
        try {
          const st = window.__INITIAL_STATE__;
          if (!st || !st.note) return null;

          // Match current noteId from URL (/explore/<id> or /discovery/item/<id>)
          const match = location.pathname.match(/\/(?:explore|discovery\/item)\/([a-zA-Z0-9]+)/);
          const currentNoteId = match ? match[1] : st.note.currentNoteId || '';
          const map = st.note.noteDetailMap || {};

          let detail = currentNoteId ? map[currentNoteId] : null;
          if (!detail || !detail.note) {
            const firstKey = Object.keys(map).find((k) => map[k]?.note?.imageList?.length);
            detail = firstKey ? map[firstKey] : null;
          }
          if (!detail || !detail.note) return null;

          const note = detail.note;
          const rawImages = Array.isArray(note.imageList) ? note.imageList : [];
          const images = rawImages
            .map((img, idx) => {
              const infoList = Array.isArray(img.infoList) ? img.infoList : [];
              const dft =
                infoList.find((i) => i.imageScene === 'WB_DFT') ||
                infoList.find((i) => i.imageScene === 'CRD_WM_WEBP') ||
                infoList[infoList.length - 1];
              let url = img.urlDefault || dft?.url || img.urlPre || img.url || '';
              if (url.startsWith('http://')) url = url.replace('http://', 'https://');
              return url
                ? {
                    url,
                    originalName: `xhs-${note.noteId || 'post'}-${idx + 1}.jpg`,
                  }
                : null;
            })
            .filter(Boolean);

          const tags = Array.isArray(note.tagList)
            ? note.tagList.map((t) => t.name).filter(Boolean)
            : [];

          return {
            noteId: note.noteId || currentNoteId,
            title: note.title || '',
            description: note.desc || '',
            author: note.user?.nickname || '',
            tags,
            images,
            sourceUrl: location.href,
          };
        } catch {
          return null;
        }
      },
    });
    return results?.[0]?.result || null;
  } catch {
    return null;
  }
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (!tab?.id) return;

  if (info.menuItemId === 'picstack-save-image' && info.srcUrl) {
    try {
      const cfg = await getConfig();
      const res = await ingestToServer({
        mode: 'single',
        title: tab.title || '网页图片',
        sourceUrl: info.pageUrl || tab.url || '',
        sourceType: 'web',
        folderId: cfg.defaultFolderId || null,
        tags: cfg.defaultTags ? cfg.defaultTags.split(/[,，\s]+/).filter(Boolean) : [],
        referer: info.pageUrl || tab.url || '',
        images: [{ url: info.srcUrl }],
      });
      showNotification('PicStack 保存成功', `已保存 ${res.savedImageCount} 张图片到叠图库`);
    } catch (err) {
      showNotification('PicStack 保存失败', err.message || '请确认本地 PicStack 服务正在运行');
    }
  } else if (info.menuItemId === 'picstack-batch-page') {
    await openBatchPickerInTab(tab.id);
  } else if (info.menuItemId === 'picstack-save-xhs') {
    chrome.tabs.sendMessage(tab.id, { type: 'PICSTACK_CAPTURE_XHS' }).catch(() => {});
  }
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command === 'open-batch-picker') {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id) await openBatchPickerInTab(tab.id);
  }
});

// Unified message router for Popup & Content Scripts
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    try {
      if (msg.type === 'PICSTACK_HEALTH') {
        const data = await fetchJson('/api/v1/health');
        const [foldersRes, tagsRes] = await Promise.all([
          fetchJson('/api/v1/folders'),
          fetchJson('/api/v1/tags'),
        ]);
        const cfg = await getConfig();
        sendResponse({
          ok: true,
          health: data,
          folders: foldersRes.folders,
          tags: tagsRes.tags,
          config: cfg,
        });
      } else if (msg.type === 'PICSTACK_GET_META') {
        const [foldersRes, tagsRes] = await Promise.all([
          fetchJson('/api/v1/folders'),
          fetchJson('/api/v1/tags'),
        ]);
        const cfg = await getConfig();
        sendResponse({
          ok: true,
          folders: foldersRes.folders,
          tags: tagsRes.tags,
          config: cfg,
        });
      } else if (msg.type === 'PICSTACK_INGEST') {
        const res = await ingestToServer(msg.payload);
        showNotification(
          'PicStack 收藏成功',
          msg.payload.mode === 'group'
            ? `已保存叠图组图「${msg.payload.title || '组图'}」（${res.savedImageCount} 张）`
            : `已保存 ${res.savedImageCount} 张图片`
        );
        sendResponse({ ok: true, result: res });
      } else if (msg.type === 'PICSTACK_READ_XHS_STATE') {
        const tabId = msg.tabId || sender.tab?.id;
        if (!tabId) return sendResponse({ ok: false, data: null });
        const data = await readXhsMainWorldState(tabId);
        sendResponse({ ok: true, data });
      } else if (msg.type === 'PICSTACK_OPEN_BATCH_PICKER') {
        const tabId = msg.tabId || sender.tab?.id;
        if (!tabId) throw new Error('No active tab');
        await openBatchPickerInTab(tabId);
        sendResponse({ ok: true });
      } else {
        sendResponse({ ok: false, error: 'Unknown message type' });
      }
    } catch (err) {
      sendResponse({ ok: false, error: err?.message || String(err) });
    }
  })();
  return true;
});
