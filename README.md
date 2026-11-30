# IPRay · IP 检测工作台

黑白与荧光绿 Dashboard，采用 MyIP 的 IP 校验、Cloudflare trace 解析和多来源检测思路。无前端框架依赖，无外部脚本或字体；Node.js 22+ 即可运行。项目采用 AGPL-3.0-only。

## 启动

在本目录打开 PowerShell：

```powershell
node scripts/build.mjs
node --env-file-if-exists=.env server.mjs
```

或运行 `./start.ps1`。访问 http://127.0.0.1:4317 。若系统执行策略禁止脚本，可使用上面的两条 Node 命令。按 Ctrl+C 停止。

无需 npm install。`package.json` 提供 dev/start/build/test 脚本，安装了 npm 的环境也可使用 `npm run build` 与 `npm start`。

## 已实现

- 浏览器直接检测 IPv4 / IPv6：ipify、Cloudflare、IP.sb 三来源交叉比对。
- 公网 IP 搜索、国家/城市/运营商/ASN/时区，IPAPI.is 主服务 + IP.sb 后备。当前出口的地理服务均失败时，若 Cloudflare trace 与当前 IP 一致，则降级为真实的国家级信息。
- 浏览器发起的 HTTP 连通性检测，10 次请求采样，最新 60 个真实成功样本曲线。
- 按需 WebRTC ICE / STUN 候选地址检查，不请求媒体权限。
- 会话历史（20 条）、JSON 报告下载、复制 IP、地址遮蔽、深浅主题。
- 手机/平板/桌面响应式布局；原生语义 HTML、键盘导航、跳转链接、对话框焦点、状态通知和减少动画偏好。
- 安全响应头、固定上游服务、IP 输入校验、超时、短期内存缓存、30 次/分钟的地理查询限制。

全部检测数据来自实际请求；超时、CORS 限制、IPv6 未取得、服务限流明确显示，不生成虚假 IP、安全分数或延迟。

## 数据边界

HTTP 延迟不是 ICMP Ping，不能推断下载速度；出口 IP 可能受代理分流影响。IPv6 未取得不能证明设备没有 IPv6。WebRTC 未取得地址不能证明不存在泄漏；本项目不是完整的 DNS 泄漏检测、指纹或 IP 信誉工具。地理位置是 IP 数据库估计，界面的地球为示意图。

IPAPI.is 的匿名数据格式与有密钥格式均被支持；匿名配额受第三方限制。可把 `.env.example` 复制为 `.env` 并设置 `IPAPI_KEY`；密钥仅保留在服务端，源码包排除 `.env`。本站不写访问日志、不使用分析脚本，第三方服务能看到网络请求。地理结果仅在内存缓存 5 分钟，上限 200 条。

历史保存在 sessionStorage，浏览器恢复会话时可能恢复，用户可主动清空。IP 遮蔽是显示/导出设置，不会阻止必要的 IP 查询或清除内存里的地址。

## 测试和构建

```powershell
node --test tests/*.test.mjs
node scripts/build.mjs
```

测试覆盖输入边界、双格式地理数据、主服务失败回退、请求超时和状态归一化、源比对、安全响应头与私网拦截。构建复制到 `dist/`，同时生成可下载的完整对应源码 `dist/source/ipray-source.tar.gz`。修改源码后重新构建并重启服务器。

## 部署

公开地址：https://47.106.192.155/ipray/ 。源码仓库：https://github.com/Mclarenlife/IPray 。封面源文件在 design/cover.svg。子路径与 systemd / Nginx 部署见 deploy/README.md。

这是包含地理查询后端的 Node 应用，不能只把 dist 上传为静态站点来获得全部功能。将本项目部署至支持 Node.js 22+ 的服务器，先构建；通过 `HOST=0.0.0.0` 和 `PORT` 配置监听（默认仅本机），在前面使用 HTTPS 反向代理。浏览器直接请求第三方 IP 端点，避免把服务器出口误当访问者出口。

反向代理必须保留安全响应头，并可在边缘做每访客限流。本程序不信任客户端提供的 X-Forwarded-For。部署配置通过 TRUST_PROXY=loopback，仅信任本机 Nginx 覆盖的 X-Real-IP 用于按访客限流。生产 HTTPS 可由反向代理额外配置 HSTS。没有数据库、用户账号或后台任务。

保留页脚许可证、MyIP 署名与源码下载入口；公开运行修改版本时必须提供对应修改源码。完整第三方声明见 THIRD_PARTY_NOTICES.md。

## 文件结构

`public/`：页面、样式、前端模块和本地字体。`server.mjs`：静态服务、安全头和地理查询。`scripts/build.mjs`：构建与源码打包。`tests/`：Node 原生自动化测试。`docs/`：设计依据与验收记录。

规范依据和链接见 [docs/standards.md](docs/standards.md)。
