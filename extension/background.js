const DEFAULT_SERVER = 'http://127.0.0.1:41600';

async function getConfig() {
  const data = await chrome.storage.sync.get({
    serverUrl: DEFAULT_SERVER,
    defaultFolderId: '',
    defaultTags: '',
    defaultSaveMode: 'group',
    dragCollectEnabled: true,
  });
  return {
    serverUrl: (data.serverUrl || DEFAULT_SERVER).replace(/\/+$/, ''),
    defaultFolderId: data.defaultFolderId || '',
    defaultTags: data.defaultTags || '',
    defaultSaveMode: data.defaultSaveMode === 'single' ? 'single' : 'group',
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

function buildIndentedFolders(folders) {
  const byParent = new Map();
  for (const f of folders || []) {
    const key = f.parentId || null;
    const list = byParent.get(key) || [];
    list.push(f);
    byParent.set(key, list);
  }
  const ordered = [];
  const walk = (parentId, depth, pathPrefix) => {
    for (const f of byParent.get(parentId) || []) {
      const displayPath = pathPrefix ? `${pathPrefix} / ${f.name}` : f.name;
      ordered.push({
        ...f,
        depth,
        displayLabel: `${'　'.repeat(depth)}${depth > 0 ? '└ ' : ''}${f.name}`,
        displayPath,
      });
      walk(f.id, depth + 1, displayPath);
    }
  };
  walk(null, 0, '');
  return ordered;
}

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

async function hydrateImagesInBrowser(images) {
  const results = new Array(images.length);
  const concurrency = 4;
  let cursor = 0;

  async function worker() {
    while (cursor < images.length) {
      const idx = cursor++;
      const item = images[idx];
      const obj = typeof item === 'object' ? item : { url: item };
      if (obj.dataUrl) {
        results[idx] = obj;
        continue;
      }
      try {
        const dataUrl = await fetchImageAsDataUrl(obj.url);
        results[idx] = { ...obj, dataUrl };
      } catch {
        // Keep original URL so server can still try direct download if browser fetch blocked
        results[idx] = obj;
      }
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(concurrency, images.length) }, () => worker())
  );
  return results.filter(Boolean);
}

async function ingestToServer(payload) {
  const shouldUseBrowserFirst =
    Boolean(payload.preferBrowserFetch) || payload.sourceType === 'instagram';

  if (shouldUseBrowserFirst && Array.isArray(payload.images) && payload.images.length > 0) {
    const hydrated = await hydrateImagesInBrowser(payload.images);
    return await fetchJson('/api/v1/ingest', {
      method: 'POST',
      body: JSON.stringify({ ...payload, images: hydrated }),
    });
  }

  try {
    return await fetchJson('/api/v1/ingest', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  } catch (firstErr) {
    if (!Array.isArray(payload.images) || payload.images.length === 0) {
      throw firstErr;
    }
    const hydrated = await hydrateImagesInBrowser(payload.images);
    const withData = hydrated.filter((i) => i.dataUrl);
    if (withData.length === 0) throw firstErr;
    return await fetchJson('/api/v1/ingest', {
      method: 'POST',
      body: JSON.stringify({ ...payload, images: withData }),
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

// Rebuild context menus dynamically including live PicStack folder targets
async function rebuildContextMenus() {
  let folders = [];
  try {
    const res = await fetchJson('/api/v1/folders');
    folders = buildIndentedFolders(res.folders || []);
  } catch {
    folders = [];
  }

  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'picstack-save-image',
      title: 'PicStack：保存此图片到默认文件夹',
      contexts: ['image'],
    });

    if (folders.length > 0) {
      chrome.contextMenus.create({
        id: 'picstack-save-image-to',
        title: 'PicStack：保存此图片到指定文件夹',
        contexts: ['image'],
      });
      chrome.contextMenus.create({
        id: 'picstack-save-folder:__none__',
        parentId: 'picstack-save-image-to',
        title: '未分类',
        contexts: ['image'],
      });
      folders.slice(0, 20).forEach((f) => {
        chrome.contextMenus.create({
          id: `picstack-save-folder:${f.id}`,
          parentId: 'picstack-save-image-to',
          title: f.displayPath || f.name,
          contexts: ['image'],
        });
      });
    }

    chrome.contextMenus.create({
      id: 'picstack-batch-page',
      title: 'PicStack：批量抓取本页图片（可选文件夹 / 打包组图）',
      contexts: ['page', 'image', 'selection'],
    });
    chrome.contextMenus.create({
      id: 'picstack-save-xhs',
      title: 'PicStack：采集本篇小红书帖子（可选组图 / 单图）…',
      contexts: ['page', 'image'],
      documentUrlPatterns: ['https://www.xiaohongshu.com/*', 'https://xiaohongshu.com/*'],
    });
    chrome.contextMenus.create({
      id: 'picstack-save-ig',
      title: 'PicStack：采集当前 Instagram 帖子（可选组图 / 单图）…',
      contexts: ['page', 'image'],
      documentUrlPatterns: ['https://www.instagram.com/*', 'https://instagram.com/*'],
    });
  });
}

chrome.runtime.onInstalled.addListener(() => {
  void rebuildContextMenus();
});

chrome.runtime.onStartup.addListener(() => {
  void rebuildContextMenus();
});

async function openBatchPickerInTab(tabId) {
  await chrome.scripting.executeScript({
    target: { tabId },
    files: ['content/batch-picker.js'],
  });
}

async function readXhsMainWorldState(tabId) {
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId },
      world: 'MAIN',
      func: () => {
        try {
          const st = window.__INITIAL_STATE__;
          if (!st || !st.note) return null;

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

  if (
    (info.menuItemId === 'picstack-save-image' ||
      String(info.menuItemId).startsWith('picstack-save-folder:')) &&
    info.srcUrl
  ) {
    try {
      const cfg = await getConfig();
      let folderId = cfg.defaultFolderId || null;
      if (String(info.menuItemId).startsWith('picstack-save-folder:')) {
        const chosen = String(info.menuItemId).slice('picstack-save-folder:'.length);
        folderId = chosen === '__none__' ? null : chosen;
      }
      const isIg =
        (info.pageUrl || tab.url || '').includes('instagram.com') ||
        info.srcUrl.includes('cdninstagram.com') ||
        info.srcUrl.includes('fbcdn.net');
      const res = await ingestToServer({
        mode: 'single',
        title: tab.title || '网页图片',
        sourceUrl: info.pageUrl || tab.url || '',
        sourceType: isIg ? 'instagram' : 'web',
        preferBrowserFetch: isIg,
        folderId,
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
    chrome.tabs.sendMessage(tab.id, { type: 'PICSTACK_OPEN_XHS_DIALOG' }).catch(() => {});
  } else if (info.menuItemId === 'picstack-save-ig') {
    chrome.tabs.sendMessage(tab.id, { type: 'PICSTACK_OPEN_IG_DIALOG' }).catch(() => {});
  }
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command === 'open-batch-picker') {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id) await openBatchPickerInTab(tab.id);
  }
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    try {
      if (msg.type === 'PICSTACK_HEALTH' || msg.type === 'PICSTACK_GET_META') {
        const [health, foldersRes, tagsRes] = await Promise.all([
          fetchJson('/api/v1/health'),
          fetchJson('/api/v1/folders'),
          fetchJson('/api/v1/tags'),
        ]);
        const cfg = await getConfig();
        const folders = buildIndentedFolders(foldersRes.folders || []);
        // Keep right-click folder menus fresh whenever popup/overlay fetches metadata
        void rebuildContextMenus();
        sendResponse({
          ok: true,
          health,
          folders,
          activeFolderId: foldersRes.activeFolderId || null,
          lastExtensionFolderId: foldersRes.lastExtensionFolderId || null,
          tags: tagsRes.tags || [],
          config: cfg,
        });
      } else if (msg.type === 'PICSTACK_CREATE_FOLDER') {
        const created = await fetchJson('/api/v1/folders', {
          method: 'POST',
          body: JSON.stringify({
            name: msg.name,
            parentId: msg.parentId || null,
          }),
        });
        const folders = buildIndentedFolders(created.folders || []);
        void rebuildContextMenus();
        sendResponse({ ok: true, folder: created.folder, folders });
      } else if (msg.type === 'PICSTACK_INGEST') {
        const res = await ingestToServer(msg.payload);
        if (msg.payload?.folderId !== undefined) {
          await chrome.storage.sync.set({ defaultFolderId: msg.payload.folderId || '' });
        }
        showNotification(
          'PicStack 收藏成功',
          msg.payload.mode === 'group' && res.savedImageCount > 1
            ? `已存为叠图组图「${msg.payload.title || '组图'}」（${res.savedImageCount} 张）`
            : res.savedImageCount > 1
              ? `已批量保存 ${res.savedImageCount} 张单图`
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
