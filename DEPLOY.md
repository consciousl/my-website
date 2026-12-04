# 从零部署到阿里云 ECS

这份文档以一台全新的阿里云 ECS 为例，把「代码上传 → Node 进程 → Nginx → 域名 → HTTPS」完整走一遍。命令以 **Ubuntu 22.04/24.04** 为主，Alibaba Cloud Linux / RHEL 系的差异会单独标注。

> 如果你还没有服务器：在阿里云 ECS 控制台购买一台 1 核 2G 起步的实例即可。本文不依赖任何阿里云专有服务，换成腾讯云、华为云或本地虚拟机同样适用。

## 0. 先看全景

```text
你的电脑
  │ scp / rsync
  ▼
阿里云 ECS（公网 IP）
  │
  ├─ 22   SSH
  ├─ 80   HTTP  ──→ Nginx ──→ public/ 静态页面
  └─ 443  HTTPS ──→ Nginx ──→ /api/* 反向代理 ──→ Node 127.0.0.1:3000
                                                       │
                                                       └─ data/posts.json
```

需要放行的端口只有 22、80、443。**3000 端口只监听本机，不要对公网开放。**

最终目录：

```text
/opt/knowledge-blog/
├─ server.js
├─ public/
├─ data/posts.json
├─ .env
└─ ...
```

## 1. 准备清单

- 一台 ECS，记下**公网 IP**
- 一个域名，能修改 DNS 解析
- 项目压缩包或代码目录（本仓库）
- 本地终端（Windows PowerShell、macOS Terminal 或 Linux Shell）
- 如果 ECS 在中国大陆地域：域名需要完成 **ICP 备案**

> **备案提醒**：中国大陆地域的 ECS 对外提供网站服务，域名通常需要先完成 ICP 备案。没有备案时，80/443 的域名访问可能被拦截。香港、新加坡等境外地域一般不需要备案，但访问速度和合规要求不同。买服务器前先确认这一点，可以少走很多弯路。

## 2. 配置安全组

进入 **ECS 控制台 → 实例 → 安全组 → 入方向规则**，添加：

| 端口 | 来源 | 用途 |
| --- | --- | --- |
| 22 | 你的公网 IP/32（推荐） | SSH 登录 |
| 80 | 0.0.0.0/0 | HTTP |
| 443 | 0.0.0.0/0 | HTTPS |

不要添加 3000。应用只监听 `127.0.0.1`，Nginx 通过本机回环地址访问它。

如果系统内启用了 ufw 或 firewalld，也要同步放行：

```bash
# Ubuntu
sudo ufw allow 22/tcp
sudo ufw allow 80,443/tcp
sudo ufw enable

# Alibaba Cloud Linux / RHEL 系
sudo firewall-cmd --permanent --add-service=ssh
sudo firewall-cmd --permanent --add-service=http
sudo firewall-cmd --permanent --add-service=https
sudo firewall-cmd --reload
```

## 3. 连接服务器

推荐使用 SSH 密钥。首次可以用控制台的远程连接或密码登录，之后尽快换成密钥。

```bash
ssh root@你的服务器公网IP
```

登录后先确认系统版本：

```bash
cat /etc/os-release
```

后续命令涉及 `apt` 和 `dnf`，请按实际系统选择。

### 可选：创建日常使用的普通用户

不建议长期用 root 操作。可以创建一个 `deploy` 用户：

```bash
adduser deploy
usermod -aG sudo deploy      # Ubuntu/Debian
# usermod -aG wheel deploy   # RHEL 系

# 把本机的公钥复制过去（在本地执行）
ssh-copy-id deploy@你的服务器IP
```

确认 `deploy` 能免密登录后，再考虑关闭 SSH 密码登录。**修改 SSH 配置时保留当前会话，另开一个终端验证，避免把自己锁在门外。**

## 4. 安装 Node.js 与 Nginx

### Ubuntu / Debian

```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y nginx curl ca-certificates

# NodeSource 安装 Node 22 LTS
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs

node -v
nginx -v
```

### Alibaba Cloud Linux / RHEL 系

```bash
sudo dnf install -y nginx curl ca-certificates
sudo dnf install -y nodejs npm

node -v
nginx -v
```

如果 `node -v` 低于 **18.17**，不要继续，先升级 Node：

