import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { seedPosts } from './seed-posts.js';

const DATA_VERSION = 1;

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function assertPostShape(post, index) {
  if (
    !post ||
    typeof post.id !== 'string' ||
    typeof post.slug !== 'string' ||
    typeof post.title !== 'string' ||
    typeof post.content !== 'string'
  ) {
    throw new Error(`数据文件中的第 ${index + 1} 篇文章格式不正确`);
  }
}

export class PostStore {
  constructor({ dataDir, seed = true, fileName = 'posts.json' }) {
    if (!dataDir) {
      throw new Error('PostStore 需要 dataDir');
    }
    this.dataDir = dataDir;
    this.filePath = path.join(dataDir, fileName);
    this.seed = seed;
    this.posts = [];
    this.writeQueue = Promise.resolve();
  }

  async init() {
    await fs.mkdir(this.dataDir, { recursive: true });

    let raw;
    try {
      raw = await fs.readFile(this.filePath, 'utf8');
    } catch (error) {
      if (error.code !== 'ENOENT') {
        throw error;
      }

      this.posts = this.seed ? clone(seedPosts) : [];
      await this.#writeNow();
      return;
    }

    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new Error(
        `无法解析数据文件 ${this.filePath}。请先备份该文件，再检查 JSON 格式是否完整。`,
      );
    }

    const posts = Array.isArray(parsed) ? parsed : parsed.posts;
    if (!Array.isArray(posts)) {
      throw new Error(`数据文件 ${this.filePath} 缺少 posts 数组`);
    }
    posts.forEach(assertPostShape);
    this.posts = posts;
  }

  list({ query = '', tag = '', includeDrafts = false } = {}) {
    const normalizedQuery = query.trim().toLowerCase();
    const normalizedTag = tag.trim();

    return this.posts
      .filter((post) => includeDrafts || post.published)
      .filter((post) => {
        if (!normalizedTag) {
          return true;
        }
        return post.tags.some((item) => item.toLowerCase() === normalizedTag.toLowerCase());
      })
      .filter((post) => {
        if (!normalizedQuery) {
          return true;
        }
        return [post.title, post.summary, ...post.tags]
          .join('\n')
          .toLowerCase()
          .includes(normalizedQuery);
      })
      .sort((left, right) => new Date(right.createdAt) - new Date(left.createdAt))
      .map((post) => clone(post));
  }

  findById(id, { includeDrafts = true } = {}) {
    const post = this.posts.find((item) => item.id === id);
    if (!post || (!includeDrafts && !post.published)) {
      return null;
    }
    return clone(post);
  }

  findBySlug(slug, { includeDrafts = false } = {}) {
    const post = this.posts.find((item) => item.slug === slug);
    if (!post || (!includeDrafts && !post.published)) {
      return null;
    }
    return clone(post);
  }

  tags() {
    const counts = new Map();
    for (const post of this.posts) {
      if (!post.published) {
        continue;
      }
      for (const tag of post.tags) {
        counts.set(tag, (counts.get(tag) || 0) + 1);
      }
    }
    return [...counts.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((left, right) => right.count - left.count || left.name.localeCompare(right.name, 'zh-CN'));
  }

  findRelated(post, limit = 3) {
    return this.posts
      .filter((item) => item.published && item.id !== post.id)
      .map((item) => ({
        post: item,
        score: item.tags.filter((tag) => post.tags.includes(tag)).length,
      }))
      .filter(({ score }) => score > 0)
      .sort(
        (left, right) =>
          right.score - left.score ||
          new Date(right.post.createdAt) - new Date(left.post.createdAt),
      )
      .slice(0, limit)
      .map(({ post: item }) => clone(item));
  }

  #uniqueSlug(baseSlug, excludeId = null) {
    const used = new Set(
      this.posts.filter((post) => post.id !== excludeId).map((post) => post.slug),
    );
    if (!used.has(baseSlug)) {
      return baseSlug;
    }

    let suffix = 2;
    while (used.has(`${baseSlug}-${suffix}`)) {
      suffix += 1;
    }
    return `${baseSlug}-${suffix}`;
  }

  async create(input) {
    const now = new Date().toISOString();
    const slug = this.#uniqueSlug(input.slug);
    const post = {
      id: crypto.randomUUID(),
      slug,
      title: input.title,
      summary: input.summary,
      content: input.content,
      tags: input.tags,
      accent: input.accent,
      featured: Boolean(input.featured),
      published: input.published !== false,
      createdAt: now,
      updatedAt: now,
    };

    this.posts.push(post);
    await this.#persist();
    return clone(post);
  }

  async update(id, input) {
    const index = this.posts.findIndex((post) => post.id === id);
    if (index === -1) {
      return null;
    }

    const current = this.posts[index];
    const next = {
      ...current,
      title: input.title,
      summary: input.summary,
      content: input.content,
      tags: input.tags,
      accent: input.accent,
      featured: Boolean(input.featured),
      published: input.published !== false,
      slug: this.#uniqueSlug(input.slug, id),
      updatedAt: new Date().toISOString(),
    };

    this.posts[index] = next;
    await this.#persist();
    return clone(next);
  }

  async remove(id) {
    const index = this.posts.findIndex((post) => post.id === id);
    if (index === -1) {
      return false;
    }
    this.posts.splice(index, 1);
    await this.#persist();
    return true;
  }

  async #persist() {
    this.writeQueue = this.writeQueue
      .catch(() => {})
      .then(() => this.#writeNow());
    return this.writeQueue;
  }

  async #writeNow() {
    const payload = JSON.stringify(
      {
        version: DATA_VERSION,
        updatedAt: new Date().toISOString(),
        posts: this.posts,
      },
      null,
      2,
    );

    const temporaryPath = `${this.filePath}.${process.pid}.tmp`;
    await fs.writeFile(temporaryPath, `${payload}\n`, 'utf8');
    await fs.rename(temporaryPath, this.filePath);
  }
}
