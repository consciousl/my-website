import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { countReadingMinutes, renderMarkdown } from './markdown.js';
import { PostStore } from './store.js';

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_PUBLIC_DIR = path.resolve(MODULE_DIR, '../public');
const DEFAULT_DATA_DIR = path.resolve(MODULE_DIR, '../data');
const MAX_BODY_BYTES = 512 * 1024;

const ACCENTS = new Set(['moss', 'ocean', 'clay', 'amber', 'plum', 'slate']);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy':
    "default-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; " +
    "img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; object-src 'none'",
};

function createHttpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function sendJson(res, status, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(body);
}

function sendMethodNotAllowed(res, allowed) {
  sendJson(res, 405, { error: '请求方法不被支持' }, { Allow: allowed.join(', ') });
}

function normalizeWhitespace(value) {
  return String(value ?? '').replace(/\r\n?/g, '\n').trim();
}

function normalizeTags(value) {
  const list = Array.isArray(value)
    ? value
    : String(value ?? '')
        .split(/[,，]/)
        .map((tag) => tag.trim());

  const tags = [];
  for (const item of list) {
    const tag = String(item ?? '').trim().replace(/\s+/g, ' ');
    if (!tag) {
      continue;
    }
    if (!tags.includes(tag)) {
      tags.push(tag);
    }
  }
  return tags;
}

function suggestSlug(title) {
  const ascii = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);

  if (ascii.length >= 3) {
    return ascii;
  }

  const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  return `note-${date}-${crypto.randomBytes(2).toString('hex')}`;
}

function validatePostPayload(payload) {
  const title = normalizeWhitespace(payload.title);
  const summary = normalizeWhitespace(payload.summary);
  const content = normalizeWhitespace(payload.content);
  const tags = normalizeTags(payload.tags);
  const rawSlug = normalizeWhitespace(payload.slug).toLowerCase();
  const errors = [];

  if (title.length < 2 || title.length > 120) {
    errors.push('标题长度需要在 2 到 120 个字符之间');
  }
  if (summary.length < 8 || summary.length > 300) {
    errors.push('摘要长度需要在 8 到 300 个字符之间');
  }
  if (content.length < 20 || content.length > 100000) {
    errors.push('正文长度需要在 20 到 100000 个字符之间');
  }
  if (tags.length < 1 || tags.length > 5) {
    errors.push('请设置 1 到 5 个标签');
  }
  if (tags.some((tag) => tag.length > 20)) {
    errors.push('单个标签不能超过 20 个字符');
  }

  const slug = rawSlug || suggestSlug(title);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length < 3 || slug.length > 80) {
    errors.push('链接别名只能使用小写字母、数字和连字符，长度 3 到 80 个字符');
  }

  return {
    errors,
    value: {
      title,
      summary,
      content,
      tags,
      slug,
      accent: ACCENTS.has(payload.accent) ? payload.accent : 'moss',
      featured: payload.featured === true || payload.featured === 'true',
      published: payload.published !== false && payload.published !== 'false',
    },
  };
}

function publicListItem(post) {
  return {
    id: post.id,
    slug: post.slug,
    title: post.title,
    summary: post.summary,
    tags: post.tags,
    accent: ACCENTS.has(post.accent) ? post.accent : 'moss',
    featured: Boolean(post.featured),
    published: Boolean(post.published),
    createdAt: post.createdAt,
    updatedAt: post.updatedAt,
    readingMinutes: countReadingMinutes(post.content),
  };
}

function adminListItem(post) {
  return {
    ...publicListItem(post),
    content: post.content,
  };
}

function publicDetail(post, store) {
  const { html, toc } = renderMarkdown(post.content, { stripLeadingH1: true });
  return {
    ...publicListItem(post),
    contentHtml: html,
    toc,
    related: store.findRelated(post, 3).map(publicListItem),
  };
}

async function readJsonBody(req) {
  const contentType = String(req.headers['content-type'] || '');
  if (contentType && !contentType.toLowerCase().includes('application/json')) {
    throw createHttpError(415, '请求体必须使用 application/json');
  }

  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) {
      throw createHttpError(413, '请求体不能超过 512KB');
    }
    chunks.push(chunk);
  }

  if (size === 0) {
    throw createHttpError(400, '请求体不能为空');
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw createHttpError(400, '请求体不是合法的 JSON');
  }
}

