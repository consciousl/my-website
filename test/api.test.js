import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createBlogServer } from '../lib/app.js';

let server;
let baseUrl;
let tempDir;

async function request(pathname, options = {}) {
  const response = await fetch(`${baseUrl}${pathname}`, options);
  const text = await response.text();
  let body = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  return { response, status: response.status, body };
}

before(async () => {
  tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'zhiye-api-test-'));
  const blog = await createBlogServer({
    dataDir: tempDir,
    seed: false,
    adminToken: 'test-secret-token',
    logger: { error: () => {} },
  });
  server = blog.server;
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await fs.rm(tempDir, { recursive: true, force: true });
});

test('健康检查与安全响应头', async () => {
  const { status, body, response } = await request('/api/health');
  assert.equal(status, 200);
  assert.equal(body.status, 'ok');
  assert.equal(body.posts, 0);
  assert.match(response.headers.get('content-security-policy'), /default-src 'self'/);
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
});

test('静态首页与未知路径', async () => {
  const index = await request('/');
  assert.equal(index.status, 200);
  assert.match(index.body, /知野/);
  assert.match(index.response.headers.get('content-type'), /text\/html/);

  const missing = await request('/not-found-page');
  assert.equal(missing.status, 404);
  assert.match(missing.body, /这一页没有笔记/);
});

test('路径穿越被拒绝', async () => {
  const { status } = await request('/..%2fserver.js');
  assert.equal(status, 403);
});

test('管理接口需要正确口令', async () => {
  const unauthorized = await request('/api/admin/posts');
  assert.equal(unauthorized.status, 401);

  const wrong = await request('/api/admin/posts', {
    headers: { Authorization: 'Bearer wrong-token' },
  });
  assert.equal(wrong.status, 401);

  const authorized = await request('/api/admin/posts', {
    headers: { Authorization: 'Bearer test-secret-token' },
  });
  assert.equal(authorized.status, 200);
  assert.deepEqual(authorized.body.items, []);
});

test('文章的创建、校验、读取、更新与删除', async () => {
  const invalid = await request('/api/posts', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer test-secret-token',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      title: '短',
      summary: '太短',
      content: '短',
      tags: [],
    }),
  });
  assert.equal(invalid.status, 422);
  assert.ok(invalid.body.details.length >= 3);

  const created = await request('/api/posts', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer test-secret-token',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      title: '一篇测试文章',
      summary: '这是用于接口测试的摘要，长度足够。',
      slug: 'test-post',
      tags: ['测试', '部署'],
      accent: 'ocean',
      featured: true,
      published: true,
      content: '# 标题\n\n这是正文，包含 **重点** 和 <script>alert(1)</script>。\n\n## 小节\n\n- 列表项',
    }),
  });
  assert.equal(created.status, 201);
  assert.equal(created.body.post.slug, 'test-post');
  assert.equal(created.body.post.published, true);

  const detail = await request('/api/posts/test-post');
  assert.equal(detail.status, 200);
  assert.match(detail.body.post.contentHtml, /<strong>重点<\/strong>/);
  assert.doesNotMatch(detail.body.post.contentHtml, /<script>/);
  assert.equal(detail.body.post.toc[0].id, '小节');

  const list = await request('/api/posts?q=测试');
  assert.equal(list.body.total, 1);
  assert.equal(list.body.siteTotal, 1);

  const byTag = await request('/api/posts?tag=部署');
  assert.equal(byTag.body.total, 1);

  const duplicateSlug = await request('/api/posts', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer test-secret-token',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      title: '重复 slug',
      summary: '这篇文章使用重复的 slug，应该被自动改名。',
      slug: 'test-post',
      tags: ['测试'],
      content: '这是一段足够长的正文内容，用来测试 slug 去重。',
      published: true,
    }),
  });
  assert.equal(duplicateSlug.status, 201);
  assert.equal(duplicateSlug.body.post.slug, 'test-post-2');

  const draft = await request('/api/posts', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer test-secret-token',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      title: '一篇草稿',
      summary: '这是一篇草稿的摘要，公开接口不应该读到。',
      slug: 'draft-post',
      tags: ['测试'],
      content: '这是一段足够长的草稿正文，用于验证公开可见性。',
      published: false,
    }),
  });
  assert.equal(draft.status, 201);

  const hiddenDraft = await request('/api/posts/draft-post');
  assert.equal(hiddenDraft.status, 404);

  const adminList = await request('/api/admin/posts', {
    headers: { Authorization: 'Bearer test-secret-token' },
  });
  assert.equal(adminList.body.items.length, 3);

  const updated = await request(`/api/posts/${draft.body.post.id}`, {
    method: 'PUT',
    headers: {
      Authorization: 'Bearer test-secret-token',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      title: '草稿已发布',
      summary: '草稿发布后的摘要，长度仍然足够。',
      slug: 'draft-post',
      tags: ['测试', '发布'],
      accent: 'clay',
      published: true,
      content: '# 草稿\n\n现在这篇草稿已经发布了。\n\n## 内容\n\n正文。',
    }),
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.post.published, true);

  const nowVisible = await request('/api/posts/draft-post');
  assert.equal(nowVisible.status, 200);

  const deleted = await request(`/api/posts/${draft.body.post.id}`, {
    method: 'DELETE',
    headers: { Authorization: 'Bearer test-secret-token' },
  });
  assert.equal(deleted.status, 200);
  assert.equal(deleted.body.ok, true);

  const afterDelete = await request('/api/posts/draft-post');
  assert.equal(afterDelete.status, 404);
});

test('首次启动会从 content 目录生成种子文章', async () => {
  const seedDir = await fs.mkdtemp(path.join(os.tmpdir(), 'zhiye-seed-test-'));
  const blog = await createBlogServer({
    dataDir: seedDir,
    adminToken: 'seed-test-token',
    logger: { error: () => {} },
  });
  await new Promise((resolve) => blog.server.listen(0, '127.0.0.1', resolve));
  const port = blog.server.address().port;

  const listResponse = await fetch(`http://127.0.0.1:${port}/api/posts`);
  const list = await listResponse.json();
  assert.equal(list.siteTotal, 6);
  assert.ok(list.tags.length >= 6);

  const detailResponse = await fetch(
    `http://127.0.0.1:${port}/api/posts/http-cache-explained`,
  );
  const detail = await detailResponse.json();
  assert.match(detail.post.title, /HTTP 缓存/);
  assert.ok(detail.post.toc.length >= 3);
  assert.match(detail.post.contentHtml, /<h2/);

  await new Promise((resolve) => blog.server.close(resolve));
  await fs.rm(seedDir, { recursive: true, force: true });
});

test('未配置 ADMIN_TOKEN 时管理接口返回 503', async () => {
  const noAuthDir = await fs.mkdtemp(path.join(os.tmpdir(), 'zhiye-noauth-test-'));
  const blog = await createBlogServer({
    dataDir: noAuthDir,
    seed: false,
    adminToken: '',
    logger: { error: () => {} },
  });
  await new Promise((resolve) => blog.server.listen(0, '127.0.0.1', resolve));
  const port = blog.server.address().port;

  const response = await fetch(`http://127.0.0.1:${port}/api/admin/posts`);
  assert.equal(response.status, 503);
  const body = await response.json();
  assert.match(body.error, /ADMIN_TOKEN/);

  await new Promise((resolve) => blog.server.close(resolve));
  await fs.rm(noAuthDir, { recursive: true, force: true });
});