```bash
# 可选：NodeSource RPM 源（以官方脚本实际支持的系统为准）
curl -fsSL https://rpm.nodesource.com/setup_22.x | sudo -E bash -
sudo dnf install -y nodejs
node -v
```

这个项目没有第三方依赖，所以**不需要执行 `npm install`**。服务器上只需要 Node 和 Nginx。

验证 Nginx：

```bash
sudo systemctl enable --now nginx
sudo systemctl status nginx --no-pager
curl -I http://127.0.0.1
```

## 5. 上传项目并配置环境变量

### 5.1 从本地上传

在**本地项目目录的上一级**执行（Windows PowerShell 同样可用）：

```bash
scp -r knowledge-blog deploy@你的服务器IP:/tmp/
```

如果文件较多，推荐 `rsync`：

```bash
rsync -avz --exclude 'data/posts.json' --exclude '.env' \
  knowledge-blog/ deploy@你的服务器IP:/tmp/knowledge-blog/
```

> **不要把本地的 `.env` 和 `data/posts.json` 上传到服务器。** 前者可能包含本地测试口令，后者可能包含本地的测试文章。本文提供的压缩包已经排除了这两个文件；首次启动会自动生成 6 篇种子文章。

### 5.2 在服务器上放置文件

```bash
# 创建运行应用的系统用户（不能登录）
sudo useradd --system --home /opt/knowledge-blog --shell /usr/sbin/nologin blog || true

sudo mkdir -p /opt/knowledge-blog/data
sudo cp -a /tmp/knowledge-blog/. /opt/knowledge-blog/
cd /opt/knowledge-blog

# 生成管理口令，先记下来，后面登录写作台要用
openssl rand -hex 24

# 创建生产环境配置
sudo cp .env.example .env
sudo nano .env
```

把 `.env` 改成下面这样（`ADMIN_TOKEN` 换成上面生成的值）：

```dotenv
NODE_ENV=production
HOST=127.0.0.1
PORT=3000
ADMIN_TOKEN=把这里换成随机长口令
TRUST_PROXY=1
```

保存后设置权限：

```bash
sudo chown -R blog:blog /opt/knowledge-blog
sudo find /opt/knowledge-blog -type d -exec chmod 755 {} \;
sudo find /opt/knowledge-blog -type f -exec chmod 644 {} \;
sudo chmod 600 /opt/knowledge-blog/.env
sudo chmod 700 /opt/knowledge-blog/data
```

说明：

- Nginx 需要能读取 `public/`，所以目录 755、文件 644
- `.env` 只有应用用户可读，权限 600
- `data/` 只有应用用户可写，权限 700
- 应用用户是 `blog`，不是 root

### 5.3 先手动启动验证

```bash
cd /opt/knowledge-blog
sudo -u blog env NODE_ENV=production HOST=127.0.0.1 PORT=3000 \
  ADMIN_TOKEN=临时测试口令 /usr/bin/node server.js
```

看到启动日志后，**另开一个 SSH 窗口**：

```bash
curl -s http://127.0.0.1:3000/api/health
```

应返回类似：

```json
{"status":"ok","posts":6,"adminEnabled":true}
```

首次启动会自动生成 `data/posts.json`。确认无误后，在运行窗口按 `Ctrl+C` 停止，交给 systemd 管理。

> 如果 `node` 不在 `/usr/bin/node`，用 `command -v node` 查一下真实路径，后面 service 文件里的 `ExecStart` 也要相应修改。

## 6. 用 systemd 守护后端

```bash
sudo cp /opt/knowledge-blog/deploy/knowledge-blog.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now knowledge-blog

sudo systemctl status knowledge-blog --no-pager
curl -s http://127.0.0.1:3000/api/health
```

常用命令：

```bash
sudo systemctl restart knowledge-blog
sudo systemctl stop knowledge-blog
journalctl -u knowledge-blog -f
journalctl -u knowledge-blog -n 100 --no-pager
```

service 文件做了几件事：

- 用 `blog` 用户运行，不使用 root
- 从 `.env` 读取配置
- 崩溃后 3 秒自动重启
- 日志进入 journald
- 整个应用目录只读，只有 `data/` 可写（`ProtectSystem=strict`）

如果修改了 service 文件：

```bash
sudo systemctl daemon-reload
sudo systemctl restart knowledge-blog
```

## 7. 配置 Nginx（先跑通 HTTP）

