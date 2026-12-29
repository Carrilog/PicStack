import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { nanoid } from 'nanoid';

const CURRENT_SCHEMA_VERSION = 3;

const TAG_PALETTE = [
  '#5E8BFF', '#A875FF', '#F472B6', '#FB7185',
  '#FB923C', '#FBBF24', '#34D399', '#2DD4BF',
  '#38BDF8', '#94A3B8',
];

function pickTagColor(name) {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = ((hash << 5) - hash + name.charCodeAt(i)) | 0;
  }
  return TAG_PALETTE[Math.abs(hash) % TAG_PALETTE.length];
}

function hexToRgb(hex) {
  if (!hex || typeof hex !== 'string') return null;
  const clean = hex.replace('#', '').trim();
  if (clean.length !== 6) return null;
  const num = parseInt(clean, 16);
  if (Number.isNaN(num)) return null;
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function colorDistance(hexA, hexB) {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  if (!a || !b) return Infinity;
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

function hexToHsl(hex) {
  const rgb = hexToRgb(hex);
  if (!rgb) return null;
  const r = rgb[0] / 255;
  const g = rgb[1] / 255;
  const b = rgb[2] / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
    else if (max === g) h = ((b - r) / d + 2) * 60;
    else h = ((r - g) / d + 4) * 60;
  }
  return [h, s * 100, l * 100];
}

const COLOR_KEYWORD_PALETTES = [
  { keywords: ['咖啡色', '咖啡', '咖色', '棕色', '棕', '褐色', '褐', '焦糖', '木质', 'brown', 'coffee'], topN: 2, matchHsl: ([h, s, l]) => h >= 15 && h <= 38 && s >= 24 && l >= 16 && l <= 50 },
  { keywords: ['红色', '红', '正红', '暗红', '酒红', 'red', 'crimson'], topN: 3, matchHsl: ([h, s, l]) => (h >= 345 || h <= 14) && s >= 26 && l >= 14 && l <= 62 },
  { keywords: ['橙色', '橙', '橘色', '橘', '橘红', 'orange'], topN: 2, matchHsl: ([h, s, l]) => h > 14 && h <= 40 && s >= 45 && l > 42 && l <= 70 },
  { keywords: ['黄色', '黄', '金黄', '鹅黄', '金色', '金', 'yellow', 'gold'], topN: 3, matchHsl: ([h, s, l]) => h > 40 && h <= 65 && s >= 26 && l >= 30 && l <= 82 },
  { keywords: ['绿色', '绿', '翠绿', '墨绿', '绿意', 'green'], topN: 2, matchHsl: ([h, s, l]) => h > 65 && h <= 160 && s >= 20 && l >= 15 && l <= 75 },
  { keywords: ['青色', '青', '青蓝', '青绿', 'cyan', 'teal'], topN: 2, matchHsl: ([h, s, l]) => h > 160 && h <= 198 && s >= 22 && l >= 18 && l <= 75 },
  { keywords: ['蓝色', '蓝', '深蓝', '天蓝', '藏蓝', 'blue'], topN: 2, matchHsl: ([h, s, l]) => h > 198 && h <= 255 && s >= 22 && l >= 15 && l <= 75 },
  { keywords: ['紫色', '紫', '紫红', 'purple', 'violet'], topN: 3, matchHsl: ([h, s, l]) => h > 255 && h <= 310 && s >= 22 && l >= 18 && l <= 75 },
  { keywords: ['粉色', '粉', '粉红', '浅粉', 'pink'], topN: 3, matchHsl: ([h, s, l]) => h > 310 && h < 352 && s >= 20 && l >= 45 && l <= 88 },
  { keywords: ['白色', '白', '米白', '奶油白', 'white', 'cream'], topN: 2, matchHsl: ([_h, s, l]) => l >= 82 && s <= 25 },
  { keywords: ['灰色', '灰', '冷灰', 'gray', 'grey'], topN: 2, matchHsl: ([_h, s, l]) => s <= 12 && l >= 28 && l <= 76 },
  { keywords: ['黑色', '黑', '暗调', 'black', 'dark'], topN: 2, matchHsl: ([_h, _s, l]) => l <= 16 },
];

function resolveColorKeywordPalette(query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return null;
  for (const entry of COLOR_KEYWORD_PALETTES) {
    if (entry.keywords.some((kw) => kw === q || (q.length >= 2 && kw.includes(q)))) {
      return entry;
    }
  }
  return null;
}

function assetMatchesPalette(asset, palette) {
  if (!palette) return false;
  const primaryPool =
    asset.dominantColors && asset.dominantColors.length > 0
      ? asset.dominantColors
      : asset.images?.[0]?.colors || [];
  const candidates = primaryPool.slice(0, palette.topN || 2);
  for (const c of candidates) {
    const hsl = hexToHsl(c);
    if (hsl && palette.matchHsl(hsl)) return true;
  }
  return false;
}

function matchesNonColorText(text, queryLower) {
  if (!text || !queryLower) return false;
  let normalized = String(text).toLowerCase();
  if (!queryLower.endsWith('色')) {
    normalized = normalized.replaceAll(`${queryLower}色`, '');
  }
  return normalized.includes(queryLower);
}

function parseJsonSafe(raw, fallback) {
  try {
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function ensureColumn(db, table, column, definition) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

export function createDatabase(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true });
  const dbPath = path.join(dataDir, 'picstack.db');
  const dbExisted = fs.existsSync(dbPath);
  const db = new DatabaseSync(dbPath);

  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
  `);

  // Check schema version before migrating an existing user database; create safety backup on upgrade!
  const currentVersion = Number(db.prepare('PRAGMA user_version').get()?.user_version || 0);
  if (dbExisted && currentVersion < CURRENT_SCHEMA_VERSION) {
    try {
      const backupPath = path.join(
        dataDir,
        `picstack.db.v${currentVersion}-${Date.now()}.bak`
      );
      fs.copyFileSync(dbPath, backupPath);
    } catch {
      // Non-fatal if backup cannot be written
    }
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS folders (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      parent_id TEXT REFERENCES folders(id) ON DELETE SET NULL,
      color TEXT NOT NULL DEFAULT '',
      icon TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tags (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE COLLATE NOCASE,
      color TEXT NOT NULL DEFAULT '',
      group_name TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS assets (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      ai_description TEXT NOT NULL DEFAULT '',
      ai_metadata TEXT NOT NULL DEFAULT '{}',
      ai_analyzed_at INTEGER,
      ai_tagged_at INTEGER,
      ai_tagged_by TEXT NOT NULL DEFAULT '',
      ai_tag_version TEXT NOT NULL DEFAULT '',
      is_group INTEGER NOT NULL DEFAULT 0,
      cover_image_id TEXT,
      folder_id TEXT REFERENCES folders(id) ON DELETE SET NULL,
      source_url TEXT NOT NULL DEFAULT '',
      source_type TEXT NOT NULL DEFAULT 'local',
      author TEXT NOT NULL DEFAULT '',
      rating INTEGER NOT NULL DEFAULT 0,
      dominant_colors TEXT NOT NULL DEFAULT '[]',
      is_trashed INTEGER NOT NULL DEFAULT 0,
      trashed_at INTEGER,
      last_viewed_at INTEGER,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS media_items (
      id TEXT PRIMARY KEY,
      asset_id TEXT NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
      filename TEXT NOT NULL,
      thumb_filename TEXT NOT NULL,
      original_name TEXT NOT NULL DEFAULT '',
      ext TEXT NOT NULL DEFAULT '',
      mime_type TEXT NOT NULL DEFAULT '',
      width INTEGER NOT NULL DEFAULT 0,
      height INTEGER NOT NULL DEFAULT 0,
      file_size INTEGER NOT NULL DEFAULT 0,
      colors TEXT NOT NULL DEFAULT '[]',
      caption TEXT NOT NULL DEFAULT '',
      ai_description TEXT NOT NULL DEFAULT '',
      ai_metadata TEXT NOT NULL DEFAULT '{}',
      ai_analyzed_at INTEGER,
      ai_tagged_at INTEGER,
      ai_tagged_by TEXT NOT NULL DEFAULT '',
      ai_tag_version TEXT NOT NULL DEFAULT '',
      source_url TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS asset_tags (
      asset_id TEXT NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
      tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
      PRIMARY KEY (asset_id, tag_id)
    );

    CREATE TABLE IF NOT EXISTS media_tags (
      media_item_id TEXT NOT NULL REFERENCES media_items(id) ON DELETE CASCADE,
      tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
      PRIMARY KEY (media_item_id, tag_id)
    );

    CREATE TABLE IF NOT EXISTS canvas_layouts (
      scope TEXT NOT NULL,
      asset_id TEXT NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
      x REAL NOT NULL DEFAULT 0,
      y REAL NOT NULL DEFAULT 0,
      width REAL NOT NULL DEFAULT 220,
      z_index INTEGER NOT NULL DEFAULT 1,
      is_expanded INTEGER NOT NULL DEFAULT 0,
      spread_layout TEXT NOT NULL DEFAULT 'grid',
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (scope, asset_id)
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  // Safe idempotent column migrations for databases upgraded from v1.0.0
  ensureColumn(db, 'assets', 'ai_description', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'assets', 'ai_metadata', "TEXT NOT NULL DEFAULT '{}'");
  ensureColumn(db, 'assets', 'ai_analyzed_at', 'INTEGER');
  ensureColumn(db, 'assets', 'ai_tagged_at', 'INTEGER');
  ensureColumn(db, 'assets', 'ai_tagged_by', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'assets', 'ai_tag_version', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'media_items', 'ai_description', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'media_items', 'ai_metadata', "TEXT NOT NULL DEFAULT '{}'");
  ensureColumn(db, 'media_items', 'ai_analyzed_at', 'INTEGER');
  ensureColumn(db, 'media_items', 'ai_tagged_at', 'INTEGER');
  ensureColumn(db, 'media_items', 'ai_tagged_by', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'media_items', 'ai_tag_version', "TEXT NOT NULL DEFAULT ''");

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_assets_folder ON assets(folder_id);
    CREATE INDEX IF NOT EXISTS idx_assets_trashed ON assets(is_trashed);
    CREATE INDEX IF NOT EXISTS idx_assets_updated ON assets(updated_at);
    CREATE INDEX IF NOT EXISTS idx_media_asset ON media_items(asset_id, sort_order);
    CREATE INDEX IF NOT EXISTS idx_asset_tags_tag ON asset_tags(tag_id);
    CREATE INDEX IF NOT EXISTS idx_media_tags_tag ON media_tags(tag_id);
    PRAGMA user_version = ${CURRENT_SCHEMA_VERSION};
  `);

  function getSetting(key, fallback = null) {
    const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
    return row ? row.value : fallback;
  }

  function setSetting(key, value) {
    db.prepare(
      'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
    ).run(key, String(value));
  }

  if (!getSetting('sync_token')) {
    setSetting('sync_token', crypto.randomBytes(16).toString('hex'));
  }
  if (!getSetting('library_name')) {
    setSetting('library_name', 'PicStack 叠图库');
  }
  if (!getSetting('sync_version')) {
    setSetting('sync_version', '1');
  }
  if (!getSetting('seeded_starter')) {
    const now = Date.now();
    const count = db.prepare('SELECT COUNT(*) as c FROM folders').get().c;
    if (count === 0) {
      const insertFolder = db.prepare(
        'INSERT INTO folders (id, name, parent_id, color, icon, description, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
      );
      insertFolder.run('fld_xhs', '小红书收藏', null, '#FB7185', 'book', '来自小红书的组图与灵感笔记', 0, now, now);
      insertFolder.run('fld_web', '网页灵感', null, '#5E8BFF', 'globe', '浏览器插件批量采集的网页图片', 1, now, now);
      insertFolder.run('fld_portrait', '人像参考', null, '#A875FF', 'camera', '构图、光影与姿势组图参考', 2, now, now);
    }
    setSetting('seeded_starter', '1');
  }

  function bumpSyncVersion() {
    const current = Number(getSetting('sync_version', '1')) || 1;
    const next = current + 1;
    setSetting('sync_version', String(next));
    return next;
  }

  function getSyncVersion() {
    return Number(getSetting('sync_version', '1')) || 1;
  }

  function parseJsonArray(raw) {
    const parsed = parseJsonSafe(raw || '[]', []);
    return Array.isArray(parsed) ? parsed : [];
  }

  function hydrateAssets(assetRows) {
    if (!assetRows || assetRows.length === 0) return [];
    const ids = assetRows.map((a) => a.id);
    const placeholders = ids.map(() => '?').join(',');

    const mediaRows = db
      .prepare(
        `SELECT * FROM media_items WHERE asset_id IN (${placeholders}) ORDER BY sort_order ASC, created_at ASC`
      )
      .all(...ids);

    const mediaIds = mediaRows.map((m) => m.id);
    const mediaTagMap = new Map();
    if (mediaIds.length > 0) {
      const mPlaceholders = mediaIds.map(() => '?').join(',');
      const mTagRows = db
        .prepare(
          `SELECT mt.media_item_id, t.id, t.name, t.color, t.group_name
           FROM media_tags mt
           JOIN tags t ON t.id = mt.tag_id
           WHERE mt.media_item_id IN (${mPlaceholders})
           ORDER BY t.name ASC`
        )
        .all(...mediaIds);
      for (const t of mTagRows) {
        const list = mediaTagMap.get(t.media_item_id) || [];
        list.push({
          id: t.id,
          name: t.name,
          color: t.color,
          groupName: t.group_name,
        });
        mediaTagMap.set(t.media_item_id, list);
      }
    }

    const tagRows = db
      .prepare(
        `SELECT at.asset_id, t.id, t.name, t.color, t.group_name
         FROM asset_tags at
         JOIN tags t ON t.id = at.tag_id
         WHERE at.asset_id IN (${placeholders})
         ORDER BY t.name ASC`
      )
      .all(...ids);

    const mediaMap = new Map();
    for (const m of mediaRows) {
      const list = mediaMap.get(m.asset_id) || [];
      list.push({
        id: m.id,
        assetId: m.asset_id,
        filename: m.filename,
        thumbFilename: m.thumb_filename,
        url: `/media/originals/${encodeURIComponent(m.filename)}`,
        thumbUrl: `/media/thumbs/${encodeURIComponent(m.thumb_filename)}`,
        originalName: m.original_name,
        ext: m.ext,
        mimeType: m.mime_type,
        width: m.width,
        height: m.height,
        fileSize: m.file_size,
        colors: parseJsonArray(m.colors),
        caption: m.caption,
        aiDescription: m.ai_description || '',
        aiMetadata: parseJsonSafe(m.ai_metadata || '{}', {}),
        aiAnalyzedAt: m.ai_analyzed_at || null,
        aiTagged: Boolean(m.ai_tagged_at),
        aiTaggedAt: m.ai_tagged_at || null,
        aiTaggedBy: m.ai_tagged_by || '',
        aiTagVersion: m.ai_tag_version || '',
        tags: mediaTagMap.get(m.id) || [],
        sourceUrl: m.source_url,
        sortOrder: m.sort_order,
        createdAt: m.created_at,
      });
      mediaMap.set(m.asset_id, list);
    }

    const tagMap = new Map();
    for (const t of tagRows) {
      const list = tagMap.get(t.asset_id) || [];
      list.push({
        id: t.id,
        name: t.name,
        color: t.color,
        groupName: t.group_name,
      });
      tagMap.set(t.asset_id, list);
    }

    return assetRows.map((a) => {
      const images = mediaMap.get(a.id) || [];
      const cover =
        images.find((img) => img.id === a.cover_image_id) || images[0] || null;
      const totalSize = images.reduce((acc, img) => acc + (img.fileSize || 0), 0);
      const assetAiTagged = Boolean(a.ai_tagged_at);
      const taggedImageCount = images.filter((img) => img.aiTagged).length;
      const pendingImageCount = images.length - taggedImageCount;
      let taggingStatus = 'untagged';
      if (assetAiTagged && pendingImageCount === 0) {
        taggingStatus = 'tagged';
      } else if (assetAiTagged || taggedImageCount > 0) {
        taggingStatus = 'partial';
      }
      return {
        id: a.id,
        title: a.title,
        description: a.description,
        aiDescription: a.ai_description || '',
        aiMetadata: parseJsonSafe(a.ai_metadata || '{}', {}),
        aiAnalyzedAt: a.ai_analyzed_at || null,
        aiTagged: assetAiTagged,
        aiTaggedAt: a.ai_tagged_at || null,
        aiTaggedBy: a.ai_tagged_by || '',
        aiTagVersion: a.ai_tag_version || '',
        taggedImageCount,
        pendingImageCount,
        taggingStatus,
        isGroup: Boolean(a.is_group) || images.length > 1,
        coverImageId: cover ? cover.id : null,
        coverImage: cover,
        images,
        imageCount: images.length,
        totalSize,
        folderId: a.folder_id || null,
        sourceUrl: a.source_url,
        sourceType: a.source_type,
        author: a.author,
        rating: a.rating,
        dominantColors: parseJsonArray(a.dominant_colors),
        tags: tagMap.get(a.id) || [],
        isTrashed: Boolean(a.is_trashed),
        trashedAt: a.trashed_at || null,
        lastViewedAt: a.last_viewed_at || null,
        createdAt: a.created_at,
        updatedAt: a.updated_at,
      };
    });
  }

  function getAssetById(id) {
    const row = db.prepare('SELECT * FROM assets WHERE id = ?').get(id);
    if (!row) return null;
    return hydrateAssets([row])[0];
  }

  function getMediaItemById(mediaId) {
    const m = db.prepare('SELECT * FROM media_items WHERE id = ?').get(mediaId);
    if (!m) return null;
    const asset = getAssetById(m.asset_id);
    const hydrated = asset?.images.find((i) => i.id === mediaId) || null;
    return hydrated ? { image: hydrated, asset } : null;
  }

  function ensureTagsByNames(names) {
    const cleanNames = [
      ...new Set(
        (names || [])
          .map((n) => String(n || '').trim().replace(/^#+/, ''))
          .filter(Boolean)
      ),
    ];
    if (cleanNames.length === 0) return [];
    const now = Date.now();
    const selectStmt = db.prepare('SELECT * FROM tags WHERE name = ? COLLATE NOCASE');
    const insertStmt = db.prepare(
      'INSERT INTO tags (id, name, color, group_name, created_at) VALUES (?, ?, ?, ?, ?)'
    );
    const result = [];
    for (const name of cleanNames) {
      let existing = selectStmt.get(name);
      if (!existing) {
        const id = `tag_${nanoid(10)}`;
        const color = pickTagColor(name);
        insertStmt.run(id, name, color, '', now);
        existing = { id, name, color, group_name: '', created_at: now };
      }
      result.push(existing);
    }
    return result;
  }

  function setAssetTags(assetId, tagNamesOrIds, { byId = false } = {}) {
    db.prepare('DELETE FROM asset_tags WHERE asset_id = ?').run(assetId);
    const insertLink = db.prepare(
      'INSERT OR IGNORE INTO asset_tags (asset_id, tag_id) VALUES (?, ?)'
    );
    if (byId) {
      for (const tagId of tagNamesOrIds || []) {
        insertLink.run(assetId, tagId);
      }
    } else {
      const tags = ensureTagsByNames(tagNamesOrIds);
      for (const t of tags) {
        insertLink.run(assetId, t.id);
      }
    }
  }

  function addAssetTags(assetId, tagNames) {
    const tags = ensureTagsByNames(tagNames);
    const insertLink = db.prepare(
      'INSERT OR IGNORE INTO asset_tags (asset_id, tag_id) VALUES (?, ?)'
    );
    for (const t of tags) insertLink.run(assetId, t.id);
    return tags;
  }

  function removeAssetTags(assetId, tagNames) {
    const clean = (tagNames || [])
      .map((n) => String(n || '').trim().replace(/^#+/, ''))
      .filter(Boolean);
    if (clean.length === 0) return;
    const findTag = db.prepare('SELECT id FROM tags WHERE name = ? COLLATE NOCASE');
    const delLink = db.prepare('DELETE FROM asset_tags WHERE asset_id = ? AND tag_id = ?');
    for (const name of clean) {
      const t = findTag.get(name);
      if (t) delLink.run(assetId, t.id);
    }
  }

  function setMediaTags(mediaItemId, tagNamesOrIds, { byId = false } = {}) {
    db.prepare('DELETE FROM media_tags WHERE media_item_id = ?').run(mediaItemId);
    const insertLink = db.prepare(
      'INSERT OR IGNORE INTO media_tags (media_item_id, tag_id) VALUES (?, ?)'
    );
    if (byId) {
      for (const tagId of tagNamesOrIds || []) {
        insertLink.run(mediaItemId, tagId);
      }
    } else {
      const tags = ensureTagsByNames(tagNamesOrIds);
      for (const t of tags) {
        insertLink.run(mediaItemId, t.id);
      }
    }
  }

  function addMediaTags(mediaItemId, tagNames) {
    const tags = ensureTagsByNames(tagNames);
    const insertLink = db.prepare(
      'INSERT OR IGNORE INTO media_tags (media_item_id, tag_id) VALUES (?, ?)'
    );
    for (const t of tags) insertLink.run(mediaItemId, t.id);
    return tags;
  }

  function removeMediaTags(mediaItemId, tagNames) {
    const clean = (tagNames || [])
      .map((n) => String(n || '').trim().replace(/^#+/, ''))
      .filter(Boolean);
    if (clean.length === 0) return;
    const findTag = db.prepare('SELECT id FROM tags WHERE name = ? COLLATE NOCASE');
    const delLink = db.prepare(
      'DELETE FROM media_tags WHERE media_item_id = ? AND tag_id = ?'
    );
    for (const name of clean) {
      const t = findTag.get(name);
      if (t) delLink.run(mediaItemId, t.id);
    }
  }

  function getDescendantFolderIds(rootFolderId) {
    const all = db.prepare('SELECT id, parent_id FROM folders').all();
    const childrenMap = new Map();
    for (const f of all) {
      const list = childrenMap.get(f.parent_id) || [];
      list.push(f.id);
      childrenMap.set(f.parent_id, list);
    }
    const result = [];
    const stack = [rootFolderId];
    const visited = new Set();
    while (stack.length > 0) {
      const cur = stack.pop();
      if (visited.has(cur)) continue;
      visited.add(cur);
      result.push(cur);
      const kids = childrenMap.get(cur) || [];
      for (const k of kids) stack.push(k);
    }
    return result;
  }

  function listAssets(filters = {}) {
    const {
      view = 'all',
      folderId = null,
      tagIds = [],
      search = '',
      searchScope = 'all',
      searchByColor = false,
      type = 'all',
      minRating = 0,
      color = '',
      ext = '',
      sortBy = 'created_at',
      sortDir = 'desc',
    } = filters;

    const normalizedScope = ['title', 'tags', 'title_tags', 'all'].includes(String(searchScope))
      ? String(searchScope)
      : 'all';
    const allowColorSearch =
      searchByColor === true || searchByColor === '1' || searchByColor === 'true';

    const clauses = [];
    const params = [];

    if (view === 'trash') {
      clauses.push('a.is_trashed = 1');
    } else {
      clauses.push('a.is_trashed = 0');
    }

    if (view === 'groups' || type === 'group') {
      clauses.push(
        '(a.is_group = 1 OR (SELECT COUNT(*) FROM media_items mi WHERE mi.asset_id = a.id) > 1)'
      );
    } else if (type === 'single') {
      clauses.push(
        '(a.is_group = 0 AND (SELECT COUNT(*) FROM media_items mi WHERE mi.asset_id = a.id) <= 1)'
      );
    }

    if (view === 'uncategorized') {
      clauses.push('a.folder_id IS NULL');
    }

    if (view === 'untagged') {
      clauses.push(`(
        NOT EXISTS (SELECT 1 FROM asset_tags at2 WHERE at2.asset_id = a.id)
        AND NOT EXISTS (
          SELECT 1 FROM media_items miu
          JOIN media_tags mtu ON mtu.media_item_id = miu.id
          WHERE miu.asset_id = a.id
        )
      )`);
    }

    if (folderId) {
      const folderIds = getDescendantFolderIds(folderId);
      clauses.push(`a.folder_id IN (${folderIds.map(() => '?').join(',')})`);
      params.push(...folderIds);
    }

    if (tagIds && tagIds.length > 0) {
      for (const tid of tagIds) {
        clauses.push(`(
          EXISTS (SELECT 1 FROM asset_tags atf WHERE atf.asset_id = a.id AND atf.tag_id = ?)
          OR EXISTS (
            SELECT 1 FROM media_items mif
            JOIN media_tags mtf ON mtf.media_item_id = mif.id
            WHERE mif.asset_id = a.id AND mtf.tag_id = ?
          )
        )`);
        params.push(tid, tid);
      }
    }

    if (minRating && Number(minRating) > 0) {
      clauses.push('a.rating >= ?');
      params.push(Number(minRating));
    }

    if (ext && ext.trim()) {
      clauses.push(
        'EXISTS (SELECT 1 FROM media_items mie WHERE mie.asset_id = a.id AND LOWER(mie.ext) = LOWER(?))'
      );
      params.push(ext.trim().replace(/^\./, ''));
    }

    const trimmedSearch = search && search.trim() ? search.trim() : '';
    const colorKeywordPalette =
      trimmedSearch && allowColorSearch ? resolveColorKeywordPalette(trimmedSearch) : null;

    // When color keyword search is active, text/color OR matching is applied cleanly post-hydration
    // so both text matches and visually matching dominant-color assets are included.
    if (trimmedSearch && !colorKeywordPalette) {
      const like = `%${trimmedSearch}%`;
      const colorTagGuard = allowColorSearch ? '' : " AND ts.group_name != '光影色调'";
      const mediaColorTagGuard = allowColorSearch ? '' : " AND (tms.group_name IS NULL OR tms.group_name != '光影色调')";

      if (normalizedScope === 'title') {
        clauses.push('a.title LIKE ?');
        params.push(like);
      } else if (normalizedScope === 'tags') {
        clauses.push(`(
          EXISTS (
            SELECT 1 FROM asset_tags ats
            JOIN tags ts ON ts.id = ats.tag_id
            WHERE ats.asset_id = a.id AND ts.name LIKE ?${colorTagGuard}
          ) OR
          EXISTS (
            SELECT 1 FROM media_items mis
            JOIN media_tags mts ON mts.media_item_id = mis.id
            JOIN tags tms ON tms.id = mts.tag_id
            WHERE mis.asset_id = a.id AND tms.name LIKE ?${mediaColorTagGuard}
          )
        )`);
        params.push(like, like);
      } else if (normalizedScope === 'title_tags') {
        clauses.push(`(
          a.title LIKE ? OR
          EXISTS (
            SELECT 1 FROM asset_tags ats
            JOIN tags ts ON ts.id = ats.tag_id
            WHERE ats.asset_id = a.id AND ts.name LIKE ?${colorTagGuard}
          ) OR
          EXISTS (
            SELECT 1 FROM media_items mis
            JOIN media_tags mts ON mts.media_item_id = mis.id
            JOIN tags tms ON tms.id = mts.tag_id
            WHERE mis.asset_id = a.id AND tms.name LIKE ?${mediaColorTagGuard}
          )
        )`);
        params.push(like, like, like);
      } else {
        clauses.push(`(
          a.title LIKE ? OR
          a.description LIKE ? OR
          a.ai_description LIKE ? OR
          a.author LIKE ? OR
          a.source_url LIKE ? OR
          EXISTS (
            SELECT 1 FROM asset_tags ats
            JOIN tags ts ON ts.id = ats.tag_id
            WHERE ats.asset_id = a.id AND ts.name LIKE ?${colorTagGuard}
          ) OR
          EXISTS (
            SELECT 1 FROM media_items mis
            LEFT JOIN media_tags mts ON mts.media_item_id = mis.id
            LEFT JOIN tags tms ON tms.id = mts.tag_id
            WHERE mis.asset_id = a.id AND (
              mis.original_name LIKE ? OR
              mis.caption LIKE ? OR
              mis.ai_description LIKE ? OR
              (tms.name LIKE ?${mediaColorTagGuard})
            )
          )
        )`);
        params.push(like, like, like, like, like, like, like, like, like, like);
      }
    }

    const dir = String(sortDir).toLowerCase() === 'asc' ? 'ASC' : 'DESC';
    let orderClause = `a.created_at ${dir}`;
    if (view === 'recent') {
      orderClause = 'COALESCE(a.last_viewed_at, a.updated_at) DESC';
    } else if (view === 'random' || sortBy === 'random') {
      orderClause = 'RANDOM()';
    } else if (sortBy === 'updated_at') {
      orderClause = `a.updated_at ${dir}`;
    } else if (sortBy === 'title') {
      orderClause = `a.title COLLATE NOCASE ${dir}`;
    } else if (sortBy === 'rating') {
      orderClause = `a.rating ${dir}, a.created_at DESC`;
    } else if (sortBy === 'image_count') {
      orderClause = `(SELECT COUNT(*) FROM media_items mic WHERE mic.asset_id = a.id) ${dir}, a.created_at DESC`;
    }

    const sql = `
      SELECT a.*
      FROM assets a
      WHERE ${clauses.join(' AND ')}
      ORDER BY ${orderClause}
    `;

    const rows = db.prepare(sql).all(...params);
    let assets = hydrateAssets(rows);

    if (trimmedSearch) {
      const qLower = trimmedSearch.toLowerCase();
      const matchTextForAsset = (asset) => {
        const tagMatches = (t) => {
          if (!allowColorSearch && t.groupName === '光影色调') return false;
          return allowColorSearch
            ? (t.name || '').toLowerCase().includes(qLower)
            : matchesNonColorText(t.name, qLower);
        };
        const titleHit = allowColorSearch
          ? (asset.title || '').toLowerCase().includes(qLower)
          : matchesNonColorText(asset.title, qLower);
        if (normalizedScope === 'title') return titleHit;

        const tagsHit =
          (asset.tags || []).some(tagMatches) ||
          (asset.images || []).some((img) => (img.tags || []).some(tagMatches));
        if (normalizedScope === 'tags') return tagsHit;
        if (normalizedScope === 'title_tags') return titleHit || tagsHit;

        const fieldHit = (val) =>
          allowColorSearch
            ? String(val || '').toLowerCase().includes(qLower)
            : matchesNonColorText(val, qLower);

        return (
          titleHit ||
          tagsHit ||
          fieldHit(asset.description) ||
          fieldHit(asset.aiDescription) ||
          fieldHit(asset.author) ||
          (asset.sourceUrl || '').toLowerCase().includes(qLower) ||
          (asset.images || []).some(
            (img) =>
              fieldHit(img.originalName) ||
              fieldHit(img.caption) ||
              fieldHit(img.aiDescription)
          )
        );
      };

      if (colorKeywordPalette) {
        assets = assets.filter(
          (asset) => matchTextForAsset(asset) || assetMatchesPalette(asset, colorKeywordPalette)
        );
      } else if (!allowColorSearch && !qLower.endsWith('色')) {
        // Guard against false color-phrase matches such as "咖啡色" when searching "咖啡" with color search disabled
        assets = assets.filter(matchTextForAsset);
      }
    }

    if (color && color.trim()) {
      const targetColor = color.trim();
      assets = assets
        .map((asset) => {
          const allColors = [
            ...asset.dominantColors,
            ...asset.images.flatMap((i) => i.colors || []),
          ];
          let minDist = Infinity;
          for (const c of allColors) {
            const d = colorDistance(c, targetColor);
            if (d < minDist) minDist = d;
          }
          return { asset, minDist };
        })
        .filter((x) => x.minDist <= 85)
        .sort((a, b) => a.minDist - b.minDist)
        .map((x) => x.asset);
    }

    return assets;
  }

  function getStats() {
    const counts = db.prepare(`
      SELECT
        SUM(CASE WHEN is_trashed = 0 THEN 1 ELSE 0 END) as all_count,
        SUM(CASE WHEN is_trashed = 0 AND (is_group = 1 OR (SELECT COUNT(*) FROM media_items mi WHERE mi.asset_id = assets.id) > 1) THEN 1 ELSE 0 END) as group_count,
        SUM(CASE WHEN is_trashed = 0 AND folder_id IS NULL THEN 1 ELSE 0 END) as uncategorized_count,
        SUM(CASE WHEN is_trashed = 0
          AND NOT EXISTS (SELECT 1 FROM asset_tags at WHERE at.asset_id = assets.id)
          AND NOT EXISTS (
            SELECT 1 FROM media_items miu
            JOIN media_tags mtu ON mtu.media_item_id = miu.id
            WHERE miu.asset_id = assets.id
          )
          THEN 1 ELSE 0 END) as untagged_count,
        SUM(CASE WHEN is_trashed = 1 THEN 1 ELSE 0 END) as trash_count
      FROM assets
    `).get();

    const totalImages = db.prepare(`
      SELECT
        COUNT(*) as c,
        COALESCE(SUM(mi.file_size), 0) as total_bytes,
        SUM(CASE WHEN mi.ai_tagged_at IS NOT NULL THEN 1 ELSE 0 END) as ai_tagged_images
      FROM media_items mi
      JOIN assets a ON a.id = mi.asset_id
      WHERE a.is_trashed = 0
    `).get();

    const aiTaggedAssets = db.prepare(`
      SELECT COUNT(*) as c
      FROM assets a
      WHERE a.is_trashed = 0
        AND a.ai_tagged_at IS NOT NULL
        AND NOT EXISTS (
          SELECT 1 FROM media_items mi
          WHERE mi.asset_id = a.id AND mi.ai_tagged_at IS NULL
        )
    `).get().c;

    const tagCount = db.prepare('SELECT COUNT(*) as c FROM tags').get().c;

    return {
      all: counts.all_count || 0,
      groups: counts.group_count || 0,
      uncategorized: counts.uncategorized_count || 0,
      untagged: counts.untagged_count || 0,
      trash: counts.trash_count || 0,
      totalImages: totalImages.c || 0,
      totalBytes: totalImages.total_bytes || 0,
      tags: tagCount || 0,
      aiTaggedAssets: aiTaggedAssets || 0,
      pendingTagAssets: (counts.all_count || 0) - (aiTaggedAssets || 0),
      aiTaggedImages: totalImages.ai_tagged_images || 0,
      pendingTagImages: (totalImages.c || 0) - (totalImages.ai_tagged_images || 0),
    };
  }

  function listFolders() {
    const folders = db
      .prepare('SELECT * FROM folders ORDER BY sort_order ASC, created_at ASC')
      .all();

    const directCounts = db
      .prepare(
        'SELECT folder_id, COUNT(*) as count FROM assets WHERE is_trashed = 0 AND folder_id IS NOT NULL GROUP BY folder_id'
      )
      .all();

    const countMap = new Map(directCounts.map((r) => [r.folder_id, r.count]));

    return folders.map((f) => ({
      id: f.id,
      name: f.name,
      parentId: f.parent_id || null,
      color: f.color,
      icon: f.icon,
      description: f.description,
      sortOrder: f.sort_order,
      directCount: countMap.get(f.id) || 0,
      createdAt: f.created_at,
      updatedAt: f.updated_at,
    }));
  }

  function listTags() {
    // Count distinct non-trashed assets tagged either on the asset or on any member photo
    const rows = db
      .prepare(`
        SELECT t.*, (
          SELECT COUNT(DISTINCT a_id) FROM (
            SELECT at.asset_id as a_id
            FROM asset_tags at
            JOIN assets a1 ON a1.id = at.asset_id AND a1.is_trashed = 0
            WHERE at.tag_id = t.id
            UNION
            SELECT mi.asset_id as a_id
            FROM media_tags mt
            JOIN media_items mi ON mi.id = mt.media_item_id
            JOIN assets a2 ON a2.id = mi.asset_id AND a2.is_trashed = 0
            WHERE mt.tag_id = t.id
          )
        ) as usage_count
        FROM tags t
        ORDER BY usage_count DESC, t.name COLLATE NOCASE ASC
      `)
      .all();
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      color: r.color,
      groupName: r.group_name,
      count: r.usage_count || 0,
      createdAt: r.created_at,
    }));
  }

  function refreshAssetMeta(assetId) {
    const images = db
      .prepare(
        'SELECT id, colors FROM media_items WHERE asset_id = ? ORDER BY sort_order ASC, created_at ASC'
      )
      .all(assetId);
    const asset = db.prepare('SELECT cover_image_id FROM assets WHERE id = ?').get(assetId);
    if (!asset) return;

    const validCover = images.some((i) => i.id === asset.cover_image_id)
      ? asset.cover_image_id
      : images[0]?.id || null;

    const colorSet = [];
    for (const img of images) {
      for (const c of parseJsonArray(img.colors)) {
        if (!colorSet.includes(c) && colorSet.length < 6) {
          colorSet.push(c);
        }
      }
    }

    const isGroup = images.length > 1 ? 1 : 0;
    db.prepare(
      'UPDATE assets SET cover_image_id = ?, is_group = ?, dominant_colors = ?, updated_at = ? WHERE id = ?'
    ).run(validCover, isGroup, JSON.stringify(colorSet), Date.now(), assetId);
  }

  return {
    db,
    dbPath,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    getSetting,
    setSetting,
    bumpSyncVersion,
    getSyncVersion,
    hydrateAssets,
    getAssetById,
    getMediaItemById,
    ensureTagsByNames,
    setAssetTags,
    addAssetTags,
    removeAssetTags,
    setMediaTags,
    addMediaTags,
    removeMediaTags,
    listAssets,
    getStats,
    listFolders,
    listTags,
    refreshAssetMeta,
    pickTagColor,
  };
}
