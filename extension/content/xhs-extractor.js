/**
 * PicStack Xiaohongshu (小红书) Post Group Extractor + Interactive Photo Selection Popover
 * Lets you uncheck unwanted photos, pick target PicStack folder (with live "+ 新建"),
 * edit title & tags, and save only selected photos as a stacked photo group!
 */
(() => {
  if (window.__PICSTACK_XHS_READY__) return;
  window.__PICSTACK_XHS_READY__ = true;

  function normalizeXhsUrl(raw) {
    if (!raw || typeof raw !== 'string') return '';
    let url = raw.trim();
    if (url.startsWith('//')) url = 'https:' + url;
    if (url.startsWith('http://')) url = url.replace('http://', 'https://');
    if (
      url.includes('avatar') ||
      url.includes('fe-platform') ||
      url.includes('picasso-static') ||
      url.includes('emoji') ||
      url.startsWith('data:')
    ) {
      return '';
    }
    return url;
  }

  function dedupeKey(url) {
    try {
      const u = new URL(url);
      return u.pathname.split('!')[0];
    } catch {
      return url.split('!')[0];
    }
  }

  function extractFromDom() {
    const container =
      document.querySelector('#noteContainer') ||
      document.querySelector('.note-detail-mask') ||
      document.querySelector('.note-container') ||
      document;

    const imgCandidates = [];
    const seen = new Set();

    const slideNodes = container.querySelectorAll(
      '.swiper-slide:not(.swiper-slide-duplicate) img, .note-slider-img, .media-container img, .slider-container img'
    );

    const addUrl = (raw) => {
      const clean = normalizeXhsUrl(raw);
      if (!clean) return;
      if (!clean.includes('xhscdn.com') && !clean.includes('xiaohongshu.com')) return;
      const key = dedupeKey(clean);
      if (seen.has(key)) return;
      seen.add(key);
      imgCandidates.push({
        url: clean,
        originalName: `xhs-${imgCandidates.length + 1}.jpg`,
      });
    };

    slideNodes.forEach((img) => {
      addUrl(img.currentSrc || img.src || img.getAttribute('data-src'));
    });

    if (imgCandidates.length === 0) {
      container
        .querySelectorAll('.swiper-slide:not(.swiper-slide-duplicate) [style*="background-image"]')
        .forEach((el) => {
          const m = /url\(["']?([^"')]+)["']?\)/.exec(el.getAttribute('style') || '');
          if (m) addUrl(m[1]);
        });
    }

    const titleEl =
      container.querySelector('#detail-title') ||
      container.querySelector('.note-content .title') ||
      container.querySelector('h1');

    const descEl =
      container.querySelector('#detail-desc') ||
      container.querySelector('.note-content .desc');

    const authorEl =
      container.querySelector('.author-wrapper .username') ||
      container.querySelector('.author-container .username') ||
      container.querySelector('.user-name');

    const tagSet = new Set();
    container.querySelectorAll('a.tag, a#hash-tag, #detail-desc a').forEach((a) => {
      const txt = (a.textContent || '').trim().replace(/^#/, '');
      if (txt && txt.length <= 24) tagSet.add(txt);
    });

    const descText = (descEl?.innerText || '').trim();
    const hashMatches = descText.match(/#([^\s#\[\]]{1,20})/g) || [];
    hashMatches.forEach((m) => tagSet.add(m.slice(1)));

    const title =
      (titleEl?.textContent || '').trim() ||
      descText.split('\n')[0]?.slice(0, 40) ||
      document.title.replace(/\s*-\s*小红书\s*$/, '').trim();

    return {
      title,
      description: descText,
      author: (authorEl?.textContent || '').trim(),
      tags: [...tagSet],
      images: imgCandidates,
      sourceUrl: location.href,
    };
  }

  async function extractCurrentXhsPost() {
    const stateRes = await chrome.runtime
      .sendMessage({ type: 'PICSTACK_READ_XHS_STATE' })
      .catch(() => null);
    const domData = extractFromDom();

    const stateData = stateRes?.data;
    if (stateData && stateData.images && stateData.images.length > 0) {
      const mergedTags = [...new Set([...(stateData.tags || []), ...(domData.tags || [])])];
      return {
        title: stateData.title || domData.title,
        description: stateData.description || domData.description,
        author: stateData.author || domData.author,
        tags: mergedTags,
        images: stateData.images,
        sourceUrl: location.href,
      };
    }

    return domData;
  }

  function showToast(text, isError = false) {
    const toast = document.createElement('div');
    toast.textContent = text;
    Object.assign(toast.style, {
      position: 'fixed',
      bottom: '84px',
      right: '24px',
      zIndex: '2147483647',
      padding: '10px 16px',
      borderRadius: '999px',
      fontSize: '12.5px',
      fontWeight: '500',
      color: '#fff',
      background: isError ? 'rgba(225,29,72,0.95)' : 'rgba(28,30,36,0.95)',
      border: isError
        ? '1px solid rgba(251,113,133,0.45)'
        : '1px solid rgba(255,255,255,0.14)',
      boxShadow: '0 14px 36px rgba(0,0,0,0.45)',
      backdropFilter: 'blur(12px)',
      fontFamily: '-apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif',
      transition: 'opacity 0.25s ease',
    });
    document.body.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      setTimeout(() => toast.remove(), 300);
    }, 2800);
  }

  async function saveCurrentPost(overrides = {}) {
    const post = overrides.preExtracted || (await extractCurrentXhsPost());
    const allImages = post.images || [];
    const chosenImages = Array.isArray(overrides.selectedImages)
      ? overrides.selectedImages
      : Array.isArray(overrides.selectedIndices)
        ? allImages.filter((_, idx) => overrides.selectedIndices.includes(idx))
        : allImages;

    if (chosenImages.length === 0) {
      showToast('请至少保留 1 张要收藏的照片', true);
      return { ok: false, error: '未选择图片' };
    }

    const tags = overrides.tags
      ? overrides.tags
      : [...new Set([...(post.tags || []), ...(overrides.extraTags || [])])];

    const requestedMode = overrides.mode === 'single' ? 'single' : 'group';
    const mode =
      requestedMode === 'single' || chosenImages.length <= 1 ? 'single' : 'group';
    const payload = {
      mode,
      title: overrides.title || post.title || '小红书组图',
      description: post.description || '',
      author: post.author || '',
      sourceUrl: post.sourceUrl || location.href,
      sourceType: 'xiaohongshu',
      tags,
      referer: 'https://www.xiaohongshu.com/',
      images: chosenImages,
    };
    if (overrides.folderId !== undefined) {
      payload.folderId = overrides.folderId;
    }

    const res = await chrome.runtime.sendMessage({
      type: 'PICSTACK_INGEST',
      payload,
    });

    if (res?.ok) {
      showToast(
        mode === 'group'
          ? `已存为叠图组图「${(payload.title || '小红书').slice(0, 16)}」(${res.result.savedImageCount}P)`
          : res.result.savedImageCount > 1
            ? `已批量保存 ${res.result.savedImageCount} 张单图`
            : `已保存 1 张照片「${(payload.title || '小红书').slice(0, 16)}」`
      );
    } else {
      showToast(`保存失败：${res?.error || '请启动本地 PicStack 应用'}`, true);
    }
    return res;
  }

  let fabHost = null;
  let shadowRef = null;

  function isNoteVisible() {
    return Boolean(
      location.pathname.includes('/explore/') ||
        location.pathname.includes('/discovery/item/') ||
        document.querySelector('#noteContainer') ||
        document.querySelector('#detail-title')
    );
  }

  function renderSelectableThumbs(shadow) {
    const post = shadow.__currentPost;
    const selectedSet = shadow.__selectedIndices;
    const thumbsEl = shadow.getElementById('thumbs');
    const selCountEl = shadow.getElementById('selCount');
    const confirmBtn = shadow.getElementById('confirmBtn');
    const isConnected = shadow.__serverConnected;

    if (!post || !post.images) return;
    const total = post.images.length;
    const picked = selectedSet.size;
    const saveMode = shadow.__saveMode === 'single' ? 'single' : 'group';

    selCountEl.textContent = `已选 ${picked} / ${total} 张（点击照片可剔除）`;
    confirmBtn.disabled = !isConnected || picked === 0;
    if (isConnected) {
      confirmBtn.textContent =
        picked === 0
          ? '请至少选择 1 张照片'
          : picked === 1
            ? '保存所选 1 张照片'
            : saveMode === 'single'
              ? `批量存为 ${picked} 张单图`
              : `存为叠图组图 (${picked}P)`;
    }

    shadow.querySelectorAll('.mode-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mode === saveMode);
    });

    thumbsEl.innerHTML = '';
    post.images.forEach((img, idx) => {
      const checked = selectedSet.has(idx);
      const box = document.createElement('button');
      box.type = 'button';
      box.className = `thumb ${checked ? 'selected' : 'excluded'}`;
      box.title = checked ? `第 ${idx + 1} 张（点击取消收藏）` : `第 ${idx + 1} 张（已排除，点击恢复）`;
      box.innerHTML = `
        <img src="${img.url}" loading="lazy" />
        <span class="idx">${idx + 1}</span>
        <span class="chk">${checked ? '✓' : '✕'}</span>
      `;
      box.addEventListener('click', () => {
        if (selectedSet.has(idx)) selectedSet.delete(idx);
        else selectedSet.add(idx);
        renderSelectableThumbs(shadow);
      });
      thumbsEl.appendChild(box);
    });
  }

  async function openSavePopover() {
    if (!shadowRef) return;
    const pop = shadowRef.getElementById('popover');
    const titleInput = shadowRef.getElementById('titleInput');
    const folderSelect = shadowRef.getElementById('folderSelect');
    const tagsInput = shadowRef.getElementById('tagsInput');
    const metaHint = shadowRef.getElementById('metaHint');
    const confirmBtn = shadowRef.getElementById('confirmBtn');

    pop.style.display = 'block';
    metaHint.textContent = '正在解析笔记与同步 PicStack 文件夹...';
    confirmBtn.disabled = true;

    const [post, meta] = await Promise.all([
      extractCurrentXhsPost(),
      chrome.runtime.sendMessage({ type: 'PICSTACK_GET_META' }).catch(() => null),
    ]);

    if (!post.images || post.images.length === 0) {
      metaHint.textContent = '⚠️ 未检测到笔记图片，请先点开一篇图文笔记';
      shadowRef.getElementById('thumbs').innerHTML = '';
      shadowRef.getElementById('selCount').textContent = '';
      return;
    }

    shadowRef.__currentPost = post;
    shadowRef.__selectedIndices = new Set(post.images.map((_, i) => i));
    shadowRef.__serverConnected = Boolean(meta?.ok);
    shadowRef.__saveMode = meta?.config?.defaultSaveMode === 'single' ? 'single' : 'group';

    titleInput.value = post.title || '小红书组图';
    tagsInput.value = (post.tags || []).join(' ');
    metaHint.textContent = post.author
      ? `作者：${post.author} · 共 ${post.images.length} 张原图`
      : `共解析到 ${post.images.length} 张原图`;

    folderSelect.innerHTML = '<option value="">未分类</option>';
    if (meta?.ok) {
      const folders = meta.folders || [];
      folders.forEach((f) => {
        const opt = document.createElement('option');
        opt.value = f.id;
        opt.textContent =
          f.id === meta.activeFolderId
            ? `${f.displayLabel || f.name}（PicStack 当前打开）`
            : f.displayLabel || f.name;
        folderSelect.appendChild(opt);
      });
      const preferred =
        meta.activeFolderId ||
        meta.lastExtensionFolderId ||
        meta.config?.defaultFolderId ||
        folders.find((f) => f.id === 'fld_xhs' || f.name === '小红书收藏')?.id ||
        '';
      folderSelect.value = preferred;
    } else {
      metaHint.textContent = '⚠️ 未连接到 PicStack，请先打开电脑上的 PicStack App';
    }

    renderSelectableThumbs(shadowRef);
  }

  function ensureFab() {
    if (!isNoteVisible()) {
      if (fabHost) {
        fabHost.remove();
        fabHost = null;
        shadowRef = null;
      }
      return;
    }
    if (fabHost) return;

    fabHost = document.createElement('div');
    fabHost.id = 'picstack-xhs-fab-host';
    Object.assign(fabHost.style, {
      position: 'fixed',
      right: '24px',
      bottom: '24px',
      zIndex: '2147483646',
    });

    const shadow = fabHost.attachShadow({ mode: 'open' });
    shadowRef = shadow;
    shadow.innerHTML = `
      <style>
        * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif; }
        .wrap { position: relative; display: flex; flex-direction: column; align-items: flex-end; gap: 10px; }
        .popover {
          display: none;
          width: 360px;
          max-height: 82vh;
          overflow-y: auto;
          background: rgba(24, 26, 31, 0.98);
          border: 1px solid rgba(255,255,255,0.12);
          border-radius: 14px;
          padding: 13px;
          color: #ECEEF2;
          box-shadow: 0 22px 60px rgba(0,0,0,0.68);
          backdrop-filter: blur(18px);
        }
        .pop-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px; }
        .pop-title { font-size: 13px; font-weight: 600; }
        .close-x { background: transparent; border: none; color: #8E939F; cursor: pointer; font-size: 15px; padding: 2px 5px; }
        .close-x:hover { color: #fff; }
        .meta { font-size: 11px; color: #8E939F; margin-bottom: 8px; }
        .sel-bar {
          display: flex; align-items: center; justify-content: space-between;
          margin-bottom: 7px; gap: 6px;
        }
        .sel-count { font-size: 11px; color: #D4D7DF; }
        .sel-actions { display: flex; gap: 4px; }
        .link-btn {
          border: 1px solid rgba(255,255,255,0.1);
          background: rgba(255,255,255,0.06);
          color: #C9CDD6;
          border-radius: 5px;
          padding: 2px 7px;
          font-size: 10.5px;
          cursor: pointer;
        }
        .link-btn:hover { background: rgba(255,255,255,0.14); color: #fff; }
        .thumbs {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 6px;
          max-height: 210px;
          overflow-y: auto;
          margin-bottom: 10px;
          padding: 2px;
        }
        .thumb {
          position: relative;
          aspect-ratio: 3 / 4;
          border-radius: 6px;
          overflow: hidden;
          background: #141518;
          border: 2px solid transparent;
          padding: 0;
          cursor: pointer;
          transition: opacity 0.14s ease, border-color 0.14s ease, transform 0.12s ease;
        }
        .thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
        .thumb.selected {
          border-color: #0A84FF;
          opacity: 1;
        }
        .thumb.excluded {
          border-color: rgba(255,255,255,0.08);
          opacity: 0.34;
          filter: grayscale(0.75);
        }
        .thumb:hover { transform: scale(1.02); }
        .thumb .idx {
          position: absolute; left: 3px; bottom: 3px;
          font-size: 9.5px; font-weight: 600;
          background: rgba(0,0,0,0.72); color: #fff;
          padding: 1px 4px; border-radius: 3px;
        }
        .thumb .chk {
          position: absolute; right: 3px; top: 3px;
          width: 17px; height: 17px; border-radius: 999px;
          display: flex; align-items: center; justify-content: center;
          font-size: 10px; font-weight: 700; color: #fff;
          background: #0A84FF;
          box-shadow: 0 2px 6px rgba(0,0,0,0.45);
        }
        .thumb.excluded .chk {
          background: rgba(24,26,31,0.88);
          color: #9CA3AF;
          border: 1px solid rgba(255,255,255,0.22);
        }
        .field { margin-bottom: 8px; }
        .field label { display: block; font-size: 11px; color: #8E939F; margin-bottom: 4px; }
        .input, .select {
          width: 100%; height: 30px; border-radius: 7px; border: 1px solid rgba(255,255,255,0.1);
          background: #141518; color: #fff; padding: 0 9px; font-size: 12px; outline: none;
        }
        .input:focus, .select:focus { border-color: #0A84FF; }
        .folder-row { display: flex; gap: 6px; }
        .mini-btn {
          flex-shrink: 0; height: 30px; padding: 0 9px; border-radius: 7px;
          border: 1px solid rgba(255,255,255,0.1); background: rgba(255,255,255,0.07);
          color: #E5E7EB; font-size: 11.5px; cursor: pointer;
        }
        .mini-btn:hover { background: rgba(255,255,255,0.14); color: #fff; }
        .new-folder-row { display: none; gap: 6px; margin-top: 6px; }
        .mode-toggle {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 4px;
          padding: 3px;
          border-radius: 8px;
          background: #141518;
          border: 1px solid rgba(255,255,255,0.09);
        }
        .mode-btn {
          height: 26px;
          border: none;
          border-radius: 6px;
          background: transparent;
          color: #9CA3AF;
          font-size: 11.5px;
          font-weight: 500;
          cursor: pointer;
          transition: background 0.14s ease, color 0.14s ease;
        }
        .mode-btn:hover { color: #fff; }
        .mode-btn.active {
          background: rgba(255,255,255,0.14);
          color: #fff;
          font-weight: 600;
        }
        .confirm-btn {
          width: 100%; height: 34px; border: none; border-radius: 8px; margin-top: 4px;
          background: #0A84FF; color: #fff; font-size: 12.5px; font-weight: 600; cursor: pointer;
        }
        .confirm-btn:hover { background: #0071E3; }
        .confirm-btn:disabled { opacity: 0.45; cursor: not-allowed; }
        .fab {
          display: flex; align-items: center; gap: 7px; padding: 9px 15px; border-radius: 999px;
          border: 1px solid rgba(255,255,255,0.16); background: #1D1F25; color: #fff;
          font-size: 12.5px; font-weight: 600; cursor: pointer;
          box-shadow: 0 12px 32px rgba(0,0,0,0.48); transition: transform 0.15s ease, background 0.15s ease;
        }
        .fab:hover { transform: translateY(-1px); background: #0A84FF; }
        svg { width: 15px; height: 15px; flex-shrink: 0; }
      </style>

      <div class="wrap">
        <div class="popover" id="popover">
          <div class="pop-head">
            <span class="pop-title">收藏到 PicStack 叠图库</span>
            <button class="close-x" id="closePop">✕</button>
          </div>
          <div class="meta" id="metaHint">正在解析...</div>

          <div class="sel-bar">
            <span class="sel-count" id="selCount"></span>
            <div class="sel-actions">
              <button type="button" class="link-btn" id="selectAllBtn">全选</button>
              <button type="button" class="link-btn" id="invertSelBtn">反选</button>
            </div>
          </div>

          <div class="thumbs" id="thumbs"></div>

          <div class="field">
            <label>保存方式</label>
            <div class="mode-toggle">
              <button type="button" class="mode-btn active" data-mode="group">存为叠图组图</button>
              <button type="button" class="mode-btn" data-mode="single">批量存为单图</button>
            </div>
          </div>

          <div class="field">
            <label>保存到文件夹</label>
            <div class="folder-row">
              <select class="select" id="folderSelect"></select>
              <button type="button" class="mini-btn" id="toggleNewFolder">+ 新建</button>
            </div>
            <div class="new-folder-row" id="newFolderRow">
              <input class="input" id="newFolderInput" placeholder="输入新文件夹名称..." />
              <button type="button" class="mini-btn" id="createFolderBtn">确定</button>
            </div>
          </div>

          <div class="field">
            <label>组图标题</label>
            <input class="input" id="titleInput" placeholder="输入组图标题" />
          </div>

          <div class="field">
            <label>标签（空格或逗号分隔）</label>
            <input class="input" id="tagsInput" placeholder="如：胶片 街拍 构图" />
          </div>

          <button type="button" class="confirm-btn" id="confirmBtn">存为叠图组图</button>
        </div>

        <button class="fab" id="openBtn">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polygon points="12 2 2 7 12 12 22 7 12 2"></polygon>
            <polyline points="2 17 12 22 22 17"></polyline>
            <polyline points="2 12 12 17 22 12"></polyline>
          </svg>
          <span>叠图收藏组图</span>
        </button>
      </div>
    `;

    const openBtn = shadow.getElementById('openBtn');
    const closePop = shadow.getElementById('closePop');
    const pop = shadow.getElementById('popover');
    const folderSelect = shadow.getElementById('folderSelect');
    const toggleNewFolder = shadow.getElementById('toggleNewFolder');
    const newFolderRow = shadow.getElementById('newFolderRow');
    const newFolderInput = shadow.getElementById('newFolderInput');
    const createFolderBtn = shadow.getElementById('createFolderBtn');
    const selectAllBtn = shadow.getElementById('selectAllBtn');
    const invertSelBtn = shadow.getElementById('invertSelBtn');
    const confirmBtn = shadow.getElementById('confirmBtn');

    openBtn.addEventListener('click', () => {
      if (pop.style.display === 'block') {
        pop.style.display = 'none';
      } else {
        void openSavePopover();
      }
    });

    closePop.addEventListener('click', () => {
      pop.style.display = 'none';
    });

    selectAllBtn.addEventListener('click', () => {
      if (!shadow.__currentPost?.images) return;
      shadow.__selectedIndices = new Set(shadow.__currentPost.images.map((_, i) => i));
      renderSelectableThumbs(shadow);
    });

    shadow.querySelectorAll('.mode-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        shadow.__saveMode = btn.dataset.mode === 'single' ? 'single' : 'group';
        chrome.storage.sync.set({ defaultSaveMode: shadow.__saveMode });
        renderSelectableThumbs(shadow);
      });
    });

    invertSelBtn.addEventListener('click', () => {
      if (!shadow.__currentPost?.images) return;
      const next = new Set();
      shadow.__currentPost.images.forEach((_, i) => {
        if (!shadow.__selectedIndices.has(i)) next.add(i);
      });
      shadow.__selectedIndices = next;
      renderSelectableThumbs(shadow);
    });

    toggleNewFolder.addEventListener('click', () => {
      const showing = newFolderRow.style.display === 'flex';
      newFolderRow.style.display = showing ? 'none' : 'flex';
      if (!showing) newFolderInput.focus();
    });

    createFolderBtn.addEventListener('click', async () => {
      const name = newFolderInput.value.trim();
      if (!name) return;
      createFolderBtn.disabled = true;
      const res = await chrome.runtime.sendMessage({
        type: 'PICSTACK_CREATE_FOLDER',
        name,
      });
      createFolderBtn.disabled = false;
      if (res?.ok) {
        folderSelect.innerHTML = '<option value="">未分类</option>';
        (res.folders || []).forEach((f) => {
          const opt = document.createElement('option');
          opt.value = f.id;
          opt.textContent = f.displayLabel || f.name;
          folderSelect.appendChild(opt);
        });
        folderSelect.value = res.folder.id;
        newFolderInput.value = '';
        newFolderRow.style.display = 'none';
      }
    });

    confirmBtn.addEventListener('click', async () => {
      const post = shadow.__currentPost;
      const pickedIndices = [...(shadow.__selectedIndices || [])].sort((a, b) => a - b);
      if (!post || pickedIndices.length === 0) return;

      confirmBtn.disabled = true;
      confirmBtn.textContent = `正在保存所选 ${pickedIndices.length} 张...`;
      try {
        const tags = shadow
          .getElementById('tagsInput')
          .value.split(/[,，\s]+/)
          .map((s) => s.trim().replace(/^#+/, ''))
          .filter(Boolean);

        const selectedImages = pickedIndices.map((i) => post.images[i]).filter(Boolean);
        const res = await saveCurrentPost({
          preExtracted: post,
          selectedImages,
          mode: shadow.__saveMode === 'single' ? 'single' : 'group',
          title: shadow.getElementById('titleInput').value.trim(),
          folderId: folderSelect.value || null,
          tags,
        });
        if (res?.ok) {
          pop.style.display = 'none';
        }
      } finally {
        renderSelectableThumbs(shadow);
      }
    });

    document.body.appendChild(fabHost);
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg.type === 'PICSTACK_PREVIEW_XHS') {
      extractCurrentXhsPost().then((data) => sendResponse({ ok: true, data }));
      return true;
    }
    if (msg.type === 'PICSTACK_OPEN_XHS_DIALOG') {
      ensureFab();
      void openSavePopover();
      sendResponse({ ok: true });
      return true;
    }
    if (msg.type === 'PICSTACK_CAPTURE_XHS') {
      saveCurrentPost(msg.overrides || {}).then((res) => sendResponse(res));
      return true;
    }
  });

  ensureFab();
  const observer = new MutationObserver(() => ensureFab());
  observer.observe(document.documentElement, { childList: true, subtree: true });
})();
