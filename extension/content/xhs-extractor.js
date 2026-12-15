/**
 * PicStack Xiaohongshu (小红书) Specialized Post Group Extractor
 * Extracts all high-resolution images of a Xiaohongshu post (via MAIN-world __INITIAL_STATE__
 * + resilient DOM swiper fallback), title, full post text, author, and #hashtags,
 * and injects a sleek floating "叠图收藏组图" action button on post pages & modals.
 */
(() => {
  if (window.__PICSTACK_XHS_READY__) return;
  window.__PICSTACK_XHS_READY__ = true;

  function normalizeXhsUrl(raw) {
    if (!raw || typeof raw !== 'string') return '';
    let url = raw.trim();
    if (url.startsWith('//')) url = 'https:' + url;
    if (url.startsWith('http://')) url = url.replace('http://', 'https://');
    // Skip avatars, icons, emojis, video poster tiny thumbs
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
    // Xiaohongshu image keys look like /1040g00830...!<suffix>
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

    // Prioritize swiper slides (excluding cloned loop slides!)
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

    // Also check background-image style inside swiper slides (XHS sometimes renders divs!)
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

    // Also parse #hashtags from description text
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
    // Prefer MAIN world __INITIAL_STATE__ (captures ALL slides even before swiping!)
    const stateRes = await chrome.runtime
      .sendMessage({ type: 'PICSTACK_READ_XHS_STATE' })
      .catch(() => null);
    const domData = extractFromDom();

    const stateData = stateRes?.data;
    if (stateData && stateData.images && stateData.images.length > 0) {
      // Merge tags from both sources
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
      fontSize: '13px',
      fontWeight: '600',
      color: '#fff',
      background: isError ? 'rgba(225,29,72,0.95)' : 'rgba(24,28,38,0.95)',
      border: isError
        ? '1px solid rgba(251,113,133,0.45)'
        : '1px solid rgba(59,130,246,0.55)',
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
    const post = await extractCurrentXhsPost();
    if (!post.images || post.images.length === 0) {
      showToast('未检测到小红书帖子图片，请先点开一篇图文笔记', true);
      return { ok: false, error: '未检测到图片' };
    }

    const res = await chrome.runtime.sendMessage({
      type: 'PICSTACK_INGEST',
      payload: {
        mode: 'group',
        title: overrides.title || post.title || '小红书组图',
        description: post.description || '',
        author: post.author || '',
        sourceUrl: post.sourceUrl || location.href,
        sourceType: 'xiaohongshu',
        folderId: overrides.folderId || null,
        tags: [...new Set([...(post.tags || []), ...(overrides.extraTags || [])])],
        referer: 'https://www.xiaohongshu.com/',
        images: post.images,
      },
    });

    if (res?.ok) {
      showToast(`已存为叠图组图「${(post.title || '小红书').slice(0, 16)}」(${res.result.savedImageCount}P)`);
    } else {
      showToast(`保存失败：${res?.error || '请启动本地 PicStack 服务'}`, true);
    }
    return res;
  }

  // Inject floating action pill whenever a Xiaohongshu note page or modal is visible
  let fabHost = null;
  function isNoteVisible() {
    return Boolean(
      location.pathname.includes('/explore/') ||
        location.pathname.includes('/discovery/item/') ||
        document.querySelector('#noteContainer') ||
        document.querySelector('#detail-title')
    );
  }

  function ensureFab() {
    if (!isNoteVisible()) {
      if (fabHost) {
        fabHost.remove();
        fabHost = null;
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
    shadow.innerHTML = `
      <style>
        .fab {
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 10px 16px;
          border-radius: 999px;
          border: 1px solid rgba(255,255,255,0.16);
          background: linear-gradient(135deg, #2563EB 0%, #4F46E5 100%);
          color: #fff;
          font-size: 13px;
          font-weight: 600;
          font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif;
          cursor: pointer;
          box-shadow: 0 12px 32px rgba(37, 99, 235, 0.45);
          transition: transform 0.16s ease, box-shadow 0.16s ease;
        }
        .fab:hover {
          transform: translateY(-2px) scale(1.02);
          box-shadow: 0 16px 40px rgba(37, 99, 235, 0.6);
        }
        .fab:disabled {
          opacity: 0.7;
          cursor: wait;
        }
        svg { width: 16px; height: 16px; flex-shrink: 0; }
      </style>
      <button class="fab" id="saveBtn">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <polygon points="12 2 2 7 12 12 22 7 12 2"></polygon>
          <polyline points="2 17 12 22 22 17"></polyline>
          <polyline points="2 12 12 17 22 12"></polyline>
        </svg>
        <span id="label">叠图收藏组图</span>
      </button>
    `;

    const btn = shadow.getElementById('saveBtn');
    const label = shadow.getElementById('label');
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      label.textContent = '正在采集组图...';
      try {
        await saveCurrentPost();
      } finally {
        btn.disabled = false;
        label.textContent = '叠图收藏组图';
      }
    });

    document.body.appendChild(fabHost);
  }

  // Listen for Popup / Context Menu commands
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg.type === 'PICSTACK_PREVIEW_XHS') {
      extractCurrentXhsPost().then((data) => sendResponse({ ok: true, data }));
      return true;
    }
    if (msg.type === 'PICSTACK_CAPTURE_XHS') {
      saveCurrentPost(msg.overrides || {}).then((res) => sendResponse(res));
      return true;
    }
  });

  // Watch SPA route changes & modal opens on Xiaohongshu
  ensureFab();
  const observer = new MutationObserver(() => ensureFab());
  observer.observe(document.documentElement, { childList: true, subtree: true });
})();