### 7.1 安装配置

**Ubuntu / Debian：**

```bash
sudo cp /opt/knowledge-blog/deploy/nginx.http.conf /etc/nginx/sites-available/knowledge-blog
sudo sed -i 's/example\.com/你的域名/g' /etc/nginx/sites-available/knowledge-blog
sudo ln -sf /etc/nginx/sites-available/knowledge-blog /etc/nginx/sites-enabled/knowledge-blog
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl reload nginx
```

**Alibaba Cloud Linux / RHEL 系：**

```bash
sudo cp /opt/knowledge-blog/deploy/nginx.http.conf /etc/nginx/conf.d/knowledge-blog.conf
sudo sed -i 's/example\.com/你的域名/g' /etc/nginx/conf.d/knowledge-blog.conf
sudo nginx -t
sudo systemctl reload nginx
```

> 如果 `sed` 后不确定内容，用 `sudo nginx -T | less` 检查实际加载的配置。

### 7.2 本机验证

```bash
curl -I http://127.0.0.1
curl -s http://127.0.0.1/api/health
```

在浏览器访问 `http://你的服务器公网IP`。如果能看到首页，说明 **Nginx → Node** 的链路已经通了，只是域名还没解析过来。

如果此时是 502，先看：

```bash
sudo systemctl status knowledge-blog --no-pager
ss -lntp | grep 3000
curl -i http://127.0.0.1:3000/api/health
journalctl -u knowledge-blog -n 80 --no-pager
```

### 7.3 Alibaba Cloud Linux 的 SELinux

如果系统是 Enforcing，Nginx 可能被 SELinux 阻止访问 Node：

```bash
getenforce

# 若为 Enforcing，允许 Nginx 发起网络连接
sudo setsebool -P httpd_can_network_connect 1
```

## 8. 域名解析与备案

### 8.1 添加 DNS 记录

在阿里云 **云解析 DNS** 中为域名添加两条 A 记录：

| 主机记录 | 记录类型 | 记录值 | TTL |
| --- | --- | --- | --- |
| `@` | A | ECS 公网 IP | 600 |
| `www` | A | ECS 公网 IP | 600 |

`@` 表示裸域名 `example.com`，`www` 表示 `www.example.com`。如果你只使用裸域名，可以只加第一条，并把 Nginx 的 `server_name` 改成只包含该域名。

验证：

```bash
dig +short 你的域名
nslookup 你的域名 223.5.5.5
```

解析生效需要时间，TTL 600 表示最多缓存 10 分钟。刚改完不要反复清浏览器缓存，先用 `dig` 确认 DNS 层。

### 8.2 访问测试

```bash
curl -I http://你的域名
```

如果 DNS 正确、Nginx 正常，应该返回 `200` 或 `301`。

### 8.3 中国大陆备案

如果 ECS 在中国大陆，域名通常需要完成 ICP 备案。未备案时可能出现：

- 域名无法正常打开
- 80/443 访问被阻断
- 云厂商发出整改通知

备案期间可以先用 `http://公网IP` 验证 Nginx 和 Node，但正式对外提供网站服务前要完成备案。香港、新加坡等地域一般不需要备案。

## 9. 开启 HTTPS

有两种常见方式，任选一种。

### 方式 A：Certbot + Let's Encrypt（推荐）

适用范围：域名已解析到服务器，80 端口可从公网访问。

```bash
# Ubuntu
sudo apt install -y certbot python3-certbot-nginx

# Alibaba Cloud Linux / RHEL 系
sudo dnf install -y certbot python3-certbot-nginx
```

申请证书（把域名换成你的）：

```bash
sudo certbot --nginx -d example.com -d www.example.com
```

按提示填写邮箱、同意协议。Certbot 会自动修改 Nginx 配置、申请证书并配置 HTTPS 跳转。

验证：

```bash
curl -I https://你的域名
sudo certbot renew --dry-run
```

Let's Encrypt 证书 90 天有效，Certbot 会自动续期。`renew --dry-run` 用来确认续期链路可用。

> 如果只配置了裸域名，命令里就不要带 `-d www.example.com`，否则会因 DNS 不匹配失败。

### 方式 B：阿里云免费证书

1. 在阿里云 **数字证书管理服务** 申请免费证书
2. 下载 **Nginx** 格式，得到 `.pem` 和 `.key` 文件
3. 上传到服务器

