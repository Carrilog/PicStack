import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { createApp } from '../src/app.js';

async function makeTestPng(r, g, b, width = 120, height = 160) {
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r, g, b },
    },
  })
    .png()
    .toBuffer();
}

test('PicStack API full lifecycle: groups, merge, split, dissolve, ingest, tags, folders, canvas, sync', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'picstack-test-'));
  const { app, close } = createApp({ dataDir: tempDir, port: 0 });

  const server = await new Promise((resolve) => {
    const srv = app.listen(0, '127.0.0.1', () => resolve(srv));
  });
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Health check & starter folders
    const healthRes = await fetch(`${baseUrl}/api/v1/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.ok, true);
    assert.equal(health.app, 'PicStack');

    const foldersRes = await fetch(`${baseUrl}/api/v1/folders`);
    const foldersData = await foldersRes.json();
    assert.ok(foldersData.folders.length >= 3);

    // 2. Create custom nested folder
    const createFolderRes = await fetch(`${baseUrl}/api/v1/folders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: '二摄', parentId: 'fld_portrait', color: '#F472B6' }),
    });
    assert.equal(createFolderRes.status, 201);
    const createdFolder = (await createFolderRes.json()).folder;
    assert.equal(createdFolder.name, '二摄');
    assert.equal(createdFolder.parentId, 'fld_portrait');

    // 3. Ingest a Xiaohongshu multi-photo post as a stacked group using dataUrls
    const img1 = await makeTestPng(220, 70, 90, 200, 300);
    const img2 = await makeTestPng(60, 140, 220, 240, 180);
    const img3 = await makeTestPng(70, 200, 130, 180, 240);

    const ingestRes = await fetch(`${baseUrl}/api/v1/ingest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: 'group',
        title: '日系胶片街拍调色参考',
        description: '富士NC滤镜直出分享，光影超绝',
        author: '胶片日记',
        sourceUrl: 'https://www.xiaohongshu.com/explore/abc123',
        sourceType: 'xiaohongshu',
        folderId: createdFolder.id,
        tags: ['胶片', '街拍', '#人像'],
        images: [
          { dataUrl: `data:image/png;base64,${img1.toString('base64')}`, originalName: 'p1.png' },
          { dataUrl: `data:image/png;base64,${img2.toString('base64')}`, originalName: 'p2.png' },
          { dataUrl: `data:image/png;base64,${img3.toString('base64')}`, originalName: 'p3.png' },
        ],
      }),
    });
    assert.equal(ingestRes.status, 201);
    const ingestJson = await ingestRes.json();
    assert.equal(ingestJson.ok, true);
    assert.equal(ingestJson.assets.length, 1);

    const group = ingestJson.assets[0];
    assert.equal(group.isGroup, true);
    assert.equal(group.imageCount, 3);
    assert.equal(group.tags.length, 3);
    assert.equal(group.author, '胶片日记');
    assert.ok(group.dominantColors.length >= 1);

    // Verify thumbnail and original URLs serve cleanly
    const thumbRes = await fetch(`${baseUrl}${group.images[0].thumbUrl}`);
    assert.equal(thumbRes.status, 200);
    const origRes = await fetch(`${baseUrl}${group.images[0].url}`);
    assert.equal(origRes.status, 200);

    // 4. Reorder images and sync cover
    const reorderedIds = [group.images[2].id, group.images[0].id, group.images[1].id];
    const reorderRes = await fetch(`${baseUrl}/api/v1/assets/${group.id}/images/reorder`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageIds: reorderedIds, syncCover: true }),
    });
    const reordered = (await reorderRes.json()).asset;
    assert.equal(reordered.coverImageId, group.images[2].id);
    assert.deepEqual(
      reordered.images.map((i) => i.id),
      reorderedIds
    );

    // 5. Split one image out of the stacked group
    const splitRes = await fetch(
      `${baseUrl}/api/v1/assets/${group.id}/images/${group.images[1].id}/split`,
      { method: 'POST' }
    );
    const splitJson = await splitRes.json();
    assert.equal(splitJson.ok, true);
    assert.equal(splitJson.asset.imageCount, 2);
    assert.equal(splitJson.detachedAsset.isGroup, false);
    assert.equal(splitJson.detachedAsset.imageCount, 1);

    // 6. Merge the detached single image back into the group
    const mergeRes = await fetch(`${baseUrl}/api/v1/assets/merge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        targetAssetId: group.id,
        assetIds: [group.id, splitJson.detachedAsset.id],
      }),
    });
    const merged = (await mergeRes.json()).asset;
    assert.equal(merged.imageCount, 3);
    assert.equal(merged.isGroup, true);

    // 7. Canvas layout persistence (stacked & expanded states)
    const canvasPut = await fetch(`${baseUrl}/api/v1/canvas/all`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [
          {
            assetId: group.id,
            x: 180,
            y: 240,
            width: 260,
            zIndex: 5,
            isExpanded: true,
            spreadLayout: 'grid',
          },
        ],
      }),
    });
    assert.equal(canvasPut.status, 200);
    const canvasGet = await (await fetch(`${baseUrl}/api/v1/canvas/all`)).json();
    assert.equal(canvasGet.items.length, 1);
    assert.equal(canvasGet.items[0].isExpanded, true);
    assert.equal(canvasGet.items[0].x, 180);

    // 8. Filter by parent folder (should recursively include child folder '二摄')
    const parentList = await (
      await fetch(`${baseUrl}/api/v1/assets?folderId=fld_portrait`)
    ).json();
    assert.equal(parentList.assets.length, 1);

    // 9. LAN sync info + QR code + manifest
    const syncInfo = await (await fetch(`${baseUrl}/api/v1/sync/info`)).json();
    assert.equal(syncInfo.ok, true);
    assert.ok(syncInfo.qrDataUrl.startsWith('data:image/png;base64,'));

    const manifest = await (await fetch(`${baseUrl}/api/v1/sync/manifest`)).json();
    assert.equal(manifest.ok, true);
    assert.equal(manifest.assets.length, 1);

    // 10. Per-image tags, group batch tags, desktop context & Agent API
    const ctxPut = await fetch(`${baseUrl}/api/v1/context`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ activeFolderId: createdFolder.id }),
    });
    assert.equal(ctxPut.status, 200);
    const foldersWithCtx = await (await fetch(`${baseUrl}/api/v1/folders`)).json();
    assert.equal(foldersWithCtx.activeFolderId, createdFolder.id);

    const targetImgId = merged.images[0].id;
    const perImgTagRes = await fetch(`${baseUrl}/api/v1/images/${targetImgId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ addTags: ['单图特写', '逆光'], caption: '第一张侧脸' }),
    });
    assert.equal(perImgTagRes.status, 200);
    const perImgData = await perImgTagRes.json();
    assert.equal(perImgData.image.tags.length, 2);
    assert.equal(perImgData.image.caption, '第一张侧脸');

    // Searching by per-image tag finds the parent group!
    const searchByImgTag = await (
      await fetch(`${baseUrl}/api/v1/assets?search=${encodeURIComponent('单图特写')}`)
    ).json();
    assert.equal(searchByImgTag.assets.length, 1);

    // Batch tag all images inside the group
    const groupBatchTag = await fetch(`${baseUrl}/api/v1/assets/${group.id}/tags/batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ addTags: ['整组标签'], target: 'both' }),
    });
    const groupAfterBatch = (await groupBatchTag.json()).asset;
    assert.ok(groupAfterBatch.tags.some((t) => t.name === '整组标签'));
    assert.ok(
      groupAfterBatch.images.every((img) => img.tags.some((t) => t.name === '整组标签'))
    );

    // Agent API: schema, queue, base64 inspect, annotate image & asset, search
    const schemaJson = await (await fetch(`${baseUrl}/api/v1/agent/schema`)).json();
    assert.equal(schemaJson.ok, true);
    assert.ok(Array.isArray(schemaJson.endpoints));

    const queueJson = await (
      await fetch(`${baseUrl}/api/v1/agent/queue?scope=images&filter=unanalyzed`)
    ).json();
    assert.equal(queueJson.total, 3);
    assert.ok(queueJson.items[0].originalPath);

    const inspectJson = await (
      await fetch(`${baseUrl}/api/v1/agent/images/${targetImgId}?includeBase64=1`)
    ).json();
    assert.ok(inspectJson.image.dataUrl.startsWith('data:image/webp;base64,'));

    const agentAnnotate = await fetch(
      `${baseUrl}/api/v1/agent/images/${targetImgId}/annotate`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          aiDescription: '温暖傍晚逆光特写，柔和景深',
          aiMetadata: { lighting: 'backlit', mood: 'warm' },
          addTags: ['AI暖调'],
        }),
      }
    );
    const annotated = await agentAnnotate.json();
    assert.equal(annotated.ok, true);
    assert.equal(annotated.image.aiDescription, '温暖傍晚逆光特写，柔和景深');
    assert.ok(annotated.image.tags.some((t) => t.name === 'AI暖调'));

    const agentSearch = await (
      await fetch(`${baseUrl}/api/v1/agent/search`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tagNames: ['AI暖调'] }),
      })
    ).json();
    assert.equal(agentSearch.total, 1);

    // 11. Dissolve group into 3 single assets
    const dissolveRes = await fetch(`${baseUrl}/api/v1/assets/${group.id}/dissolve`, {
      method: 'POST',
    });
    const dissolveJson = await dissolveRes.json();
    assert.equal(dissolveJson.assets.length, 3);
    assert.ok(dissolveJson.assets.every((a) => a.isGroup === false && a.imageCount === 1));
  } finally {
    server.close();
    close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('Safe overwrite-upgrade migration preserves v1.0.0 user database and creates backup', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const { createDatabase } = await import('../src/db.js');

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'picstack-migrate-'));
  try {
    // Simulate an existing v1.0.0 user database (user_version=0, no media_tags, no ai_* cols)
    const legacyDb = new DatabaseSync(path.join(tempDir, 'picstack.db'));
    legacyDb.exec(`
      CREATE TABLE folders (id TEXT PRIMARY KEY, name TEXT NOT NULL, parent_id TEXT, color TEXT NOT NULL DEFAULT '', icon TEXT NOT NULL DEFAULT '', description TEXT NOT NULL DEFAULT '', sort_order INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
      CREATE TABLE tags (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, color TEXT NOT NULL DEFAULT '', group_name TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL);
      CREATE TABLE assets (id TEXT PRIMARY KEY, title TEXT NOT NULL DEFAULT '', description TEXT NOT NULL DEFAULT '', is_group INTEGER NOT NULL DEFAULT 0, cover_image_id TEXT, folder_id TEXT, source_url TEXT NOT NULL DEFAULT '', source_type TEXT NOT NULL DEFAULT 'local', author TEXT NOT NULL DEFAULT '', rating INTEGER NOT NULL DEFAULT 0, dominant_colors TEXT NOT NULL DEFAULT '[]', is_trashed INTEGER NOT NULL DEFAULT 0, trashed_at INTEGER, last_viewed_at INTEGER, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
      CREATE TABLE media_items (id TEXT PRIMARY KEY, asset_id TEXT NOT NULL, filename TEXT NOT NULL, thumb_filename TEXT NOT NULL, original_name TEXT NOT NULL DEFAULT '', ext TEXT NOT NULL DEFAULT '', mime_type TEXT NOT NULL DEFAULT '', width INTEGER NOT NULL DEFAULT 0, height INTEGER NOT NULL DEFAULT 0, file_size INTEGER NOT NULL DEFAULT 0, colors TEXT NOT NULL DEFAULT '[]', caption TEXT NOT NULL DEFAULT '', source_url TEXT NOT NULL DEFAULT '', sort_order INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
      CREATE TABLE asset_tags (asset_id TEXT NOT NULL, tag_id TEXT NOT NULL, PRIMARY KEY (asset_id, tag_id));
      CREATE TABLE canvas_layouts (scope TEXT NOT NULL, asset_id TEXT NOT NULL, x REAL NOT NULL DEFAULT 0, y REAL NOT NULL DEFAULT 0, width REAL NOT NULL DEFAULT 220, z_index INTEGER NOT NULL DEFAULT 1, is_expanded INTEGER NOT NULL DEFAULT 0, spread_layout TEXT NOT NULL DEFAULT 'grid', updated_at INTEGER NOT NULL, PRIMARY KEY (scope, asset_id));
      CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      INSERT INTO settings VALUES ('seeded_starter', '1');
      INSERT INTO folders VALUES ('fld_user', '我的摄影集', NULL, '', '', '', 0, 1000, 1000);
      INSERT INTO assets VALUES ('ast_old', '珍贵老照片', '不能丢', 0, 'img_old', 'fld_user', '', 'local', '', 5, '[]', 0, NULL, NULL, 1000, 1000);
      INSERT INTO media_items VALUES ('img_old', 'ast_old', 'old.jpg', 'old.webp', 'old.jpg', 'JPG', 'image/jpeg', 800, 600, 12345, '[]', '', '', 0, 1000);
    `);
    legacyDb.close();

    // Open with v1.1.0 createDatabase -> must migrate safely without data loss!
    const store = createDatabase(tempDir);
    try {
      const files = fs.readdirSync(tempDir);
      assert.ok(files.some((f) => f.endsWith('.bak')), 'Expected automatic pre-migration .bak backup');
      const asset = store.getAssetById('ast_old');
      assert.equal(asset.title, '珍贵老照片');
      assert.equal(asset.description, '不能丢');
      assert.equal(asset.folderId, 'fld_user');
      // New per-image tags work immediately on migrated DB
      store.addMediaTags('img_old', ['升级后新标签']);
      const after = store.getAssetById('ast_old');
      assert.equal(after.images[0].tags[0].name, '升级后新标签');
    } finally {
      store.db.close();
    }
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
