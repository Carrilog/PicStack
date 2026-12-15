/**
 * PicStack Eagle-Style Drag-to-Collect & Stack Basket
 * Drag any image on any webpage -> floating dock slides up at bottom of screen:
 *   1) Drop on Left Zone: Save immediately as single image
 *   2) Drop on Right Zone: Add to temporary Stack Basket, then save all collected images as ONE stacked group!
 */
(() => {
  if (window.__PICSTACK_DRAG_READY__) return;
  window.__PICSTACK_DRAG_READY__ = true;

  let draggedUrl = '';
  let dockHost = null;
  let basket = [];

  function ensureDock() {
    if (dockHost) return dockHost;
    dockHost = document.createElement('div');
    dockHost.id = 'picstack-drag-dock-host';
    Object.assign(dockHost.style, {
      position: 'fixed',
      left: '50%',
      bottom: '18px',
      transform: 'translateX(-50%)',
      zIndex: '2147483645',
      display: 'none',
    });

    const shadow = dockHost.attachShadow({ mode: 'open' });
    shadow.innerHTML = `
      <style>
        .dock {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 10px 14px;
          border-radius: 16px;
          background: rgba(24, 26, 32, 0.94);
          border: 1px solid rgba(255,255,255,0.14);
          box-shadow: 0 18px 50px rgba(0,0,0,0.6);
          backdrop-filter: blur(14px);
          font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif;
          color: #fff;
        }
        .zone {
          padding: 12px 18px;
          border-radius: 11px;
          border: 1.5px dashed rgba(255,255,255,0.22);
          font-size: 12px;
          font-weight: 600;
          transition: all 0.15s ease;
          white-space: nowrap;
        }
        .zone.over {
          border-color: #60A5FA;
          background: rgba(59,130,246,0.25);
          transform: scale(1.03);
        }
        .btn {
          border: none;
          background: #3B82F6;
          color: #fff;
          padding: 8px 12px;
          border-radius: 9px;
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
        }
        .btn.ghost {
          background: rgba(255,255,255,0.1);
          color: #D1D5DB;
        }
      </style>
      <div class="dock">
        <div class="zone" id="singleZone">拖放至此 · 存为单图</div>
        <div class="zone" id="basketZone">拖放加入 · 组图篮 (<span id="basketCount">0</span>)</div>
        <button class="btn" id="saveBasketBtn" style="display:none">存为叠图组图</button>
        <button class="btn ghost" id="clearBasketBtn" style="display:none">清空</button>
      </div>
    `;

    const singleZone = shadow.getElementById('singleZone');
    const basketZone = shadow.getElementById('basketZone');
    const basketCount = shadow.getElementById('basketCount');
    const saveBasketBtn = shadow.getElementById('saveBasketBtn');
    const clearBasketBtn = shadow.getElementById('clearBasketBtn');

    function syncBasketUI() {
      basketCount.textContent = String(basket.length);
      const has = basket.length > 0;
      saveBasketBtn.style.display = has ? 'inline-block' : 'none';
      clearBasketBtn.style.display = has ? 'inline-block' : 'none';
      if (!has && !draggedUrl) dockHost.style.display = 'none';
    }

    function wireZone(zone, onDropUrl) {
      zone.addEventListener('dragover', (e) => {
        e.preventDefault();
        zone.classList.add('over');
      });
      zone.addEventListener('dragleave', () => zone.classList.remove('over'));
      zone.addEventListener('drop', (e) => {
        e.preventDefault();
        zone.classList.remove('over');
        const url =
          draggedUrl ||
          e.dataTransfer?.getData('text/uri-list') ||
          e.dataTransfer?.getData('text/plain') ||
          '';
        if (url && (url.startsWith('http://') || url.startsWith('https://'))) {
          onDropUrl(url);
        }
        draggedUrl = '';
        if (basket.length === 0) dockHost.style.display = 'none';
      });
    }

    wireZone(singleZone, async (url) => {
      await chrome.runtime.sendMessage({
        type: 'PICSTACK_INGEST',
        payload: {
          mode: 'single',
          title: document.title || '网页图片',
          sourceUrl: location.href,
          sourceType: 'web',
          referer: location.href,
          images: [{ url }],
        },
      });
    });

    wireZone(basketZone, (url) => {
      if (!basket.includes(url)) basket.push(url);
      syncBasketUI();
    });

    saveBasketBtn.addEventListener('click', async () => {
      if (basket.length === 0) return;
      const items = [...basket];
      saveBasketBtn.textContent = '保存中...';
      await chrome.runtime.sendMessage({
        type: 'PICSTACK_INGEST',
        payload: {
          mode: items.length > 1 ? 'group' : 'single',
          title: `${(document.title || '网页组图').slice(0, 32)} (${items.length}P)`,
          sourceUrl: location.href,
          sourceType: 'web',
          referer: location.href,
          images: items.map((url, idx) => ({ url, originalName: `stack-${idx + 1}.jpg` })),
        },
      });
      basket = [];
      saveBasketBtn.textContent = '存为叠图组图';
      syncBasketUI();
    });

    clearBasketBtn.addEventListener('click', () => {
      basket = [];
      syncBasketUI();
    });

    document.body.appendChild(dockHost);
    return dockHost;
  }

  document.addEventListener('dragstart', (e) => {
    const img = e.target?.tagName === 'IMG' ? e.target : e.target?.querySelector?.('img');
    const url = img?.currentSrc || img?.src || '';
    if (url && (url.startsWith('http://') || url.startsWith('https://'))) {
      draggedUrl = url;
      const dock = ensureDock();
      dock.style.display = 'block';
    }
  });

  document.addEventListener('dragend', () => {
    draggedUrl = '';
    if (dockHost && basket.length === 0) {
      dockHost.style.display = 'none';
    }
  });
})();
