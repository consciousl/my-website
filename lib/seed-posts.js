import { readFileSync } from 'node:fs';

function readContent(fileName) {
  return readFileSync(new URL(`../content/${fileName}`, import.meta.url), 'utf8').trim();
}

const definitions = [
  {
    id: 'seed-http-cache',
    slug: 'http-cache-explained',
    title: 'HTTP 缓存：把“要不要重新请求”讲清楚',
    summary:
      '从强缓存、协商缓存到 CDN，一条请求到底在哪些层被缓存？用一张心智地图把 Cache-Control 和 ETag 串起来。',
    tags: ['网络', '性能'],
    accent: 'moss',
    featured: true,
    file: '01-http-cache.md',
    createdAt: '2026-11-28T01:30:00.000Z',
    updatedAt: '2026-11-28T01:30:00.000Z',
  },
  {
    id: 'seed-nginx-proxy',
    slug: 'nginx-reverse-proxy',
    title: 'Nginx 反向代理：从 80 端口到 Node 进程',
    summary:
      'Nginx 为什么监听 80，Node 却只跑在 127.0.0.1？从请求链路、proxy_set_header 到 502 排查，一次讲清反向代理。',
    tags: ['部署', 'Nginx'],
    accent: 'ocean',
    featured: false,
    file: '02-nginx-reverse-proxy.md',
    createdAt: '2026-11-21T03:10:00.000Z',
    updatedAt: '2026-11-24T02:00:00.000Z',
  },
  {
    id: 'seed-dns',
    slug: 'dns-resolution',
    title: '输入域名之后，DNS 到底做了什么？',
    summary:
      '从根域名服务器到本地缓存，输入域名后发生了什么？顺带整理 A/CNAME/TTL 与打不开时的分层排查法。',
    tags: ['网络', '域名'],
    accent: 'amber',
    featured: false,
    file: '03-dns-resolution.md',
    createdAt: '2026-11-15T06:00:00.000Z',
    updatedAt: '2026-11-15T06:00:00.000Z',
  },
  {
    id: 'seed-linux-first-day',
    slug: 'linux-server-first-day',
    title: '拿到一台新 ECS，先做这 8 件事',
    summary:
      '从更新系统、创建普通用户到安全组和备份，一份新服务器到手后的基础配置清单。',
    tags: ['Linux', '运维'],
    accent: 'clay',
    featured: false,
    file: '04-linux-server-first-day.md',
    createdAt: '2026-11-08T02:20:00.000Z',
    updatedAt: '2026-11-09T01:00:00.000Z',
  },
  {
    id: 'seed-https',
    slug: 'https-certificate',
    title: 'HTTPS 不是“加个锁”：证书、握手与自动续期',
    summary:
      '证书链、TLS 握手、Certbot 自动续期，以及那些让浏览器报警的常见配置错误。',
    tags: ['安全', '部署'],
    accent: 'plum',
    featured: false,
    file: '05-https-certificate.md',
    createdAt: '2026-10-30T07:45:00.000Z',
    updatedAt: '2026-10-30T07:45:00.000Z',
  },
  {
    id: 'seed-deploy-choices',
    slug: 'deploy-choices',
    title: '小项目部署选型：Docker、PM2 还是 systemd？',
    summary:
      'systemd、PM2、Docker 各自解决什么问题？给单机小项目一份不绕弯的部署选型建议。',
    tags: ['部署', '工程化'],
    accent: 'slate',
    featured: false,
    file: '06-deploy-choices.md',
    createdAt: '2026-10-22T04:00:00.000Z',
    updatedAt: '2026-10-22T04:00:00.000Z',
  },
];

export const seedPosts = definitions.map(({ file, ...post }) => ({
  ...post,
  content: readContent(file),
  published: true,
}));
