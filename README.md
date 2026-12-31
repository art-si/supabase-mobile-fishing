# 钓友集

面向钓鱼人的社区与出钓记录应用，目标支持 H5、微信小程序、Android、鸿蒙和 iOS。采用 Uni-app + Vue 3 + TypeScript + Pinia，直接复用 Pro 的 mobile-core。Android、鸿蒙和 iOS 均使用 uni-app x Vapor。

**当前是可运行的开发预览，不是已经上线的三端成品。** 线上服务和平台验收尚未完成。

## 本地运行

需要 Node 22.13+ 和 pnpm 11。单独克隆钓友集后，`pnpm install` 会从 Gitee 下载锁定提交的 `supabase-mobile-pro`，并安装它统一维护的 Vue、Pinia、Uni-app 和构建工具。联调公共组件时可用 `MOBILE_PRO_ROOT` 指向本地 Pro 源码，构建工具仍使用锁定包中的版本。

首次运行前，复制 `.env.example` 为 `.env.local`，填写目标项目的公开 Key；不要把服务端密钥放进 `VITE_*`。

```powershell
pnpm install
pnpm dev:h5
```

打开 `http://127.0.0.1:5178`。H5 启动默认监听 `0.0.0.0:5178`，同一局域网设备可使用 `http://电脑的局域网IPv4:5178` 访问；只在可信网络内使用，不要映射到公网。开发和发布使用同一套真实接口。离线、未配置或请求失败时显示对应状态，不会改用本机账号或示例内容。

构建后用 `pnpm preview:h5` 预览。端口固定为 5178，预览时若已被占用会直接提示。手机须与电脑联网互通；如果访问不到，检查 Wi-Fi 客户端隔离或 Windows 防火墙的专用网络规则。普通局域网 HTTP 下浏览器可能禁用定位和相机等安全上下文能力，完整真机测试应使用 HTTPS。

## 应用图标

鱼形源文件是 `assets/brand/fish-symbol.svg`。运行 `pnpm brand:generate` 会从同一个三点鱼和渐变底板生成 `assets/brand/miniapp-avatar.png`、工作台用的 `src/static/brand/app-mark.png` 以及 Android、鸿蒙和 iOS 桌面图标。换图后同步工作台本地资源，并用 `app-mark.png` 更新系统参数 `mobile.workspace_icons` 中 `fishing` 的图片地址。

## 构建与验证

Android 导出统一经 `pnpm build:x:app-android` 执行。独立安装锁定的 Pro `ad93656b` 只会复制高德插件，缺少 Android Key 注入能力，脚本会在编译前停止。联调时将 `MOBILE_PRO_ROOT` 指向已支持 Android 高德 Key 注入和构建回执的 Pro 主仓。在 Pro 的 `modules/` 下开发时，默认使用该主仓。导出脚本直接校验本次构建返回的插件和渲染信息，不复用旧回执。

Android 和鸿蒙需配置 `HBUILDERX_ROOT` 和官方 `uni-map-amap` 1.5.1 插件目录 `MOBILE_AMAP_PLUGIN_DIR`。通过构建进程环境传入本应用对应平台的 `AMAP_ANDROID_API_KEY` 或 `AMAP_HARMONY_API_KEY`，不要使用 `VITE_` 前缀或提交到仓库。Android 的 Key 绑定 `com.diaoyouji.fishing` 和签名证书 SHA-1，签名或包名变化时需要重新核对。离线宿主要合并导出工程中的高德插件清单并引入插件的原生依赖。

原生导出失败时直接报错，不回退到 H5。仅在本次成功后读取 `dist/uni-app-x/` 下的回执，核对 `compiler.mode` 为 `Vapor`、`views.target` 为 `bytecode`，Android 和鸿蒙的 `nativePlugins` 包含 `uni-map-amap`。按回执中的 `directory` 使用对应 SDK 装配原生宿主，核验签名和包内资源后，在两端真机上分别对照 H5 检查页面、按钮、卡片及玻璃动画。

