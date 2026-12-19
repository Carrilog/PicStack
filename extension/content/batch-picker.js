/**
 * PicStack Universal Webpage Batch Image Collector Overlay (Eagle-style!)
 * Isolated inside Shadow DOM so no host webpage CSS can ever break its layout.
 * Allows selecting multiple images from ANY webpage and saving them either as
 * ONE Stacked Photo Group (叠图组图) or as individual single images!
 */
(() => {
  const EXISTING_ID = 'picstack-batch-picker-host';
  const existing = document.getElementById(EXISTING_ID);
  if (existing) {
    existing.remove();
    return;
  }

  function pickBestFromSrcset(srcset) {
    if (!srcset) return '';
    const candidates = srcset
      .split(',')
      .map((part) => {
        const [url, desc] = part.trim().split(/\s+/);
        let score = 1;
        if (desc && desc.endsWith('w')) score = parseInt(desc, 10) || 1;
        else if (desc && desc.endsWith('x')) score = (parseFloat(desc) || 1) * 1000;
        return { url, score };
      })
      .filter((c) => c.url);
    candidates.sort((a, b) => b.score - a.score);
    return candidates[0]?.url || '';
  }

  function absolutize(url) {
    if (!url || url.startsWith('data:image/svg')) return '';
    try {
      return new URL(url, location.href).href;
    } catch {
      return '';
    }
  }

  function scanPageImages() {
    const map = new Map();

    const add = (rawUrl, w = 0, h = 0, alt = '') => {
      const url = absolutize(rawUrl);
      if (!url || (!url.startsWith('http://') && !url.startsWith('https://'))) return;
      const prev = map.get(url);
      if (!prev || w * h > prev.width * prev.height) {
        map.set(url, { url, width: Math.round(w), height: Math.round(h), alt: alt || '' });
      }
    };

    // 1. <img> elements & srcset
    document.querySelectorAll('img').forEach((img) => {
      const rect = img.getBoundingClientRect();
      const w = img.naturalWidth || rect.width || 0;
      const h = img.naturalHeight || rect.height || 0;
      const bestSrcset = pickBestFromSrcset(img.srcset || img.getAttribute('data-srcset'));
      const src =
        bestSrcset ||
        img.currentSrc ||
        img.getAttribute('data-original') ||
        img.getAttribute('data-src') ||
        img.src;
      add(src, w, h, img.alt);
    });

    // 2. <picture><source>
    document.querySelectorAll('picture source').forEach((s) => {
      const best = pickBestFromSrcset(s.srcset);
      if (best) add(best, 400, 400);
    });

    // 3. Large CSS background-image elements
    document.querySelectorAll('div, section, figure, a, li').forEach((el) => {
      const rect = el.getBoundingClientRect();
      if (rect.width < 120 || rect.height < 120) return;
      const bg = getComputedStyle(el).backgroundImage;
      if (bg && bg !== 'none') {
        const m = /url\(["']?([^"')]+)["']?\)/.exec(bg);
        if (m) add(m[1], rect.width, rect.height);
      }
    });

    return [...map.values()];
  }

  const allImages = scanPageImages();

  const host = document.createElement('div');
  host.id = EXISTING_ID;
  Object.assign(host.style, {
    position: 'fixed',
    inset: '0',
    zIndex: '2147483647',
  });
  const shadow = host.attachShadow({ mode: 'open' });

  shadow.innerHTML = `
    <style>
      * { box-sizing: border-box; }
      .backdrop {
        position: fixed;
        inset: 0;
        background: rgba(12, 13, 17, 0.82);
        backdrop-filter: blur(10px);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 20px;
        font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", sans-serif;
        color: #ECEEF2;
      }
      .modal {
        width: min(1040px, 96vw);
        height: min(760px, 90vh);
        background: #1D1F24;
        border: 1px solid rgba(255,255,255,0.12);
        border-radius: 18px;
        box-shadow: 0 30px 90px rgba(0,0,0,0.65);
        display: flex;
        flex-direction: column;
        overflow: hidden;
      }
      .header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 14px 18px;
        border-bottom: 1px solid rgba(255,255,255,0.08);
        background: #22252C;
      }
      .title { font-size: 15px; font-weight: 600; display: flex; align-items: center; gap: 8px; }
      .badge { background: rgba(59,130,246,0.2); color: #60A5FA; padding: 2px 8px; border-radius: 999px; font-size: 11px; }
      .close-btn {
        background: rgba(255,255,255,0.08);
        border: none;
        color: #D1D5DB;
        width: 30px; height: 30px;
        border-radius: 8px;
        cursor: pointer;
        font-size: 16px;
      }
      .close-btn:hover { background: rgba(244,63,94,0.7); color: #fff; }
      .toolbar {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 12px;
        padding: 10px 18px;
        background: #1A1C21;
        border-bottom: 1px solid rgba(255,255,255,0.07);
        font-size: 12px;
      }
      .toolbar button {
        background: rgba(255,255,255,0.08);
        border: 1px solid rgba(255,255,255,0.08);
        color: #E5E7EB;
        padding: 5px 10px;
        border-radius: 7px;
        cursor: pointer;
        font-size: 12px;
      }
      .toolbar button:hover { background: rgba(255,255,255,0.16); }
      .grid {
        flex: 1;
        overflow-y: auto;
        padding: 16px 18px;
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
        gap: 12px;
        align-content: start;
      }
      .card {
        position: relative;
        border-radius: 10px;
        overflow: hidden;
        background: #14161A;
        border: 2px solid rgba(255,255,255,0.08);
        cursor: pointer;
        transition: border-color 0.15s, transform 0.15s;
      }
      .card:hover { transform: translateY(-2px); border-color: rgba(255,255,255,0.28); }
      .card.selected {
        border-color: #3B82F6;
        box-shadow: 0 0 0 2px rgba(59,130,246,0.35);
      }
      .thumb-wrap {
        aspect-ratio: 1 / 1;
        background: #111317;
        display: flex;
        align-items: center;
        justify-content: center;
        overflow: hidden;
      }
      .thumb-wrap img {
        width: 100%; height: 100%; object-fit: cover;
      }
      .check {
        position: absolute;
        top: 8px; right: 8px;
        width: 22px; height: 22px;
        border-radius: 999px;
        background: rgba(0,0,0,0.65);
        border: 1.5px solid rgba(255,255,255,0.45);
        display: flex; align-items: center; justify-content: center;
        color: #fff; font-size: 12px; font-weight: 700;
      }
      .card.selected .check {
        background: #3B82F6;
        border-color: #93C5FD;
      }
      .dims {
        position: absolute;
        bottom: 6px; left: 6px;
        background: rgba(0,0,0,0.72);
        color: #D1D5DB;
        padding: 2px 6px;
        border-radius: 5px;
        font-size: 10px;
      }
      .footer {
        padding: 14px 18px;
        border-top: 1px solid rgba(255,255,255,0.08);
        background: #22252C;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 10px;
      }
      .field {
        background: #14161A;
        border: 1px solid rgba(255,255,255,0.12);
        color: #fff;
        border-radius: 8px;
        padding: 7px 10px;
        font-size: 12px;
        outline: none;
      }
      .field:focus { border-color: #3B82F6; }
      .mode-toggle {
        display: flex;
        background: #14161A;
        border-radius: 8px;
        padding: 3px;
        border: 1px solid rgba(255,255,255,0.1);
      }
      .mode-btn {
        border: none;
        background: transparent;
        color: #9CA3AF;
        padding: 5px 10px;
        border-radius: 6px;
        font-size: 12px;
        cursor: pointer;
      }
      .mode-btn.active { background: #3B82F6; color: #fff; font-weight: 600; }
      .submit-btn {
        margin-left: auto;
        background: linear-gradient(135deg, #3B82F6, #4F46E5);
        border: none;
        color: #fff;
        padding: 8px 18px;
        border-radius: 9px;
        font-size: 13px;
        font-weight: 600;
        cursor: pointer;
      }
      .submit-btn:disabled { opacity: 0.5; cursor: not-allowed; }
      .status { font-size: 12px; color: #93C5FD; }
    </style>

    <div class="backdrop" id="backdrop">
      <div class="modal">
        <div class="header">
          <div class="title">
            <span>PicStack 网页批量图片采集</span>
            <span class="badge" id="countBadge">0 张</span>
          </div>
          <button class="close-btn" id="closeBtn">✕</button>
        </div>

        <div class="toolbar">
          <label style="display:flex;align-items:center;gap:6px;color:#9CA3AF">
            最小边长:
            <input type="range" id="minSize" min="0" max="600" step="20" value="140" />
            <span id="minSizeVal" style="color:#fff;min-width:44px">140px</span>
          </label>
          <button id="selectAllBtn">全选</button>
          <button id="invertBtn">反选</button>
          <button id="clearAllBtn">清空</button>
          <span class="status" id="statusText"></span>
        </div>

        <div class="grid" id="grid"></div>

        <div class="footer">
          <div class="mode-toggle">
            <button class="mode-btn active" data-mode="group">存为叠图组图</button>
            <button class="mode-btn" data-mode="single">批量存为单图</button>
          </div>
          <input class="field" id="titleInput" style="width:170px" placeholder="组图标题" />
          <select class="field" id="folderSelect" style="width:165px">
            <option value="">未分类</option>
          </select>
          <button type="button" class="field" id="newFolderBtn" style="cursor:pointer;background:rgba(255,255,255,0.08)">+ 文件夹</button>
          <input class="field" id="tagsInput" style="width:155px" placeholder="标签（空格或逗号分隔）" />
          <button class="submit-btn" id="submitBtn">保存到 PicStack</button>
        </div>
      </div>
    </div>
  `;

  document.body.appendChild(host);

  const gridEl = shadow.getElementById('grid');
  const countBadge = shadow.getElementById('countBadge');
  const minSizeInput = shadow.getElementById('minSize');
  const minSizeVal = shadow.getElementById('minSizeVal');
  const titleInput = shadow.getElementById('titleInput');
  const folderSelect = shadow.getElementById('folderSelect');
  const tagsInput = shadow.getElementById('tagsInput');
  const submitBtn = shadow.getElementById('submitBtn');
  const statusText = shadow.getElementById('statusText');

  titleInput.value = (document.title || '网页组图').slice(0, 50);

  let mode = 'group';
  let minSize = 140;
  const selectedUrls = new Set();

  // Fetch folders & live active folder from PicStack desktop
  function populateFolders(folders, preferredId, activeFolderId) {
    folderSelect.innerHTML = '<option value="">未分类</option>';
    (folders || []).forEach((f) => {
      const opt = document.createElement('option');
      opt.value = f.id;
      opt.textContent =
        f.id === activeFolderId
          ? `${f.displayLabel || f.name}（当前打开）`
          : f.displayLabel || f.name;
      folderSelect.appendChild(opt);
    });
    if (preferredId) folderSelect.value = preferredId;
  }

  chrome.runtime
    .sendMessage({ type: 'PICSTACK_GET_META' })
    .then((res) => {
      if (!res?.ok) {
        statusText.textContent = '⚠️ 未连接到本地 PicStack 服务 (127.0.0.1:41600)';
        return;
      }
      const preferred =
        res.activeFolderId ||
        res.lastExtensionFolderId ||
        res.config?.defaultFolderId ||
        '';
      populateFolders(res.folders || [], preferred, res.activeFolderId);
      if (res.config?.defaultTags) {
        tagsInput.value = res.config.defaultTags;
      }
      if (res.config?.defaultSaveMode === 'single' || res.config?.defaultSaveMode === 'group') {
        mode = res.config.defaultSaveMode;
        shadow.querySelectorAll('.mode-btn').forEach((b) => {
          b.classList.toggle('active', b.dataset.mode === mode);
        });
        updateHeader();
      }
    })
    .catch(() => {});

  shadow.getElementById('newFolderBtn').addEventListener('click', async () => {
    const name = window.prompt('输入新建 PicStack 文件夹名称：');
    if (!name || !name.trim()) return;
    const res = await chrome.runtime.sendMessage({
      type: 'PICSTACK_CREATE_FOLDER',
      name: name.trim(),
    });
    if (res?.ok) {
      populateFolders(res.folders || [], res.folder.id, null);
      statusText.textContent = `已创建文件夹「${res.folder.name}」`;
    }
  });

  function getFiltered() {
    return allImages.filter(
      (img) => Math.max(img.width, img.height) >= minSize || (img.width === 0 && minSize === 0)
    );
  }

  function updateHeader() {
    const filtered = getFiltered();
    countBadge.textContent = `已选 ${selectedUrls.size} / ${filtered.length} 张`;
    submitBtn.disabled = selectedUrls.size === 0;
    submitBtn.textContent =
      mode === 'group' && selectedUrls.size > 1
        ? `存为叠图组图 (${selectedUrls.size}P)`
        : selectedUrls.size > 1
          ? `批量存为 ${selectedUrls.size} 张单图`
          : `保存 ${selectedUrls.size} 张图片`;
  }

  function renderGrid(autoSelect = false) {
    const filtered = getFiltered();
    if (autoSelect) {
      selectedUrls.clear();
      filtered.slice(0, 24).forEach((i) => selectedUrls.add(i.url));
    }

    gridEl.innerHTML = '';
    if (filtered.length === 0) {
      gridEl.innerHTML =
        '<div style="grid-column:1/-1;text-align:center;padding:48px;color:#7D828D">没有符合尺寸条件的图片，可调小「最小边长」滑块</div>';
      updateHeader();
      return;
    }

    filtered.forEach((img) => {
      const card = document.createElement('div');
      card.className = `card ${selectedUrls.has(img.url) ? 'selected' : ''}`;
      card.innerHTML = `
        <div class="thumb-wrap"><img src="${img.url}" loading="lazy" /></div>
        <div class="check">${selectedUrls.has(img.url) ? '✓' : ''}</div>
        ${img.width ? `<div class="dims">${img.width}×${img.height}</div>` : ''}
      `;
      card.addEventListener('click', () => {
        if (selectedUrls.has(img.url)) selectedUrls.delete(img.url);
        else selectedUrls.add(img.url);
        card.classList.toggle('selected');
        card.querySelector('.check').textContent = selectedUrls.has(img.url) ? '✓' : '';
        updateHeader();
      });
      gridEl.appendChild(card);
    });
    updateHeader();
  }

  minSizeInput.addEventListener('input', () => {
    minSize = Number(minSizeInput.value);
    minSizeVal.textContent = `${minSize}px`;
    renderGrid(false);
  });

  shadow.getElementById('selectAllBtn').addEventListener('click', () => {
    getFiltered().forEach((i) => selectedUrls.add(i.url));
    renderGrid(false);
  });

  shadow.getElementById('invertBtn').addEventListener('click', () => {
    getFiltered().forEach((i) => {
      if (selectedUrls.has(i.url)) selectedUrls.delete(i.url);
      else selectedUrls.add(i.url);
    });
    renderGrid(false);
  });

  shadow.getElementById('clearAllBtn').addEventListener('click', () => {
    selectedUrls.clear();
    renderGrid(false);
  });

  shadow.querySelectorAll('.mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      mode = btn.dataset.mode;
      chrome.storage.sync.set({ defaultSaveMode: mode });
      shadow.querySelectorAll('.mode-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      updateHeader();
    });
  });

  shadow.getElementById('closeBtn').addEventListener('click', () => host.remove());
  shadow.getElementById('backdrop').addEventListener('click', (e) => {
    if (e.target.id === 'backdrop') host.remove();
  });

  submitBtn.addEventListener('click', async () => {
    const urls = [...selectedUrls];
    if (urls.length === 0) return;
    submitBtn.disabled = true;
    submitBtn.textContent = '正在下载并入库...';
    statusText.textContent = `正在采集 ${urls.length} 张图片...`;

    try {
      const tags = tagsInput.value
        .split(/[,，\s]+/)
        .map((s) => s.trim())
        .filter(Boolean);

      const isXhs = location.hostname.includes('xiaohongshu.com');
      const isIg = location.hostname.includes('instagram.com');
      const res = await chrome.runtime.sendMessage({
        type: 'PICSTACK_INGEST',
        payload: {
          mode: mode === 'group' && urls.length > 1 ? 'group' : 'single',
          title: titleInput.value.trim() || document.title || '网页采集',
          sourceUrl: location.href,
          sourceType: isXhs ? 'xiaohongshu' : isIg ? 'instagram' : 'web',
          preferBrowserFetch: isIg,
          folderId: folderSelect.value || null,
          tags,
          referer: location.href,
          images: urls.map((url, idx) => ({ url, originalName: `web-${idx + 1}.jpg` })),
        },
      });

      if (res?.ok) {
        statusText.textContent = `✅ 已成功保存 ${res.result.savedImageCount} 张图片！`;
        setTimeout(() => host.remove(), 900);
      } else {
        statusText.textContent = `❌ 失败：${res?.error || '无法连接 PicStack'}`;
        submitBtn.disabled = false;
        updateHeader();
      }
    } catch (err) {
      statusText.textContent = `❌ ${err.message}`;
      submitBtn.disabled = false;
      updateHeader();
    }
  });

  renderGrid(true);
})();
