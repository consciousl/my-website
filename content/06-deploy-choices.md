# 小项目部署选型：Docker、PM2 还是 systemd？

一个人维护的小项目，部署方式往往比大厂简单得多。面对 Docker、PM2、systemd 这些名词，最容易犯的错是：工具越堆越多，却说不清每一层在解决什么问题。

## 先分清它们的位置

- **systemd**：Linux 自带的进程与服务管理器，负责开机自启、崩溃重启、日志收集
- **PM2**：Node.js 进程管理器，功能类似 systemd，但更贴近 Node 生态
- **Docker**：容器运行时，把应用和依赖打包成镜像，解决环境一致性问题

它们不是互相替代的关系。Docker 里也可以跑 PM2，PM2 也可以被 systemd 管理——只是通常没必要套娃。

## 三种常见组合

### 方案一：systemd + Nginx（推荐入门）

```ini
[Unit]
Description=Knowledge Blog
After=network.target

[Service]
Type=simple
User=blog
WorkingDirectory=/opt/knowledge-blog
EnvironmentFile=/opt/knowledge-blog/.env
ExecStart=/usr/bin/node server.js
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
```

优点：

- 系统自带，不额外安装
- 日志进 journald，`journalctl -u` 直接看
- 开机自启、崩溃重启都有
- 配置透明，适合理解部署链路

缺点：换机器时要重新装 Node 和依赖。

### 方案二：PM2 + Nginx

```bash
pm2 start server.js --name knowledge-blog
pm2 save
pm2 startup
```

PM2 的优点是命令直观，自带日志查看、进程列表和集群模式。但 `pm2 startup` 本质上也是生成一个 systemd 服务，多了一层抽象。对于单进程小站，收益有限。

### 方案三：Docker + Nginx

```dockerfile
FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
EXPOSE 3000
CMD ["node", "server.js"]
```

优点：

- 环境一致，换机器只需拉镜像
- 依赖、运行时、启动命令都固化在镜像里
- 适合多服务编排和持续交付

缺点：

- 需要理解镜像、容器、卷、网络
- 数据持久化要单独处理
- 小项目可能为了“标准化”付出额外维护成本

## 怎么选

可以按这个顺序判断：

1. **只有一台服务器、一个 Node 进程**：systemd 足够
2. **需要频繁发布、多人协作、环境经常不一致**：考虑 Docker
3. **已经在用 PM2 且团队熟悉**：没必要为了“纯 systemd”迁移
4. **需要多副本、自动扩缩容**：再考虑容器编排，而不是一上来就 Kubernetes

这个演示项目选择 systemd，是因为它的目标是让你看清“代码 → 进程 → Nginx → 域名”的完整链路。等这条链路跑通，再上 Docker 会轻松很多。

## 不管选哪种，都要处理这四件事

- **进程守护**：挂了能不能自动起来
- **日志**：出错时去哪里看
- **数据持久化**：容器删了数据还在不在
- **发布与回滚**：新版本有问题，能不能几分钟内退回去

工具只是手段。能稳定运行、能快速定位、能安全回滚，才是一套合格的部署方案。