```bash
scp example.com.pem example.com.key deploy@你的服务器IP:/tmp/

sudo mkdir -p /etc/nginx/ssl
sudo mv /tmp/example.com.pem /etc/nginx/ssl/
sudo mv /tmp/example.com.key /etc/nginx/ssl/
sudo chmod 600 /etc/nginx/ssl/example.com.key
```

使用仓库里的 HTTPS 模板：

```bash
sudo cp /opt/knowledge-blog/deploy/nginx.https.conf /etc/nginx/sites-available/knowledge-blog
# 或 /etc/nginx/conf.d/knowledge-blog.conf

sudo nano /etc/nginx/sites-available/knowledge-blog
# 修改 server_name、ssl_certificate、ssl_certificate_key
sudo nginx -t
sudo systemctl reload nginx
```

如果之前加载的是 `nginx.http.conf`，要用 HTTPS 文件替换它，避免两个文件同时定义 `map` 或重复 server。

最终确认：

```bash
curl -I http://你的域名    # 应 301 到 https
curl -I https://你的域名   # 应 200
```

## 10. 上线验收清单

逐条打勾：

- [ ] `curl -s http://127.0.0.1:3000/api/health` 返回 `status: ok`
- [ ] `sudo systemctl status knowledge-blog` 是 `active (running)`
- [ ] `sudo systemctl is-enabled knowledge-blog` 是 `enabled`
- [ ] `http://你的域名` 能打开首页
- [ ] `https://你的域名` 能打开，锁图标正常
- [ ] `http://` 自动跳转到 `https://`
- [ ] `/admin.html` 能登录，能新建、编辑、删除文章
- [ ] 刷新首页能看到刚发布的文章
- [ ] 安全组只开放 22、80、443
- [ ] `ss -lntp | grep 3000` 显示只监听 `127.0.0.1:3000`
- [ ] `.env` 权限为 600，`data/` 权限为 700
- [ ] 已配置数据备份
- [ ] 证书自动续期检查通过

## 11. 更新与回滚

### 11.1 更新代码

先在服务器上备份当前版本：

```bash
sudo cp -a /opt/knowledge-blog /opt/knowledge-blog.bak-$(date +%F-%H%M%S)
```

本地重新上传：

```bash
scp -r knowledge-blog deploy@你的服务器IP:/tmp/
```

服务器同步代码，**保留 `.env` 和 `data/`**：

```bash
sudo rsync -a --delete \
  --exclude 'data/' \
  --exclude '.env' \
  /tmp/knowledge-blog/ /opt/knowledge-blog/

sudo chown -R blog:blog /opt/knowledge-blog
sudo chmod 600 /opt/knowledge-blog/.env
sudo chmod 700 /opt/knowledge-blog/data

sudo systemctl restart knowledge-blog
curl -s http://127.0.0.1:3000/api/health
```

如果服务器没有 `rsync`，先 `sudo apt install -y rsync` 或 `sudo dnf install -y rsync`。

> 不要用 `--delete` 且不排除 `data/`，否则可能把线上文章删掉。数据文件永远是独立备份的第一优先级。

### 11.2 回滚

```bash
sudo systemctl stop knowledge-blog
sudo rm -rf /opt/knowledge-blog
sudo mv /opt/knowledge-blog.bak-时间戳 /opt/knowledge-blog
sudo systemctl start knowledge-blog
curl -s http://127.0.0.1:3000/api/health
```

如果新版本写入过数据，还需要从 `data/posts.json` 的备份恢复。代码回滚不能替代数据备份。

## 12. 备份、日志与安全

### 12.1 数据备份

```bash
sudo install -m 700 /opt/knowledge-blog/deploy/backup.sh /usr/local/sbin/knowledge-blog-backup
sudo /usr/local/sbin/knowledge-blog-backup
```

加入 cron，每天凌晨 3 点备份，保留 14 天：

```bash
sudo crontab -e
```

写入：

```cron
0 3 * * * /usr/local/sbin/knowledge-blog-backup >> /var/log/knowledge-blog-backup.log 2>&1
```

备份文件默认在 `/var/backups/knowledge-blog/`。请另外定期把备份同步到本地或对象存储；只放同一台服务器上，磁盘损坏时会一起丢失。

### 12.2 日志

