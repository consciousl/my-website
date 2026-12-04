# HTTPS 不是“加个锁”：证书、握手与自动续期

浏览器地址栏里的小锁，代表连接使用了 HTTPS。很多人以为 HTTPS 就是“买个证书配到 Nginx”，但真正需要理解的是：证书解决了什么、握手发生了什么、过期了怎么办。

## HTTPS 解决的三个问题

HTTP 是明文传输，中间任何一跳都能看到内容，也可能被篡改。HTTPS 在 HTTP 和 TCP 之间加了 TLS，提供：

- **加密**：内容无法被中间人直接读取
- **完整性**：内容被改动会被发现
- **身份认证**：证书证明你连接的是正确的服务器

第三点常被忽略。没有身份认证，加密也可能是在和攻击者“安全地聊天”。

## 证书链与域名匹配

证书由受信任的证书颁发机构（CA）签发。服务器不仅要发送自己的证书，还要发送中间证书，浏览器才能沿着信任链找到根证书。

证书里包含域名信息，只有访问的域名与证书匹配，浏览器才认为有效。`example.com` 的证书不能直接用于 `blog.example.com`，除非证书包含该域名或使用通配符。

## TLS 握手的简化版

```text
客户端：你好，我支持这些加密套件
服务器：你好，这是我的证书
客户端：验证证书链和域名，生成会话密钥
双方：用会话密钥加密后续通信
```

现代 TLS 1.3 只需要一次往返就能完成握手，还支持会话恢复。你不需要手写这些流程，但要知道：**证书验证失败，连接就不会建立**，后面的 Nginx 配置再正确也没用。

## 用 Certbot 申请免费证书

Let's Encrypt 提供免费证书，Certbot 可以自动申请并续期。以 Ubuntu + Nginx 为例：

```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d example.com -d www.example.com
```

按提示填写邮箱、同意协议，Certbot 会自动修改 Nginx 配置并开启 HTTPS 跳转。完成后检查：

```bash
sudo certbot certificates
curl -I https://example.com
```

证书默认 90 天有效，Certbot 会通过 systemd timer 自动续期。手动演练一次：

```bash
sudo certbot renew --dry-run
```

## 阿里云免费证书

如果域名在阿里云，也可以在数字证书管理服务中申请免费证书，下载 Nginx 格式后上传：

```nginx
server {
    listen 443 ssl;
    server_name example.com;

    ssl_certificate     /etc/nginx/ssl/example.com.pem;
    ssl_certificate_key /etc/nginx/ssl/example.com.key;

    # 其他配置
}
```

证书文件要设置合适权限，私钥只允许 root 读取。修改后执行 `sudo nginx -t && sudo systemctl reload nginx`。

## 强制跳转 HTTPS

申请证书后，把 80 端口的请求 301 到 443：

```nginx
server {
    listen 80;
    server_name example.com;
    return 301 https://$host$request_uri;
}
```

不要同时保留一份可以访问的 HTTP 站点，否则用户仍可能通过明文访问。

## 常见错误

- **证书过期**：自动续期失败，常见于 80 端口被安全组拦住
- **域名不匹配**：证书只包含 `www`，却访问裸域名
- **证书链不完整**：部分浏览器正常，部分客户端报错
- **混合内容**：HTTPS 页面里加载了 HTTP 资源，锁会变成警告
- **时间不对**：服务器时间偏差过大会导致证书校验失败

## 上线检查清单

- 80 端口能正常跳转到 443
- 证书链完整，域名匹配
- 到期前 30 天有提醒
- 自动续期任务真实执行过
- 页面没有 HTTP 混合内容

HTTPS 的“锁”只是结果。真正让站点稳定的，是证书申请、部署、续期和监控这一整条链路。