function safeCompare(left, right) {
  const leftHash = crypto.createHash('sha256').update(String(left)).digest();
  const rightHash = crypto.createHash('sha256').update(String(right)).digest();
  return crypto.timingSafeEqual(leftHash, rightHash);
}

function parseBearerToken(req) {
  const header = String(req.headers.authorization || '');
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : '';
}

function contentTypeFor(filePath) {
  return MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
}

export async function createBlogServer(options = {}) {
  const publicDir = path.resolve(options.publicDir || DEFAULT_PUBLIC_DIR);
  const dataDir = path.resolve(options.dataDir || DEFAULT_DATA_DIR);
  const adminToken = String(options.adminToken ?? '');
  const trustProxy = Boolean(options.trustProxy);
  const logger = options.logger || console;

  const store = new PostStore({ dataDir, seed: options.seed !== false });
  await store.init();

  const failedAuthAttempts = new Map();
  const AUTH_WINDOW_MS = 10 * 60 * 1000;
  const AUTH_MAX_FAILURES = 10;

  function clientIp(req) {
    if (trustProxy) {
      const realIp = String(req.headers['x-real-ip'] || '').trim();
      if (realIp) {
        return realIp;
      }
    }
    return req.socket.remoteAddress || 'unknown';
  }

  function requireAdmin(req, res) {
    if (!adminToken) {
      sendJson(res, 503, {
        error: '管理接口未启用：请在服务器 .env 中配置 ADMIN_TOKEN 后重启服务',
      });
      return false;
    }

    const ip = clientIp(req);
    const now = Date.now();
    const attempt = failedAuthAttempts.get(ip);

    if (attempt && attempt.resetAt > now && attempt.count >= AUTH_MAX_FAILURES) {
      const retryAfter = Math.ceil((attempt.resetAt - now) / 1000);
      sendJson(
        res,
        429,
        { error: '口令错误次数过多，请稍后再试' },
        { 'Retry-After': String(retryAfter) },
      );
      return false;
    }

    if (!safeCompare(parseBearerToken(req), adminToken)) {
      if (!attempt || attempt.resetAt <= now) {
        failedAuthAttempts.set(ip, { count: 1, resetAt: now + AUTH_WINDOW_MS });
      } else {
        attempt.count += 1;
      }
      sendJson(res, 401, { error: '管理口令不正确' });
      return false;
    }

    failedAuthAttempts.delete(ip);
    return true;
  }

  async function serveStatic(req, res, pathname) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      sendMethodNotAllowed(res, ['GET', 'HEAD']);
      return;
    }

    let decoded;
    try {
      decoded = decodeURIComponent(pathname);
    } catch {
      sendJson(res, 400, { error: '请求路径格式不正确' });
      return;
    }

    const relativePath = decoded === '/' ? '/index.html' : decoded;
    let filePath = path.resolve(publicDir, `.${relativePath}`);
    if (filePath !== publicDir && !filePath.startsWith(`${publicDir}${path.sep}`)) {
      sendJson(res, 403, { error: '禁止访问该路径' });
      return;
    }

    let status = 200;
    let fileData;
    try {
      const stat = await fs.stat(filePath);
      if (stat.isDirectory()) {
        filePath = path.join(filePath, 'index.html');
      }
      fileData = await fs.readFile(filePath);
    } catch {
      status = 404;
      try {
        fileData = await fs.readFile(path.join(publicDir, '404.html'));
        filePath = path.join(publicDir, '404.html');
      } catch {
        sendJson(res, 404, { error: '页面不存在' });
        return;
      }
    }

    const cacheControl = filePath.endsWith('.html') ? 'no-cache' : 'public, max-age=3600';

    res.writeHead(status, {
      ...SECURITY_HEADERS,
      'Content-Type': contentTypeFor(filePath),
      'Content-Length': fileData.length,
      'Cache-Control': cacheControl,
    });

    if (req.method === 'HEAD') {
      res.end();
    } else {
      res.end(fileData);
    }
  }

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://localhost');
      let pathname = url.pathname;
      if (pathname.length > 1) {
        pathname = pathname.replace(/\/+$/, '');
      }

      if (pathname === '/api/health') {
        if (req.method !== 'GET') {
          sendMethodNotAllowed(res, ['GET']);
          return;
        }
        sendJson(res, 200, {
          status: 'ok',
          now: new Date().toISOString(),
          uptimeSeconds: Math.round(process.uptime()),
          posts: store.posts.length,
          adminEnabled: Boolean(adminToken),
        });
        return;
      }

      if (pathname === '/api/posts') {
        if (req.method === 'GET') {
          const query = String(url.searchParams.get('q') || '').slice(0, 100);
          const tag = String(url.searchParams.get('tag') || '').slice(0, 40);
          const posts = store.list({ query, tag });
          const allPosts = store.list();
          const latestUpdatedAt = allPosts.reduce(
            (latest, post) => (!latest || post.updatedAt > latest ? post.updatedAt : latest),
            null,
          );
          sendJson(res, 200, {
            items: posts.map(publicListItem),
            total: posts.length,
            siteTotal: allPosts.length,
            latestUpdatedAt,
            tags: store.tags(),
          });
          return;
        }

        if (req.method === 'POST') {
          if (!requireAdmin(req, res)) {
            return;
          }
          const payload = await readJsonBody(req);
          const { errors, value } = validatePostPayload(payload);
          if (errors.length > 0) {
            sendJson(res, 422, { error: errors[0], details: errors });
            return;
          }
          const post = await store.create(value);
          sendJson(res, 201, { post: adminListItem(post) });
          return;
        }

        sendMethodNotAllowed(res, ['GET', 'POST']);
        return;
      }

      if (pathname === '/api/admin/posts') {
        if (req.method !== 'GET') {
          sendMethodNotAllowed(res, ['GET']);
          return;
        }
        if (!requireAdmin(req, res)) {
          return;
        }
        const posts = store.list({ includeDrafts: true });
        sendJson(res, 200, { items: posts.map(adminListItem) });
        return;
      }

      const postMatch = pathname.match(/^\/api\/posts\/([^/]+)$/);
      if (postMatch) {
        let slugOrId;
        try {
          slugOrId = decodeURIComponent(postMatch[1]);
        } catch {
          sendJson(res, 400, { error: '文章标识格式不正确' });
          return;
        }

        if (req.method === 'GET') {
          const post = store.findBySlug(slugOrId);
          if (!post) {
            sendJson(res, 404, { error: '文章不存在或尚未发布' });
            return;
          }
          sendJson(res, 200, { post: publicDetail(post, store) });
          return;
        }

        if (req.method === 'PUT' || req.method === 'DELETE') {
          if (!requireAdmin(req, res)) {
            return;
          }

          if (req.method === 'DELETE') {
            const removed = await store.remove(slugOrId);
            if (!removed) {
              sendJson(res, 404, { error: '文章不存在' });
              return;
            }
            sendJson(res, 200, { ok: true });
            return;
          }

          const payload = await readJsonBody(req);
          const { errors, value } = validatePostPayload(payload);
          if (errors.length > 0) {
            sendJson(res, 422, { error: errors[0], details: errors });
            return;
          }
          const post = await store.update(slugOrId, value);
          if (!post) {
            sendJson(res, 404, { error: '文章不存在' });
            return;
          }
          sendJson(res, 200, { post: adminListItem(post) });
          return;
        }

        sendMethodNotAllowed(res, ['GET', 'PUT', 'DELETE']);
        return;
      }

      if (pathname.startsWith('/api/')) {
        sendJson(res, 404, { error: '接口不存在' });
        return;
      }

      await serveStatic(req, res, pathname);
    } catch (error) {
      if (error.status) {
        sendJson(res, error.status, { error: error.message });
        return;
      }
      logger.error?.('[knowledge-blog] 请求处理失败:', error);
      if (!res.headersSent) {
        sendJson(res, 500, { error: '服务器内部错误' });
      } else {
        res.end();
      }
    }
  });

  server.on('clientError', (_error, socket) => {
    if (socket.writable) {
      socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
    }
  });

  return {
    server,
    store,
    config: { publicDir, dataDir, adminEnabled: Boolean(adminToken), trustProxy },
  };
}