```bash
# 应用日志
journalctl -u knowledge-blog -f

# Nginx 访问 / 错误日志
sudo tail -f /var/log/nginx/access.log
sudo tail -f /var/log/nginx/error.log
```

如果日志占用磁盘过大，检查 `/etc/logrotate.d/nginx` 和 journald 的保留策略：

```bash
df -h
journalctl --disk-usage
```

### 12.3 安全习惯

- SSH 使用密钥，限制 22 端口来源 IP
- 不在公网开放 3000
- `ADMIN_TOKEN` 使用 32 位以上随机值，不写进 Git
- 后台只在 HTTPS 下使用
- 定期 `sudo apt upgrade` / `sudo dnf update`
- 数据每天备份，云盘按周做快照
- 不把 `.env`、`data/posts.json` 提交到公开仓库

## 13. 常见问题

### 502 Bad Gateway

Nginx 连不上 Node。按顺序：

```bash
sudo systemctl status knowledge-blog --no-pager
ss -lntp | grep 3000
curl -i http://127.0.0.1:3000/api/health
journalctl -u knowledge-blog -n 100 --no-pager
```

如果 curl 本机能通、域名 502，检查 Nginx 的 `proxy_pass` 和 SELinux。

### 403 Forbidden

多半是文件权限问题：

```bash
namei -l /opt/knowledge-blog/public/index.html
sudo find /opt/knowledge-blog/public -type d -exec chmod 755 {} \;
sudo find /opt/knowledge-blog/public -type f -exec chmod 644 {} \;
```

也要确认 Nginx 的 `root` 指向 `/opt/knowledge-blog/public`。

### 404 Not Found

```bash
sudo nginx -T | grep -E 'root|server_name|try_files' -A2
```

确认 Nginx 加载的是正确配置文件，且 `public/index.html` 存在。

### 写作台 401 / 503

- `401`：口令不正确，检查 `.env` 中的 `ADMIN_TOKEN`
- `503`：没有配置 `ADMIN_TOKEN`，或修改后没有重启服务

```bash
grep ADMIN_TOKEN /opt/knowledge-blog/.env
sudo systemctl restart knowledge-blog
```

### 修改文章后页面没变化

- 首页 HTML 设置了 `no-cache`，但浏览器可能仍缓存静态资源
- 强制刷新（Ctrl+Shift+R）或换无痕窗口
- 确认 `data/posts.json` 已更新，服务没有报错

### JSON 数据损坏导致 500

先备份现场：

```bash
sudo cp /opt/knowledge-blog/data/posts.json /tmp/posts.broken.json
```

从 `/var/backups/knowledge-blog/` 恢复最近一份，然后：

```bash
sudo systemctl restart knowledge-blog
```

### 域名打不开，但服务器 IP 能打开

检查 DNS、备案和 Nginx 的 `server_name`：

```bash
dig +short 你的域名
curl -H "Host: 你的域名" http://127.0.0.1
```

### HTTPS 证书申请失败

- 80 端口是否对公网开放
- 域名是否已经解析到这台服务器
- 是否有其他 Nginx server 抢占了 80
- 域名是否已完成备案（大陆地域）
- 免费证书是否有申请频率限制

```bash
sudo certbot certificates
sudo certbot renew --dry-run
```

### 端口 22 连不上

- 安全组是否放行你的当前公网 IP
- 实例是否处于运行中
- 是否改过 SSH 端口或禁用了密码登录
- 通过阿里云控制台的 VNC/远程连接兜底

## 14. 一页命令速查

```bash
# 服务
sudo systemctl status knowledge-blog
sudo systemctl restart knowledge-blog
journalctl -u knowledge-blog -f

# 后端健康检查
curl -s http://127.0.0.1:3000/api/health

# Nginx
sudo nginx -t
sudo systemctl reload nginx
sudo tail -f /var/log/nginx/error.log

# 端口
ss -lntp | grep -E '3000|80|443'

# 权限
namei -l /opt/knowledge-blog/public/index.html

# 数据备份
sudo /usr/local/sbin/knowledge-blog-backup

# 证书
sudo certbot certificates
sudo certbot renew --dry-run
```

部署完成后，建议先不要急着继续加功能。把首页、文章页、写作台、HTTPS 和备份各走一遍，确认整条链路稳定，再考虑数据库、图片上传或 Docker。**能稳定运行的最小系统，比功能很多但说不清链路的系统更有价值。**
