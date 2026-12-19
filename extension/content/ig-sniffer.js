/**
 * PicStack Instagram MAIN-World Passive Data Sniffer
 * Passively caches full-resolution carousel_media / edge_sidecar_to_children payloads
 * that Instagram's web app ALREADY fetches via GraphQL/REST or embeds in SSR hydration JSON.
 * Zero extra API calls, zero rate-limit risk.
 */
(() => {
  if (window.__PICSTACK_IG_SNIFFER__) return;
  window.__PICSTACK_IG_SNIFFER__ = true;

  const MAX_CACHE = 260;
  const postCache = new Map(); // shortcode -> normalized post object

  function pickBestImageUrl(media) {
    if (!media || typeof media !== 'object') return '';
    // REST API v1 format: image_versions2.candidates
    const candidates = media.image_versions2?.candidates;
    if (Array.isArray(candidates) && candidates.length > 0) {
      const sorted = [...candidates]
        .filter((c) => c && c.url)
        .sort((a, b) => (b.width || 0) * (b.height || 0) - (a.width || 0) * (a.height || 0));
      if (sorted[0]?.url) return sorted[0].url;
    }
    // GraphQL format: display_resources / display_url
    const resources = media.display_resources;
    if (Array.isArray(resources) && resources.length > 0) {
      const sorted = [...resources]
        .filter((r) => r && r.src)
        .sort((a, b) => (b.config_width || 0) - (a.config_width || 0));
      if (sorted[0]?.src) return sorted[0].src;
    }
    if (typeof media.display_url === 'string' && media.display_url) {
      return media.display_url;
    }
    if (typeof media.thumbnail_src === 'string' && media.thumbnail_src) {
      return media.thumbnail_src;
    }
    return '';
  }

  function extractHashtags(text) {
    if (!text) return [];
    const matches = String(text).match(/#([\p{L}\p{N}_]{1,30})/gu) || [];
    return [...new Set(matches.map((m) => m.slice(1)))];
  }

  function normalizeMediaNode(node) {
    if (!node || typeof node !== 'object') return null;
    const shortcode = node.code || node.shortcode;
    if (!shortcode || typeof shortcode !== 'string' || shortcode.length < 5) return null;

    const images = [];
    const seen = new Set();
    const pushImg = (url, isVideoPoster = false) => {
      if (!url || typeof url !== 'string') return;
      const clean = url.replace(/\\u0026/g, '&');
      const key = clean.split('?')[0];
      if (seen.has(key)) return;
      seen.add(key);
      images.push({
        url: clean,
        isVideoPoster,
        originalName: `ig-${shortcode}-${images.length + 1}.jpg`,
      });
    };

    // Case 1: REST API carousel_media
    if (Array.isArray(node.carousel_media) && node.carousel_media.length > 0) {
      for (const slide of node.carousel_media) {
        const u = pickBestImageUrl(slide);
        if (u) pushImg(u, Boolean(slide.video_versions?.length || slide.media_type === 2));
      }
    }
    // Case 2: GraphQL edge_sidecar_to_children
    else if (Array.isArray(node.edge_sidecar_to_children?.edges) && node.edge_sidecar_to_children.edges.length > 0) {
      for (const edge of node.edge_sidecar_to_children.edges) {
        const child = edge?.node;
        const u = pickBestImageUrl(child);
        if (u) pushImg(u, Boolean(child?.is_video));
      }
    }
    // Case 3: Single photo or video/reel poster
    else {
      const u = pickBestImageUrl(node);
      if (u) pushImg(u, Boolean(node.is_video || node.media_type === 2 || node.video_versions?.length));
    }

    if (images.length === 0) return null;

    const caption =
      node.caption?.text ||
      node.edge_media_to_caption?.edges?.[0]?.node?.text ||
      '';
    const author =
      node.user?.username ||
      node.owner?.username ||
      '';
    const firstLine = String(caption)
      .split('\n')
      .map((s) => s.trim())
      .find(Boolean);
    const title = firstLine
      ? firstLine.slice(0, 48)
      : author
        ? `@${author} 的 Instagram`
        : `Instagram ${shortcode}`;

    return {
      shortcode,
      title,
      description: String(caption || '').trim(),
      author: author ? `@${author.replace(/^@/, '')}` : '',
      tags: extractHashtags(caption),
      images,
      sourceUrl: `https://www.instagram.com/p/${shortcode}/`,
      updatedAt: Date.now(),
    };
  }

  function savePost(post) {
    if (!post || !post.shortcode || !post.images?.length) return;
    const prev = postCache.get(post.shortcode);
    // Keep whichever version has more slides or richer caption
    if (
      !prev ||
      post.images.length > prev.images.length ||
      (post.images.length === prev.images.length &&
        (post.description.length >= prev.description.length))
    ) {
      postCache.set(post.shortcode, post);
      if (postCache.size > MAX_CACHE) {
        const firstKey = postCache.keys().next().value;
        if (firstKey) postCache.delete(firstKey);
      }
    }
  }

  function walkJsonForPosts(obj, depth = 0) {
    if (!obj || typeof obj !== 'object' || depth > 14) return;
    if (Array.isArray(obj)) {
      for (let i = 0; i < obj.length; i++) {
        walkJsonForPosts(obj[i], depth + 1);
      }
      return;
    }

    if (
      (obj.code || obj.shortcode) &&
      (obj.carousel_media ||
        obj.edge_sidecar_to_children ||
        obj.image_versions2 ||
        obj.display_url ||
        obj.display_resources)
    ) {
      const parsed = normalizeMediaNode(obj);
      if (parsed) savePost(parsed);
    }

    const keys = Object.keys(obj);
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const val = obj[k];
      if (val && typeof val === 'object') {
        walkJsonForPosts(val, depth + 1);
      }
    }
  }

  function ingestTextPayload(text) {
    if (!text || typeof text !== 'string') return;
    if (
      !text.includes('carousel_media') &&
      !text.includes('image_versions2') &&
      !text.includes('edge_sidecar_to_children') &&
      !text.includes('display_url')
    ) {
      return;
    }
    try {
      const trimmed = text.trim().replace(/^for\s*\(\s*;\s*;\s*\)\s*;\s*/, '');
      const json = JSON.parse(trimmed);
      walkJsonForPosts(json, 0);
    } catch {
      // Some Instagram graphql endpoints return newline-delimited JSON chunks
      const lines = text.split('\n');
      if (lines.length > 1) {
        for (const line of lines) {
          const t = line.trim();
          if (t.startsWith('{')) {
            try {
              walkJsonForPosts(JSON.parse(t), 0);
            } catch {
              // ignore chunk
            }
          }
        }
      }
    }
  }

  function scanHydrationScripts() {
    try {
      document.querySelectorAll('script[type="application/json"]').forEach((s) => {
        if (s.textContent && s.textContent.length > 200) {
          ingestTextPayload(s.textContent);
        }
      });
    } catch {
      // ignore
    }
  }

  // Hook window.fetch passively
  const origFetch = window.fetch;
  if (typeof origFetch === 'function') {
    window.fetch = function (...args) {
      const promise = origFetch.apply(this, args);
      try {
        const reqUrl = typeof args[0] === 'string' ? args[0] : args[0]?.url || '';
        if (
          reqUrl.includes('/graphql') ||
          reqUrl.includes('/api/v1/') ||
          reqUrl.includes('__a=1')
        ) {
          promise
            .then((res) => {
              if (!res || !res.ok) return;
              const clone = res.clone();
              clone.text().then(ingestTextPayload).catch(() => {});
            })
            .catch(() => {});
        }
      } catch {
        // never interfere with page fetch
      }
      return promise;
    };
  }

  // Hook XMLHttpRequest passively
  const origOpen = XMLHttpRequest.prototype.open;
  const origSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    this.__picstackUrl = typeof url === 'string' ? url : '';
    return origOpen.call(this, method, url, ...rest);
  };
  XMLHttpRequest.prototype.send = function (...args) {
    try {
      const url = this.__picstackUrl || '';
      if (url.includes('/graphql') || url.includes('/api/v1/')) {
        this.addEventListener('load', () => {
          try {
            if (typeof this.responseText === 'string') {
              ingestTextPayload(this.responseText);
            }
          } catch {
            // ignore
          }
        });
      }
    } catch {
      // ignore
    }
    return origSend.apply(this, args);
  };

  // Expose bridge for isolated content script (ig-extractor.js)
  window.addEventListener('message', (event) => {
    if (event.source !== window || !event.data || event.data.source !== 'picstack-ig-req') {
      return;
    }
    const { reqId, shortcode } = event.data;
    if (!shortcode || !postCache.has(shortcode)) {
      scanHydrationScripts();
    }
    const found = shortcode ? postCache.get(shortcode) || null : null;
    window.postMessage(
      {
        source: 'picstack-ig-res',
        reqId,
        data: found,
      },
      '*'
    );
  });
})();
