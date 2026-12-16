/**
 * PicStack Eagle-Style Drag-to-Collect & Stack Basket
 * Includes live Folder Picker + clickable preview thumbnails so you can remove
 * any unwanted photo from the Stack Basket before saving as a stacked group!
 */
(() => {
  if (window.__PICSTACK_DRAG_READY__) return;
  window.__PICSTACK_DRAG_READY__ = true;

  let draggedUrl = '';
  let dockHost = null;
  let folderSelectEl = null;
  let basket = [];

  async function refreshDockFolders() {
    if (!folderSelectEl) return;
    try {
      const res = await chrome.runtime.sendMessage({ type: 'PICSTACK_GET_META' });
      if (!res?.ok) return;
      const prev = folderSelectEl.value;
      folderSelectEl.innerHTML = '<option value="">未分类</option>';
      (res.folders || []).forEach((f) => {
        const opt = document.createElement('option');
        opt.value = f.id;
        opt.textContent = f.displayLabel || f.name;
        folderSelectEl.appendChild(opt);
      });
      folderSelectEl.value =
        prev ||
        res.activeFolderId ||
        res.lastExtensionFolderId ||
        res.config?.defaultFolderId ||
        '';
    } catch {
      // ignore
    }
  }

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
        .shell {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 8px;
          font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif;
          color: #fff;
        }
        .basket-strip {
          display: none;
          max-width: 560px;
          overflow-x: auto;
          padding: 7px 9px;
          gap: 7px;
          border-radius: 12px;
          background: rgba(24, 26, 31, 0.96);
          border: 1px solid rgba(255,255,255,0.12);
          box-shadow: 0 12px 32px rgba(0,0,0,0.5);
          backdrop-filter: blur(14px);
        }
        .b-item {
          position: relative;
          width: 46px;
          height: 58px;
          border-radius: 6px;
          overflow: hidden;
          flex-shrink: 0;
          border: 1px solid rgba(255,255,255,0.16);
          background: #141518;
        }
        .b-item img { width: 100%; height: 100%; object-fit: cover; display: block; }
        .b-rm {
          position: absolute;
          top: 2px; right: 2px;
          width: 16px; height: 16px;
          border: none;
          border-radius: 999px;
          background: rgba(0,0,0,0.78);
          color: #fff;
          font-size: 10px;
          line-height: 16px;
          text-align: center;
          padding: 0;
          cursor: pointer;
        }
        .b-rm:hover { background: #e11d48; }
        .dock {
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 9px 12px;
          border-radius: 14px;
          background: rgba(24, 26, 31, 0.96);
          border: 1px solid rgba(255,255,255,0.13);
          box-shadow: 0 18px 50px rgba(0,0,0,0.62);
          backdrop-filter: blur(16px);
        }
        .folder-select {
          height: 36px;
          max-width: 145px;
          border-radius: 9px;
          border: 1px solid rgba(255,255,255,0.12);
          background: #141518;
          color: #E5E7EB;
          padding: 0 8px;
          font-size: 11.5px;
          outline: none;
        }
        .zone {
          padding: 10px 15px;
          border-radius: 10px;
          border: 1.5px dashed rgba(255,255,255,0.2);
          font-size: 12px;
          font-weight: 500;
          transition: all 0.15s ease;
          white-space: nowrap;
        }
        .zone.over {
          border-color: #0A84FF;
          background: rgba(10,132,255,0.24);
          transform: scale(1.03);
        }
        .btn {
          border: none;
          background: #0A84FF;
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
      <div class="shell">
        <div class="basket-strip" id="basketStrip"></div>
        <div class="dock">
          <select class="folder-select" id="folderSelect" title="选择保存目标文件夹">
            <option value="">未分类</option>
          </select>
          <div class="zone" id="singleZone">拖放 · 存为单图</div>
          <div class="zone" id="basketZone">拖放 · 加入暂存篮 (<span id="basketCount">0</span>)</div>
          <button class="btn" id="saveBasketBtn" style="display:none">存为组图</button>
          <button class="btn ghost" id="saveSinglesBtn" style="display:none">批量存单图</button>
          <button class="btn ghost" id="clearBasketBtn" style="display:none">清空</button>
        </div>
      </div>
    `;

    folderSelectEl = shadow.getElementById('folderSelect');
    const basketStrip = shadow.getElementById('basketStrip');
    const singleZone = shadow.getElementById('singleZone');
    const basketZone = shadow.getElementById('basketZone');
    const basketCount = shadow.getElementById('basketCount');
    const saveBasketBtn = shadow.getElementById('saveBasketBtn');
    const saveSinglesBtn = shadow.getElementById('saveSinglesBtn');
    const clearBasketBtn = shadow.getElementById('clearBasketBtn');

    function syncBasketUI() {
      basketCount.textContent = String(basket.length);
      const has = basket.length > 0;
      saveBasketBtn.style.display = has ? 'inline-block' : 'none';
      saveBasketBtn.textContent = basket.length > 1 ? `存为组图 (${basket.length}P)` : '保存图片';
      saveSinglesBtn.style.display = basket.length > 1 ? 'inline-block' : 'none';
      clearBasketBtn.style.display = has ? 'inline-block' : 'none';
      basketStrip.style.display = has ? 'flex' : 'none';
      basketStrip.innerHTML = '';
      basket.forEach((url, idx) => {
        const item = document.createElement('div');
        item.className = 'b-item';
        item.innerHTML = `<img src="${url}" /><button type="button" class="b-rm" title="从组图篮移除">✕</button>`;
        item.querySelector('.b-rm').addEventListener('click', () => {
          basket.splice(idx, 1);
          syncBasketUI();
        });
        basketStrip.appendChild(item);
      });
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
          folderId: folderSelectEl.value || null,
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

    async function flushBasket(mode) {
      if (basket.length === 0) return;
      const items = [...basket];
      const activeBtn = mode === 'single' ? saveSinglesBtn : saveBasketBtn;
      const prevLabel = activeBtn.textContent;
      activeBtn.textContent = '保存中...';
      saveBasketBtn.disabled = true;
      saveSinglesBtn.disabled = true;
      try {
        await chrome.runtime.sendMessage({
          type: 'PICSTACK_INGEST',
          payload: {
            mode: mode === 'single' || items.length <= 1 ? 'single' : 'group',
            title:
              mode === 'single'
                ? (document.title || '网页图片').slice(0, 32)
                : `${(document.title || '网页组图').slice(0, 32)} (${items.length}P)`,
            folderId: folderSelectEl.value || null,
            sourceUrl: location.href,
            sourceType: 'web',
            referer: location.href,
            images: items.map((url, idx) => ({ url, originalName: `stack-${idx + 1}.jpg` })),
          },
        });
        basket = [];
      } finally {
        saveBasketBtn.disabled = false;
        saveSinglesBtn.disabled = false;
        activeBtn.textContent = prevLabel;
        syncBasketUI();
      }
    }

    saveBasketBtn.addEventListener('click', () => void flushBasket('group'));
    saveSinglesBtn.addEventListener('click', () => void flushBasket('single'));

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
      void refreshDockFolders();
    }
  });

  document.addEventListener('dragend', () => {
    draggedUrl = '';
    if (dockHost && basket.length === 0) {
      dockHost.style.display = 'none';
    }
  });
})();
