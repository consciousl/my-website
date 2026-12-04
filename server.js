import path from 'node:path';
import { loadEnvFile } from './lib/env.js';
import { createBlogServer } from './lib/app.js';

loadEnvFile(path.resolve(process.cwd(), '.env'));

const isProduction = process.env.NODE_ENV === 'production';
const host = process.env.HOST || '127.0.0.1';
const port = Number(process.env.PORT || 3000);
const adminToken =
  process.env.ADMIN_TOKEN || (isProduction ? '' : 'demo-admin');
const trustProxy = process.env.TRUST_PROXY === '1' || process.env.TRUST_PROXY === 'true';

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error(`[knowledge-blog] PORT 配置不正确：${process.env.PORT}`);
  process.exit(1);
}

if (isProduction && !adminToken) {
  console.warn(
    '[knowledge-blog] 警告：生产环境未配置 ADMIN_TOKEN，管理接口已禁用。\n' +
      '                  请在 .env 中设置一个足够长的随机口令后重启。',
  );
}

if (!isProduction && !process.env.ADMIN_TOKEN) {
  console.warn(
    '[knowledge-blog] 本地演示模式：未配置 ADMIN_TOKEN，使用默认口令 demo-admin。\n' +
      '                  生产环境请务必在 .env 中设置独立口令。',
  );
}

let blog;
try {
  blog = await createBlogServer({
    adminToken,
    trustProxy,
    logger: console,
  });
} catch (error) {
  console.error('[knowledge-blog] 启动失败：', error.message);
  process.exit(1);
}

const { server } = blog;

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(
      `[knowledge-blog] 端口 ${port} 已被占用。请修改 .env 中的 PORT，或停止占用该端口的进程。`,
    );
  } else {
    console.error('[knowledge-blog] HTTP 服务错误：', error);
  }
  process.exit(1);
});

server.listen(port, host, () => {
  const displayHost = host === '0.0.0.0' ? 'localhost' : host;
  console.log('');
  console.log('  知野 · Knowledge Blog');
  console.log(`  本地地址   http://${displayHost}:${port}`);
  console.log(`  管理后台   http://${displayHost}:${port}/admin.html`);
  console.log(`  健康检查   http://${displayHost}:${port}/api/health`);
  console.log(`  数据文件   ${path.join(blog.config.dataDir, 'posts.json')}`);
  console.log(`  管理接口   ${blog.config.adminEnabled ? '已启用' : '未启用（缺少 ADMIN_TOKEN）'}`);
  if (!isProduction && !process.env.ADMIN_TOKEN) {
    console.log('  演示口令   demo-admin');
  }
  console.log('');
});

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  console.log(`[knowledge-blog] 收到 ${signal}，正在关闭服务...`);

  const forceExit = setTimeout(() => {
    console.error('[knowledge-blog] 关闭超时，强制退出');
    process.exit(1);
  }, 5000);
  forceExit.unref();

  server.close(() => {
    clearTimeout(forceExit);
    console.log('[knowledge-blog] 已安全关闭');
    process.exit(0);
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
