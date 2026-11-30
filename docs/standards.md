# 设计与实现依据

检索日期：2026-11-30。目标是遵循基础工程与可访问性实践，不等同于完整 WCAG 认证。

1. W3C WCAG 2.2：语义地标、表单标签、可见键盘焦点、正常字号文字 4.5:1 对比度目标、至少 24px 的目标尺寸或足够间距、可缩放页面。https://www.w3.org/TR/WCAG22/
2. web.dev Responsive web design basics：viewport、不禁止用户缩放、弹性 Grid 布局、基于内容的断点、避免手机横向溢出。https://web.dev/articles/responsive-web-design-basics
3. OWASP Content Security Policy Cheat Sheet：HTTP CSP、脚本仅来自本站、禁用 object/frame 嵌入、不使用远程脚本或 eval。动态图表的单个元素高度通过 style-src-attr 开放 style 属性；脚本和样式文件仍限定 same-origin。https://cheatsheetseries.owasp.org/cheatsheets/Content_Security_Policy_Cheat_Sheet.html
4. ipify 官方文档：IPv4、IPv6 独立请求，IPv6-only 失败不得解释为肯定不支持 IPv6。https://www.ipify.org/
5. IPAPI.is 官方文档：匿名/带密钥结构差异、服务额度、密钥在服务端保存。https://ipapi.is/developers.html
6. MyIP 源码：IP 验证、保留地址过滤、trace 解析与多供应商检测。https://github.com/jason5ng32/MyIP

## 视觉方向

参考用户附图的水平导航、大留白、白色卡片、细密图表和浅绿色玻璃叠层；为 IP 任务重新组织为总览、网络检测、隐私检查、历史记录。品牌与插画为本项目新建。

字体以 16px 根字号为基准，说明正文使用 16px，主要功能标签默认 14px；次级元数据以 12px 为主，英文装饰标签适当缩小。浅色/深色主题均提供清晰焦点。桌面四列、平板三列、手机两列与满宽卡片。
