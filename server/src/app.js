import express from 'express';
import cors from 'cors';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import { nanoid } from 'nanoid';
import { createDatabase } from './db.js';
import { createMediaStorage } from './utils/media.js';
import { downloadRemoteImage } from './utils/downloader.js';
import { getLanAddresses, generateQrDataUrl } from './utils/network.js';
import { createAgentRouter } from './routes/agent.js';

function parseTagList(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw.map((x) => String(x || '').trim()).filter(Boolean);
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return parsed.map((x) => String(x || '').trim()).filter(Boolean);
        }
      } catch {
        // fall through
      }
    }
    return trimmed
      .split(/[,，\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

async function runWithConcurrency(items, limit, worker) {
  const results = new Array(items.length);
  let nextIdx = 0;

  async function runner() {
    while (nextIdx < items.length) {
      const i = nextIdx++;
      try {
        results[i] = { ok: true, value: await worker(items[i], i) };
      } catch (err) {
        results[i] = { ok: false, error: err?.message || String(err) };
      }
    }
  }

  const count = Math.min(limit, items.length);
  await Promise.all(Array.from({ length: count }, () => runner()));
  return results;
}

export function createApp({ dataDir, webDistDir = null, port = 41600 } = {}) {
  const store = createDatabase(dataDir);
  const media = createMediaStorage(dataDir);
  const { db } = store;

  const app = express();
  app.use(
    cors({
      origin: true,
      credentials: false,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    })
  );
  app.use(express.json({ limit: '60mb' }));
  app.use(express.urlencoded({ extended: true, limit: '60mb' }));

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: 50 * 1024 * 1024,
      files: 60,
    },
  });

  // SSE clients for instant desktop <-> mobile <-> extension sync
  const sseClients = new Set();
  function broadcastUpdate(reason = 'change', payload = {}) {
    const syncVersion = store.bumpSyncVersion();
    const message = JSON.stringify({
      type: 'library-updated',
      reason,
      syncVersion,
      timestamp: Date.now(),
      ...payload,
    });
    for (const res of sseClients) {
      try {
        res.write(`event: library-updated\ndata: ${message}\n\n`);
      } catch {
        sseClients.delete(res);
      }
    }
    return syncVersion;
  }

  // Static media serving with aggressive immutable caching
  app.use(
    '/media/originals',
    express.static(media.originalsDir, {
      maxAge: '365d',
      immutable: true,
    })
  );
  app.use(
    '/media/thumbs',
    express.static(media.thumbsDir, {
      maxAge: '365d',
      immutable: true,
    })
  );

  // ==========================================
  // Health, Desktop Context & LAN Mobile Sync
  // ==========================================
  app.get('/api/v1/health', (req, res) => {
    res.json({
      ok: true,
      app: 'PicStack',
      version: '1.1.0',
      schemaVersion: store.schemaVersion,
      libraryName: store.getSetting('library_name', 'PicStack 叠图库'),
      activeFolderId: store.getSetting('active_folder_id', '') || null,
      syncVersion: store.getSyncVersion(),
      stats: store.getStats(),
      agentSchemaUrl: '/api/v1/agent/schema',
    });
  });

  app.get('/api/v1/context', (req, res) => {
    res.json({
      ok: true,
      activeFolderId: store.getSetting('active_folder_id', '') || null,
      lastExtensionFolderId: store.getSetting('last_extension_folder_id', '') || null,
    });
  });

  app.put('/api/v1/context', (req, res) => {
    const { activeFolderId, lastExtensionFolderId } = req.body || {};
    if (activeFolderId !== undefined) {
      store.setSetting('active_folder_id', activeFolderId || '');
    }
    if (lastExtensionFolderId !== undefined) {
      store.setSetting('last_extension_folder_id', lastExtensionFolderId || '');
    }
    res.json({
      ok: true,
      activeFolderId: store.getSetting('active_folder_id', '') || null,
      lastExtensionFolderId: store.getSetting('last_extension_folder_id', '') || null,
    });
  });

  // Mount Agent Integration API (/api/v1/agent/*)
  app.use(
    '/api/v1/agent',
    createAgentRouter({ store, media, broadcastUpdate, dataDir })
  );

  app.get('/api/v1/sync/info', async (req, res) => {
    try {
      const addresses = getLanAddresses();
      const activePort = Number(req.query.port) || port;
      const requestedHost = req.query.host ? String(req.query.host) : null;
      const primaryIp =
        requestedHost || addresses[0]?.address || '127.0.0.1';
      const primaryUrl = `http://${primaryIp}:${activePort}`;
      const qrDataUrl = await generateQrDataUrl(primaryUrl);

      res.json({
        ok: true,
        libraryName: store.getSetting('library_name', 'PicStack 叠图库'),
        port: activePort,
        primaryIp,
        primaryUrl,
        qrDataUrl,
        addresses: addresses.map((a) => ({
          ...a,
          url: `http://${a.address}:${activePort}`,
        })),
        syncVersion: store.getSyncVersion(),
        stats: store.getStats(),
      });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  app.get('/api/v1/sync/manifest', (req, res) => {
    res.json({
      ok: true,
      libraryName: store.getSetting('library_name', 'PicStack 叠图库'),
      syncVersion: store.getSyncVersion(),
      stats: store.getStats(),
      folders: store.listFolders(),
      tags: store.listTags(),
      assets: store.listAssets({ view: 'all' }),
    });
  });

  app.get('/api/v1/events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const hello = JSON.stringify({
      type: 'connected',
      syncVersion: store.getSyncVersion(),
    });
    res.write(`event: connected\ndata: ${hello}\n\n`);
    sseClients.add(res);

    const heartbeat = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(heartbeat);
        sseClients.delete(res);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(heartbeat);
      sseClients.delete(res);
    });
  });

  // ==========================================
  // Assets & Stacked Photo Groups
  // ==========================================
  app.get('/api/v1/assets', (req, res) => {
    const tagIds = req.query.tagIds
      ? String(req.query.tagIds)
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : [];

    const assets = store.listAssets({
      view: req.query.view ? String(req.query.view) : 'all',
      folderId: req.query.folderId ? String(req.query.folderId) : null,
      tagIds,
      search: req.query.search ? String(req.query.search) : '',
      searchScope: req.query.searchScope ? String(req.query.searchScope) : 'all',
      searchByColor:
        req.query.searchByColor === '1' || req.query.searchByColor === 'true',
      type: req.query.type ? String(req.query.type) : 'all',
      minRating: req.query.minRating ? Number(req.query.minRating) : 0,
      color: req.query.color ? String(req.query.color) : '',
      ext: req.query.ext ? String(req.query.ext) : '',
      sortBy: req.query.sortBy ? String(req.query.sortBy) : 'created_at',
      sortDir: req.query.sortDir ? String(req.query.sortDir) : 'desc',
    });

    res.json({
      ok: true,
      assets,
      stats: store.getStats(),
      syncVersion: store.getSyncVersion(),
    });
  });

  app.get('/api/v1/assets/:id', (req, res) => {
    const asset = store.getAssetById(req.params.id);
    if (!asset) return res.status(404).json({ ok: false, error: 'Asset not found' });
    res.json({ ok: true, asset });
  });

  // Helper to create an asset from saved media records
  function insertAssetWithMedia({
    title,
    description = '',
    folderId = null,
    sourceUrl = '',
    sourceType = 'local',
    author = '',
    tags = [],
    savedMediaList = [],
    forceGroup = false,
  }) {
    const now = Date.now();
    const assetId = `ast_${nanoid(12)}`;
    const isGroup = forceGroup || savedMediaList.length > 1 ? 1 : 0;
    const coverImageId = savedMediaList[0]?.id || null;
    const dominantColors = [];
    for (const m of savedMediaList) {
      for (const c of m.colors || []) {
        if (!dominantColors.includes(c) && dominantColors.length < 6) {
          dominantColors.push(c);
        }
      }
    }

    // Validate folderId exists, else null
    let validFolderId = folderId || null;
    if (validFolderId) {
      const exists = db
        .prepare('SELECT id FROM folders WHERE id = ?')
        .get(validFolderId);
      if (!exists) validFolderId = null;
    }

    db.prepare(`
      INSERT INTO assets (
        id, title, description, is_group, cover_image_id, folder_id,
        source_url, source_type, author, rating, dominant_colors,
        is_trashed, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 0, ?, ?)
    `).run(
      assetId,
      title || savedMediaList[0]?.originalName?.replace(/\.[^.]+$/, '') || '未命名图片',
      description || '',
      isGroup,
      coverImageId,
      validFolderId,
      sourceUrl || '',
      sourceType || 'local',
      author || '',
      JSON.stringify(dominantColors),
      now,
      now
    );

    const insertMedia = db.prepare(`
      INSERT INTO media_items (
        id, asset_id, filename, thumb_filename, original_name, ext, mime_type,
        width, height, file_size, colors, caption, source_url, sort_order, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    savedMediaList.forEach((m, idx) => {
      insertMedia.run(
        m.id,
        assetId,
        m.filename,
        m.thumbFilename,
        m.originalName || '',
        m.ext || '',
        m.mimeType || '',
        m.width || 0,
        m.height || 0,
        m.fileSize || 0,
        JSON.stringify(m.colors || []),
        m.caption || '',
        m.sourceUrl || '',
        idx,
        now + idx
      );
    });

    if (tags && tags.length > 0) {
      store.setAssetTags(assetId, tags);
    }

    return store.getAssetById(assetId);
  }

  // Local / Mobile multipart file upload (single or stacked group)
  app.post('/api/v1/assets/upload', upload.array('files', 60), async (req, res) => {
    try {
      const files = req.files || [];
      if (files.length === 0) {
        return res.status(400).json({ ok: false, error: 'No files uploaded' });
      }

      const mode =
        req.body.mode === 'group' || (req.body.mode !== 'single' && files.length > 1 && req.body.asGroup === 'true')
          ? 'group'
          : req.body.mode === 'single'
            ? 'single'
            : files.length > 1
              ? 'group'
              : 'single';

      const folderId = req.body.folderId || null;
      const tags = parseTagList(req.body.tags);
      const title = String(req.body.title || '').trim();
      const description = String(req.body.description || '').trim();
      const sourceType = String(req.body.sourceType || 'local');

      const savedList = [];
      for (const file of files) {
        // Decode multer latin1 filename properly for Chinese filenames
        let decodedName = file.originalname || 'image.jpg';
        try {
          const utf8 = Buffer.from(decodedName, 'latin1').toString('utf8');
          if (!utf8.includes('\uFFFD')) decodedName = utf8;
        } catch {
          // keep original
        }

        const saved = await media.saveImageBuffer(file.buffer, {
          originalName: decodedName,
          mimeType: file.mimetype,
        });
        savedList.push(saved);
      }

      const createdAssets = [];
      if (mode === 'group') {
        const asset = insertAssetWithMedia({
          title:
            title ||
            savedList[0].originalName.replace(/\.[^.]+$/, '') ||
            `组图 (${savedList.length}张)`,
          description,
          folderId,
          sourceType,
          tags,
          savedMediaList: savedList,
          forceGroup: savedList.length > 1,
        });
        createdAssets.push(asset);
      } else {
        for (const saved of savedList) {
          const asset = insertAssetWithMedia({
            title:
              files.length === 1 && title
                ? title
                : saved.originalName.replace(/\.[^.]+$/, ''),
            description,
            folderId,
            sourceType,
            tags,
            savedMediaList: [saved],
            forceGroup: false,
          });
          createdAssets.push(asset);
        }
      }

      broadcastUpdate('upload', { count: createdAssets.length });
      res.status(201).json({
        ok: true,
        assets: createdAssets,
        stats: store.getStats(),
      });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  // ==========================================
  // Browser Extension Ingest Endpoint (Xiaohongshu & Web Batch)
  // ==========================================
  app.post('/api/v1/ingest', async (req, res) => {
    try {
      const {
        mode = 'group',
        title = '',
        description = '',
        author = '',
        sourceUrl = '',
        sourceType = 'web',
        folderId = null,
        folderName = '',
        tags = [],
        referer = '',
        images = [],
      } = req.body || {};

      if (!Array.isArray(images) || images.length === 0) {
        return res
          .status(400)
          .json({ ok: false, error: 'images array is required and cannot be empty' });
      }

      let resolvedFolderId = folderId || null;
      const folderExplicitlyProvided = Object.prototype.hasOwnProperty.call(
        req.body || {},
        'folderId'
      );
      if (!resolvedFolderId && folderName) {
        const existing = db
          .prepare('SELECT id FROM folders WHERE name = ? COLLATE NOCASE')
          .get(String(folderName).trim());
        if (existing) {
          resolvedFolderId = existing.id;
        }
      }
      if (!resolvedFolderId && !folderExplicitlyProvided && sourceType === 'xiaohongshu') {
        const xhsFolder = db
          .prepare("SELECT id FROM folders WHERE id = 'fld_xhs' OR name = '小红书收藏'")
          .get();
        if (xhsFolder) resolvedFolderId = xhsFolder.id;
      }
      if (resolvedFolderId) {
        store.setSetting('last_extension_folder_id', resolvedFolderId);
      }

      const normalizedItems = images.map((item) =>
        typeof item === 'string' ? { url: item } : item
      );

      const downloaded = await runWithConcurrency(
        normalizedItems,
        4,
        async (item, idx) => {
          const input = item.dataUrl || item.url;
          const dl = await downloadRemoteImage(input, {
            referer: item.referer || referer || sourceUrl,
            originalName: item.originalName || `image-${idx + 1}.jpg`,
            sourceUrl: item.url || sourceUrl,
          });
          const saved = await media.saveImageBuffer(dl.buffer, {
            originalName: dl.originalName,
            mimeType: dl.mimeType,
          });
          return {
            ...saved,
            caption: item.caption || '',
            sourceUrl: item.url || sourceUrl || '',
          };
        }
      );

      const savedList = downloaded.filter((r) => r.ok).map((r) => r.value);
      const failures = downloaded
        .map((r, i) => (!r.ok ? { index: i, error: r.error } : null))
        .filter(Boolean);

      if (savedList.length === 0) {
        return res.status(422).json({
          ok: false,
          error: 'Failed to download any images',
          failures,
        });
      }

      const tagList = parseTagList(tags);
      const createdAssets = [];

      if (mode === 'group') {
        const asset = insertAssetWithMedia({
          title:
            String(title || '').trim() ||
            (sourceType === 'xiaohongshu'
              ? `小红书组图 (${savedList.length}P)`
              : sourceType === 'instagram'
                ? `Instagram 组图 (${savedList.length}P)`
                : `网页组图 (${savedList.length}P)`),
          description: String(description || '').trim(),
          folderId: resolvedFolderId,
          sourceUrl: String(sourceUrl || '').trim(),
          sourceType: String(sourceType || 'web'),
          author: String(author || '').trim(),
          tags: tagList,
          savedMediaList: savedList,
          forceGroup: savedList.length > 1,
        });
        createdAssets.push(asset);
      } else {
        for (let i = 0; i < savedList.length; i++) {
          const saved = savedList[i];
          const baseTitle = String(title || '').trim();
          const itemTitle =
            savedList.length === 1 && baseTitle
              ? baseTitle
              : baseTitle
                ? `${baseTitle} (${i + 1})`
                : saved.originalName.replace(/\.[^.]+$/, '');
          const asset = insertAssetWithMedia({
            title: itemTitle,
            description: String(description || '').trim(),
            folderId: resolvedFolderId,
            sourceUrl: saved.sourceUrl || String(sourceUrl || '').trim(),
            sourceType: String(sourceType || 'web'),
            author: String(author || '').trim(),
            tags: tagList,
            savedMediaList: [saved],
            forceGroup: false,
          });
          createdAssets.push(asset);
        }
      }

      broadcastUpdate('ingest', {
        sourceType,
        count: createdAssets.length,
        assetIds: createdAssets.map((a) => a.id),
      });

      res.status(201).json({
        ok: true,
        assets: createdAssets,
        savedImageCount: savedList.length,
        failedCount: failures.length,
        failures,
      });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  // Update asset metadata (title, description, folder, tags, rating, cover, etc.)
  app.patch('/api/v1/assets/:id', (req, res) => {
    const existing = store.getAssetById(req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: 'Asset not found' });

    const body = req.body || {};
    const fields = [];
    const params = [];

    if (body.title !== undefined) {
      fields.push('title = ?');
      params.push(String(body.title));
    }
    if (body.description !== undefined) {
      fields.push('description = ?');
      params.push(String(body.description));
    }
    if (body.folderId !== undefined) {
      let fid = body.folderId || null;
      if (fid) {
        const f = db.prepare('SELECT id FROM folders WHERE id = ?').get(fid);
        if (!f) fid = null;
      }
      fields.push('folder_id = ?');
      params.push(fid);
    }
    if (body.rating !== undefined) {
      const r = Math.max(0, Math.min(5, Number(body.rating) || 0));
      fields.push('rating = ?');
      params.push(r);
    }
    if (body.sourceUrl !== undefined) {
      fields.push('source_url = ?');
      params.push(String(body.sourceUrl));
    }
    if (body.author !== undefined) {
      fields.push('author = ?');
      params.push(String(body.author));
    }
    if (body.coverImageId !== undefined) {
      const belongs = existing.images.some((img) => img.id === body.coverImageId);
      if (belongs) {
        fields.push('cover_image_id = ?');
        params.push(body.coverImageId);
      }
    }
    if (body.markViewed) {
      fields.push('last_viewed_at = ?');
      params.push(Date.now());
    }

    fields.push('updated_at = ?');
    params.push(Date.now());
    params.push(req.params.id);

    if (fields.length > 0) {
      db.prepare(`UPDATE assets SET ${fields.join(', ')} WHERE id = ?`).run(...params);
    }

    if (body.tags !== undefined) {
      store.setAssetTags(req.params.id, parseTagList(body.tags));
    }

    const updated = store.getAssetById(req.params.id);
    broadcastUpdate('asset-updated', { assetId: req.params.id });
    res.json({ ok: true, asset: updated });
  });

  // Update an individual image inside a group (per-image tags, caption, aiDescription)
  app.patch('/api/v1/images/:imageId', (req, res) => {
    const found = store.getMediaItemById(req.params.imageId);
    if (!found) return res.status(404).json({ ok: false, error: 'Image not found' });

    const body = req.body || {};
    const fields = [];
    const params = [];

    if (body.caption !== undefined) {
      fields.push('caption = ?');
      params.push(String(body.caption));
    }
    if (body.aiDescription !== undefined) {
      fields.push('ai_description = ?');
      params.push(String(body.aiDescription));
    }

    if (fields.length > 0) {
      params.push(found.image.id);
      db.prepare(`UPDATE media_items SET ${fields.join(', ')} WHERE id = ?`).run(...params);
    }

    if (body.tags !== undefined) {
      store.setMediaTags(found.image.id, parseTagList(body.tags));
    } else {
      if (body.addTags) store.addMediaTags(found.image.id, parseTagList(body.addTags));
      if (body.removeTags) store.removeMediaTags(found.image.id, parseTagList(body.removeTags));
    }

    db.prepare('UPDATE assets SET updated_at = ? WHERE id = ?').run(
      Date.now(),
      found.asset.id
    );

    const updated = store.getMediaItemById(found.image.id);
    broadcastUpdate('image-updated', {
      assetId: found.asset.id,
      imageId: found.image.id,
    });
    res.json({ ok: true, image: updated.image, asset: updated.asset });
  });

  // Batch add/remove tags on a stacked group AND/OR its member photos
  app.post('/api/v1/assets/:id/tags/batch', (req, res) => {
    const asset = store.getAssetById(req.params.id);
    if (!asset) return res.status(404).json({ ok: false, error: 'Asset not found' });

    const {
      addTags = [],
      removeTags = [],
      target = 'both', // 'asset' | 'images' | 'both'
      imageIds = null, // optional subset of image IDs inside the group
    } = req.body || {};

    const toAdd = parseTagList(addTags);
    const toRemove = parseTagList(removeTags);

    if (target === 'asset' || target === 'both') {
      if (toAdd.length > 0) store.addAssetTags(asset.id, toAdd);
      if (toRemove.length > 0) store.removeAssetTags(asset.id, toRemove);
    }

    if (target === 'images' || target === 'both') {
      const targetImages =
        Array.isArray(imageIds) && imageIds.length > 0
          ? asset.images.filter((i) => imageIds.includes(i.id))
          : asset.images;
      for (const img of targetImages) {
        if (toAdd.length > 0) store.addMediaTags(img.id, toAdd);
        if (toRemove.length > 0) store.removeMediaTags(img.id, toRemove);
      }
    }

    db.prepare('UPDATE assets SET updated_at = ? WHERE id = ?').run(Date.now(), asset.id);
    const updated = store.getAssetById(asset.id);
    broadcastUpdate('group-tags-batch', { assetId: asset.id });
    res.json({ ok: true, asset: updated });
  });

  // Append images into an existing asset (promotes single image into a stacked group!)
  app.post('/api/v1/assets/:id/images', upload.array('files', 40), async (req, res) => {
    try {
      const asset = store.getAssetById(req.params.id);
      if (!asset) return res.status(404).json({ ok: false, error: 'Asset not found' });

      const files = req.files || [];
      if (files.length === 0) {
        return res.status(400).json({ ok: false, error: 'No files provided' });
      }

      const maxOrder = db
        .prepare('SELECT COALESCE(MAX(sort_order), -1) as m FROM media_items WHERE asset_id = ?')
        .get(asset.id).m;

      const insertMedia = db.prepare(`
        INSERT INTO media_items (
          id, asset_id, filename, thumb_filename, original_name, ext, mime_type,
          width, height, file_size, colors, caption, source_url, sort_order, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      const now = Date.now();
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        let decodedName = file.originalname || 'image.jpg';
        try {
          const utf8 = Buffer.from(decodedName, 'latin1').toString('utf8');
          if (!utf8.includes('\uFFFD')) decodedName = utf8;
        } catch {
          // keep
        }
        const saved = await media.saveImageBuffer(file.buffer, {
          originalName: decodedName,
          mimeType: file.mimetype,
        });
        insertMedia.run(
          saved.id,
          asset.id,
          saved.filename,
          saved.thumbFilename,
          saved.originalName,
          saved.ext,
          saved.mimeType,
          saved.width,
          saved.height,
          saved.fileSize,
          JSON.stringify(saved.colors || []),
          '',
          '',
          maxOrder + 1 + i,
          now + i
        );
      }

      store.refreshAssetMeta(asset.id);
      const updated = store.getAssetById(asset.id);
      broadcastUpdate('group-images-added', { assetId: asset.id });
      res.json({ ok: true, asset: updated });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  // Reorder images within a stacked group
  app.put('/api/v1/assets/:id/images/reorder', (req, res) => {
    const asset = store.getAssetById(req.params.id);
    if (!asset) return res.status(404).json({ ok: false, error: 'Asset not found' });

    const { imageIds = [], syncCover = false } = req.body || {};
    if (!Array.isArray(imageIds) || imageIds.length === 0) {
      return res.status(400).json({ ok: false, error: 'imageIds array required' });
    }

    const updateStmt = db.prepare(
      'UPDATE media_items SET sort_order = ? WHERE id = ? AND asset_id = ?'
    );
    imageIds.forEach((imgId, index) => {
      updateStmt.run(index, imgId, asset.id);
    });

    if (syncCover && imageIds[0]) {
      db.prepare('UPDATE assets SET cover_image_id = ?, updated_at = ? WHERE id = ?').run(
        imageIds[0],
        Date.now(),
        asset.id
      );
    } else {
      db.prepare('UPDATE assets SET updated_at = ? WHERE id = ?').run(Date.now(), asset.id);
    }

    const updated = store.getAssetById(asset.id);
    broadcastUpdate('group-reordered', { assetId: asset.id });
    res.json({ ok: true, asset: updated });
  });

  // Split / detach one image out of a stacked group into its own standalone asset
  app.post('/api/v1/assets/:id/images/:imageId/split', (req, res) => {
    const asset = store.getAssetById(req.params.id);
    if (!asset) return res.status(404).json({ ok: false, error: 'Asset not found' });

    const targetImg = asset.images.find((i) => i.id === req.params.imageId);
    if (!targetImg) return res.status(404).json({ ok: false, error: 'Image not found in group' });
    if (asset.images.length <= 1) {
      return res.status(400).json({ ok: false, error: 'Cannot split the only image in an asset' });
    }

    const now = Date.now();
    const newAssetId = `ast_${nanoid(12)}`;
    const newTitle =
      targetImg.originalName?.replace(/\.[^.]+$/, '') || `${asset.title} (拆出)`;

    db.prepare(`
      INSERT INTO assets (
        id, title, description, ai_description, ai_metadata, ai_analyzed_at,
        ai_tagged_at, ai_tagged_by, ai_tag_version,
        is_group, cover_image_id, folder_id,
        source_url, source_type, author, rating, dominant_colors,
        is_trashed, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
    `).run(
      newAssetId,
      newTitle,
      targetImg.caption || '',
      targetImg.aiDescription || asset.aiDescription || '',
      JSON.stringify(
        targetImg.aiMetadata && Object.keys(targetImg.aiMetadata).length > 0
          ? targetImg.aiMetadata
          : asset.aiMetadata || {}
      ),
      targetImg.aiAnalyzedAt || asset.aiAnalyzedAt || null,
      targetImg.aiTaggedAt || null,
      targetImg.aiTaggedBy || '',
      targetImg.aiTagVersion || '',
      targetImg.id,
      asset.folderId,
      targetImg.sourceUrl || asset.sourceUrl,
      asset.sourceType,
      asset.author,
      asset.rating,
      JSON.stringify(targetImg.colors || []),
      now,
      now
    );

    db.prepare('UPDATE media_items SET asset_id = ?, sort_order = 0 WHERE id = ?').run(
      newAssetId,
      targetImg.id
    );

    // Promote the image's own tags (or fall back to parent group tags) onto the detached single asset
    const imgTagIds = (targetImg.tags || []).map((t) => t.id);
    const fallbackTagIds = asset.tags.map((t) => t.id);
    const chosenTagIds = imgTagIds.length > 0 ? imgTagIds : fallbackTagIds;
    if (chosenTagIds.length > 0) {
      store.setAssetTags(newAssetId, chosenTagIds, { byId: true });
    }

    store.refreshAssetMeta(asset.id);
    const updatedParent = store.getAssetById(asset.id);
    const createdSingle = store.getAssetById(newAssetId);

    broadcastUpdate('group-split-image', { assetId: asset.id, newAssetId });
    res.json({ ok: true, asset: updatedParent, detachedAsset: createdSingle });
  });

  // Delete a single image from inside a group
  app.delete('/api/v1/assets/:id/images/:imageId', (req, res) => {
    const asset = store.getAssetById(req.params.id);
    if (!asset) return res.status(404).json({ ok: false, error: 'Asset not found' });

    const targetImg = asset.images.find((i) => i.id === req.params.imageId);
    if (!targetImg) return res.status(404).json({ ok: false, error: 'Image not found' });

    db.prepare('DELETE FROM media_items WHERE id = ?').run(targetImg.id);
    media.deleteMediaFiles(targetImg.filename, targetImg.thumbFilename);

    const remaining = db
      .prepare('SELECT COUNT(*) as c FROM media_items WHERE asset_id = ?')
      .get(asset.id).c;

    if (remaining === 0) {
      db.prepare('DELETE FROM assets WHERE id = ?').run(asset.id);
      broadcastUpdate('asset-deleted', { assetId: asset.id });
      return res.json({ ok: true, deletedAsset: true });
    }

    store.refreshAssetMeta(asset.id);
    const updated = store.getAssetById(asset.id);
    broadcastUpdate('group-image-deleted', { assetId: asset.id });
    res.json({ ok: true, deletedAsset: false, asset: updated });
  });

  // Merge multiple assets (single images and/or groups) into ONE stacked photo group!
  app.post('/api/v1/assets/merge', (req, res) => {
    const { assetIds = [], targetAssetId = null, title = '' } = req.body || {};
    const uniqueIds = [...new Set(assetIds.filter(Boolean))];
    if (targetAssetId && !uniqueIds.includes(targetAssetId)) {
      uniqueIds.unshift(targetAssetId);
    }
    if (uniqueIds.length < 2) {
      return res.status(400).json({ ok: false, error: 'Select at least 2 items to merge into a group' });
    }

    const primaryId = targetAssetId || uniqueIds[0];
    const primary = store.getAssetById(primaryId);
    if (!primary) return res.status(404).json({ ok: false, error: 'Target asset not found' });

    const others = uniqueIds
      .filter((id) => id !== primaryId)
      .map((id) => store.getAssetById(id))
      .filter(Boolean);

    if (others.length === 0) {
      return res.status(400).json({ ok: false, error: 'No other valid assets to merge' });
    }

    let nextOrder =
      db
        .prepare('SELECT COALESCE(MAX(sort_order), -1) as m FROM media_items WHERE asset_id = ?')
        .get(primaryId).m + 1;

    const allTagIds = new Set(primary.tags.map((t) => t.id));
    const moveMedia = db.prepare(
      'UPDATE media_items SET asset_id = ?, sort_order = ? WHERE id = ?'
    );

    for (const other of others) {
      const otherTagIds = other.tags.map((t) => t.id);
      for (const img of other.images) {
        // Preserve single-image asset tags on the member photo when merging into a group
        if ((!img.tags || img.tags.length === 0) && otherTagIds.length > 0 && other.images.length === 1) {
          store.setMediaTags(img.id, otherTagIds, { byId: true });
        }
        if (!img.aiTaggedAt && other.aiTaggedAt && other.images.length === 1) {
          db.prepare(
            'UPDATE media_items SET ai_tagged_at = ?, ai_tagged_by = ?, ai_tag_version = ? WHERE id = ?'
          ).run(other.aiTaggedAt, other.aiTaggedBy || '', other.aiTagVersion || '', img.id);
        }
        moveMedia.run(primaryId, nextOrder++, img.id);
      }
      for (const t of other.tags) {
        allTagIds.add(t.id);
      }
      db.prepare('DELETE FROM assets WHERE id = ?').run(other.id);
    }

    if (allTagIds.size > 0) {
      store.setAssetTags(primaryId, [...allTagIds], { byId: true });
    }

    if (title && String(title).trim()) {
      db.prepare('UPDATE assets SET title = ? WHERE id = ?').run(
        String(title).trim(),
        primaryId
      );
    }

    store.refreshAssetMeta(primaryId);
    const merged = store.getAssetById(primaryId);
    broadcastUpdate('assets-merged', { assetId: primaryId });
    res.json({ ok: true, asset: merged });
  });

  // Dissolve a stacked photo group back into individual standalone single images
  app.post('/api/v1/assets/:id/dissolve', (req, res) => {
    const asset = store.getAssetById(req.params.id);
    if (!asset) return res.status(404).json({ ok: false, error: 'Asset not found' });
    if (asset.images.length <= 1) {
      db.prepare('UPDATE assets SET is_group = 0, updated_at = ? WHERE id = ?').run(
        Date.now(),
        asset.id
      );
      const updated = store.getAssetById(asset.id);
      return res.json({ ok: true, assets: [updated] });
    }

    const now = Date.now();
    const tagIds = asset.tags.map((t) => t.id);
    const createdAssets = [];

    // Keep first image on existing asset (turns it into single), split the rest
    const [firstImg, ...restImgs] = asset.images;
    for (let i = 0; i < restImgs.length; i++) {
      const img = restImgs[i];
      const newId = `ast_${nanoid(12)}`;
      const itemTitle =
        img.originalName?.replace(/\.[^.]+$/, '') || `${asset.title} (${i + 2})`;
      db.prepare(`
        INSERT INTO assets (
          id, title, description, ai_description, ai_metadata, ai_analyzed_at,
          ai_tagged_at, ai_tagged_by, ai_tag_version,
          is_group, cover_image_id, folder_id,
          source_url, source_type, author, rating, dominant_colors,
          is_trashed, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
      `).run(
        newId,
        itemTitle,
        img.caption || asset.description,
        img.aiDescription || asset.aiDescription || '',
        JSON.stringify(
          img.aiMetadata && Object.keys(img.aiMetadata).length > 0
            ? img.aiMetadata
            : asset.aiMetadata || {}
        ),
        img.aiAnalyzedAt || asset.aiAnalyzedAt || null,
        img.aiTaggedAt || null,
        img.aiTaggedBy || '',
        img.aiTagVersion || '',
        img.id,
        asset.folderId,
        img.sourceUrl || asset.sourceUrl,
        asset.sourceType,
        asset.author,
        asset.rating,
        JSON.stringify(img.colors || []),
        now + i + 1,
        now + i + 1
      );
      db.prepare('UPDATE media_items SET asset_id = ?, sort_order = 0 WHERE id = ?').run(
        newId,
        img.id
      );
      const imgTagIds = (img.tags || []).map((t) => t.id);
      const chosenTagIds = imgTagIds.length > 0 ? imgTagIds : tagIds;
      if (chosenTagIds.length > 0) {
        store.setAssetTags(newId, chosenTagIds, { byId: true });
      }
      createdAssets.push(store.getAssetById(newId));
    }

    if (firstImg.aiTaggedAt) {
      db.prepare(
        'UPDATE assets SET ai_tagged_at = ?, ai_tagged_by = ?, ai_tag_version = ? WHERE id = ?'
      ).run(firstImg.aiTaggedAt, firstImg.aiTaggedBy || '', firstImg.aiTagVersion || '', asset.id);
    }
    if (firstImg.tags && firstImg.tags.length > 0) {
      store.setAssetTags(asset.id, firstImg.tags.map((t) => t.id), { byId: true });
    }
    db.prepare('UPDATE media_items SET sort_order = 0 WHERE id = ?').run(firstImg.id);
    store.refreshAssetMeta(asset.id);
    const remainingFirst = store.getAssetById(asset.id);

    broadcastUpdate('group-dissolved', { assetId: asset.id });
    res.json({ ok: true, assets: [remainingFirst, ...createdAssets] });
  });

  // Batch operations on multiple selected assets
  app.post('/api/v1/assets/batch', (req, res) => {
    const {
      assetIds = [],
      action,
      folderId,
      tags,
      rating,
      applyToImages = false,
    } = req.body || {};
    if (!Array.isArray(assetIds) || assetIds.length === 0) {
      return res.status(400).json({ ok: false, error: 'assetIds required' });
    }
    const now = Date.now();

    if (action === 'move_folder') {
      const fid = folderId || null;
      const stmt = db.prepare('UPDATE assets SET folder_id = ?, updated_at = ? WHERE id = ?');
      for (const id of assetIds) stmt.run(fid, now, id);
    } else if (action === 'add_tags') {
      const tagList = parseTagList(tags);
      const touch = db.prepare('UPDATE assets SET updated_at = ? WHERE id = ?');
      const mediaStmt = db.prepare('SELECT id FROM media_items WHERE asset_id = ?');
      for (const id of assetIds) {
        store.addAssetTags(id, tagList);
        if (applyToImages) {
          for (const m of mediaStmt.all(id)) {
            store.addMediaTags(m.id, tagList);
          }
        }
        touch.run(now, id);
      }
    } else if (action === 'remove_tags') {
      const tagList = parseTagList(tags);
      const touch = db.prepare('UPDATE assets SET updated_at = ? WHERE id = ?');
      const mediaStmt = db.prepare('SELECT id FROM media_items WHERE asset_id = ?');
      for (const id of assetIds) {
        store.removeAssetTags(id, tagList);
        if (applyToImages) {
          for (const m of mediaStmt.all(id)) {
            store.removeMediaTags(m.id, tagList);
          }
        }
        touch.run(now, id);
      }
    } else if (action === 'set_rating') {
      const r = Math.max(0, Math.min(5, Number(rating) || 0));
      const stmt = db.prepare('UPDATE assets SET rating = ?, updated_at = ? WHERE id = ?');
      for (const id of assetIds) stmt.run(r, now, id);
    } else if (action === 'trash') {
      const stmt = db.prepare(
        'UPDATE assets SET is_trashed = 1, trashed_at = ?, updated_at = ? WHERE id = ?'
      );
      for (const id of assetIds) stmt.run(now, now, id);
    } else if (action === 'restore') {
      const stmt = db.prepare(
        'UPDATE assets SET is_trashed = 0, trashed_at = NULL, updated_at = ? WHERE id = ?'
      );
      for (const id of assetIds) stmt.run(now, id);
    } else if (action === 'delete_permanent') {
      for (const id of assetIds) {
        const asset = store.getAssetById(id);
        if (!asset) continue;
        for (const img of asset.images) {
          media.deleteMediaFiles(img.filename, img.thumbFilename);
        }
        db.prepare('DELETE FROM assets WHERE id = ?').run(id);
      }
    } else {
      return res.status(400).json({ ok: false, error: `Unknown batch action: ${action}` });
    }

    broadcastUpdate(`batch-${action}`, { count: assetIds.length });
    res.json({ ok: true, stats: store.getStats() });
  });

  app.delete('/api/v1/assets/:id', (req, res) => {
    const asset = store.getAssetById(req.params.id);
    if (!asset) return res.status(404).json({ ok: false, error: 'Asset not found' });

    const permanent = req.query.permanent === '1' || req.query.permanent === 'true';
    if (permanent || asset.isTrashed) {
      for (const img of asset.images) {
        media.deleteMediaFiles(img.filename, img.thumbFilename);
      }
      db.prepare('DELETE FROM assets WHERE id = ?').run(asset.id);
      broadcastUpdate('asset-deleted-permanent', { assetId: asset.id });
      return res.json({ ok: true, permanent: true });
    }

    const now = Date.now();
    db.prepare(
      'UPDATE assets SET is_trashed = 1, trashed_at = ?, updated_at = ? WHERE id = ?'
    ).run(now, now, asset.id);
    broadcastUpdate('asset-trashed', { assetId: asset.id });
    res.json({ ok: true, permanent: false });
  });

  app.post('/api/v1/assets/:id/restore', (req, res) => {
    const existing = db.prepare('SELECT id FROM assets WHERE id = ?').get(req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: 'Asset not found' });

    db.prepare(
      'UPDATE assets SET is_trashed = 0, trashed_at = NULL, updated_at = ? WHERE id = ?'
    ).run(Date.now(), req.params.id);
    broadcastUpdate('asset-restored', { assetId: req.params.id });
    res.json({ ok: true, asset: store.getAssetById(req.params.id) });
  });

  app.post('/api/v1/trash/empty', (req, res) => {
    const trashed = store.listAssets({ view: 'trash' });
    for (const asset of trashed) {
      for (const img of asset.images) {
        media.deleteMediaFiles(img.filename, img.thumbFilename);
      }
      db.prepare('DELETE FROM assets WHERE id = ?').run(asset.id);
    }
    broadcastUpdate('trash-emptied', { count: trashed.length });
    res.json({ ok: true, deletedCount: trashed.length });
  });

  // ==========================================
  // Folders CRUD
  // ==========================================
  app.get('/api/v1/folders', (req, res) => {
    res.json({
      ok: true,
      folders: store.listFolders(),
      activeFolderId: store.getSetting('active_folder_id', '') || null,
      lastExtensionFolderId: store.getSetting('last_extension_folder_id', '') || null,
    });
  });

  app.post('/api/v1/folders', (req, res) => {
    const { name, parentId = null, color = '', icon = '', description = '' } = req.body || {};
    if (!name || !String(name).trim()) {
      return res.status(400).json({ ok: false, error: 'Folder name is required' });
    }
    const now = Date.now();
    const id = `fld_${nanoid(10)}`;
    const maxSort = db
      .prepare('SELECT COALESCE(MAX(sort_order), -1) as m FROM folders')
      .get().m;

    db.prepare(`
      INSERT INTO folders (id, name, parent_id, color, icon, description, sort_order, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, String(name).trim(), parentId || null, color, icon, description, maxSort + 1, now, now);

    broadcastUpdate('folder-created', { folderId: id });
    res.status(201).json({
      ok: true,
      folder: store.listFolders().find((f) => f.id === id),
      folders: store.listFolders(),
    });
  });

  app.patch('/api/v1/folders/:id', (req, res) => {
    const existing = db.prepare('SELECT * FROM folders WHERE id = ?').get(req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: 'Folder not found' });

    const { name, parentId, color, icon, description, sortOrder } = req.body || {};
    const fields = [];
    const params = [];

    if (name !== undefined && String(name).trim()) {
      fields.push('name = ?');
      params.push(String(name).trim());
    }
    if (parentId !== undefined && parentId !== req.params.id) {
      fields.push('parent_id = ?');
      params.push(parentId || null);
    }
    if (color !== undefined) {
      fields.push('color = ?');
      params.push(String(color));
    }
    if (icon !== undefined) {
      fields.push('icon = ?');
      params.push(String(icon));
    }
    if (description !== undefined) {
      fields.push('description = ?');
      params.push(String(description));
    }
    if (sortOrder !== undefined) {
      fields.push('sort_order = ?');
      params.push(Number(sortOrder) || 0);
    }

    fields.push('updated_at = ?');
    params.push(Date.now());
    params.push(req.params.id);

    db.prepare(`UPDATE folders SET ${fields.join(', ')} WHERE id = ?`).run(...params);
    broadcastUpdate('folder-updated', { folderId: req.params.id });
    res.json({
      ok: true,
      folder: store.listFolders().find((f) => f.id === req.params.id),
      folders: store.listFolders(),
    });
  });

  app.delete('/api/v1/folders/:id', (req, res) => {
    const existing = db.prepare('SELECT * FROM folders WHERE id = ?').get(req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: 'Folder not found' });

    // Re-parent children and assets safely
    db.prepare('UPDATE folders SET parent_id = ? WHERE parent_id = ?').run(
      existing.parent_id || null,
      existing.id
    );
    db.prepare('UPDATE assets SET folder_id = ? WHERE folder_id = ?').run(
      existing.parent_id || null,
      existing.id
    );
    db.prepare('DELETE FROM folders WHERE id = ?').run(existing.id);

    broadcastUpdate('folder-deleted', { folderId: existing.id });
    res.json({ ok: true, folders: store.listFolders() });
  });

  // ==========================================
  // Tags CRUD
  // ==========================================
  app.get('/api/v1/tags', (req, res) => {
    res.json({ ok: true, tags: store.listTags() });
  });

  app.post('/api/v1/tags', (req, res) => {
    const { name, color = '', groupName = '' } = req.body || {};
    const clean = String(name || '').trim().replace(/^#+/, '');
    if (!clean) return res.status(400).json({ ok: false, error: 'Tag name is required' });

    const existing = db.prepare('SELECT * FROM tags WHERE name = ? COLLATE NOCASE').get(clean);
    if (existing) {
      return res.json({
        ok: true,
        tag: store.listTags().find((t) => t.id === existing.id),
        tags: store.listTags(),
      });
    }

    const id = `tag_${nanoid(10)}`;
    db.prepare(
      'INSERT INTO tags (id, name, color, group_name, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(id, clean, color || store.pickTagColor(clean), groupName, Date.now());

    broadcastUpdate('tag-created', { tagId: id });
    res.status(201).json({
      ok: true,
      tag: store.listTags().find((t) => t.id === id),
      tags: store.listTags(),
    });
  });

  app.patch('/api/v1/tags/:id', (req, res) => {
    const existing = db.prepare('SELECT * FROM tags WHERE id = ?').get(req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: 'Tag not found' });

    const { name, color, groupName } = req.body || {};
    const fields = [];
    const params = [];
    if (name !== undefined && String(name).trim()) {
      fields.push('name = ?');
      params.push(String(name).trim().replace(/^#+/, ''));
    }
    if (color !== undefined) {
      fields.push('color = ?');
      params.push(String(color));
    }
    if (groupName !== undefined) {
      fields.push('group_name = ?');
      params.push(String(groupName));
    }
    if (fields.length > 0) {
      params.push(req.params.id);
      try {
        db.prepare(`UPDATE tags SET ${fields.join(', ')} WHERE id = ?`).run(...params);
      } catch (err) {
        return res.status(409).json({ ok: false, error: 'Tag name already exists' });
      }
    }

    broadcastUpdate('tag-updated', { tagId: req.params.id });
    res.json({ ok: true, tags: store.listTags() });
  });

  app.post('/api/v1/tags/merge', (req, res) => {
    const { sourceTagId, targetTagId } = req.body || {};
    if (!sourceTagId || !targetTagId || sourceTagId === targetTagId) {
      return res.status(400).json({ ok: false, error: 'Distinct sourceTagId and targetTagId required' });
    }
    const linked = db
      .prepare('SELECT asset_id FROM asset_tags WHERE tag_id = ?')
      .all(sourceTagId);
    const linkStmt = db.prepare(
      'INSERT OR IGNORE INTO asset_tags (asset_id, tag_id) VALUES (?, ?)'
    );
    for (const row of linked) {
      linkStmt.run(row.asset_id, targetTagId);
    }
    const linkedMedia = db
      .prepare('SELECT media_item_id FROM media_tags WHERE tag_id = ?')
      .all(sourceTagId);
    const mediaLinkStmt = db.prepare(
      'INSERT OR IGNORE INTO media_tags (media_item_id, tag_id) VALUES (?, ?)'
    );
    for (const row of linkedMedia) {
      mediaLinkStmt.run(row.media_item_id, targetTagId);
    }
    db.prepare('DELETE FROM tags WHERE id = ?').run(sourceTagId);

    broadcastUpdate('tag-merged', { sourceTagId, targetTagId });
    res.json({ ok: true, tags: store.listTags() });
  });

  app.delete('/api/v1/tags/:id', (req, res) => {
    db.prepare('DELETE FROM tags WHERE id = ?').run(req.params.id);
    broadcastUpdate('tag-deleted', { tagId: req.params.id });
    res.json({ ok: true, tags: store.listTags() });
  });

  // ==========================================
  // Freeform Infinite Canvas Layout Persistence
  // ==========================================
  app.get('/api/v1/canvas/:scope', (req, res) => {
    const rows = db
      .prepare('SELECT * FROM canvas_layouts WHERE scope = ?')
      .all(req.params.scope);
    const items = rows.map((r) => ({
      assetId: r.asset_id,
      x: r.x,
      y: r.y,
      width: r.width,
      zIndex: r.z_index,
      isExpanded: Boolean(r.is_expanded),
      spreadLayout: r.spread_layout,
      updatedAt: r.updated_at,
    }));
    res.json({ ok: true, scope: req.params.scope, items });
  });

  app.put('/api/v1/canvas/:scope', (req, res) => {
    const items = req.body?.items || [];
    if (!Array.isArray(items)) {
      return res.status(400).json({ ok: false, error: 'items array required' });
    }
    const now = Date.now();
    const upsert = db.prepare(`
      INSERT INTO canvas_layouts (scope, asset_id, x, y, width, z_index, is_expanded, spread_layout, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(scope, asset_id) DO UPDATE SET
        x = excluded.x,
        y = excluded.y,
        width = excluded.width,
        z_index = excluded.z_index,
        is_expanded = excluded.is_expanded,
        spread_layout = excluded.spread_layout,
        updated_at = excluded.updated_at
    `);

    for (const item of items) {
      if (!item?.assetId) continue;
      // Ensure asset exists before upserting (FK safety)
      const exists = db.prepare('SELECT 1 FROM assets WHERE id = ?').get(item.assetId);
      if (!exists) continue;
      upsert.run(
        req.params.scope,
        item.assetId,
        Number(item.x) || 0,
        Number(item.y) || 0,
        Number(item.width) || 220,
        Number(item.zIndex) || 1,
        item.isExpanded ? 1 : 0,
        item.spreadLayout || 'grid',
        now
      );
    }

    broadcastUpdate('canvas-updated', { scope: req.params.scope });
    res.json({ ok: true });
  });

  app.delete('/api/v1/canvas/:scope', (req, res) => {
    db.prepare('DELETE FROM canvas_layouts WHERE scope = ?').run(req.params.scope);
    broadcastUpdate('canvas-reset', { scope: req.params.scope });
    res.json({ ok: true });
  });

  // ==========================================
  // Built SPA static fallback (for production & iPhone LAN PWA!)
  // ==========================================
  if (webDistDir && fs.existsSync(webDistDir)) {
    app.use(express.static(webDistDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/media/')) {
        return next();
      }
      res.sendFile(path.join(webDistDir, 'index.html'));
    });
  }

  return { app, store, media, close: () => db.close() };
}
