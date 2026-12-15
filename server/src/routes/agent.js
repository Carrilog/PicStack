import express from 'express';
import fs from 'node:fs';
import path from 'node:path';

function parseTagList(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw.map((s) => String(s || '').trim()).filter(Boolean);
  if (typeof raw === 'string') {
    return raw
      .split(/[,，\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

/**
 * PicStack Agent API (/api/v1/agent/*)
 * Designed for future Vision AI Agents, MCP servers, and automated tagging/description pipelines.
 */
export function createAgentRouter({ store, media, broadcastUpdate, dataDir }) {
  const router = express.Router();
  const { db } = store;

  function enrichImagePaths(img) {
    return {
      ...img,
      originalPath: path.join(media.originalsDir, img.filename),
      thumbPath: path.join(media.thumbsDir, img.thumbFilename),
      fileEndpoint: `/api/v1/agent/images/${img.id}/file`,
      thumbEndpoint: `/api/v1/agent/images/${img.id}/file?variant=thumb`,
    };
  }

  function enrichAssetForAgent(asset) {
    return {
      ...asset,
      coverImage: asset.coverImage ? enrichImagePaths(asset.coverImage) : null,
      images: (asset.images || []).map(enrichImagePaths),
    };
  }

  // 1. Machine-readable discovery schema so any AI Agent knows how to use PicStack immediately
  router.get('/schema', (req, res) => {
    res.json({
      ok: true,
      name: 'PicStack Agent API',
      version: '1.1.0',
      schemaVersion: store.schemaVersion,
      dataDir,
      originalsDir: media.originalsDir,
      thumbsDir: media.thumbsDir,
      capabilities: [
        'inspect_library_queue',
        'read_image_binary_or_base64',
        'annotate_single_image',
        'annotate_group_asset',
        'manage_tags_and_folders',
        'structured_search',
      ],
      endpoints: [
        {
          method: 'GET',
          path: '/api/v1/agent/schema',
          description: 'Self-describing Agent API manifest & local storage paths',
        },
        {
          method: 'GET',
          path: '/api/v1/agent/queue',
          query: {
            scope: 'images | assets (default: images)',
            filter: 'unanalyzed | untagged | all (default: unanalyzed)',
            folderId: 'optional folder ID',
            limit: 'number (default: 20, max: 100)',
            offset: 'number (default: 0)',
          },
          description: 'List images or stacked groups awaiting AI inspection / tagging',
        },
        {
          method: 'GET',
          path: '/api/v1/agent/images/:imageId',
          query: { includeBase64: '1 to embed WebP thumb data URL for Vision LLMs' },
          description: 'Get full context, file paths, existing tags & AI metadata for one image',
        },
        {
          method: 'GET',
          path: '/api/v1/agent/images/:imageId/file',
          query: { variant: 'original | thumb (default: thumb)' },
          description: 'Fetch raw binary image bytes for multimodal inspection',
        },
        {
          method: 'POST',
          path: '/api/v1/agent/images/:imageId/annotate',
          body: {
            aiDescription: 'string (visual feature description)',
            aiMetadata: 'object (structured attributes: style, lighting, mood, subject, ...)',
            caption: 'optional string',
            addTags: 'string[] (appends per-image tags)',
            removeTags: 'string[]',
            replaceTags: 'optional string[] (overwrites per-image tags)',
            propagateTagsToAsset: 'boolean (optional, also adds tags to parent group/asset)',
            setAssetDescriptionIfEmpty: 'boolean (optional)',
          },
          description: 'Save AI visual analysis & per-image tags atomically',
        },
        {
          method: 'POST',
          path: '/api/v1/agent/assets/:assetId/annotate',
          body: {
            aiDescription: 'string (group/asset summary)',
            aiMetadata: 'object',
            title: 'optional string',
            description: 'optional string',
            addTags: 'string[]',
            removeTags: 'string[]',
            folderId: 'optional string | null',
            rating: 'optional 0..5',
            imageAnnotations: 'optional array of { imageId, aiDescription, aiMetadata, caption, addTags }',
          },
          description: 'Annotate an entire stacked group and optionally its individual photos in one call',
        },
        {
          method: 'POST',
          path: '/api/v1/agent/search',
          body: {
            search: 'string',
            tagNames: 'string[]',
            folderId: 'string',
            type: 'all | group | single',
            onlyUnanalyzed: 'boolean',
            color: '#RRGGBB',
            limit: 'number',
          },
          description: 'Structured search across assets, per-image tags, and AI descriptions',
        },
      ],
    });
  });

  // 2. Inspection queue for Agents (unanalyzed / untagged / all images or assets)
  router.get('/queue', (req, res) => {
    const scope = req.query.scope === 'assets' ? 'assets' : 'images';
    const filter = String(req.query.filter || 'unanalyzed');
    const folderId = req.query.folderId ? String(req.query.folderId) : null;
    const limit = Math.max(1, Math.min(100, Number(req.query.limit) || 20));
    const offset = Math.max(0, Number(req.query.offset) || 0);

    const assets = store.listAssets({
      view: 'all',
      folderId,
      sortBy: 'created_at',
      sortDir: 'desc',
    });

    if (scope === 'assets') {
      const filtered = assets.filter((a) => {
        if (filter === 'unanalyzed') return !a.aiAnalyzedAt;
        if (filter === 'untagged') return a.tags.length === 0;
        return true;
      });
      const slice = filtered.slice(offset, offset + limit).map(enrichAssetForAgent);
      return res.json({
        ok: true,
        scope: 'assets',
        filter,
        total: filtered.length,
        items: slice,
      });
    }

    // scope === 'images'
    const allImages = [];
    for (const asset of assets) {
      for (let idx = 0; idx < asset.images.length; idx++) {
        const img = asset.images[idx];
        if (filter === 'unanalyzed' && img.aiAnalyzedAt) continue;
        if (filter === 'untagged' && img.tags.length > 0) continue;
        allImages.push({
          ...enrichImagePaths(img),
          indexInGroup: idx,
          groupSize: asset.imageCount,
          assetTitle: asset.title,
          assetIsGroup: asset.isGroup,
          assetFolderId: asset.folderId,
          assetTags: asset.tags,
        });
      }
    }

    res.json({
      ok: true,
      scope: 'images',
      filter,
      total: allImages.length,
      items: allImages.slice(offset, offset + limit),
    });
  });

  // 3. Detailed single-image inspection payload (with optional inline base64 for Vision LLMs)
  router.get('/images/:imageId', (req, res) => {
    const found = store.getMediaItemById(req.params.imageId);
    if (!found) {
      return res.status(404).json({ ok: false, error: 'Image not found' });
    }
    const enriched = enrichImagePaths(found.image);
    let dataUrl = null;
    if (req.query.includeBase64 === '1' || req.query.includeBase64 === 'true') {
      const variant = req.query.variant === 'original' ? 'original' : 'thumb';
      const filePath = variant === 'original' ? enriched.originalPath : enriched.thumbPath;
      if (fs.existsSync(filePath)) {
        const buf = fs.readFileSync(filePath);
        const mime = variant === 'original' ? enriched.mimeType || 'image/jpeg' : 'image/webp';
        dataUrl = `data:${mime};base64,${buf.toString('base64')}`;
      }
    }

    res.json({
      ok: true,
      image: {
        ...enriched,
        ...(dataUrl ? { dataUrl } : {}),
      },
      asset: {
        id: found.asset.id,
        title: found.asset.title,
        description: found.asset.description,
        aiDescription: found.asset.aiDescription,
        aiMetadata: found.asset.aiMetadata,
        isGroup: found.asset.isGroup,
        imageCount: found.asset.imageCount,
        folderId: found.asset.folderId,
        tags: found.asset.tags,
        sourceUrl: found.asset.sourceUrl,
        author: found.asset.author,
      },
    });
  });

  // 4. Direct image binary stream for Vision Agents
  router.get('/images/:imageId/file', (req, res) => {
    const found = store.getMediaItemById(req.params.imageId);
    if (!found) return res.status(404).json({ ok: false, error: 'Image not found' });

    const variant = req.query.variant === 'original' ? 'original' : 'thumb';
    const filePath =
      variant === 'original'
        ? path.join(media.originalsDir, found.image.filename)
        : path.join(media.thumbsDir, found.image.thumbFilename);

    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ ok: false, error: 'Image file missing on disk' });
    }
    res.sendFile(filePath);
  });

  // 5. Atomic single-image Agent annotation (visual features + per-image tags)
  router.post('/images/:imageId/annotate', (req, res) => {
    const found = store.getMediaItemById(req.params.imageId);
    if (!found) return res.status(404).json({ ok: false, error: 'Image not found' });

    const {
      aiDescription,
      aiMetadata,
      caption,
      addTags,
      removeTags,
      replaceTags,
      propagateTagsToAsset = false,
      setAssetDescriptionIfEmpty = false,
    } = req.body || {};

    const now = Date.now();
    const fields = ['ai_analyzed_at = ?'];
    const params = [now];

    if (aiDescription !== undefined) {
      fields.push('ai_description = ?');
      params.push(String(aiDescription));
    }
    if (aiMetadata !== undefined && typeof aiMetadata === 'object' && aiMetadata !== null) {
      const merged = { ...(found.image.aiMetadata || {}), ...aiMetadata };
      fields.push('ai_metadata = ?');
      params.push(JSON.stringify(merged));
    }
    if (caption !== undefined) {
      fields.push('caption = ?');
      params.push(String(caption));
    }

    params.push(found.image.id);
    db.prepare(`UPDATE media_items SET ${fields.join(', ')} WHERE id = ?`).run(...params);

    if (Array.isArray(replaceTags)) {
      store.setMediaTags(found.image.id, parseTagList(replaceTags));
    } else {
      const toAdd = parseTagList(addTags);
      const toRemove = parseTagList(removeTags);
      if (toAdd.length > 0) {
        store.addMediaTags(found.image.id, toAdd);
        if (propagateTagsToAsset) {
          store.addAssetTags(found.asset.id, toAdd);
        }
      }
      if (toRemove.length > 0) {
        store.removeMediaTags(found.image.id, toRemove);
      }
    }

    if (setAssetDescriptionIfEmpty && aiDescription && !found.asset.description) {
      db.prepare('UPDATE assets SET description = ?, updated_at = ? WHERE id = ?').run(
        String(aiDescription),
        now,
        found.asset.id
      );
    } else {
      db.prepare('UPDATE assets SET updated_at = ? WHERE id = ?').run(now, found.asset.id);
    }

    const updated = store.getMediaItemById(found.image.id);
    broadcastUpdate('agent-image-annotated', {
      assetId: found.asset.id,
      imageId: found.image.id,
    });

    res.json({
      ok: true,
      image: enrichImagePaths(updated.image),
      asset: enrichAssetForAgent(updated.asset),
    });
  });

  // 6. Atomic asset/group-level Agent annotation (supports bulk annotating member photos too)
  router.post('/assets/:assetId/annotate', (req, res) => {
    const existing = store.getAssetById(req.params.assetId);
    if (!existing) return res.status(404).json({ ok: false, error: 'Asset not found' });

    const {
      aiDescription,
      aiMetadata,
      title,
      description,
      addTags,
      removeTags,
      replaceTags,
      folderId,
      rating,
      imageAnnotations,
    } = req.body || {};

    const now = Date.now();
    const fields = ['ai_analyzed_at = ?', 'updated_at = ?'];
    const params = [now, now];

    if (aiDescription !== undefined) {
      fields.push('ai_description = ?');
      params.push(String(aiDescription));
    }
    if (aiMetadata !== undefined && typeof aiMetadata === 'object' && aiMetadata !== null) {
      const merged = { ...(existing.aiMetadata || {}), ...aiMetadata };
      fields.push('ai_metadata = ?');
      params.push(JSON.stringify(merged));
    }
    if (title !== undefined && String(title).trim()) {
      fields.push('title = ?');
      params.push(String(title).trim());
    }
    if (description !== undefined) {
      fields.push('description = ?');
      params.push(String(description));
    }
    if (folderId !== undefined) {
      let fid = folderId || null;
      if (fid && !db.prepare('SELECT 1 FROM folders WHERE id = ?').get(fid)) fid = null;
      fields.push('folder_id = ?');
      params.push(fid);
    }
    if (rating !== undefined) {
      fields.push('rating = ?');
      params.push(Math.max(0, Math.min(5, Number(rating) || 0)));
    }

    params.push(existing.id);
    db.prepare(`UPDATE assets SET ${fields.join(', ')} WHERE id = ?`).run(...params);

    if (Array.isArray(replaceTags)) {
      store.setAssetTags(existing.id, parseTagList(replaceTags));
    } else {
      const toAdd = parseTagList(addTags);
      const toRemove = parseTagList(removeTags);
      if (toAdd.length > 0) store.addAssetTags(existing.id, toAdd);
      if (toRemove.length > 0) store.removeAssetTags(existing.id, toRemove);
    }

    // Optional per-image annotations inside this group
    if (Array.isArray(imageAnnotations)) {
      const validIds = new Set(existing.images.map((i) => i.id));
      for (const ann of imageAnnotations) {
        if (!ann?.imageId || !validIds.has(ann.imageId)) continue;
        const mFields = ['ai_analyzed_at = ?'];
        const mParams = [now];
        if (ann.aiDescription !== undefined) {
          mFields.push('ai_description = ?');
          mParams.push(String(ann.aiDescription));
        }
        if (ann.aiMetadata && typeof ann.aiMetadata === 'object') {
          mFields.push('ai_metadata = ?');
          mParams.push(JSON.stringify(ann.aiMetadata));
        }
        if (ann.caption !== undefined) {
          mFields.push('caption = ?');
          mParams.push(String(ann.caption));
        }
        mParams.push(ann.imageId);
        db.prepare(`UPDATE media_items SET ${mFields.join(', ')} WHERE id = ?`).run(...mParams);

        const mAdd = parseTagList(ann.addTags);
        const mRemove = parseTagList(ann.removeTags);
        if (mAdd.length > 0) store.addMediaTags(ann.imageId, mAdd);
        if (mRemove.length > 0) store.removeMediaTags(ann.imageId, mRemove);
      }
    }

    const updated = store.getAssetById(existing.id);
    broadcastUpdate('agent-asset-annotated', { assetId: existing.id });
    res.json({ ok: true, asset: enrichAssetForAgent(updated) });
  });

  // 7. Structured search endpoint for Agents
  router.post('/search', (req, res) => {
    const {
      search = '',
      tagNames = [],
      folderId = null,
      type = 'all',
      color = '',
      onlyUnanalyzed = false,
      limit = 50,
    } = req.body || {};

    let tagIds = [];
    if (Array.isArray(tagNames) && tagNames.length > 0) {
      const findTag = db.prepare('SELECT id FROM tags WHERE name = ? COLLATE NOCASE');
      for (const name of tagNames) {
        const row = findTag.get(String(name || '').trim().replace(/^#+/, ''));
        if (!row) {
          return res.json({ ok: true, total: 0, assets: [] });
        }
        tagIds.push(row.id);
      }
    }

    let results = store.listAssets({
      view: 'all',
      folderId,
      tagIds,
      search,
      type,
      color,
    });

    if (onlyUnanalyzed) {
      results = results.filter((a) => !a.aiAnalyzedAt);
    }

    const capped = results
      .slice(0, Math.max(1, Math.min(200, Number(limit) || 50)))
      .map(enrichAssetForAgent);

    res.json({
      ok: true,
      total: results.length,
      assets: capped,
    });
  });

  return router;
}
