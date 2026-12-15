const connStatus = document.getElementById('connStatus');
const openAppBtn = document.getElementById('openAppBtn');
const xhsCard = document.getElementById('xhsCard');
const xhsPostTitle = document.getElementById('xhsPostTitle');
const xhsMeta = document.getElementById('xhsMeta');
const saveXhsBtn = document.getElementById('saveXhsBtn');
const batchBtn = document.getElementById('batchBtn');
const folderSelect = document.getElementById('folderSelect');
const tagsInput = document.getElementById('tagsInput');
const serverUrlInput = document.getElementById('serverUrlInput');
const saveConfigBtn = document.getElementById('saveConfigBtn');
const feedback = document.getElementById('feedback');

let currentTab = null;
let serverUrl = 'http://127.0.0.1:41600';

async function init() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  currentTab = tab;

  const stored = await chrome.storage.sync.get({
    serverUrl: 'http://127.0.0.1:41600',
    defaultFolderId: '',
    defaultTags: '',
  });
  serverUrl = stored.serverUrl;
  serverUrlInput.value = stored.serverUrl;
  tagsInput.value = stored.defaultTags || '';

  // Check local PicStack connection
  const res = await chrome.runtime.sendMessage({ type: 'PICSTACK_HEALTH' });
  if (res?.ok) {
    const s = res.health.stats;
    connStatus.textContent = `已连接 · ${s.groups} 组图 / ${s.totalImages} 张图`;
    connStatus.className = 'status-line ok';

    (res.folders || []).forEach((f) => {
      const opt = document.createElement('option');
      opt.value = f.id;
      opt.textContent = f.name;
      folderSelect.appendChild(opt);
    });
    if (stored.defaultFolderId) {
      folderSelect.value = stored.defaultFolderId;
    }
  } else {
    connStatus.textContent = '未连接本地服务（请先启动 PicStack）';
    connStatus.className = 'status-line err';
  }

  // Auto-detect Xiaohongshu tab
  if (tab?.url && tab.url.includes('xiaohongshu.com')) {
    xhsCard.style.display = 'block';
    try {
      const preview = await chrome.tabs.sendMessage(tab.id, {
        type: 'PICSTACK_PREVIEW_XHS',
      });
      if (preview?.ok && preview.data?.images?.length > 0) {
        const d = preview.data;
        xhsPostTitle.textContent = (d.title || '小红书笔记').slice(0, 26);
        xhsMeta.textContent = `解析到 ${d.images.length} 张原图${
          d.author ? ` · 作者 ${d.author}` : ''
        }${d.tags?.length ? ` · #${d.tags.slice(0, 3).join(' #')}` : ''}`;
        saveXhsBtn.textContent = `一键存为叠图组图 (${d.images.length}P)`;
      } else {
        xhsMeta.textContent = '请先点开一篇小红书图文笔记再点击采集';
      }
    } catch {
      xhsMeta.textContent = '刷新页面或点开一篇图文笔记即可采集';
    }
  }
}

openAppBtn.addEventListener('click', () => {
  chrome.tabs.create({ url: serverUrl });
});

saveConfigBtn.addEventListener('click', async () => {
  serverUrl = (serverUrlInput.value.trim() || 'http://127.0.0.1:41600').replace(/\/+$/, '');
  await chrome.storage.sync.set({
    serverUrl,
    defaultFolderId: folderSelect.value,
    defaultTags: tagsInput.value.trim(),
  });
  feedback.textContent = '已保存设置';
  setTimeout(() => location.reload(), 400);
});

folderSelect.addEventListener('change', () => {
  chrome.storage.sync.set({ defaultFolderId: folderSelect.value });
});

tagsInput.addEventListener('change', () => {
  chrome.storage.sync.set({ defaultTags: tagsInput.value.trim() });
});

saveXhsBtn.addEventListener('click', async () => {
  if (!currentTab?.id) return;
  saveXhsBtn.disabled = true;
  feedback.textContent = '正在将小红书帖子存为叠图组图...';
  try {
    const extraTags = tagsInput.value
      .split(/[,，\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const res = await chrome.tabs.sendMessage(currentTab.id, {
      type: 'PICSTACK_CAPTURE_XHS',
      overrides: {
        folderId: folderSelect.value || null,
        extraTags,
      },
    });
    if (res?.ok) {
      feedback.textContent = `✅ 已成功保存 ${res.result.savedImageCount} 张为叠图组图！`;
    } else {
      feedback.textContent = `❌ ${res?.error || '保存失败'}`;
    }
  } catch (err) {
    feedback.textContent = `❌ ${err.message}`;
  } finally {
    saveXhsBtn.disabled = false;
  }
});

batchBtn.addEventListener('click', async () => {
  if (!currentTab?.id) return;
  const res = await chrome.runtime.sendMessage({
    type: 'PICSTACK_OPEN_BATCH_PICKER',
    tabId: currentTab.id,
  });
  if (res?.ok) {
    window.close();
  } else {
    feedback.textContent = `❌ 无法在此页面启动：${res?.error || ''}`;
  }
});

void init();
