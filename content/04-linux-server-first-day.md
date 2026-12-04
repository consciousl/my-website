# 拿到一台新 ECS，先做这 8 件事

刚买完云服务器，很多人会立刻装环境、传代码。先花二十分钟做基础配置，后面能少踩很多坑。下面以一台全新的 Linux ECS 为例，顺序可以按需调整。

## 1. 确认系统与资源

```bash
cat /etc/os-release
uname -m
free -h
df -h
```

不同发行版的包管理命令不同：Ubuntu/Debian 用 `apt`，Alibaba Cloud Linux、CentOS、Rocky 用 `dnf` 或 `yum`。后面的命令请按自己的系统替换。

## 2. 更新系统并设置时区

```bash
# Ubuntu / Debian
sudo apt update && sudo apt upgrade -y

# Alibaba Cloud Linux / RHEL 系
sudo dnf update -y

# 设置上海时区
sudo timedatectl set-timezone Asia/Shanghai
timedatectl
```

时区不对，日志时间就会错位，排查问题时非常误导。

## 3. 创建普通用户

日常不要直接用 root 跑应用。创建一个部署用户：

```bash
sudo adduser deploy
sudo usermod -aG sudo deploy   # Debian 系
# sudo usermod -aG wheel deploy # RHEL 系
```

之后用 `deploy` 登录，需要提权时再 `sudo`。

## 4. 配置 SSH 密钥并关闭密码登录

在本地生成密钥（如果还没有）：

```bash
ssh-keygen -t ed25519 -C "your-name"
ssh-copy-id deploy@服务器公网IP
```

确认可以免密登录后，再编辑 `/etc/ssh/sshd_config`：

```text
PasswordAuthentication no
PermitRootLogin no
```

修改后先 `sudo sshd -t` 检查语法，再重启 SSH。**务必保留当前会话**，另开一个终端验证能登录，避免把自己锁在门外。

## 5. 配置安全组与防火墙

云服务器有两层防火墙：云厂商的安全组，以及系统内的 firewalld/ufw。只开放必要端口：

- `22`：SSH，最好限制来源 IP
- `80`：HTTP
- `443`：HTTPS

应用端口 `3000` 不要对公网开放，让 Nginx 通过 `127.0.0.1` 访问即可。

```bash
# Ubuntu ufw
sudo ufw allow OpenSSH
sudo ufw allow 80,443/tcp
sudo ufw enable

# RHEL 系 firewalld
sudo firewall-cmd --permanent --add-service=http
sudo firewall-cmd --permanent --add-service=https
sudo firewall-cmd --reload
```

## 6. 安装运行环境

这个博客只需要 Node.js 18 以上，没有第三方依赖。Ubuntu 可以用 NodeSource 安装 Node 22 LTS：

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs nginx
node -v
```

Alibaba Cloud Linux 可以先尝试 `sudo dnf install -y nodejs nginx`，但仓库版本可能偏旧。版本低于 18 时，建议使用 NodeSource 的 RPM 源或 nvm，并确保 systemd 能找到 node 的绝对路径。

## 7. 设置 Swap（小内存机器）

1 核 1G 的入门实例在安装或构建时容易内存不足。可以加 1G Swap 兜底：

```bash
sudo fallocate -l 1G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
free -h
```

Swap 不是万能药，但能避免进程被 OOM 直接杀掉。

## 8. 建立备份与监控习惯

至少要做到：

- 应用数据每天备份，例如 `data/posts.json`
- 云盘快照按周保留
- 用 `df -h` 和 `free -h` 定期看资源
- 给域名证书设置到期提醒

```bash
# 一个最简备份示例
sudo mkdir -p /var/backups/knowledge-blog
sudo cp /opt/knowledge-blog/data/posts.json \
  /var/backups/knowledge-blog/posts-$(date +%F).json
```

基础配置不会让网站立刻变快，但会让它在出问题时更容易恢复。对个人项目来说，**可恢复**比“配置炫技”重要得多。
