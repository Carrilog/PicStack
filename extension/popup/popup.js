const connStatus = document.getElementById('connStatus');
const openAppBtn = document.getElementById('openAppBtn');
const xhsCard = document.getElementById('xhsCard');
const platformBadge = document.getElementById('platformBadge');
const xhsPostTitle = document.getElementById('xhsPostTitle');
const xhsMeta = document.getElementById('xhsMeta');
const xhsSelActions = document.getElementById('xhsSelActions');
const xhsSelectAllBtn = document.getElementById('xhsSelectAllBtn');
const xhsInvertBtn = document.getElementById('xhsInvertBtn');
const xhsGrid = document.getElementById('xhsGrid');
const xhsModeToggle = document.getElementById('xhsModeToggle');
const saveXhsBtn = document.getElementById('saveXhsBtn');
const batchBtn = document.getElementById('batchBtn');
const folderSelect = document.getElementById('folderSelect');
const newFolderBtn = document.getElementById('newFolderBtn');
const tagsInput = document.getElementById('tagsInput');
const serverUrlInput = document.getElementById('serverUrlInput');
const saveConfigBtn = document.getElementById('saveConfigBtn');
const feedback = document.getElementById('feedback');

let currentTab = null;
let serverUrl = 'http://127.0.0.1:41600';
let activePlatform = null; // 'xiaohongshu' | 'instagram'
let xhsPostData = null;
let xhsSelectedIndices = new Set();
let xhsSaveMode = 'group';

function renderXhsGrid() {
  if (!xhsPostData || !xhsPostData.images?.length) return;
  const total = xhsPostData.images.length;
  const picked = xhsSelectedIndices.size;

  xhsMeta.textContent = `已选 ${picked}/${total} 张（点击照片可剔除）`;
  saveXhsBtn.disabled = picked === 0;
  saveXhsBtn.textContent =
    picked === 0
      ? '请至少选择 1 张照片'
      : picked === 1
        ? '保存所选 1 张照片'
        : xhsSaveMode === 'single'
          ? `批量存为 ${picked} 张单图`
          : `一键存为叠图组图 (${picked}P)`;

  xhsModeToggle.querySelectorAll('.mode-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.mode === xhsSaveMode);
  });

  xhsGrid.innerHTML = '';
  xhsPostData.images.forEach((img, idx) => {
    const checked = xhsSelectedIndices.has(idx);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `xhs-thumb ${checked ? '' : 'excluded'}`;
    btn.title = checked ? `第 ${idx + 1} 张（点击不收藏）` : `第 ${idx + 1} 张（已排除，点击恢复）`;
    btn.innerHTML = `
      <img src="${img.url}" loading="lazy" />
      <span class="idx">${idx + 1}</span>
      <span class="chk">${checked ? '✓' : '✕'}</span>
    `;
    btn.addEventListener('click', () => {
      if (xhsSelectedIndices.has(idx)) xhsSelectedIndices.delete(idx);
      else xhsSelectedIndices.add(idx);
      renderXhsGrid();
    });
    xhsGrid.appendChild(btn);
  });
}

