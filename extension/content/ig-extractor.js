/**
 * PicStack Instagram Post & Carousel Extractor + Interactive Save Popover
 * Supports:
 * - Post pages (/p/<code/>, /<user>/p/<code/>, /reel/<code/>) & profile modal dialogs
 * - Home feed inline "叠图" quick button on every post
 * - Full-resolution carousel extraction via passive MAIN-world sniffer + DOM fallback
 * - Per-photo exclusion grid, stacked-group vs batch-single toggle, live PicStack folder picker
 */
(() => {
  if (window.__PICSTACK_IG_READY__) return;
  window.__PICSTACK_IG_READY__ = true;

  let reqSeq = 1;
  function querySniffer(shortcode) {
    return new Promise((resolve) => {
      const reqId = `ig_${Date.now()}_${reqSeq++}`;
      const timer = setTimeout(() => {
        window.removeEventListener('message', onMsg);
        resolve(null);
      }, 350);

      function onMsg(event) {
        if (
          event.source !== window ||
          !event.data ||
          event.data.source !== 'picstack-ig-res' ||
          event.data.reqId !== reqId
        ) {
          return;
        }
        clearTimeout(timer);
        window.removeEventListener('message', onMsg);
        resolve(event.data.data || null);
      }

      window.addEventListener('message', onMsg);
      window.postMessage({ source: 'picstack-ig-req', reqId, shortcode }, '*');
    });
  }

  function extractShortcodeFromUrl(urlStr) {
    if (!urlStr) return '';
    const m = String(urlStr).match(/\/(?:p|reel|tv)\/([A-Za-z0-9_-]+)/);
    return m ? m[1] : '';
  }

  function pickBestSrcFromImg(img) {
    if (!img) return '';
    const srcset = img.getAttribute('srcset') || img.srcset || '';
    if (srcset) {
      const parts = srcset
        .split(',')
        .map((p) => {
          const [url, desc] = p.trim().split(/\s+/);
          const w = desc && desc.endsWith('w') ? parseInt(desc, 10) || 0 : 0;
          return { url, w };
        })
        .filter((x) => x.url);
      parts.sort((a, b) => b.w - a.w);
      if (parts[0]?.url) return parts[0].url;
    }
    return img.currentSrc || img.src || '';
  }

  function isLikelyPostImage(img, rootEl) {
    if (!img) return false;
    const url = pickBestSrcFromImg(img);
    if (!url || url.startsWith('data:')) return false;
    // Skip profile avatars inside article header or tiny comment avatars
    if (img.closest('header')) return false;
    const alt = (img.alt || '').toLowerCase();
    if (alt.includes('profile picture') || alt.includes('的头像')) return false;

    const rect = img.getBoundingClientRect();
    const w = img.naturalWidth || rect.width || 0;
    const h = img.naturalHeight || rect.height || 0;
    if ((w > 0 && w < 180) || (h > 0 && h < 180)) return false;

    // Also skip related posts grid outside the target article/dialog
    if (rootEl && !rootEl.contains(img)) return false;
    return true;
  }

  function findActivePostRoot(explicitArticle = null) {
    if (explicitArticle) return explicitArticle;
    const dialog = document.querySelector('div[role="dialog"]');
    if (dialog) {
      return dialog.querySelector('article') || dialog;
    }
    if (extractShortcodeFromUrl(location.pathname)) {
      return document.querySelector('main article') || document.querySelector('article') || document.querySelector('main') || document;
    }
    // On home feed without explicit article, pick the article closest to viewport center
    const articles = [...document.querySelectorAll('article')];
    if (articles.length > 0) {
      const midY = window.innerHeight / 2;
      articles.sort((a, b) => {
        const ra = a.getBoundingClientRect();
        const rb = b.getBoundingClientRect();
        return Math.abs((ra.top + ra.bottom) / 2 - midY) - Math.abs((rb.top + rb.bottom) / 2 - midY);
      });
      return articles[0];
    }
    return document;
  }

  function findShortcodeForRoot(rootEl) {
    const fromLocation = extractShortcodeFromUrl(location.pathname);
    if (fromLocation && (!rootEl || rootEl === document || rootEl.closest('div[role="dialog"]') || !location.pathname.endsWith('/'))) {
      return fromLocation;
    }
    if (rootEl && rootEl.querySelectorAll) {
      const links = rootEl.querySelectorAll('a[href*="/p/"], a[href*="/reel/"]');
      for (const a of links) {
        const code = extractShortcodeFromUrl(a.getAttribute('href'));
        if (code) return code;
      }
    }
    return fromLocation;
  }

  function extractFromDom(rootEl, shortcode) {
    const seen = new Set();
    const images = [];

    const addUrl = (url, isVideoPoster = false) => {
      if (!url || url.startsWith('data:')) return;
      const key = url.split('?')[0];
      if (seen.has(key)) return;
      seen.add(key);
      images.push({
        url,
        isVideoPoster,
        originalName: `ig-${shortcode || 'post'}-${images.length + 1}.jpg`,
      });
    };

    rootEl.querySelectorAll('img').forEach((img) => {
      if (isLikelyPostImage(img, rootEl)) {
        addUrl(pickBestSrcFromImg(img), false);
      }
    });

    rootEl.querySelectorAll('video').forEach((v) => {
      const poster = v.getAttribute('poster');
      if (poster) addUrl(poster, true);
    });

    // Extract author handle from header link
    let author = '';
    const headerLinks = rootEl.querySelectorAll('header a[href^="/"]');
    for (const a of headerLinks) {
      const txt = (a.textContent || '').trim();
      if (txt && !txt.includes(' ') && txt.length <= 40) {
        author = `@${txt.replace(/^@/, '')}`;
        break;
      }
    }

    // Extract caption & #hashtags
    let description = '';
    const captionNode =
      rootEl.querySelector('h1') ||
      rootEl.querySelector('ul li h1') ||
      rootEl.querySelector('span[dir="auto"]');
    if (captionNode) {
      description = (captionNode.innerText || captionNode.textContent || '').trim();
    }

    const tagSet = new Set();
    rootEl.querySelectorAll('a[href*="/explore/tags/"]').forEach((a) => {
      const txt = (a.textContent || '').trim().replace(/^#/, '');
      if (txt && txt.length <= 30) tagSet.add(txt);
    });
    const hashMatches = description.match(/#([\p{L}\p{N}_]{1,30})/gu) || [];
    hashMatches.forEach((m) => tagSet.add(m.slice(1)));

    const firstLine = description
      .split('\n')
      .map((s) => s.trim())
      .find(Boolean);
    const title = firstLine
      ? firstLine.slice(0, 48)
      : author
        ? `${author} 的 Instagram`
        : document.title.replace(/\s*[•|·-]\s*Instagram.*$/i, '').trim() || 'Instagram 组图';

    const hasNextArrow = Boolean(
      rootEl.querySelector(
        'button[aria-label="Next"], button[aria-label="下一页"], button[aria-label="下一张"], button[aria-label="下一項"]'
      )
    );

    return {
      shortcode,
      title,
      description,
      author,
      tags: [...tagSet],
      images,
      hasNextArrow,
      sourceUrl: shortcode ? `https://www.instagram.com/p/${shortcode}/` : location.href,
    };
  }

  async function extractCurrentIgPost(explicitArticle = null) {
    const rootEl = findActivePostRoot(explicitArticle);
    const shortcode = findShortcodeForRoot(rootEl);
    const domData = extractFromDom(rootEl, shortcode);
    const sniffed = shortcode ? await querySniffer(shortcode) : null;

    if (sniffed && sniffed.images && sniffed.images.length > 0) {
      const mergedTags = [...new Set([...(sniffed.tags || []), ...(domData.tags || [])])];
      return {
        shortcode,
        title: sniffed.title || domData.title,
        description: sniffed.description || domData.description,
        author: sniffed.author || domData.author,
        tags: mergedTags,
        images: sniffed.images,
        fromSniffer: true,
        hasNextArrow: false,
        rootEl,
        sourceUrl: sniffed.sourceUrl || domData.sourceUrl,
      };
    }

    return {
      ...domData,
      fromSniffer: false,
      rootEl,
    };
  }

  // Fallback helper: step through visible carousel Next arrows if sniffer had no cached JSON
  async function stepCollectDomCarousel(rootEl, shortcode) {
    const collected = new Map();
    const harvest = () => {
      const dom = extractFromDom(rootEl, shortcode);
      for (const img of dom.images) {
        const key = img.url.split('?')[0];
        if (!collected.has(key)) collected.set(key, img);
      }
      return dom;
    };

    harvest();
    for (let step = 0; step < 19; step++) {
      const nextBtn = rootEl.querySelector(
        'button[aria-label="Next"], button[aria-label="下一页"], button[aria-label="下一张"], button[aria-label="下一項"]'
      );
      if (!nextBtn) break;
      nextBtn.click();
      await new Promise((r) => setTimeout(r, 340));
      harvest();
    }
    return [...collected.values()].map((img, i) => ({
      ...img,
      originalName: `ig-${shortcode || 'post'}-${i + 1}.jpg`,
    }));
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
    const post = overrides.preExtracted || (await extractCurrentIgPost(overrides.articleEl || null));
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
      title: overrides.title || post.title || 'Instagram 组图',
      description: post.description || '',
      author: post.author || '',
      sourceUrl: post.sourceUrl || location.href,
      sourceType: 'instagram',
      tags,
      referer: 'https://www.instagram.com/',
      preferBrowserFetch: true, // Always leverage Chrome's active proxy/cookies for Instagram CDN!
      images: chosenImages.map(({ url, originalName }) => ({ url, originalName })),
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
          ? `已存为叠图组图「${(payload.title || 'Instagram').slice(0, 16)}」(${res.result.savedImageCount}P)`
          : res.result.savedImageCount > 1
            ? `已批量保存 ${res.result.savedImageCount} 张单图`
            : `已保存 1 张照片「${(payload.title || 'Instagram').slice(0, 16)}」`
      );
    } else {
      showToast(`保存失败：${res?.error || '请启动本地 PicStack 应用'}`, true);
    }
    return res;
  }

  let fabHost = null;
  let shadowRef = null;

  function renderSelectableThumbs(shadow) {
    const post = shadow.__currentPost;
    const selectedSet = shadow.__selectedIndices;
    const thumbsEl = shadow.getElementById('thumbs');
    const selCountEl = shadow.getElementById('selCount');
    const confirmBtn = shadow.getElementById('confirmBtn');
    const stepBtn = shadow.getElementById('stepCarouselBtn');
    const isConnected = shadow.__serverConnected;

    if (!post || !post.images) return;
    const total = post.images.length;
    const picked = selectedSet.size;
    const saveMode = shadow.__saveMode === 'single' ? 'single' : 'group';

    selCountEl.textContent = `已选 ${picked} / ${total} 张（点击照片可剔除）`;
    stepBtn.style.display = !post.fromSniffer && post.hasNextArrow ? 'inline-block' : 'none';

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

  async function openSavePopover(explicitArticle = null) {
    ensureFab();
    if (!shadowRef) return;
    const pop = shadowRef.getElementById('popover');
    const titleInput = shadowRef.getElementById('titleInput');
    const folderSelect = shadowRef.getElementById('folderSelect');
    const tagsInput = shadowRef.getElementById('tagsInput');
    const metaHint = shadowRef.getElementById('metaHint');
    const confirmBtn = shadowRef.getElementById('confirmBtn');

    pop.style.display = 'block';
    metaHint.textContent = '正在解析 Instagram 帖子与同步 PicStack 文件夹...';
    confirmBtn.disabled = true;

    const [post, meta] = await Promise.all([
      extractCurrentIgPost(explicitArticle),
      chrome.runtime.sendMessage({ type: 'PICSTACK_GET_META' }).catch(() => null),
    ]);

    if (!post.images || post.images.length === 0) {
      metaHint.textContent = '⚠️ 未检测到帖子图片，请先打开一篇 Instagram 帖子';
      shadowRef.getElementById('thumbs').innerHTML = '';
      shadowRef.getElementById('selCount').textContent = '';
      return;
    }

    shadowRef.__currentPost = post;
    shadowRef.__selectedIndices = new Set(post.images.map((_, i) => i));
    shadowRef.__serverConnected = Boolean(meta?.ok);
    shadowRef.__saveMode = meta?.config?.defaultSaveMode === 'single' ? 'single' : 'group';

    titleInput.value = post.title || 'Instagram 组图';
    tagsInput.value = (post.tags || []).join(' ');
    metaHint.textContent = `${post.author ? `${post.author} · ` : ''}共 ${post.images.length} 张高清图${
      post.fromSniffer ? '' : '（DOM 抓取）'
    }`;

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
        folders.find((f) => f.name.toLowerCase().includes('instagram') || f.name.toLowerCase().includes('ins'))?.id ||
        '';
      folderSelect.value = preferred;
    } else {
      metaHint.textContent = '⚠️ 未连接到 PicStack，请先打开电脑上的 PicStack App';
    }

    renderSelectableThumbs(shadowRef);
  }

  function isPostOrFeedVisible() {
    return Boolean(
      extractShortcodeFromUrl(location.pathname) ||
        document.querySelector('div[role="dialog"] article') ||
        document.querySelector('article')
    );
  }

  function ensureFab() {
    if (!isPostOrFeedVisible()) {
      if (fabHost) {
        fabHost.remove();
        fabHost = null;
        shadowRef = null;
      }
      return;
    }
    if (fabHost) return;

    fabHost = document.createElement('div');
    fabHost.id = 'picstack-ig-fab-host';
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
        .pop-title { display: flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 600; }
        .ig-pill {
          background: linear-gradient(135deg, #f58529, #dd2a7b 55%, #8134af);
          color: #fff; font-size: 10px; font-weight: 700; padding: 1px 6px; border-radius: 4px;
        }
        .close-x { background: transparent; border: none; color: #8E939F; cursor: pointer; font-size: 15px; padding: 2px 5px; }
        .close-x:hover { color: #fff; }
        .meta { font-size: 11px; color: #8E939F; margin-bottom: 8px; }
        .sel-bar { display: flex; align-items: center; justify-content: space-between; margin-bottom: 7px; gap: 6px; }
        .sel-count { font-size: 11px; color: #D4D7DF; }
        .sel-actions { display: flex; gap: 4px; }
        .link-btn {
          border: 1px solid rgba(255,255,255,0.1);
          background: rgba(255,255,255,0.06);
          color: #C9CDD6; border-radius: 5px; padding: 2px 7px; font-size: 10.5px; cursor: pointer;
        }
        .link-btn:hover { background: rgba(255,255,255,0.14); color: #fff; }
        .step-btn {
          display: none; width: 100%; margin-bottom: 8px; padding: 6px 10px;
          border-radius: 7px; border: 1px dashed rgba(10,132,255,0.5);
          background: rgba(10,132,255,0.12); color: #7CC4FF; font-size: 11.5px; cursor: pointer;
        }
        .step-btn:hover { background: rgba(10,132,255,0.22); }
        .thumbs {
          display: grid; grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 6px; max-height: 210px; overflow-y: auto; margin-bottom: 10px; padding: 2px;
        }
        .thumb {
          position: relative; aspect-ratio: 3 / 4; border-radius: 6px; overflow: hidden;
          background: #141518; border: 2px solid transparent; padding: 0; cursor: pointer;
          transition: opacity 0.14s ease, border-color 0.14s ease, transform 0.12s ease;
        }
        .thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
        .thumb.selected { border-color: #0A84FF; opacity: 1; }
        .thumb.excluded { border-color: rgba(255,255,255,0.08); opacity: 0.34; filter: grayscale(0.75); }
        .thumb:hover { transform: scale(1.02); }
        .thumb .idx {
          position: absolute; left: 3px; bottom: 3px; font-size: 9.5px; font-weight: 600;
          background: rgba(0,0,0,0.72); color: #fff; padding: 1px 4px; border-radius: 3px;
        }
        .thumb .chk {
          position: absolute; right: 3px; top: 3px; width: 17px; height: 17px; border-radius: 999px;
          display: flex; align-items: center; justify-content: center;
          font-size: 10px; font-weight: 700; color: #fff; background: #0A84FF;
        }
        .thumb.excluded .chk {
          background: rgba(24,26,31,0.88); color: #9CA3AF; border: 1px solid rgba(255,255,255,0.22);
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
          display: grid; grid-template-columns: 1fr 1fr; gap: 4px; padding: 3px;
          border-radius: 8px; background: #141518; border: 1px solid rgba(255,255,255,0.09);
        }
        .mode-btn {
          height: 26px; border: none; border-radius: 6px; background: transparent;
          color: #9CA3AF; font-size: 11.5px; font-weight: 500; cursor: pointer;
        }
        .mode-btn:hover { color: #fff; }
        .mode-btn.active { background: rgba(255,255,255,0.14); color: #fff; font-weight: 600; }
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
            <span class="pop-title"><span class="ig-pill">IG</span> 收藏到 PicStack</span>
            <button class="close-x" id="closePop">✕</button>
          </div>
          <div class="meta" id="metaHint">正在解析...</div>

          <button type="button" class="step-btn" id="stepCarouselBtn">
            检测到多图轮播，点击自动翻页补全全部高清图
          </button>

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
            <label>标题</label>
            <input class="input" id="titleInput" placeholder="输入标题" />
          </div>

          <div class="field">
            <label>标签（空格或逗号分隔）</label>
            <input class="input" id="tagsInput" placeholder="如：摄影 配色 人像" />
          </div>

          <button type="button" class="confirm-btn" id="confirmBtn">存为叠图组图</button>
        </div>

        <button class="fab" id="openBtn">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polygon points="12 2 2 7 12 12 22 7 12 2"></polygon>
            <polyline points="2 17 12 22 22 17"></polyline>
            <polyline points="2 12 12 17 22 12"></polyline>
          </svg>
          <span>叠图收藏</span>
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
    const stepCarouselBtn = shadow.getElementById('stepCarouselBtn');
    const confirmBtn = shadow.getElementById('confirmBtn');

    openBtn.addEventListener('click', () => {
      if (pop.style.display === 'block') pop.style.display = 'none';
      else void openSavePopover();
    });

    closePop.addEventListener('click', () => {
      pop.style.display = 'none';
    });

    selectAllBtn.addEventListener('click', () => {
      if (!shadow.__currentPost?.images) return;
      shadow.__selectedIndices = new Set(shadow.__currentPost.images.map((_, i) => i));
      renderSelectableThumbs(shadow);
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

    stepCarouselBtn.addEventListener('click', async () => {
      const post = shadow.__currentPost;
      if (!post?.rootEl) return;
      stepCarouselBtn.disabled = true;
      stepCarouselBtn.textContent = '正在翻页采集全部图片...';
      try {
        const imgs = await stepCollectDomCarousel(post.rootEl, post.shortcode);
        if (imgs.length > 0) {
          post.images = imgs;
          post.hasNextArrow = false;
          shadow.__selectedIndices = new Set(imgs.map((_, i) => i));
          shadow.getElementById('metaHint').textContent = `${
            post.author ? `${post.author} · ` : ''
          }已补全共 ${imgs.length} 张高清图`;
        }
      } finally {
        stepCarouselBtn.disabled = false;
        stepCarouselBtn.textContent = '检测到多图轮播，点击自动翻页补全全部高清图';
        renderSelectableThumbs(shadow);
      }
    });

    shadow.querySelectorAll('.mode-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        shadow.__saveMode = btn.dataset.mode === 'single' ? 'single' : 'group';
        chrome.storage.sync.set({ defaultSaveMode: shadow.__saveMode });
        renderSelectableThumbs(shadow);
      });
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
      confirmBtn.textContent = `正在下载并保存 ${pickedIndices.length} 张...`;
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

  // Also inject a crisp subtle inline "叠图" quick button into each Instagram feed article header!
  function injectInlineArticleButtons() {
    document.querySelectorAll('article').forEach((article) => {
      if (article.dataset.picstackWired === '1') return;
      const header = article.querySelector('header');
      if (!header) return;
      article.dataset.picstackWired = '1';

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = '叠图';
      btn.title = '使用 PicStack 收藏此帖子的全部图片';
      Object.assign(btn.style, {
        marginLeft: '8px',
        padding: '3px 9px',
        borderRadius: '999px',
        border: '1px solid rgba(128,128,128,0.35)',
        background: 'rgba(24,26,31,0.82)',
        color: '#ECEEF2',
        fontSize: '11px',
        fontWeight: '600',
        cursor: 'pointer',
        lineHeight: '1.4',
        flexShrink: '0',
      });
      btn.addEventListener('mouseenter', () => {
        btn.style.background = '#0A84FF';
        btn.style.borderColor = '#0A84FF';
      });
      btn.addEventListener('mouseleave', () => {
        btn.style.background = 'rgba(24,26,31,0.82)';
        btn.style.borderColor = 'rgba(128,128,128,0.35)';
      });
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        void openSavePopover(article);
      });

      header.appendChild(btn);
    });
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg.type === 'PICSTACK_PREVIEW_POST' || msg.type === 'PICSTACK_PREVIEW_IG') {
      extractCurrentIgPost().then((data) => {
        const { rootEl, ...serializable } = data;
        sendResponse({ ok: true, platform: 'instagram', data: serializable });
      });
      return true;
    }
    if (msg.type === 'PICSTACK_OPEN_IG_DIALOG') {
      void openSavePopover();
      sendResponse({ ok: true });
      return true;
    }
    if (msg.type === 'PICSTACK_CAPTURE_POST' || msg.type === 'PICSTACK_CAPTURE_IG') {
      saveCurrentPost(msg.overrides || {}).then((res) => sendResponse(res));
      return true;
    }
  });

  ensureFab();
  injectInlineArticleButtons();
  const observer = new MutationObserver(() => {
    ensureFab();
    injectInlineArticleButtons();
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
})();
