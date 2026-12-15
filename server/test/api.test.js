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

    // 10. Dissolve group into 3 single assets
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
