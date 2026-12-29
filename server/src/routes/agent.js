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

function cleanShortText(val, fallback = '') {
  const s = String(val ?? '').trim();
  return s || fallback;
}

/**
 * PicStack Agent API (/api/v1/agent/*) v1.2
 * Designed for multi-Agent / Vision LLM workflows with explicit AI-tagging state tracking,
 * overwrite protection (force: false by default), and live taxonomy discovery.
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

  // 1. Machine-readable discovery schema & multi-agent tagging protocol
  router.get('/schema', (req, res) => {
    res.json({
      ok: true,
      name: 'PicStack Agent API',
      version: '1.2.0',
      schemaVersion: store.schemaVersion,
      dataDir,
      originalsDir: media.originalsDir,
      thumbsDir: media.thumbsDir,
      capabilities: [
        'tagging_status_tracking',
        'idempotent_overwrite_guard',
        'taxonomy_discovery',
        'asset_rating_and_scoring',
        'inspect_library_queue',
        'read_image_binary_or_base64',
        'annotate_single_image',
        'annotate_group_asset',
        'manage_tags_and_folders',
        'structured_search',
      ],
      taggingProtocol: {
        defaultBehavior: 'skip_already_tagged',
        overwriteParam: 'force',
        overwriteStatusCode: 409,
        recommendedTagVersion: 'v1',
        rules: [
          'Always call GET /api/v1/agent/tagging-status or GET /api/v1/agent/queue?scope=images&filter=needs_tagging before tagging so already AI-tagged photos are skipped.',
          'Never re-tag any image with aiTagged=true or asset with taggingStatus="tagged" unless the user explicitly asks to re-tag or refresh existing tags.',
          'POST annotate endpoints reject overwriting already AI-tagged items with HTTP 409 (reason: "already_tagged") by default. Only pass force: true when the user explicitly requests re-tagging.',
          'Call GET /api/v1/agent/taxonomy first and reuse existing standardized tag groups and names instead of inventing duplicate synonyms.',
          'For stacked groups (isGroup=true), inspect and tag EVERY individual member image independently in addition to setting group-level summary tags.',
          'For scoring/rating (1-5 stars), fetch GET /api/v1/agent/queue?scope=assets&filter=unrated and submit via POST /api/v1/agent/assets/:assetId/rate (default force: false skips already-rated assets with HTTP 409).',
        ],
      },
      endpoints: [
        {
          method: 'GET',
          path: '/api/v1/agent/schema',
          description: 'Self-describing Agent API manifest, local storage paths & multi-agent tagging protocol',
        },
        {
          method: 'GET',
          path: '/api/v1/agent/tagging-status',
          description: 'Library-wide AI tagging progress summary (tagged vs pending counts, versions, and pending IDs)',
        },
        {
          method: 'POST',
          path: '/api/v1/agent/tagging-status/check',
          body: {
            assetIds: 'optional string[]',
            imageIds: 'optional string[]',
          },
          description: 'Batch check whether specific assets or images are already AI-tagged before inspecting/re-tagging',
        },
        {
          method: 'GET',
          path: '/api/v1/agent/taxonomy',
          description: 'Return the live standardized tag vocabulary grouped by dimension (groupName, color, usage count)',
        },
        {
          method: 'GET',
          path: '/api/v1/agent/queue',
          query: {
            scope: 'images | assets (default: images)',
            filter: 'needs_tagging | already_tagged | unrated | rated | unanalyzed | untagged | all (default: needs_tagging)',
            folderId: 'optional folder ID',
            excludeTagVersion: 'optional tag version to skip (e.g. v1)',
            limit: 'number (default: 50, max: 200)',
            offset: 'number (default: 0)',
          },
          description: 'List images or stacked groups awaiting AI tagging / rating / analysis',
        },
        {
          method: 'GET',
          path: '/api/v1/agent/images/:imageId',
          query: { includeBase64: '1 to embed WebP thumb data URL for Vision LLMs' },
          description: 'Get full context, AI tagging status (aiTagged/aiTaggedAt/aiTaggedBy/aiTagVersion), file paths & existing tags',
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
            force: 'boolean (default: false; must be true to overwrite an already AI-tagged image, otherwise returns 409)',
            taggedBy: 'optional string (agent identifier, e.g. antigravity)',
            tagVersion: 'optional string (taxonomy version, default: v1)',
            markTagged: 'optional boolean (defaults to true when tags are written)',
            resetTagStatus: 'optional boolean (requires force: true; clears aiTaggedAt back to null)',
          },
          description: 'Save AI visual analysis & per-image tags atomically with overwrite protection',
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
            replaceTags: 'optional string[]',
            folderId: 'optional string | null',
            rating: 'optional 0..5',
            force: 'boolean (default: false; skips already AI-tagged asset/images unless true)',
            taggedBy: 'optional string (agent identifier)',
            tagVersion: 'optional string (default: v1)',
            markTagged: 'optional boolean',
            resetTagStatus: 'optional boolean (requires force: true)',
            imageAnnotations: 'optional array of { imageId, aiDescription, aiMetadata, caption, addTags, removeTags, replaceTags, force, markTagged }',
          },
          description: 'Annotate an entire stacked group and optionally its individual photos with overwrite protection',
        },
        {
          method: 'POST',
          path: '/api/v1/agent/assets/:assetId/rate',
          body: {
            rating: 'integer 0..5 (required; 1-5 stars to score, 0 to clear with force: true)',
            scoreReason: 'optional string explaining the rating rationale',
            scoreDimensions: 'optional object of sub-scores (e.g. { lighting: 5, composition: 4.5, pose: 5 })',
            ratedBy: 'optional string (agent identifier, default: agent)',
            force: 'boolean (default: false; must be true to overwrite an already-rated asset, otherwise returns 409)',
          },
          description: 'Score/rate an asset (0-5 stars) without touching existing tags, with overwrite protection',
        },
        {
          method: 'POST',
          path: '/api/v1/agent/search',
          body: {
            search: 'string',
            searchScope: 'optional title | tags | title_tags | all (default: all)',
            searchByColor: 'optional boolean (default: false; enables color-keyword pixel matching and color-tone tag matching)',
            tagNames: 'string[]',
            folderId: 'string',
            type: 'all | group | single',
            onlyUnanalyzed: 'boolean',
            taggingStatus: 'optional needs_tagging | untagged | partial | tagged',
            color: '#RRGGBB',
            limit: 'number',
          },
          description: 'Structured search across assets, per-image tags, AI tagging status, and AI descriptions',
        },
      ],
    });
  });

  // 2. Library-wide AI tagging status overview
  router.get('/tagging-status', (req, res) => {
    const folderId = req.query.folderId ? String(req.query.folderId) : null;
    const assets = store.listAssets({
      view: 'all',
      folderId,
      sortBy: 'created_at',
      sortDir: 'desc',
    });

    let taggedAssets = 0;
    let partiallyTaggedAssets = 0;
    let untaggedAssets = 0;
    let ratedAssets = 0;
    let totalImages = 0;
    let taggedImages = 0;
    const pendingAssetIds = [];
    const pendingImageIds = [];
    const tagVersionDistribution = {};
    const taggedByDistribution = {};

    for (const a of assets) {
      if ((a.rating || 0) > 0) ratedAssets++;
      if (a.taggingStatus === 'tagged') {
        taggedAssets++;
      } else if (a.taggingStatus === 'partial') {
        partiallyTaggedAssets++;
        pendingAssetIds.push(a.id);
      } else {
        untaggedAssets++;
        pendingAssetIds.push(a.id);
      }

      for (const img of a.images) {
        totalImages++;
        if (img.aiTagged) {
          taggedImages++;
          const ver = img.aiTagVersion || 'unversioned';
          tagVersionDistribution[ver] = (tagVersionDistribution[ver] || 0) + 1;
          const by = img.aiTaggedBy || 'unknown';
          taggedByDistribution[by] = (taggedByDistribution[by] || 0) + 1;
        } else {
          pendingImageIds.push(img.id);
        }
      }
    }

    res.json({
      ok: true,
      folderId,
      summary: {
        totalAssets: assets.length,
        taggedAssets,
        partiallyTaggedAssets,
        untaggedAssets,
        pendingAssets: partiallyTaggedAssets + untaggedAssets,
        ratedAssets,
        unratedAssets: assets.length - ratedAssets,
        totalImages,
        taggedImages,
        pendingImages: totalImages - taggedImages,
      },
      tagVersionDistribution,
      taggedByDistribution,
      pendingAssetIds: pendingAssetIds.slice(0, 500),
      pendingImageIds: pendingImageIds.slice(0, 1000),
      nextQueueEndpoints: {
        pendingImages: '/api/v1/agent/queue?scope=images&filter=needs_tagging',
        pendingAssets: '/api/v1/agent/queue?scope=assets&filter=needs_tagging',
        unratedAssets: '/api/v1/agent/queue?scope=assets&filter=unrated',
      },
    });
  });

  // 3. Batch check tagging status by assetIds / imageIds
  router.post('/tagging-status/check', (req, res) => {
    const assetIds = Array.isArray(req.body?.assetIds) ? [...new Set(req.body.assetIds.map(String))] : [];
    const imageIds = Array.isArray(req.body?.imageIds) ? [...new Set(req.body.imageIds.map(String))] : [];

    const assetsStatus = {};
    const alreadyTaggedAssetIds = [];
    const pendingAssetIds = [];
    const notFoundAssetIds = [];

    for (const id of assetIds) {
      const a = store.getAssetById(id);
      if (!a || a.isTrashed) {
        notFoundAssetIds.push(id);
        continue;
      }
      assetsStatus[id] = {
        aiTagged: a.aiTagged,
        aiTaggedAt: a.aiTaggedAt,
        aiTaggedBy: a.aiTaggedBy,
        aiTagVersion: a.aiTagVersion,
        taggingStatus: a.taggingStatus,
        taggedImageCount: a.taggedImageCount,
        pendingImageCount: a.pendingImageCount,
        existingTags: a.tags.map((t) => t.name),
      };
      if (a.taggingStatus === 'tagged') {
        alreadyTaggedAssetIds.push(id);
      } else {
        pendingAssetIds.push(id);
      }
    }

    const imagesStatus = {};
    const alreadyTaggedImageIds = [];
    const pendingImageIds = [];
    const notFoundImageIds = [];

    for (const id of imageIds) {
      const found = store.getMediaItemById(id);
      if (!found || found.asset.isTrashed) {
        notFoundImageIds.push(id);
        continue;
      }
      const img = found.image;
      imagesStatus[id] = {
        assetId: found.asset.id,
        aiTagged: img.aiTagged,
        aiTaggedAt: img.aiTaggedAt,
        aiTaggedBy: img.aiTaggedBy,
        aiTagVersion: img.aiTagVersion,
        existingTags: img.tags.map((t) => t.name),
        assetTags: found.asset.tags.map((t) => t.name),
      };
      if (img.aiTagged) {
        alreadyTaggedImageIds.push(id);
      } else {
        pendingImageIds.push(id);
      }
    }

    res.json({
      ok: true,
      alreadyTaggedAssetIds,
      pendingAssetIds,
      notFoundAssetIds,
      alreadyTaggedImageIds,
      pendingImageIds,
      notFoundImageIds,
      assets: assetsStatus,
      images: imagesStatus,
    });
  });

  // 4. Live standardized taxonomy discovery
  router.get('/taxonomy', (req, res) => {
    const tags = store.listTags();
    const groupMap = new Map();
    for (const t of tags) {
      const gName = t.groupName || '未分组';
      if (!groupMap.has(gName)) {
        groupMap.set(gName, {
          groupName: gName,
          color: t.color || '',
          tags: [],
        });
      }
      groupMap.get(gName).tags.push({
        id: t.id,
        name: t.name,
        color: t.color,
        count: t.count,
      });
    }

    const groups = [...groupMap.values()].map((g) => ({
      ...g,
      tagCount: g.tags.length,
    }));

    res.json({
      ok: true,
      totalTags: tags.length,
      groupCount: groups.length,
      groups,
      allTagNames: tags.map((t) => t.name),
    });
  });

  // 5. Inspection queue for Agents (needs_tagging / already_tagged / unanalyzed / untagged / all)
  router.get('/queue', (req, res) => {
    const scope = req.query.scope === 'assets' ? 'assets' : 'images';
    const filter = String(req.query.filter || 'needs_tagging');
    const folderId = req.query.folderId ? String(req.query.folderId) : null;
    const excludeTagVersion = req.query.excludeTagVersion ? String(req.query.excludeTagVersion).trim() : '';
    const limit = Math.max(1, Math.min(200, Number(req.query.limit) || 50));
    const offset = Math.max(0, Number(req.query.offset) || 0);

    const assets = store.listAssets({
      view: 'all',
      folderId,
      sortBy: 'created_at',
      sortDir: 'desc',
    });

    if (scope === 'assets') {
      const filtered = assets.filter((a) => {
        if (excludeTagVersion && a.aiTagVersion === excludeTagVersion && a.pendingImageCount === 0) {
          return false;
        }
        if (filter === 'needs_tagging') return a.taggingStatus !== 'tagged';
        if (filter === 'already_tagged') return a.taggingStatus === 'tagged';
        if (filter === 'unrated') return (a.rating || 0) === 0;
        if (filter === 'rated') return (a.rating || 0) > 0;
        if (filter === 'unanalyzed') {
          return !a.aiAnalyzedAt || a.images.some((img) => !img.aiAnalyzedAt);
        }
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
        if (excludeTagVersion && img.aiTagVersion === excludeTagVersion) continue;
        if (filter === 'needs_tagging' && img.aiTagged) continue;
        if (filter === 'already_tagged' && !img.aiTagged) continue;
        if (filter === 'unrated' && (asset.rating || 0) > 0) continue;
        if (filter === 'rated' && (asset.rating || 0) === 0) continue;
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
          assetAiTagged: asset.aiTagged,
          assetTaggingStatus: asset.taggingStatus,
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

  // 6. Detailed single-image inspection payload (with optional inline base64 for Vision LLMs)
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
        aiTagged: found.asset.aiTagged,
        aiTaggedAt: found.asset.aiTaggedAt,
        aiTaggedBy: found.asset.aiTaggedBy,
        aiTagVersion: found.asset.aiTagVersion,
        taggingStatus: found.asset.taggingStatus,
        taggedImageCount: found.asset.taggedImageCount,
        pendingImageCount: found.asset.pendingImageCount,
        isGroup: found.asset.isGroup,
        imageCount: found.asset.imageCount,
        folderId: found.asset.folderId,
        tags: found.asset.tags,
        sourceUrl: found.asset.sourceUrl,
        author: found.asset.author,
      },
    });
  });

  // 7. Direct image binary stream for Vision Agents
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

  // 8. Atomic single-image Agent annotation (visual features + per-image tags + overwrite guard)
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
      force = false,
      taggedBy,
      tagVersion,
      markTagged,
      resetTagStatus = false,
    } = req.body || {};

    // Overwrite protection: never re-tag an already AI-tagged image unless force: true
    if (found.image.aiTagged && !force) {
      return res.status(409).json({
        ok: false,
        skipped: true,
        reason: 'already_tagged',
        message:
          'Image is already AI-tagged. Skip re-tagging unless the user explicitly requested it (pass force: true).',
        imageId: found.image.id,
        assetId: found.asset.id,
        aiTagged: true,
        aiTaggedAt: found.image.aiTaggedAt,
        aiTaggedBy: found.image.aiTaggedBy,
        aiTagVersion: found.image.aiTagVersion,
        existingTags: found.image.tags.map((t) => t.name),
      });
    }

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

    const cleanReplace = Array.isArray(replaceTags) ? parseTagList(replaceTags) : null;
    const toAdd = parseTagList(addTags);
    const toRemove = parseTagList(removeTags);
    const wroteTags = (cleanReplace && cleanReplace.length > 0) || toAdd.length > 0;
    const shouldMarkTagged =
      !resetTagStatus && (markTagged === true || (markTagged !== false && wroteTags));

    const resolvedTaggedBy = cleanShortText(taggedBy, found.image.aiTaggedBy || 'agent');
    const resolvedTagVersion = cleanShortText(tagVersion, found.image.aiTagVersion || 'v1');

    if (resetTagStatus) {
      fields.push('ai_tagged_at = NULL', "ai_tagged_by = ''", "ai_tag_version = ''");
    } else if (shouldMarkTagged) {
      fields.push('ai_tagged_at = ?', 'ai_tagged_by = ?', 'ai_tag_version = ?');
      params.push(now, resolvedTaggedBy, resolvedTagVersion);
    }

    params.push(found.image.id);
    db.prepare(`UPDATE media_items SET ${fields.join(', ')} WHERE id = ?`).run(...params);

    if (cleanReplace !== null) {
      store.setMediaTags(found.image.id, cleanReplace);
      if (propagateTagsToAsset && cleanReplace.length > 0) {
        store.addAssetTags(found.asset.id, cleanReplace);
      }
    } else {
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

    const assetFields = ['updated_at = ?'];
    const assetParams = [now];
    if (setAssetDescriptionIfEmpty && aiDescription && !found.asset.description) {
      assetFields.push('description = ?');
      assetParams.push(String(aiDescription));
    }
    // Keep single-image asset tagging status in sync when annotated via image endpoint
    if (!found.asset.isGroup && found.asset.imageCount === 1) {
      if (resetTagStatus) {
        assetFields.push('ai_tagged_at = NULL', "ai_tagged_by = ''", "ai_tag_version = ''");
      } else if (shouldMarkTagged && (propagateTagsToAsset || !found.asset.aiTagged)) {
        assetFields.push('ai_tagged_at = ?', 'ai_tagged_by = ?', 'ai_tag_version = ?');
        assetParams.push(now, resolvedTaggedBy, resolvedTagVersion);
      }
    }
    assetParams.push(found.asset.id);
    db.prepare(`UPDATE assets SET ${assetFields.join(', ')} WHERE id = ?`).run(...assetParams);

    const updated = store.getMediaItemById(found.image.id);
    broadcastUpdate('agent-image-annotated', {
      assetId: found.asset.id,
      imageId: found.image.id,
    });

    res.json({
      ok: true,
      skipped: false,
      image: enrichImagePaths(updated.image),
      asset: enrichAssetForAgent(updated.asset),
    });
  });

  // 9. Atomic asset/group-level Agent annotation (with overwrite guard & smart partial-group support)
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
      force = false,
      taggedBy,
      tagVersion,
      markTagged,
      resetTagStatus = false,
    } = req.body || {};

    const imgById = new Map(existing.images.map((i) => [i.id, i]));
    const annsList = Array.isArray(imageAnnotations)
      ? imageAnnotations.filter((ann) => ann?.imageId && imgById.has(ann.imageId))
      : [];

    const hasPendingImageAnns = annsList.some((ann) => {
      const targetImg = imgById.get(ann.imageId);
      const effectiveImgForce = ann.force !== undefined ? Boolean(ann.force) : Boolean(force);
      return !targetImg.aiTagged || effectiveImgForce;
    });

    // Overwrite protection: if asset is already AI-tagged and force !== true and no new untagged member images to process
    if (existing.aiTagged && !force && !hasPendingImageAnns) {
      return res.status(409).json({
        ok: false,
        skipped: true,
        reason: 'already_tagged',
        message:
          'Asset is already AI-tagged. Skip re-tagging unless the user explicitly requested it (pass force: true).',
        assetId: existing.id,
        taggingStatus: existing.taggingStatus,
        aiTagged: true,
        aiTaggedAt: existing.aiTaggedAt,
        aiTaggedBy: existing.aiTaggedBy,
        aiTagVersion: existing.aiTagVersion,
        taggedImageCount: existing.taggedImageCount,
        pendingImageCount: existing.pendingImageCount,
        existingTags: existing.tags.map((t) => t.name),
      });
    }

    const now = Date.now();
    const resolvedTaggedBy = cleanShortText(taggedBy, existing.aiTaggedBy || 'agent');
    const resolvedTagVersion = cleanShortText(tagVersion, existing.aiTagVersion || 'v1');

    const skipAssetLevel = existing.aiTagged && !force;
    const cleanReplace = Array.isArray(replaceTags) ? parseTagList(replaceTags) : null;
    const toAdd = parseTagList(addTags);
    const toRemove = parseTagList(removeTags);
    const wroteAssetTags = (cleanReplace && cleanReplace.length > 0) || toAdd.length > 0;
    const shouldMarkAssetTagged =
      !resetTagStatus && (markTagged === true || (markTagged !== false && wroteAssetTags));

    if (!skipAssetLevel) {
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

      if (resetTagStatus) {
        fields.push('ai_tagged_at = NULL', "ai_tagged_by = ''", "ai_tag_version = ''");
      } else if (shouldMarkAssetTagged) {
        fields.push('ai_tagged_at = ?', 'ai_tagged_by = ?', 'ai_tag_version = ?');
        params.push(now, resolvedTaggedBy, resolvedTagVersion);
      }

      params.push(existing.id);
      db.prepare(`UPDATE assets SET ${fields.join(', ')} WHERE id = ?`).run(...params);

      if (cleanReplace !== null) {
        store.setAssetTags(existing.id, cleanReplace);
      } else {
        if (toAdd.length > 0) store.addAssetTags(existing.id, toAdd);
        if (toRemove.length > 0) store.removeAssetTags(existing.id, toRemove);
      }
    } else {
      db.prepare('UPDATE assets SET updated_at = ? WHERE id = ?').run(now, existing.id);
    }

    // Optional per-image annotations inside this group (each image enforces its own overwrite guard)
    const annotatedImageIds = [];
    const skippedImageIds = [];

    for (const ann of annsList) {
      const targetImg = imgById.get(ann.imageId);
      const effectiveImgForce = ann.force !== undefined ? Boolean(ann.force) : Boolean(force);
      if (targetImg.aiTagged && !effectiveImgForce) {
        skippedImageIds.push(ann.imageId);
        continue;
      }

      const mFields = ['ai_analyzed_at = ?'];
      const mParams = [now];
      if (ann.aiDescription !== undefined) {
        mFields.push('ai_description = ?');
        mParams.push(String(ann.aiDescription));
      }
      if (ann.aiMetadata && typeof ann.aiMetadata === 'object') {
        const mergedImgMeta = { ...(targetImg.aiMetadata || {}), ...ann.aiMetadata };
        mFields.push('ai_metadata = ?');
        mParams.push(JSON.stringify(mergedImgMeta));
      }
      if (ann.caption !== undefined) {
        mFields.push('caption = ?');
        mParams.push(String(ann.caption));
      }

      const mReplace = Array.isArray(ann.replaceTags) ? parseTagList(ann.replaceTags) : null;
      const mAdd = parseTagList(ann.addTags);
      const mRemove = parseTagList(ann.removeTags);
      const imgWroteTags = (mReplace && mReplace.length > 0) || mAdd.length > 0;
      const imgReset = Boolean(ann.resetTagStatus ?? resetTagStatus);
      const shouldMarkImgTagged =
        !imgReset &&
        (ann.markTagged === true ||
          (ann.markTagged !== false && (imgWroteTags || (existing.images.length === 1 && shouldMarkAssetTagged))));

      const imgTaggedBy = cleanShortText(ann.taggedBy, resolvedTaggedBy);
      const imgTagVersion = cleanShortText(ann.tagVersion, resolvedTagVersion);

      if (imgReset) {
        mFields.push('ai_tagged_at = NULL', "ai_tagged_by = ''", "ai_tag_version = ''");
      } else if (shouldMarkImgTagged) {
        mFields.push('ai_tagged_at = ?', 'ai_tagged_by = ?', 'ai_tag_version = ?');
        mParams.push(now, imgTaggedBy, imgTagVersion);
      }

      mParams.push(ann.imageId);
      db.prepare(`UPDATE media_items SET ${mFields.join(', ')} WHERE id = ?`).run(...mParams);

      if (mReplace !== null) {
        store.setMediaTags(ann.imageId, mReplace);
      } else {
        if (mAdd.length > 0) store.addMediaTags(ann.imageId, mAdd);
        if (mRemove.length > 0) store.removeMediaTags(ann.imageId, mRemove);
      }
      annotatedImageIds.push(ann.imageId);
    }

    // For single-image assets annotated at asset level without explicit imageAnnotations, sync tagging state to the lone image
    if (!skipAssetLevel && existing.images.length === 1 && annsList.length === 0) {
      const loneImg = existing.images[0];
      if (!loneImg.aiTagged || force) {
        const sFields = ['ai_analyzed_at = ?'];
        const sParams = [now];
        if (aiDescription !== undefined && (!loneImg.aiDescription || force)) {
          sFields.push('ai_description = ?');
          sParams.push(String(aiDescription));
        }
        if (resetTagStatus) {
          sFields.push('ai_tagged_at = NULL', "ai_tagged_by = ''", "ai_tag_version = ''");
        } else if (shouldMarkAssetTagged) {
          sFields.push('ai_tagged_at = ?', 'ai_tagged_by = ?', 'ai_tag_version = ?');
          sParams.push(now, resolvedTaggedBy, resolvedTagVersion);
        }
        sParams.push(loneImg.id);
        db.prepare(`UPDATE media_items SET ${sFields.join(', ')} WHERE id = ?`).run(...sParams);
        annotatedImageIds.push(loneImg.id);
      }
    }

    const updated = store.getAssetById(existing.id);
    broadcastUpdate('agent-asset-annotated', { assetId: existing.id });
    res.json({
      ok: true,
      assetSkipped: skipAssetLevel,
      annotatedImageIds,
      skippedImageIds,
      asset: enrichAssetForAgent(updated),
    });
  });

  // 10. Dedicated asset scoring/rating endpoint (decoupled from tag overwrite guard)
  router.post('/assets/:assetId/rate', (req, res) => {
    const existing = store.getAssetById(req.params.assetId);
    if (!existing) return res.status(404).json({ ok: false, error: 'Asset not found' });

    const {
      rating,
      scoreReason,
      scoreDimensions,
      ratedBy,
      force = false,
    } = req.body || {};

    if (rating === undefined || rating === null || Number.isNaN(Number(rating))) {
      return res.status(400).json({ ok: false, error: 'rating (0..5) is required' });
    }

    const normalizedRating = Math.max(0, Math.min(5, Math.round(Number(rating))));

    if ((existing.rating || 0) > 0 && !force) {
      return res.status(409).json({
        ok: false,
        skipped: true,
        reason: 'already_rated',
        message:
          'Asset is already rated. Skip re-scoring unless the user explicitly requested it (pass force: true).',
        assetId: existing.id,
        rating: existing.rating,
        scoring: existing.aiMetadata?.scoring || null,
      });
    }

    const now = Date.now();
    const scoringRecord = {
      rating: normalizedRating,
      ratedAt: now,
      ratedBy: cleanShortText(ratedBy, 'agent'),
      ...(scoreReason !== undefined ? { reason: String(scoreReason) } : {}),
      ...(scoreDimensions && typeof scoreDimensions === 'object' ? { dimensions: scoreDimensions } : {}),
    };

    const mergedMeta = {
      ...(existing.aiMetadata || {}),
      scoring: normalizedRating === 0 ? null : scoringRecord,
    };

    db.prepare('UPDATE assets SET rating = ?, ai_metadata = ?, updated_at = ? WHERE id = ?').run(
      normalizedRating,
      JSON.stringify(mergedMeta),
      now,
      existing.id
    );

    const updated = store.getAssetById(existing.id);
    broadcastUpdate('agent-asset-rated', { assetId: existing.id, rating: normalizedRating });
    res.json({
      ok: true,
      skipped: false,
      rating: updated.rating,
      scoring: updated.aiMetadata?.scoring || null,
      asset: enrichAssetForAgent(updated),
    });
  });

  // 11. Structured search endpoint for Agents
  router.post('/search', (req, res) => {
    const {
      search = '',
      searchScope = 'all',
      searchByColor = false,
      tagNames = [],
      folderId = null,
      type = 'all',
      color = '',
      onlyUnanalyzed = false,
      taggingStatus = '',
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
      searchScope,
      searchByColor,
      type,
      color,
    });

    if (onlyUnanalyzed) {
      results = results.filter((a) => !a.aiAnalyzedAt || a.images.some((i) => !i.aiAnalyzedAt));
    }

    if (taggingStatus) {
      const st = String(taggingStatus).trim().toLowerCase();
      if (st === 'needs_tagging') {
        results = results.filter((a) => a.taggingStatus !== 'tagged');
      } else if (st === 'untagged' || st === 'partial' || st === 'tagged') {
        results = results.filter((a) => a.taggingStatus === st);
      }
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
