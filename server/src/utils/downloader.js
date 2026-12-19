const DEFAULT_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36';

export function parseDataUrl(dataUrl) {
  const match = /^data:([^;,]+)?;base64,(.+)$/i.exec(String(dataUrl || ''));
  if (!match) return null;
  const mimeType = match[1] || 'image/jpeg';
  const buffer = Buffer.from(match[2], 'base64');
  return { buffer, mimeType };
}

function guessReferer(urlStr, explicitReferer) {
  if (explicitReferer) return explicitReferer;
  try {
    const u = new URL(urlStr);
    if (
      u.hostname.includes('xhscdn.com') ||
      u.hostname.includes('xiaohongshu.com')
    ) {
      return 'https://www.xiaohongshu.com/';
    }
    if (
      u.hostname.includes('cdninstagram.com') ||
      u.hostname.includes('fbcdn.net') ||
      u.hostname.includes('instagram.com')
    ) {
      return 'https://www.instagram.com/';
    }
    if (u.hostname.includes('pximg.net')) {
      return 'https://www.pixiv.net/';
    }
    if (u.hostname.includes('hdslb.com')) {
      return 'https://www.bilibili.com/';
    }
    if (u.hostname.includes('sinaimg.cn')) {
      return 'https://weibo.com/';
    }
    return `${u.protocol}//${u.host}/`;
  } catch {
    return '';
  }
}

export async function downloadRemoteImage(input, options = {}) {
  if (typeof input === 'string' && input.startsWith('data:')) {
    const parsed = parseDataUrl(input);
    if (!parsed) throw new Error('Invalid data URL');
    return {
      buffer: parsed.buffer,
      mimeType: parsed.mimeType,
      originalName: options.originalName || 'captured-image.jpg',
      sourceUrl: options.sourceUrl || '',
    };
  }

  const urlStr = String(input || '').trim();
  if (!urlStr || (!urlStr.startsWith('http://') && !urlStr.startsWith('https://'))) {
    throw new Error(`Unsupported image URL: ${urlStr}`);
  }

  const referer = guessReferer(urlStr, options.referer);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs || 20000);

  try {
    const headers = {
      'User-Agent': DEFAULT_UA,
      Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
    };
    if (referer) headers.Referer = referer;

    const res = await fetch(urlStr, {
      headers,
      redirect: 'follow',
      signal: controller.signal,
    });

    if (!res.ok) {
      throw new Error(`HTTP ${res.status} downloading ${urlStr}`);
    }

    const arrayBuffer = await res.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    if (buffer.length === 0) {
      throw new Error('Empty image response');
    }

    const mimeType = res.headers.get('content-type') || '';
    let originalName = options.originalName || '';
    if (!originalName) {
      try {
        const pathname = new URL(urlStr).pathname;
        const base = pathname.split('/').filter(Boolean).pop() || 'image.jpg';
        originalName = decodeURIComponent(base).slice(0, 120);
      } catch {
        originalName = 'image.jpg';
      }
    }

    return {
      buffer,
      mimeType,
      originalName,
      sourceUrl: urlStr,
    };
  } finally {
    clearTimeout(timer);
  }
}
