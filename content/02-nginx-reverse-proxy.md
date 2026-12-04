# Nginx 反向代理：从 80 端口到 Node 进程

把网站部署到云服务器时，最常见的结构是：Nginx 监听 `80/443`，真正的 Node 应用只监听 `127.0.0.1:3000`。用户访问域名，请求先到 Nginx，再由 Nginx 转发给应用。

这就是反向代理。

## 正向代理与反向代理

正向代理站在客户端这边，替客户端访问外部资源，比如公司网络里的代理。

反向代理站在服务器这边，替后端应用接收请求。客户端甚至不知道后面有几个 Node 进程。它带来几个直接好处：

- 统一处理 HTTPS 证书
- 静态文件由 Nginx 直接返回，不占用 Node
- 隐藏内部端口，只暴露 80/443
- 方便做压缩、限流、日志和灰度发布

## 请求是怎么走的

```text
浏览器 → 域名解析 → 云服务器 80/443
      → Nginx
      → 静态文件直接返回
      → /api/* 转发到 127.0.0.1:3000
      → Node 应用
```

这个项目就采用这种拆分方式。Nginx 负责 `public/` 下的页面和样式，Node 只处理 `/api/` 接口。

## 一份最小可用的配置

```nginx
server {
    listen 80;
    server_name example.com;

    root /opt/knowledge-blog/public;
    index index.html;

    location / {
        try_files $uri $uri/ =404;
    }

    location /api/ {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

`proxy_pass http://127.0.0.1:3000;` 后面没有路径，表示把原始 URI 原样转发。如果写成 `http://127.0.0.1:3000/`，`/api/posts` 会变成 `/posts`，这是新手最常踩的坑之一。

## 为什么要传这些请求头

Node 看到的连接来自 `127.0.0.1`，如果不透传，应用就不知道真实用户是谁、原始协议是什么。

- `Host`：保留用户访问的域名
- `X-Real-IP`：真实客户端 IP
- `X-Forwarded-For`：经过的代理链
- `X-Forwarded-Proto`：原始请求是 HTTP 还是 HTTPS

应用必须只信任来自本机 Nginx 的这些头。这个项目的 Node 进程默认只监听 `127.0.0.1`，就是出于这个考虑。

## 静态文件与接口分开

把静态资源放在 Nginx 上，有两个明显收益：

1. Nginx 的静态文件性能远好于 Node
2. Node 进程重启时，页面和样式仍然可以访问

接口则必须由 Node 处理。如果后端挂了，Nginx 会返回 `502 Bad Gateway`，而不是一个空白页面。

## 502 的排查顺序

遇到 502，不要急着重启 Nginx，按顺序检查：

```bash
# 1. Node 进程是否在运行
systemctl status knowledge-blog

# 2. 应用是否真的监听了 3000
ss -lntp | grep 3000

# 3. 本机能不能直接访问接口
curl -i http://127.0.0.1:3000/api/health

# 4. 看应用日志
journalctl -u knowledge-blog -n 100 --no-pager
```

如果 `curl` 能通而域名不通，问题通常在 Nginx 配置、DNS 或安全组；如果 `curl` 也不通，问题在应用本身。

## 上线前检查

- `nginx -t` 通过后再 reload
- 只开放 22、80、443，不把 3000 暴露到公网
- 用 `curl -I https://你的域名` 确认证书和跳转
- 配置日志轮转，避免磁盘被日志写满

反向代理不是多一层“麻烦”，而是把公网入口收拢到一个可管理的位置。理解这条链路，后面的 HTTPS、限流和故障排查都会顺很多。
