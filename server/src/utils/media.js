import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { nanoid } from 'nanoid';

const MIME_TO_EXT = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
  'image/heic': 'heic',
  'image/heif': 'heif',
  'image/svg+xml': 'svg',
  'image/bmp': 'bmp',
};

const EXT_TO_MIME = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  avif: 'image/avif',
  heic: 'image/heic',
  heif: 'image/heif',
  svg: 'image/svg+xml',
  bmp: 'image/bmp',
};

export function detectImageType(buffer, fallbackMime = '', fallbackName = '') {
  if (buffer && buffer.length >= 12) {
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
      return { ext: 'jpg', mime: 'image/jpeg' };
    }
    if (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    ) {
      return { ext: 'png', mime: 'image/png' };
    }
    if (
      buffer[0] === 0x47 &&
      buffer[1] === 0x49 &&
      buffer[2] === 0x46 &&
      buffer[3] === 0x38
    ) {
      return { ext: 'gif', mime: 'image/gif' };
    }
    if (
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    ) {
      return { ext: 'webp', mime: 'image/webp' };
    }
    const ftyp = buffer.subarray(4, 12).toString('ascii');
    if (ftyp.startsWith('ftyp')) {
      const brand = ftyp.slice(4);
      if (brand.includes('avif') || brand.includes('avis')) {
        return { ext: 'avif', mime: 'image/avif' };
      }
      if (brand.includes('heic') || brand.includes('heix') || brand.includes('mif1')) {
        return { ext: 'heic', mime: 'image/heic' };
      }
    }
    const headStr = buffer.subarray(0, 128).toString('utf8').trim();
    if (headStr.startsWith('<svg') || headStr.includes('<svg ')) {
      return { ext: 'svg', mime: 'image/svg+xml' };
    }
  }

  const cleanMime = String(fallbackMime || '').split(';')[0].trim().toLowerCase();
  if (MIME_TO_EXT[cleanMime]) {
    return { ext: MIME_TO_EXT[cleanMime], mime: cleanMime };
  }

  const rawExt = path.extname(fallbackName || '').replace(/^\./, '').toLowerCase();
  if (EXT_TO_MIME[rawExt]) {
    return { ext: rawExt === 'jpeg' ? 'jpg' : rawExt, mime: EXT_TO_MIME[rawExt] };
  }

  return { ext: 'jpg', mime: 'image/jpeg' };
}

function rgbToHex(r, g, b) {
  const toHex = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

async function extractDominantColors(buffer) {
  try {
    const { data, info } = await sharp(buffer)
      .rotate()
      .resize(24, 24, { fit: 'cover' })
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const buckets = new Map();
    const step = info.channels;
    for (let i = 0; i < data.length; i += step) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      // Quantize to 24-step buckets for crisp visual clustering
      const qr = Math.round(r / 32) * 32;
      const qg = Math.round(g / 32) * 32;
      const qb = Math.round(b / 32) * 32;
      const key = `${qr},${qg},${qb}`;
      const existing = buckets.get(key) || { r: 0, g: 0, b: 0, count: 0 };
      existing.r += r;
      existing.g += g;
      existing.b += b;
      existing.count += 1;
      buckets.set(key, existing);
    }

    const sorted = [...buckets.values()].sort((a, b) => b.count - a.count);
    const chosen = [];
    for (const bucket of sorted) {
      const avgR = bucket.r / bucket.count;
      const avgG = bucket.g / bucket.count;
      const avgB = bucket.b / bucket.count;
      const tooClose = chosen.some((c) => {
        const dr = c.r - avgR;
        const dg = c.g - avgG;
        const db = c.b - avgB;
        return Math.sqrt(dr * dr + dg * dg + db * db) < 42;
      });
      if (!tooClose) {
        chosen.push({ r: avgR, g: avgG, b: avgB });
        if (chosen.length >= 5) break;
      }
    }

    return chosen.map((c) => rgbToHex(c.r, c.g, c.b));
  } catch {
    return [];
  }
}

export function createMediaStorage(dataDir) {
  const originalsDir = path.join(dataDir, 'originals');
  const thumbsDir = path.join(dataDir, 'thumbs');
  fs.mkdirSync(originalsDir, { recursive: true });
  fs.mkdirSync(thumbsDir, { recursive: true });

  async function saveImageBuffer(buffer, opts = {}) {
    const id = `img_${nanoid(12)}`;
    const originalName = opts.originalName || `${id}.jpg`;
    const detected = detectImageType(buffer, opts.mimeType, originalName);
    let ext = detected.ext;
    let mimeType = detected.mime;

    let width = 0;
    let height = 0;
    let colors = [];
    const filename = `${id}.${ext}`;
    const originalPath = path.join(originalsDir, filename);
    fs.writeFileSync(originalPath, buffer);

    let thumbFilename = `${id}.webp`;
    const thumbPath = path.join(thumbsDir, thumbFilename);

    try {
      const pipeline = sharp(buffer, { animated: false }).rotate();
      const meta = await pipeline.metadata();
      // Respect EXIF orientation swapping width & height for 5..8
      if (meta.orientation && meta.orientation >= 5 && meta.orientation <= 8) {
        width = meta.height || 0;
        height = meta.width || 0;
      } else {
        width = meta.width || 0;
        height = meta.height || 0;
      }

      await sharp(buffer, { animated: false })
        .rotate()
        .resize({ width: 640, height: 960, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 82 })
        .toFile(thumbPath);

      colors = await extractDominantColors(buffer);
    } catch {
      // Fallback: copy original as thumb if sharp cannot transcode (e.g. rare HEIC/SVG)
      thumbFilename = filename;
      fs.copyFileSync(originalPath, path.join(thumbsDir, thumbFilename));
    }

    return {
      id,
      filename,
      thumbFilename,
      originalName,
      ext: ext.toUpperCase(),
      mimeType,
      width,
      height,
      fileSize: buffer.length,
      colors,
    };
  }

  function deleteMediaFiles(filename, thumbFilename) {
    try {
      if (filename) {
        const p = path.join(originalsDir, filename);
        if (fs.existsSync(p)) fs.unlinkSync(p);
      }
      if (thumbFilename) {
        const tp = path.join(thumbsDir, thumbFilename);
        if (fs.existsSync(tp)) fs.unlinkSync(tp);
      }
    } catch {
      // Ignore cleanup failures
    }
  }

  return {
    originalsDir,
    thumbsDir,
    saveImageBuffer,
    deleteMediaFiles,
  };
}