| 目标 | 命令 | 产物／说明 |
| --- | --- | --- |
| H5 | `pnpm build:h5` | `dist/build/h5` |
| GitHub Pages | `pnpm build:docs` | 生成 `docs/`，保留现有文档；[配置与发布](docs/github-pages.md) |
| Pages 静态预览／验收 | `pnpm preview:docs` / `pnpm test:docs` | 5182 端口、仓库子路径、纯静态服务与截图检查 |
| 微信 | `pnpm build:mp-weixin` | 开发者工具导入 `dist/build/mp-weixin` |
| Android Vapor | `pnpm build:android` 或 `pnpm build:native:android` | 导出原生资源，回执 `app-android-last-build.json` |
| 鸿蒙 Vapor | `pnpm build:harmony` 或 `pnpm build:native:harmony` | 导出原生资源，回执 `app-harmony-last-build.json` |
| iOS Vapor | `pnpm build:ios` 或 `pnpm build:native:ios` | 导出 iOS 原生字节码与插件，回执为 `app-ios-last-build.json`。`pnpm native:sync` 兼容原有命令名，执行相同导出。 |
| 类型／业务／数据库 | `pnpm check` | PostgreSQL 测试使用 PGlite，不替代托管集成测试 |
| Edge | `pnpm check:edge` | 类型及基础请求防护，不代表已部署 |
| H5 流程 | `pnpm test:h5` | 先 `pnpm build:h5`；只读线上公开内容；自启临时服务器，默认使用本机 Chrome |
| 公开页面视觉 | `pnpm test:visual` | 正式界面；覆盖登录、键盘焦点、小屏、横屏、深色和大字 |
| 高德可视区域 | `pnpm test:map` | 对已启动的 H5 测量真实地图及公开范围查询 |
| 高德真实地图 | `node scripts/test-amap-live.mjs` | 需已启动正式 H5；公开地点搜索、选点、地址识别及布局检查，不登录或发送短信 |
| 高德真实天气 | `node scripts/test-weather-live.mjs` | 实际地点→区县→天气；`FISHING_AMAP_CLOUD=1` 使用线上代理，不采集GPS或写业务内容 |
| 高德代理安全 | `node tests/amap-js-quota.mjs` / `node scripts/check-amap-bundle.mjs` | 配额／权限与构建产物安全码检查；须先完成对应构建 |
| App 前后台与实时刷新 | `pnpm exec tsx --test tests/app-foreground.test.ts tests/page-activity.test.ts tests/live-updates.test.ts` | 隔离前后台、订阅与迟到事件，不是真机验收 |
| 举报远端权限 | `pwsh -NoProfile -File tests/remote-readonly.ps1 -ReportsOnly` | 仅公开Key检查真实匿名接口/表拒绝，不创建举报或授予审核员 |
| 废弃接口清理 | `pwsh -NoProfile -File tests/remote-readonly.ps1 -BackendCleanupOnly` | 验证已删除的表、字段和接口不可访问，不写业务数据 |
| 远端只读 | `pnpm test:remote` | PowerShell 7；读取真实接口与鉴权检查，不写业务数据 |
| 缺配置的正式模式 | `pnpm test:h5:unconfigured` | 自动隔离构建无 Key 包，不覆盖 `.env.local`；验证无演示兜底 |
| 发布门槛 | `pnpm release:check` | 配置、功能和人工验收未完成时应失败 |

原 `ios:open` 打开的是旧版 Xcode 工程。现在先执行 `pnpm build:ios`，将回执 `directory` 下的资源装入匹配的 uni-app x Vapor iOS SDK 宿主，再在 macOS 使用 Xcode 签名安装。

真实接口冒烟只记录通过状态和布局尺寸。可用 `PLAYWRIGHT_CHANNEL=bundled` 选择已安装的 Playwright Chromium。

真实账号只读验收使用 `pnpm test:account`。先将 `MOBILE_AUDIT_URL` 和 `MOBILE_AUDIT_API_ORIGIN` 分别设为实际页面地址与 Supabase 项目来源。使用已有会话时指定指向本机调试端口的 `MOBILE_AUDIT_CDP`，在对应标签页刷新身份并打开本人资料。没有现成会话时，在自动打开的临时浏览器手动登录并打开本人资料。该入口验证同一身份发出的 `/rest/v1/rpc/fishing_read` 的 `profile` 读取，只输出验收状态。独立安装的旧锁定包需将 `MOBILE_PRO_ROOT` 指向含真实账号验收入口的 Pro 源码。

地图脚本默认遵循浏览器的位置权限。如果要验证实际设备定位，可显式设置 `FISHING_ALLOW_DEVICE_LOCATION=1`，仅授予当前应用来源。此模式下地图检查不存截图。设备无法定位时，依赖定位的检查保持未通过。

需登录的本地布局检查使用已有账号及其有权查看的真实记录。H5 通过环境变量 FISHING_UI_ACCOUNT、FISHING_UI_PASSWORD 提供登录信息，小程序在当前后端手动登录。可用 FISHING_UI_POST_ID、FISHING_UI_SPOT_ID、FISHING_UI_PERSON_ID 指定真实详情记录。

