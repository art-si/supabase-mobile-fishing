# 鸿蒙发布核对（2026-12-08）

## 构建 12 已提交上架申请

- 2026-12-09 08:30（北京时间）恢复内置浏览器连接后，从正式版本页及 `mainIframeView` 的可见详情回读：`0.1.0 正在等待审核`、构建 12、`fishing-0.1.0-release-sdk-re-signed.app`，上架时间仍为「审核通过立即上架」，可见「撤销审核」。尚无审核通过或线上发布结果。旧审核报告页面缺少版本和时间，不能凭其中通用的“审核通过”标题认定本轮通过。
- 公开隐私政策中的 DCloud 引擎版本已从 HBuilderX 5.34 更正为实际使用的 5.38。单文件提交 `fc19c1e9d68aa31004a1f2daef872248b0c38e7e` 已同步 GitHub 与 Gitee；GitHub Pages 运行 `48096096809` 部署成功，公开地址 `https://art-si.github.io/supabase-mobile-fishing/harmony-privacy.html` 返回 200 且包含 5.38。其余已发布 H5 文件未随本次文案更新改动。
- 改用本机官方 SDK `D:/HarmonyOS/DevEco Studio/sdk`，完整重编译并云签名。签名包 `fishing-0.1.0-release-sdk-re-signed.app` 为 37,392,255 字节，签名后回读 `apiReleaseType: Release`、`compileSdkVersion: 26.0.0.105`，627 项资源和 135 个字节码视图与 HBuilderX 5.38 导出一致，记录为 `artifacts/harmony-rejection-20261208/harmony-release-sdk-signed-check.json`。
- 新包已安装到 Mate 70（CLS-AL00、HarmonyOS 7.0.0.105、API 26）。短信和密码页默认未勾选，短信页未勾选时拦截登录。使用已授权审核账号真实登录，从系统相册选择品牌图并旋转 90 度，上传和保存后主页显示新的竖向头像，重新打开资料并加载完成后仍显示同一新头像。证据为同目录 `mate70-release-sdk-sms-blocked.png`、`mate70-release-sdk-password-unchecked.png`、`mate70-release-sdk-rotated.png`、`mate70-release-sdk-saved.png` 和 `mate70-release-sdk-reopened.png`。临时剪贴板已清理，真机已释放。
- 已绑定华为构建 12，并保存本轮整改说明和约 32 秒的 `fishing-build12-release-sdk-screenshot-evidence.mp4`。附件注明为资料与真机截图汇编，包含实际主体及爱尔兰部署情况、正式 SDK 说明和本轮截图。原始材料为同目录 `fishing-harmony-build12-review-materials.pdf`。
- 2026-12-08 23:25:10 确认提交后进入预审。23:29 刷新后，后台显示 `0.1.0 正在等待审核`，构建号仍为 12，软件包仍为正式 SDK 签名包。平台明确显示已提交至应用市场审核团队，上架时间为「审核通过立即上架」。此时尚未上架，记录为同目录 `harmony-build12-submission.json`、`harmony-build12-submitted-status.png` 和 `harmony-build12-observations.jsonl`。

## 构建 11 的补充审核材料

- 已制作两页 `artifacts/harmony-rejection-20261208/fishing-harmony-build11-review-materials.pdf`，逐页渲染检查完成。内容包含登录与头像修复、Mate 70 验收截图、签名包摘要、Supabase 爱尔兰主区域和中国大陆个人运营主体。说明请求华为单独核对本应用的 APP 核准方式。
- 已将相同内容制作为约 32 秒的 `fishing-build11-real-device-screenshot-evidence.mp4`，标题明确为「审核资料与真机截图汇编」，并解码检查了画面。该文件用于华为允许的 MP4 自测附件栏。
- 窗口连接恢复后重新填写并保存 232 字审核说明，原文保存在同目录 `harmony-build11-review-note.txt`。MP4 自测文件已上传，页面回读文件名，再次保存后显示「保存成功」。
- 正式提交时补充了应用升级关系。可关联的已上架安卓列表只有时光记事，因此钓友集按「安卓版未上架」填写。平台随后因 Beta API 拦截构建 11，未进入正式审核。
- 构建 11 包内实际 `apiReleaseType` 为 `Beta1`，`compileSdkVersion` 为 `26.0.0.23`，来自离线 SDK `sdk-appdeps1130`。本机 DevEco 正式 SDK 的版本为 `26.0.0.105`、类型为 `Release`，已切换实际 SDK 路径并清理重编译原生工程。后续包新增正式 SDK 元数据校验，脚本为同目录 `verify-release-sdk-package.ps1`。

