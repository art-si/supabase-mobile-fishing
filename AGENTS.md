# 钓友集项目约定

- 公共技能统一由 Pro 维护；`.agents/skills` 通过 `pnpm install` / `pnpm exec mobile-pro design --link` 链接到本仓锁定版本的 Pro，不在业务仓另装或复制。来源见 `node_modules/supabase-mobile-pro/skills-lock.json`。先读共享 `mobile-platform`，宿主业务与后端范围仍以本文件为准。
- uni-app/Vapor 实现用 `uniapp`、`project-code-quality` 和 `ponytail`；UI 先用 Apple Design / UI UX Pro Max，再用 `break-ui` 检查真实数据边界、`mobile-native` 检查触控/键盘/安全区。按实际目标端适配，并区分 H5、模拟器与真机证据。

- 产品方向：简单、实用、大气，内容优先。首页不放装饰性口号、营销横幅或重复状态；技术配置收进设置。不要为了“惊艳”添加无用功能、渐变、图表或动效。
- UI 设计和审查必须使用本项目 `.agents/skills/apple-design/SKILL.md` 和 `.agents/skills/ui-ux-pro-max/SKILL.md`，先读相关参考，再改实现并用实际截图验收。主题、布局约定见 `docs/design-direction.md`。
- 实现优先复用、修共享根因；专项审查按需使用。各端视觉以 H5 为准，保留设备实际安全区与原生能力。
- 架构复用 `supabase-mobile-pro` 主仓。独立检出通过 pnpm 安装固定提交的 Gitee 源码包，联调可用 `MOBILE_PRO_ROOT` 指向本地主仓。`src/_mobile-core` 是生成产物，禁止直接修改；通用组件或行为修复应归属 Pro 的 `packages/mobile-core/src`，钓鱼业务和皮肤配置留在本仓库。
- 必须区分真实远端、接口契约测试和本机体验。不得用假短信、假运营商认证或地图示意图冒充上线功能。个人微信主体保留真实账号密码/短信登录及已批准的大致定位；按用户确认，互动地图采用微信原生地图（腾讯底图）＋高德地点搜索/地址解析。静态预览仅用于位置缩略图或降级查看，不再自制连续拖动地图。H5 使用高德 JS 互动地图。Android 和鸿蒙分别使用对应平台的高德原生 SDK。
- Supabase 只操作已确认项目 `jupuypvmgjpnpntfetqv`；使用项目级 MCP 前先核对它连接的项目。数据库迁移、RLS、Edge Function 变更遵循 Supabase 技能，部署后回读验证。服务端密钥不进入前端、日志或 Git。
- H5 监听 `0.0.0.0` 以供局域网访问。至少检查 320px、375px、440px、横屏、宽屏、深色、大字、焦点和弹层；构建通过不能替代小程序/原生真机验收。
- Android、鸿蒙和 iOS 均使用 uni-app x Vapor。分别运行 `pnpm build:android`、`pnpm build:harmony` 和 `pnpm build:ios` 导出原生资源，构建失败时直接报错，不回退到 H5 或 Capacitor。
