# JingCang Android 自定义系统镜像管理

在开发环境 `/mobile` → **运行环境** → **自定义 Android 系统镜像** 中操作：

1. 点击「刷新官方目录」，从 SDK Manager 的稳定版目录读取可下载镜像。
2. 依次选择 Android 版本/API、镜像类型（AOSP、Google APIs 或 Google Play）、CPU 架构。
3. 已安装镜像会显示「已安装」；未安装镜像可点击「下载所选系统镜像」。任务在 Windows Android Agent 后台执行，网页每 2.5 秒更新状态。
4. 仅在 SDK Manager 退出成功且本机存在 `system.img` 后标记安装完成。安装后点击「创建并启动 AVD」；已创建的 JingCang AVD 可重复启动，不会覆盖其用户数据。
5. 模拟器启动是异步过程；等待下方 AVD 列表的运行状态显示就绪，并在设备池中确认 Android 版本。
6. 如需释放磁盘空间，可在「运行环境」→「Android 系统镜像」的已安装镜像卡片上点击「删除镜像」。二次确认后由官方 SDK Manager 卸载；被任意 AVD 配置引用的镜像（包括已经停止的 AVD）必须先删除对应 AVD 才能卸载，且下载任务执行期间禁止卸载。

## 运行限制与安全

- 依赖 Windows 主机已安装的 `Android SDK/cmdline-tools/latest/bin/sdkmanager.bat`、Java（Android Studio JBR）与官方 SDK 仓库的网络访问；不接受任意下载网址或 shell 命令。SDK 许可如尚未接受，需在主机 SDK Manager 中完成授权。
- 在当前 Windows x86_64 主机上仅启动 x86/x86_64 镜像；ARM64 选项会显示但禁止在此主机运行。不同 Android 版本的镜像是否支持宿主虚拟化及 GPU，需要实际启动验收。
- 下载由 Agent 使用互斥任务管理；同一时刻只能下载一项，关闭网页不会停止 Agent 下载；**Agent 重启则当前任务可能中断，内存中的进度状态会丢失**。
- 镜像下载和删除接口均仅管理员可操作；本机系统镜像列表和下载状态接口需要登录；Agent 接口需要 Bearer 认证。删除仅接受合法官方包名，拒绝任意路径，并在 SDK 卸载完成后校验文件已移除。
- 新创建的 AVD 名称包含 API、镜像类型和 ABI，删除前仍需确认 `.jingcang-mobile-managed` 标记，并拒绝删除正在运行的 AVD。既有活动会话及原有模拟器不会被覆盖。
- 下载可能占用数 GB 磁盘与较长时间，**用户选择后才执行**。此功能不保证所有 Android 版本都能在当前硬件成功运行。

## 接口

`GET /api/v1/mobile/system-images`：已安装镜像，并返回使用该镜像的 AVD 列表 `usedBy`。

`GET /api/v1/mobile/system-images/catalog`：官方候选镜像；加 `?refresh=1` 刷新。

`POST /api/v1/mobile/system-images/download`：下载任务，JSON: `{"packageId":"system-images;android-34;google_apis;x86_64"}`。

`GET /api/v1/mobile/system-images/download`：下载进度和状态。

`POST /api/v1/mobile/system-images/remove`：管理员安全卸载，JSON: `{"packageId":"system-images;android-34;google_apis;x86_64"}`；有 AVD 依赖、正在下载或重复删除时返回 HTTP 409。

`POST /api/v1/mobile/profiles/create`：创建 AVD，JSON: `{"apiLevel":34,"imageId":"system-images;android-34;google_apis;x86_64"}`。

`POST /api/v1/mobile/profiles/:id/start`：按现有资源与租约规则启动。

## 回归验证

`node --test scripts/test-mobile-system-images.mjs scripts/test-mobile-system-image-remove.mjs`：目录解析、单任务互斥、安装及卸载校验、路径限制和 AVD 引用保护。

`node scripts/test-mobile-image-endpoints.mjs`：开发环境端到端 API、鉴权与无副作用拒绝测试。

`node scripts/test-mobile-system-image-ui.mjs`：Chrome 无头浏览器版本选择与安装状态展示。


## Android SDK 许可自助处理

- 主机检查已确认当前 SDK Manager 报告 8 项许可中有 7 项尚未接受（检查时明确回答 No，不改变已有许可文件）。
- 在运行环境的「自定义 Android 系统镜像」下，点击「检查 SDK 授权」执行非破坏性检查，返回待处理许可数量。
- 如需在网页中接受：先阅读 Android SDK 官方条款（https://developer.android.com/studio/terms）及主机 SDK Manager 所列待处理的独立组件条款，再勾选明确的同意确认，点击「接受待处理 SDK 许可」。仅管理员可操作，且记录审计。
- 主机操作由 SDK Manager 官方命令 --licenses 执行；检查只回答 No，接受才回答 Yes，不能在下载时静默自动同意。
- 接受后重新点击「下载所选系统镜像」，等待 SDK Manager 退出成功并验证实际 system.img。许可检查/接受与镜像下载/卸载互斥，Agent 重启会中断当次操作。
- GET /api/v1/mobile/system-images/licenses：管理员检查许可；POST /api/v1/mobile/system-images/licenses/accept：需要管理员登录且请求 JSON {"acceptedTerms":true}。
- 回归：node --test scripts/test-mobile-sdk-licenses.mjs；scripts/test-mobile-license-endpoints.mjs 和 scripts/test-mobile-license-ui.mjs。

## Android 4.2 (API 17) 历史系统镜像

- 已通过 Google 官方 Android SDK Manager 下载 system-images;android-17;default;x86 (Revision 7)，保存到主机 Android SDK: system-images/android-17/default/x86。
- 本镜像内 build.prop 标识 Android 4.2.2 / API 17 / x86；system.img 文件长度为 576,716,800 字节。安装进度和退出状态详见 logs/android-4.2-api17-download.log。
- 注意 Android SDK 老包的目录名是 default，但 source.properties 与 package.xml 显示 Google APIs。为避免误导，JingCang 对该版本展示 Google APIs；保留原始官方包 ID，不修改 SDK 内部文件。
- 官方 SDK Manager 查询历史 API 17 包使用 --list --include_obsolete --channel=0。系统镜像只能通过安全的官方 SDK 包标识操作，拒绝第三方任意压缩包。
- 包解析、服务端 AVD 创建验证和界面版本映射现支持 API 17。旧版 Android 是否能在当前新版本 emulator 下正常启动需要另行做真实开机兼容性验收，不因镜像安装成功而视为测试通过。
- Android 4.2.2 已停止安全更新；请隔离使用，仅做旧版应用兼容性测试，避免登录敏感账号或浏览不可信网页。
- 回归：node --test scripts/test-mobile-system-images.mjs、node scripts/test-mobile-system-image-ui.mjs。