async function init() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  currentTab = tab;

  const stored = await chrome.storage.sync.get({
    serverUrl: 'http://127.0.0.1:41600',
    defaultFolderId: '',
    defaultTags: '',
    defaultSaveMode: 'group',
  });
  serverUrl = stored.serverUrl;
  xhsSaveMode = stored.defaultSaveMode === 'single' ? 'single' : 'group';
  serverUrlInput.value = stored.serverUrl;
  tagsInput.value = stored.defaultTags || '';

  // Check local PicStack connection
  const res = await chrome.runtime.sendMessage({ type: 'PICSTACK_HEALTH' });
  if (res?.ok) {
    const s = res.health.stats;
    connStatus.textContent = `已连接 · ${s.groups} 组图 / ${s.totalImages} 张图`;
    connStatus.className = 'status-line ok';

    const populate = (list, activeId) => {
      folderSelect.innerHTML = '<option value="">未分类</option>';
      (list || []).forEach((f) => {
        const opt = document.createElement('option');
        opt.value = f.id;
        opt.textContent =
          f.id === activeId
            ? `${f.displayLabel || f.name}（PicStack 当前打开）`
            : f.displayLabel || f.name;
        folderSelect.appendChild(opt);
      });
    };

    populate(res.folders || [], res.activeFolderId);
    const preferred =
      res.activeFolderId ||
      stored.defaultFolderId ||
      res.lastExtensionFolderId ||
      '';
    if (preferred) folderSelect.value = preferred;

    newFolderBtn.addEventListener('click', async () => {
      const name = window.prompt('在 PicStack 中新建文件夹：');
      if (!name || !name.trim()) return;
      const created = await chrome.runtime.sendMessage({
        type: 'PICSTACK_CREATE_FOLDER',
        name: name.trim(),
      });
      if (created?.ok) {
        populate(created.folders || [], res.activeFolderId);
        folderSelect.value = created.folder.id;
        chrome.storage.sync.set({ defaultFolderId: created.folder.id });
        feedback.textContent = `✅ 已创建文件夹「${created.folder.name}」`;
      }
    });
  } else {
    connStatus.textContent = '未连接本地服务（请先启动 PicStack）';
    connStatus.className = 'status-line err';
  }

  // Auto-detect Xiaohongshu or Instagram tab
  const isXhs = Boolean(tab?.url && tab.url.includes('xiaohongshu.com'));
  const isIg = Boolean(tab?.url && tab.url.includes('instagram.com'));

  if (isXhs || isIg) {
    activePlatform = isIg ? 'instagram' : 'xiaohongshu';
    xhsCard.style.display = 'block';
    if (isIg) {
      xhsCard.classList.add('ig-card');
      platformBadge.textContent = 'Instagram';
      platformBadge.classList.add('ig-badge');
      xhsPostTitle.textContent = '检测到 Instagram 帖子';
    } else {
      xhsCard.classList.remove('ig-card');
      platformBadge.textContent = '小红书';
      platformBadge.classList.remove('ig-badge');
    }

    try {
      const preview = await chrome.tabs.sendMessage(tab.id, {
        type: isIg ? 'PICSTACK_PREVIEW_IG' : 'PICSTACK_PREVIEW_XHS',
      });
      if (preview?.ok && preview.data?.images?.length > 0) {
        const d = preview.data;
        xhsPostData = d;
        xhsSelectedIndices = new Set(d.images.map((_, i) => i));
        xhsPostTitle.textContent = (
          d.title || (isIg ? 'Instagram 帖子' : '小红书笔记')
        ).slice(0, 26);
        xhsSelActions.style.display = 'flex';
        xhsGrid.style.display = 'grid';
        xhsModeToggle.style.display = 'grid';
        renderXhsGrid();
      } else {
        xhsMeta.textContent = isIg
          ? '请先点开一篇 Instagram 帖子，或直接点帖子右上角「叠图」'
          : '请先点开一篇小红书图文笔记再点击采集';
      }
    } catch {
      xhsMeta.textContent = '请先刷新当前页面（⌘+R）后再试';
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

xhsSelectAllBtn.addEventListener('click', () => {
  if (!xhsPostData?.images) return;
  xhsSelectedIndices = new Set(xhsPostData.images.map((_, i) => i));
  renderXhsGrid();
});

xhsInvertBtn.addEventListener('click', () => {
  if (!xhsPostData?.images) return;
  const next = new Set();
  xhsPostData.images.forEach((_, i) => {
    if (!xhsSelectedIndices.has(i)) next.add(i);
  });
  xhsSelectedIndices = next;
  renderXhsGrid();
});

xhsModeToggle.querySelectorAll('.mode-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    xhsSaveMode = btn.dataset.mode === 'single' ? 'single' : 'group';
    chrome.storage.sync.set({ defaultSaveMode: xhsSaveMode });
    renderXhsGrid();
  });
});

saveXhsBtn.addEventListener('click', async () => {
  if (!currentTab?.id) return;
  const pickedIndices = [...xhsSelectedIndices].sort((a, b) => a - b);
  if (xhsPostData && pickedIndices.length === 0) {
    feedback.textContent = '请至少选择 1 张照片';
    return;
  }
  saveXhsBtn.disabled = true;
  feedback.textContent = `正在保存所选 ${pickedIndices.length || ''} 张照片...`;
  try {
    const extraTags = tagsInput.value
      .split(/[,，\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const res = await chrome.tabs.sendMessage(currentTab.id, {
      type: activePlatform === 'instagram' ? 'PICSTACK_CAPTURE_IG' : 'PICSTACK_CAPTURE_XHS',
      overrides: {
        mode: xhsSaveMode,
        folderId: folderSelect.value || null,
        extraTags,
        ...(xhsPostData ? { selectedIndices: pickedIndices } : {}),
      },
    });
    if (res?.ok) {
      feedback.textContent = `✅ 已成功保存 ${res.result.savedImageCount} 张照片！`;
    } else {
      feedback.textContent = `❌ ${res?.error || '保存失败'}`;
    }
  } catch (err) {
    feedback.textContent = `❌ ${err.message}`;
  } finally {
    saveXhsBtn.disabled = xhsPostData ? xhsSelectedIndices.size === 0 : false;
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