## 构建 8 驳回及修复

- 华为 AppGallery Connect 钓友集（`com.diaoyouji.fishing`）版本 0.1.0 显示「待修改」。12 月 8 日 17:46 的报告要求取消登录页默认勾选并纠正 APP 核准信息，同时建议修复头像更换和采用标准隐私政策托管。审核头像录屏使用 Mate 70（HarmonyOS 7，API 26）。原录像中头像未更新，未显示足以定位运行时原因的错误。
- 登录页默认不勾选。密码登录以及短信发送、提交都要求用户主动勾选。密码和短信隔离回归共 16 项通过。共享 Pro `48067a7bdd5949890e120ecdad1a34d429e9b5b6` 在鸿蒙改用系统图片选择器，为裁剪器提供本地图片。选图、取消、权限错误和过期回调的相关检查 26 项通过，应用单元测试 485 项通过。H5、微信独立编译及 HBuilderX 5.34 发行资源导出通过。
- 华为现有版本曾选择「您的APP服务器不在中国大陆」，后台未显示已填写的原生 APP 核准编号。按「钓友集」进行工信部 APP 公开查询时页面显示暂无数据。历史记录中的微信小程序备案对应微信应用，未查到本鸿蒙 APP 办结的记录。华为免填条件见 [APP 核准指引](https://developer.huawei.com/consumer/cn/doc/app/50130/)。
- DevEco release 打包通过。未签名候选 `artifacts/harmony-rejection-20261208/fhavatar1208-default-unsigned.app` 为 ARM64、0.1.0（100），包内 135 个 Vapor 字节码视图和 627 项发行资源与 HBuilderX 导出核对一致。校验记录为 `artifacts/harmony-rejection-20261208/harmony-unsigned-check.json`。
- 用户已确认信任本次打包工程。DevEco 显示 `fhavatar1208-default-re-signed.app uploaded`，签名包为 37,390,829 字节。签名后再次核对 627 项发行资源，记录为 `artifacts/harmony-rejection-20261208/harmony-signed-check.json`。用已有优惠额度在 Mate 70（HarmonyOS 7.0.0.105、API 26）安装成功，自动启动和从桌面重新启动均停在白屏。没有进入登录或资料页，已释放本轮真机。
- 白屏包的 HBuilderX 资源编译器为 5.34，离线工程复用了 5.38 基座。导出提示要求编译器与基座配套。已使用同一份应用源码和 Pro 固定版本，改用 HBuilderX 5.38 重新导出，产物清单回读编译规则版本 2。导出记录为 `artifacts/harmony-rejection-20261208/harmony-export-5.38.log`，后续验收以重新签名的配套包为准。尚未重新提交审核。
- 配套候选 `fishing-0.1.0-hbuilder538-re-signed.app` 完成华为云签名及入库。签名包内 135 个字节码视图和 627 项发行资源已核对，记录为 `artifacts/harmony-rejection-20261208/harmony-signed-5.38-check.json`。第二轮同规格 Mate 70 安装后正常显示首页，从「我的」进入登录，短信和密码页均显示未勾选。短信页未勾选点登录会在协议行显示提示，主动勾选后提示消失，输入项校验仍保留。原图为同目录 `mate70-sms-consent-unchecked.png` 和 `mate70-password-consent-unchecked.png`。
- 已通过华为云调试推送钓友集品牌图片用于相册验收，证据位于 `mate70-gallery-fixture.png`。PGlite 本机数据库检查 926 项通过，覆盖保存、替换、权限和清理。首次验证隐私勾选后已停止该次云真机。后续一轮用授权的审核账号完成真实密码登录，并在「我的 → 编辑资料」从系统相册选图进入裁剪。旧包的默认预览没有铺满方框，确认后报「图片处理未完成」；没有保存测试资料。裁剪问题原图为 `mate70-avatar-crop-initial.png`。
- 共享 Pro `16d25a05183e3af9d3a0d1f1ff0d842aad8035aa` 已按鸿蒙画布实际像素绘制，并修复裁剪缓存路径中的多余斜杠。钓友集已安装固定依赖，类型检查、20 项选图及图像处理测试和 486 项应用单元测试通过。H5 与微信候选均重新构建通过，H5 的 224 项产物与上一候选逐字节一致。
- 该候选以配套的 HBuilderX 5.38 资源在 `fhavatar1208` 打包，DevEco 显示 `fishing-0.1.0-avatar-final-re-signed.app uploaded`。签名包为 ARM64、0.1.0（100），627 项发行资源和 135 个字节码视图已核对，校验报告为 `harmony-avatar-final-signed-check.json`。华为后台显示构建 11、合法性「已达标」，已将它选入 0.1.0 待修改版本并回读「保存成功」。草稿智能预检已通过，当前版本显示「准备提交」，上架自检回读为「检测中」。待核准资料确认后再提交正式审核。
- 构建 11 于 21:38 安装在 Mate 70（CLS-AL00、HarmonyOS 7.0.0.105、API 26）。首次隐私提示正常显示，短信和密码页协议均默认未选。短信页未勾选点登录显示拦截提示，主动勾选后用审核专用账号完成真实密码登录。在系统相册选取钓友集品牌图片，默认 100% 裁剪图完整铺满方框，确认使用后成功上传。点击「保存资料」返回「我的」显示新头像，重新打开编辑资料并加载完成后仍显示同一头像。原图为同目录 `mate70-avatar-final-crop.png`、`mate70-avatar-final-saved.png`、`mate70-avatar-final-reopened.png`。仅更新该测试账号的头像，已清理临时剪贴板并释放云真机。
- 同账号的时光记事 `com.shiguang.timeline.notes` 1.0.12 已上架版本确实勾选「您的APP服务器不在中国大陆」。该版审核备注记载已提供《境外服务器部署声明》，并通过客服企业微信申诉成功。华为账号回读为已认证个人、所在地在中国大陆。钓友集 Supabase 生产平台回读为 `eu-west-1`（爱尔兰）；钓友集已驳回版本的审核备注也已写明该地区。已按钓友集真实部署情况拟定可作单独沟通材料的说明草稿 `artifacts/harmony-rejection-20261208/overseas-deployment-statement-draft.md`，本应用的核准项仍需华为单独确认。

以下是 12 月 7 日及之前的构建和验收记录。构建 8 的登录和多行提示当时已在 ARM 云真机复验，地图加载与网络错误仍待核实。

## 界面与地图验收

- “我的”资料卡调整昵称、头像和编辑入口的空间分配。鸿蒙模拟器已实际查看，普通字号下编辑入口与身份信息保持同排；H5 的窄屏和大字保留必要换行。
- 搜索页以水域为默认范围，搜索框上方直接显示“城市／全国或已选城市”，点击即可选择，不再先展开筛选。地点建议默认最多 3 项；“查看全部结果”在固定高度列表内展开，名称与地址分别最多两行，完整地点在选中后查看。切换城市或范围会重新收起结果；清空城市保留关键词并搜索全国。水域检索确认无结果后才显示相关地标，且明确标注“相关地点”；旧查询的迟到结果不能覆盖新查询。
- 鸿蒙模拟器实际搜索“武汉／太子”，远端返回南太子湖、北太子湖。选择北太子湖后，真实高德静态图加载，选点及城市返回钓位编辑页。未保存或发布钓位。
- Windows x86_64 模拟器不加载仅有 ARM64 库的高德鸿蒙地图 SDK，显示明确说明并提供搜索入口，避免闪退。该降级不证明鸿蒙手机上的互动地图、最终签名与高德 Key 匹配已通过。
- 补充华为云真机核对：使用已有优惠时长分配到 Pura 70 Pro+（HarmonyOS 6.0.0.108、API 20），构建 3 的正式重新签名 `.app` 安装、启动及真实账号密码登录成功；密码键盘开启时云视频黑屏，收起键盘后恢复，登录完成。授权大致定位后，“我的”资料卡编辑入口与身份信息同排。互动地图已加载真实高德道路和水域，二维／三维切换实际改变地图透视。
- 原始云真机截图位于 `artifacts/harmony-store/cloud-pura70-map-20261207.png`。原图检查发现地名标注缺失：高德插件 1.5.1 的 `enablePoi` 默认关闭，鸿蒙实现同时据此关闭地图文字。已在 Pro 的共享 `MobileNativeMap` 显式开启 POI，恢复标准地图可读性；该补充修复须随新的发行包再次核对，不能用构建 3 的截图证明修复后的效果。
- 补充修复已推送至 Pro `bac399419749e17066d6c215f56588aa7d3f875a`，本仓更新固定依赖与锁文件，冻结安装后类型检查和 482 项单元测试通过。原生地图相关测试 11 项通过；钓友集 H5、微信及三个现有 Pro 消费者的类型检查、H5 构建通过，补充输出使用 `harmony-map-label-validation` 独立目录。
- 新包经 HBuilderX 5.34 导出、DevEco release 构建并由华为重新签名。华为记录构建 4、0.1.0（100）、“测试和正式上架”、上传时间 2026-12-07 10:56:09、合法性“已达标”；上架自检已启动，当时回读为“检测中”。正式签名包为 `app-harmony-default-re-signed.app`，37,653,028 字节，SHA-256 `FC60D2C99B46FDE24F95AB29F83DBFCD75174117E726DF5644F9860F6B018F1F`，629 个导出资源在包内逐个核对一致，`debug: false`、API 发布类型 Release。证据为 `artifacts/harmony-store/map-label-signed-check.json`。后续因真机发现问题已撤回构建 3 的审核，构建 4 未正式提交。
- 构建 4 已在两轮华为云 Pura 70 Pro+ 完成正式包安装和真实密码登录；地名／道路／地点文字显示正常，“我的”编辑入口与身份信息同排。原生地图的二维／三维透视及缩放实际改变可见范围；真实高德查询返回“北海（北京市西城区）”，选择后地图移动至北海、显示标记，确认返回钓位编辑页的“北海／北京市”。未保存或发布测试钓位。原图为 `cloud-pura70-build4-mine.png`、`cloud-pura70-build4-map.png`、`cloud-pura70-build4-beihai-selection.png`，均位于 `artifacts/harmony-store` 并已实际查看。
- 第一轮设备无法取得位置，使用华为云默认北京模拟位置继续界面核对，不计为实地 GPS 验收。第二轮在授予大致位置后直接进入应用，未应用模拟定位。两轮均只使用已有优惠额度；第二轮已点击停止并确认释放设备。
- 展开钓位补充信息后，“到达说明”和“水域与鱼情”原生 textarea 提示按单字符竖排，证据为 `artifacts/harmony-store/cloud-pura70-build4-form-issue.png`。相同拖动工具能滚动展开后的表单，但在地图未观察到平移，故不将平移和标记微调记为通过。
- 构建 5 在 Pura 70 Pro+（HarmonyOS 6.0.0.130、API 22）安装并用用户确认的测试账号真实登录。多行输入的正文可横向显示，空值提示层仍单字符竖排，原图 `artifacts/harmony-store/cloud-pura70-build5-form-issue.png` 已留存；仅复用文字颜色／字号未解决问题。地图可加载地名及道路，双击改变缩放，但横向、纵向拖动均未观察到平移，`disableScroll: true` 也不足以证明解决。构建 5 未重新提交正式审核；本轮云真机已停止并确认释放，未发布测试钓位。
- 最新候选改为只在鸿蒙 Vapor 使用字段内的空值提示文字层，仍保留原生 textarea 编辑和键盘；其他端保持原占位实现。Windows 模拟器实际截图 `artifacts/harmony-store/emulator-textarea-layer-normal.png` 中，“到达说明”和“水域与鱼情”提示均已正常横排。该截图不代替 ARM 真机的新包验收。
- 城市及建议列表的 H5 契约检查 22 项通过，覆盖 320/375/440px、横屏、宽屏、深色两倍字号、键盘选中滚动、展开收起、城市清空、异步搜索及选点返回。截图位于 `artifacts/h5/map-search-three-results-*-fixture.png`、`map-search-results-dark-320-fixture.png`、`map-search-city-sheet-fixture.png`；夹具明确标注非真实地点。另在已登录的 H5 中实际查询“武汉／太子”，真实高德返回 10 项，默认仅展示 3 项，展开列表高度约 308px，内部滚动可用；原始画面保存在 `artifacts/harmony-store/h5-search-city-real-375.jpg` 和 `h5-search-expanded-real-375.jpg`。最新原生搜索结果列表仍待补充实际点检。
- 按最新截图继续统一同城鱼情和搜索页的城市行：复用已有钓鱼城市组件，选择框靠左、说明靠右，删除单页重复的图标、标签和样式。`scripts/test-feed-city-row.mjs` 的 5 项界面检查通过，16 张 H5 截图已实际回看，包含两页的 320/375/440px、横屏、宽屏、深色两倍字号，以及长城市名、焦点、选择弹层和选中城市的搜索说明；切换城市及列表搜索回归 22 项仍通过。类型检查、微信独立编译和 HBuilderX 5.34 发行资源导出通过。
- 按本次反馈删除搜索页下方两行重复说明，城市选择行与搜索框统一使用 16px 间距；鸿蒙原生端补齐共享 `mobile-stack-item`，避免仅依赖 CSS gap 导致控件贴住。六种 H5 布局均实测间距为 16px，相关原图已查看；城市弹层、焦点与切换搜索范围仍可用。类型检查、22 项地图契约检查、微信独立编译通过，证据为 `artifacts/harmony-store/search-spacing-h5.log`、`search-spacing-checks.log` 和 `artifacts/feed-city-row`。此项 H5 检查不代替新包原生验收。
- 最新资源覆盖安装后，已通过原生界面实际查看本机模拟器的“武汉市／太子”水域搜索页：城市行与搜索框分开，两行重复说明不再显示，真实结果仍显示南太子湖、北太子湖。云真机已安装下述构建 8 的正式签名文件，首次启动停在协议确认界面；尚未据此记录 ARM 功能通过。
- 用户继续后，构建 8 在 Pura 70 Pro+（6.0.0.130、API 22）真实密码登录成功，“我的”资料与编辑入口同排；“到达说明”“水域与鱼情”的空值提示正常横排，原生表单拖动可滚动。云平台截屏原图已保存并实际查看：`artifacts/harmony-store/cloud-pura70-build8-form.png`。本轮未对既有钓位执行保存或发布。进入已有测试钓位的水域地图后，持续显示网格底图，地点查询及重试显示“网络连接中断”；尚未区分设备网络与应用原因，地图加载、平移及标记微调仍未记为通过。

## 构建与检查

- 本机使用 HBuilderX 5.34、DevEco Studio 26.0.1.450，以及 `MOBILE_PRO_ROOT` 指向的本地 Pro 源码联调。
- 最新鸿蒙本地编译通过，Vapor 模式生成 133 个字节码视图；构建记录在 `dist/uni-app-x/app-harmony-last-build.json`，仍标记 `deviceVerified: false`。
- Pro 平台测试 38 项通过，包含 HBuilderX 原生兼容配置、Vite 对象／函数配置的加载顺序及原生字节码校验。
- Pro 的 driver、shipper、smis 三个现有消费者均通过类型检查及独立 H5 构建，输出在各自 `dist/harmony-shared-validation/h5`，未覆盖既有发布资源。
- Pro 共享兼容修复位于 `f4c29f6dee0e2ec9da37b7721613639855818511`，地图标注修复位于 `bac399419749e17066d6c215f56588aa7d3f875a`；城市紧凑入口、建议列表边界及鸿蒙提示文字层已推送至 `08be23e8ca8e6d8984ffbc84100205b972037a5d`。本仓固定最新 Gitee 源码归档和完整性信息。清空 `MOBILE_PRO_ROOT` 后完成冻结安装，三个改动组件的安装包、生成副本及已提交源码逐个核对，除换行符外内容一致。
- 最新固定版本下，类型检查及 482 项单元测试通过，独立 H5／微信编译通过，输出为 `dist/harmony-search-city-pinned-validation`。三个既有 Pro 消费者的类型检查与独立 H5 构建也通过，输出为各自 `dist/harmony-search-city-validation/h5`。
- 最新鸿蒙候选由 HBuilderX 5.34 导出、DevEco release 编译通过，未签名 `.app` 修改时间为 2026-12-07 16:10:08。包内 629 项资源与本次导出逐个匹配，包名为 `com.diaoyouji.fishing`，版本 0.1.0（100）、`debug: false`、Release。核对记录为 `artifacts/harmony-store/search-city-unsigned-check.json`；未签名资源一致性不代替华为签名验证。
- DevEco 对该候选完成云重新签名并实际显示 `app-harmony-default-re-signed-3.app uploaded`。签名文件为 37,653,431 字节，SHA-256 `B3F90715DB2D075D68EE5B1141B6335746CC113FE1BACE9E0C0BFA4C102C834E`，629 个资源再次逐个匹配，证据为 `artifacts/harmony-store/search-city-signed-check.json`。华为网页会话已跳回登录页，最新服务器构建序号、合法性报告及正式重新提交尚未回读；不能将 DevEco 的上传成功视为审核提交或上架成功。
- 用户重新登录后，华为实际回读该包为构建 6、上传时间 2026-12-07 16:36:05、合法性“已达标”；自检已启动并回读“检测中”。构建 6 不含之后的城市行一致性调整，未正式重新提交。
- 城市行一致性候选使用 `project-HY0o89` 的最新发行资源，DevEco release 编译通过；未签名包时间为 2026-12-07 17:38:01，39,901,081 字节，629 个资源匹配，包名、0.1.0（100）、`debug: false` 和 Release 已回读，记录为 `artifacts/harmony-store/city-row-unsigned-check.json`。HDC 已回报该候选 HAP 成功覆盖安装至本机模拟器，尚未记作 ARM 真机通过。
- 城市行候选的 `app-harmony-default-re-signed-4.app` 已完成云重新签名和上传，DevEco 实际显示该完整文件名及 uploaded。签名文件 37,653,407 字节，SHA-256 `FC281522B23E3DA2AD3D91845DB6388FF3E24F592EAA331879B3435A9C0129EF`，629 个资源逐个匹配，核对记录为 `artifacts/harmony-store/city-row-signed-check.json`。华为回读为构建 7、上传时间 2026-12-07 17:47:45、合法性“已达标”；已实际启动自检，页面回读“检测中”和“自检任务启动成功”。构建 7 是当前候选，未正式重新提交，原生城市行、列表滚动、textarea 和地图平移仍需最终复验。
- 搜索页精简与间距候选使用 `project-gmcMJW` 的 HBuilderX 5.34 导出资源，DevEco release 编译通过。未签名包时间为 2026-12-07 18:42:57，39,900,180 字节，SHA-256 `4972de5ff793e189123a63943bffd32eac11a4e9378150e16d189e2f98084516`，629 个资源匹配，包名、0.1.0（100）、`debug: false` 和 Release 已回读；记录为 `artifacts/harmony-store/search-spacing-unsigned-check.json`。HDC 回报 HAP 覆盖安装至本机模拟器成功。该候选尚未云重新签名、上传或完成原生视觉复验，不能用已上传的构建 7 代替本次修改。
- 上述候选随后完成云重新签名和上传：`app-harmony-default-re-signed-5.app`，37,652,943 字节，SHA-256 `72b027f01dfb3355319b52c6da2c3f6132639e4fa6e566307b3d323b07867ffd`，629 个资源与本次导出一致，核对记录为 `artifacts/harmony-store/search-spacing-signed-check.json`。华为实际回读构建 8、上传时间 2026-12-07 18:50:05、合法性“已达标”。旧构建 6／7 的自检先发起终止，释放名额后构建 8 自检回读“检测中”和“自检任务启动成功”。版本 0.1.0 已选取该完整文件名并保存成功，尚未正式提交审核。
- 构建 8 保存后重新启动资料智能预检，华为实际返回“预检通过，请提交审核”。本轮 Pura 70 Pro+（6.0.0.130、API 22）正式签名包安装成功，仍停在首次协议确认，已按浏览器工具要求请求当次确认；该等待不计作真机验收完成。
- 后续恢复时，华为版本页已实际显示“0.1.0 预审中”及“撤销审核”，所选包为构建 8、上传时间 2026-12-07 18:50:05。此为正式提交流程已经进入预审的回读证据，不代表正式审核通过或市场已上架。
- 按用户要求改用内置浏览器后，版本页实际回读“0.1.0 正在等待审核”及“您的应用已提交到应用市场审核团队，正在等待审核”，仍对应构建 8。云调试报告确认本轮 ARM 设备使用 19:31:33 至 20:11:37、安装成功，保留一张平台截屏；报告未提供本轮可下载错误日志。只读服务端汇总显示对应时间窗内来自华为云网络的 36 次 `amap` 请求为 HTTP 200，函数处理约 851–2020ms；这不证明每次客户端均接收成功，也不能据此将地图网络错误判为已修复。
- 最终隐私网址通过本机公开网络复核，HTTP 200、HTML UTF-8、10 个章节，包含公开联系邮箱、高德版本与爱尔兰处理区域说明；证据为 `artifacts/harmony-store/release8-privacy-http-check.json`。网页检索工具本次返回内部访问错误，因此未把该工具结果当作网页不可用的证明。
- 固定依赖版本后，钓友集类型检查、482 项单元测试、独立 H5 及微信编译通过，输出在 `dist/harmony-release-validation`。原生地图测试夹具补充鸿蒙接口契约，并验证不支持的模拟器保持搜索降级状态且不进入重试循环；它不模拟真实 SDK 成功。
- `pnpm peers check` 仍报告 `@vue/server-renderer@3.4.21` 要求 Vue 3.4.21，而当前使用 3.5.45；原锁文件已有相同组合，本次锁文件只改变 Pro 固定归档及完整性信息。该既有检查未记为通过。
- 原生水域搜索组件测试 11 项通过；高德 Edge Function 契约测试 23 项通过。契约测试不产生真实业务数据。
- H5 地图交互检查 14 项通过；资料卡检查覆盖 7 种视口／字号模式。实际截图位于忽略提交的 `artifacts/h5` 和 `artifacts/mine-profile-layout`。
- H5 页面基线留有 28 个路由、12 个变体的多视口截图，目录 `artifacts/harmony-review/h5`。其中包含游客、空态与错误态，不能当作所有原生登录页面的真机验收。
- 微信构建通过，但原包预算检查仍超限；旧版 Pro 的同条件构建也超限。未将该检查记为通过。
- 可安装的模拟器 HAP 是未签名调试产物，不可代替上架所需的 release `.app`。
- 用户完成 DCloud 手机验证后，HBuilderX 已成功导出发行资源并生成 release `.app`。包内配置确认包名 `com.diaoyouji.fishing`、版本 0.1.0（100）、`debug: false`、API 发布类型 Release。
- 用户完成 DevEco 华为登录后，已通过 `Upload Product > AppGallery Connect` 完成云重新签名及上传。发行文件为 `app-harmony-release-re-signed.app`，37,687,920 字节，SHA-256 `A88113B26EBE74F332C7B5D7186DB077536245862B1343DA76B0986CF11C109F`。华为记录构建 3、手机、“测试和正式上架”，上传时间 2026-12-07 07:35:07，合法性“已达标”。平台报告结果“通过”，包含签名证书一致性、包名、权限、调试标记和敏感文件检查；源码文件检查有资产保护提示。早期未签名包的 991 已由新包流程解决，旧包不作为本次发布包。
- 对实际发行工程重新运行 Pro 产物核对：发行日志报告 uni-app x 编译器 30.352、Vapor 模式，133 个视图的字节码及样式文件齐全，账号安全存储、外链、定位、鸿蒙服务和高德五个原生模块的生成入口存在。直接读取 `.app` 内的 HAP，对资料卡、地图、搜索、服务入口、原生模块和字节码等 285 个文件逐一比较 SHA-256，与发行工程资源一致；包名、0.1.0（100）和 `debug: false` 也已从包内回读。证据位于 `artifacts/harmony-store/release-resource-check.json` 与 `release-package-check.json`。这些核对证明打包内容一致，不证明正式签名或真机功能通过。
- 对重新签名后的 `.app` 再次核对上述 285 个资源，全部与已核对的发行资源一致；证据为 `artifacts/harmony-store/signed-release-package-check.json`。该资源比对不替代签名验证；签名证书一致性的通过证据来自华为合法性报告。本机 OpenHarmony 工具未能验证嵌套 HAP 的签名块，未将这项本机校验记为通过。
- 已为构建 3 启动华为“上架自检”，最后回读仍为“检测中”。资料智能预检已实际返回“预检通过，请提交审核”，随后完成“发布信息确认 > 确认提交”，先进入“预审中”，后版本状态变为“正在等待审核”。上架自检、资料智能预检和正式审核是不同阶段，不能相互代替。

## 已部署的服务变更

- 仅更新已确认项目 `jupuypvmgjpnpntfetqv` 的 `amap` 函数，部署版本为 17，状态 ACTIVE，保留 JWT 验证和其余函数文件。
- 新增可选的水域检索范围，原有调用默认仍为全部地点；部署后已回读确认，并由模拟器真实搜索验证。
- 发布资料核对时再次确认目标项目为 `fishing`、状态 ACTIVE_HEALTHY、区域 `eu-west-1`。只读回读确认 `fishing-media-cleanup` 每 5 分钟运行且已启用，媒体清理队列 19 项均为 done。这证明现有队列任务有完成记录，不代表已扫描全部孤立文件或验证所有注销场景。

## 已保存的华为资料

| 资料 | 当前内容或状态 |
| --- | --- |
| 应用 | 钓友集；包名 `com.diaoyouji.fishing` |
| 类别及标签 | 社交；社区、分享生活、地图服务 |
| 图标 | 项目现有 1024px 品牌图标 |
| 一句话介绍 | 记录鱼情，分享钓位与心得 |
| 详细介绍 | 鱼情交流、钓位及水域、出钓记录、隐私及内容举报，并提醒文明安全垂钓 |
| 支持渠道 | 应用内“我的 > 设置与隐私 > 联系与反馈”及既有公开 QQ |
| AI 声明 | 不涉及 |
| 服务器位置 | 中国大陆境外；项目主区域为爱尔兰 |
| 年龄分级 | 中国 12+、巴西 14+、其他 12+；并非仅面向儿童 |
| 隐私标签 | 已保存收集用途草稿，需随最终隐私说明再核对 |
| 商店截图 | 已上传水域搜索、钓位编辑、我的页面三张 1080×1920 PNG，并保存草稿 |
| 隐私协议 | 华为协议服务已生成完整声明；公开隐私联系邮箱经用户确认使用 869123771@qq.com |
| 隐私管理方式 | 自定义隐私政策，与应用自带弹窗对应；正式网址为 https://art-si.github.io/supabase-mobile-fishing/harmony-privacy.html |
| 审核说明 | 已保存服务器说明、真实功能、定位用途、私密范围、注销入口和 x86_64 地图降级说明。服务器说明填写 Supabase 爱尔兰（eu-west-1）主区域，未照搬其他应用的申诉结果或备案结论 |
| 审核账号 | 用户提供的专用账号已通过真实密码登录，手机号已确认，临时校验会话已关闭；后台已保存“需要登录进行审核”和账号信息。凭据不进入仓库、文档或日志 |
| 审核联系人 | 经用户授权沿用“时光记事”的负责人及手机，邮箱为 869123771@qq.com；已完成钓友集独立短信验证并保存成功，手机仅用于华为审核 |
| 上架时间 | “审核通过立即上架”已保存，最终资料预检通过 |

隐私声明托管网址不能直接填入华为的“自定义隐私政策”栏。根据[华为接入要求](https://developer.huawei.com/consumer/cn/doc/doccenter-submission/agc-help-privacy-policy-overview-0000002316881805)，隐私托管会增加平台弹窗，现有应用已自带弹窗，因此采用独立静态网页。仅发布上架政策资料至既有 GitHub Pages，提交 `4e5587fa88fb86841f321b4206db594de684496b`，部署运行 `47722427359` 成功；未借此提前推送本轮应用功能源码。

正式政策网页已从公网实际打开，读取到 10 个章节、高德 11.2.1、DCloud 5.34、公开邮箱及境外处理说明。实际截图检查覆盖 320/375/440px、横屏、宽屏、深色、两倍字号和键盘焦点，无横向溢出，焦点轮廓 3px；大字校验只在忽略提交的预览副本调整根字号，发布页使用正常字号并允许浏览器缩放。原有 H5 Hash 路由下的旧隐私页未作为本次上架网址。

“时光记事”只读参照，未改动该应用；仅按用户授权沿用审核联系人，不复制其测试账号或申诉成功结论。

## 后续核对

1. **正式审核。** 最新构建 8 最后回读为“正在等待审核”，后续结果以华为正式审核为准；不得把资料预检或合法性达标当作上架成功。
2. **代码对应关系。** 本仓源码及测试、公开隐私页面和发布记录随本次提交保存，共享实现固定为上述 Pro 远程提交。
3. **真机能力边界。** 构建 4 的地图文字、搜索、选点返回和资料卡已实际核对；构建 8 的登录、资料卡、textarea 提示及表单滚动已实际核对。本轮地图加载与网络错误、平移／标记微调及原生城市建议仍需排查和补充复验。其他页面的 H5 基线不能代替全部原生登录页面验收。

官方发布流程参见 [DevEco Studio 发布应用](https://developer.huawei.com/consumer/en/doc/HarmonyOS-Guides/ide-publish-app/)。以上记录区分实际远端、本机契约检查和模拟器体验，不表示已通过华为审核或完整真机验收。