`src/_mobile-core/` 是生成目录，禁止手改；通用控件归属 Pro，钓位／渔获／关注与拉黑业务归属本仓。

## 产品与技术方案

- [产品规划](docs/product-plan.md)：首版范围、页面、用户流程、钓位隐私与社交规则。
- [架构与接入方案](docs/architecture-plan.md)：复用 mobile-pro、三端适配、Supabase、高德与实施顺序。
- [设计方向](docs/design-direction.md)：湖岸视觉、关键页面、GitHub 参考与验收。
- [实际实施状态](docs/implementation-status.md)：已做功能、验证边界、未完成项。
- [共享内容修改审核](docs/content-revisions.md)：旧版保留、修改稿对照、立即收紧隐私与远端验收。
- [禁钓提醒与范围预览](docs/zone-reports.md)：真实提交／撤回、三端地图边界与验收证据。
- [小程序包体与分包](docs/miniapp-package.md)：保留原路由、系统字体、构建预算及真实设备验收边界。
- [图文发布与照片顺序](docs/content-publishing.md)：最少输入、排序／预览、草稿恢复与远端权限验证。
- [配置与部署清单](docs/setup.md)：配置放哪里、线上接入顺序和发布门槛。

## 已确认的方向

| 项目 | 选择 |
| --- | --- |
| 平台 | H5、微信小程序、App 都纳入首版 |
| 架构 | 复用 Pro 的 mobile-core，Android、鸿蒙和 iOS 均使用 uni-app x Vapor |
| 设计 | Apple Design 与 UI UX Pro Max 原则，适配钓鱼场景 |
| 地图 | H5 使用高德 JS，安全码留服务端。Android 和鸿蒙 Vapor 分别使用高德原生 SDK。微信使用腾讯底图和高德地点搜索 |
| 后端 | Supabase 项目 jupuypvmgjpnpntfetqv |
| 登录 | 手机号验证后自动注册或登录，各端适配入口 |

## 当前阶段

2026 年 11 月 19 日：已实现业务开发预览、SQL 权限基础与原生工程。当时的 H5 和微信构建通过；Android/iOS 已资源同步，但未编译 APK／IPA、未真机验收。

Supabase 项目已接通；项目级 MCP 临时不可用时使用已认证且限定该项目的 CLI。已部署基础表／权限、地图配额、内部权限、内容审核、作者编辑和私密水域线索共六条迁移，以及 `amap`、`media-upload`、`account-delete` 三个函数。真实公开读取和匿名拒绝检查已通过；公开 Key 保存在忽略提交的 `.env.local`。没有写入线上示例数据。短信由另一个任务处理，原生号码认证仍缺配置和真实联调；高德状态见下述更新。

高德更新：已复用 Pro 的 JS Key，并把配对安全码接入 Supabase `amap-js` 代理（新增独立配额迁移）。H5 真实底图、搜索和选点已通过；安全码不进前端。用户新增的 Web 服务 Key 已接入 `AMAP_WEB_SERVICE_KEY`，搜索联想、静态地图／缩放与天气通过 27 项真实远端检查；微信／原生真机仍待验收。短信由另一个任务继续，本轮未修改。详见[高德配置](docs/setup.md#高德与个人小程序)。

水域线索入口在「找钓位」及「我的」：支持事发地点、时间、文字、最多6张现场照片、私密记录和删除。游客也能按事发省市县查询官方渠道；全国公共举报渠道作为兜底，当前共38条有官方来源的渠道（全国3条、地方35条），**不是全国地方／水库管理处的完整名录，也没有政府自动图片提交接口**。私密保存、打开拨号和官方受理严格区分，不能把“已保存”当成“已举报”。渠道核验和扩充规则见[配置与部署清单](docs/setup.md#水域线索与官方渠道)。

微信 AppID 已填写 `wx9f631f76bb1543e0`，主体为个人。已按确认方案实现短信入口与高德地点搜索／静态预览，不启用微信手机号授权或 `web-view`。H5/App 保留完整高德地图。三套皮肤在「我的 → 设置与隐私」切换，明暗随系统。

设计技能已安装在 `.agents/skills/apple-design` 和 `.agents/skills/ui-ux-pro-max`，固定来源与版本见 `node_modules/supabase-mobile-pro/skills-lock.json`。详细差异以实施状态文档为准。
