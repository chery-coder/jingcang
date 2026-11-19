# JingCang 移动测试平台开发记录

## 2026-10-08 · Android 独立开发阶段

分支：`feat/mobile-device-cloud`

### 已完成并验证
- 独立 `jingcang-mobile-dev` Docker Compose：`127.0.0.1:28088`，独立网络和数据卷，不覆盖原 `8088` 环境。
- Windows Android Agent：ADB 枚举已启动的 Android 模拟器、基本设备属性、PNG 截图、HOME/BACK/APP_SWITCH、点击/滑动及受限 Chrome URL 导航。
- Agent API 使用独立令牌，未认证请求拒绝；密钥位于 Git 忽略的 `deploy/.env.mobile-agent` 中。
- Fastify 移动设备 API：设备列表、独占会话创建、我的会话、截图、动作、结束会话、空闲超过两小时回收。
- Web 移动设备页：设备发现、完整云手机/浏览器两种模式、基于定时截图的画面、点击/滑动、导航按键及受限英文/数字输入。
- `pnpm lint`、`pnpm test`（26 项）、`pnpm build` 均通过；Docker Compose 构建运行成功。
- HTTP 冒烟测试：登录、在线设备发现、独占占用冲突返回 409、截图 Content-Type、会话结束均通过。

### 当前实现边界
- 当前 PoC 借用已有在线 `emulator-5554`（Android 7.0），没有完成新镜像安装、不同系统版本自动建机、动态开机与关机。
- Viewer 当前为约 1.8 秒/帧的截图刷新，不是视频流；长按、连续拖动、输入法和低延迟尚未完成。
- 尚未实现 APK 安装/上传、Appium 自动化、Android 真机兼容性验证、Linux KVM 与离线移动镜像。
- Agent 当前通过 Windows 本机绑定端口向 Docker 开发 API 提供服务；使用前需运行 `scripts/run-android-agent.ps1`，生产必须进一步限制网络来源并采用强认证/TLS。
- iOS 真机、macOS Agent 与 Xcode/WebDriverAgent 尚未开始运行验证，需要 Mac 和实际 iPhone 接入。

### 启动与验证
```powershell
Set-Location D:\codex\jingcang
powershell -ExecutionPolicy Bypass -File .\scripts\run-android-agent.ps1
docker compose -f deploy/compose.mobile-dev.yaml up -d --build
powershell -ExecutionPolicy Bypass -File .\scripts\test-mobile-smoke.ps1
```
访问：`http://127.0.0.1:28088/mobile`。需要先登录该开发环境账号。

### 2026-10-08 · 应用管理增强
- Windows Android Agent 新增已安装第三方 App 查询，按包名校验后执行 App 启动和停止。
- Control API 新增已授权移动会话的 App 列表接口，沿用会话所有者权限检查。
- 移动设备页面新增 App 清单、启动、停止按钮。
- 独立 Docker 开发环境重新构建成功，端到端验证读取到 6 个第三方 App；基础会话与浏览器冒烟测试继续通过。
- **尚未实现 APK 上传安装/卸载和 Appium；新增加的启动/停止按钮还需人工交互验收。**

### 2026-10-08 · APK 安装 PoC
- 移动会话新增 APK 上传及安装入口：限制大小 8MB，验证 ZIP/APK 标记，后端检查会话所有权并通过受保护的 Agent 转发。
- Windows Agent 采用独立临时目录执行 ADB 安装，结束后删除临时文件；不允许由调用者指定宿主文件路径或命令。
- 端到端冒烟测试通过非法 APK 拒绝；**真实 APK 安装成功仍待使用已授权兼容测试包验收**。
- 本机系统镜像仅发现 Android 4.4～8.1 部分镜像，Android 14 和 Appium 尚未配置；不宣称对应版本已实现。

### 2026-10-08 · AVD 配置发现
- Agent 新增只读 AVD 配置目录及 Android API Level 检测；控制台显示已安装配置，不擅自启动或覆盖已有模拟器。
- 真实宿主机返回 3 个 AVD 配置：Android_5_0_API21、Android_7_0_API24、Pixel_2；Docker API 经过认证的端到端查询通过。
- 尚待实现：选择已有 AVD 一键启动/关闭、Android 14 镜像安装/创建、跨节点资源调度。

### 2026-10-08 · AVD 生命周期控制接口
- Windows Agent 新增对已安装 AVD 的受控启动、停止操作；仅允许已发现 AVD，且最多管理一台由当前 Agent 启动的模拟器。
- 只允许停止当前 Agent 管理的进程，不接管或终止手动启动的模拟器。
- Control API 仅管理员可调用，停止前检查设备租约；Web 控制台新增启动/停止入口。
- 非破坏性集成测试验证不存在的 AVD 返回 404、已运行的 Android_7_0_API24 重复启动返回 409；桌面浏览器及既有 Android 模拟器未被主动停止。
- **新的 AVD 成功冷启动/停止尚未做真实运行测试**；Agent 进程重启后的托管恢复、并发端口分配和生产级调度仍待实现。

### 2026-10-08 · Android AVD 冷启动实测通过
- 修复 Agent 托管进程跟踪方式：维护 child/startedAt/status，AVD 列表展示启动中、已就绪和超时状态。
- 停止前核对 `emulator-5580` 的 AVD 名称；对于启动完毕的模拟器使用 `adb emu kill` 正常关机；不触碰其他端口或非托管实例。
- 修复控制台模拟器启停 POST 的 JSON Content-Type，避免 Fastify 返回 415，并显示运行状态。
- **实际验收**：由 JingCang 控制 API 分别冷启动 `Android_5_0_API21` 和 `Pixel_2`，两次均达到 READY、成功停止，随后 ADB 枚举仅余原来的 `emulator-5554`，未影响它。
- 一个 Android 7.0 会话已在数据库中占用设备，因此常规重复创建被正确拒绝；未强制清理他人/历史活动会话。
- 仍待：Agent 重启后的托管状态恢复、镜像版本自动下载、Appium、真正的视频传输、生产资源配额及 iOS 接入。

### 2026-10-08 · Agent 启停互斥与恢复状态增强
- Agent 增加 AVD 生命周期指令互斥，拒绝在上一条启停请求尚在处理时重复操作，避免竞争同一模拟器端口。
- Agent 重新启动后若检测到 emulator-5580 已在运行但当前 Agent 未托管该进程，设备目录标为 external，前端禁用误导性的“启动”按钮；不会尝试停止外部进程。
- 完成 lint、26 项单元测试、build、独立 Docker 重建与健康检查。
- 现有 emulator-5554 已被活跃会话占用，端到端脚本会如实输出 DEVICE_IN_USE_SKIP_SESSION_SMOKE，不自动抢占或回收他人会话。
- 注意：还没有验证对正在启动中的 Agent 进程进行强制重启的全流程恢复；生产级租约、持久化节点注册、心跳仍待实现。

### 2026-10-08 · Android 自动化能力诊断
- 新增 Windows Agent `/capabilities`：通过只读 ADB 查询设备 API Level、ABI、安全补丁级别和 Chrome 是否安装。
- Control API 新增需认证的 `/api/v1/mobile/capabilities`，控制台移动设备页增加自动化环境诊断区。
- 本机未检测到 Appium 可执行命令，自动化状态明确标识 `automationReady=false`，不能宣称 Appium 脚本已可执行。
- Lint、26 项单元测试和 Build 通过，独立 Docker 重新构建。端到端确认 1 台设备返回能力诊断，接口成功；原有设备由活动会话占用，测试脚本安全跳过创建新会话。
- 待执行：Appium 工具链安装与 UiAutomator2 驱动兼容性测试、真实网页自动化脚本、安卓新系统镜像管理、实时流媒体、iOS Mac Agent。

### 2026-10-08 · Appium 与 Android Chrome 自动化实测及平台接入
- 在 `D:\\codex\\jingcang-mobile-toolchain` 独立安装 Appium 3.8.0；在 `D:\\codex\\jingcang-mobile-appium-home` 安装 UiAutomator2 8.7.0 驱动。Android Studio JBR 25 被复用，无需修改全局 JAVA_HOME。
- Appium Doctor：**0 required fixes**，另有 3 项可选依赖（bundletool、ffmpeg、GStreamer）待完善。
- 测试设备 Pixel_2：Android 8.1/API27，Chrome 101；另装匹配官方 ChromeDriver 101.0.4951.41，位于独立 toolchain 目录，不改原来 Selenium 浏览器镜像。
- **实际成功**：Appium 原生 UiAutomator2 session 创建、页面 UI 树读取、Chrome WebDriver session 创建、打开 https://example.com 页面。`scripts/test-appium-android.mjs` 返回 TEST_NATIVE=true / TEST_CHROME=true。
- 开发分支增加 `scripts/android-webdriver-automation.mjs`（预设公开页面 smoke，不接受任意内网 URL），Agent `/devices/:serial/automation`，受权限保护的 Control API `POST /api/v1/mobile/sessions/:id/automation`，浏览器模式的前端执行按钮。
- 仅移动开发环境使用 `deploy/nginx/nginx.mobile-dev.conf`，为较长的 Appium 调用设置超时；原有 `deploy/nginx/nginx.conf` 和 8088 环境不改动。
- 新增 `scripts/setup-mobile-appium.ps1` / `run-mobile-appium.ps1` / `test-appium-integration.ps1`，记录可复现安装及测试流程。
- **平台端到端仍未通过最终验收**：第一次调用因 ChromeDriver 内部 ADB 命令超时及原 Nginx 60 秒超时返回 504；后续修复代理超时后，设备出现另一条 READY 租约（并非已释放的测试会话），未擅自删除该租约，因此无法重新分配。同一期间 Agent 启动 Pixel_2 有一次提前退出，已加强失败状态记录，但需继续复验。
- 后续优先补齐：工具链/Agent 启动的持久化与回收、异步自动化任务/超时、安全隔离、Android 新系统版本镜像、低延迟画面，然后 Android 真机与 iOS Mac Agent。

### 2026-10-08 · AVD 启动器退出状态排查与保护
- 修复 Windows Android Agent 在 GUI 启动器退出时误判 QEMU 已失败的问题：优先通过 ADB 判断指定端口设备是否已启动；启动器退出并不直接意味着 Android 虚拟机退出。
- AVD 子进程恢复为独立标准流（stdio ignore），避免 headless agent 管道长期持有或进程输出影响；保留启动异常状态和启动超时检测。
- 已验证 `node --check`、全项目 Lint、26 项单元测试、Build 全部通过；重启受令牌保护的 Agent 成功。
- 当前 `emulator-5580` 历史 READY 租约的持有情况需要确认，**本次没有强行释放租约或重启已分配设备**；完整冷启动及自动化链路复测仍待可独占设备时完成。Android Studio/旧版镜像长启动与 ChromeDriver ADB 超时仍有生产化风险。

### 2026-10-08 · Android 系统镜像目录与版本能力检测
- Windows Agent 新增只读 `/system-images`：安全扫描 Android SDK 系统镜像目录，仅列出存在 `system.img` 的已安装镜像，无远程下载或修改操作。
- Fastify 增加需登录认证的 `/api/v1/mobile/system-images`，Web 控制台增加 Android 系统镜像列表，明确目前还不能自动下载安装新版本。
- 本机实测镜像：API 19/google_apis/x86、API 21/google_apis/x86_64、API 24/google_apis_playstore/x86、API 27/google_apis_playstore/x86；**没有 Android 14（API 34）**。
- Docker 到 Windows Agent `SYSTEM_IMAGES_HTTP=200`，镜像清单与本机实际文件一致；Lint、26 项单测、Build 成功，独立 Docker 重建成功，两套网关 `28088/8088` 均返回 HTTP 200。
- 待开发：Android 14 镜像获取/离线缓存、创建 AVD 的 API 与调度、低延迟画面、iOS 真机。

### 2026-10-08 · 已安装 Android 镜像的受控 AVD 创建与回收
- Agent 新增受控创建/删除：仅使用已安装的 Android API 24/27 Google Play x86 镜像，基于现有 Pixel_2 硬件配置生成隔离的 `JingCang_Test_API24_x86` 或 `JingCang_Test_API27_x86`；不使用不受控名称或任意本机路径。
- 创建目标存在时直接返回 409；删除要求有 `.jingcang-mobile-managed` 标记，并拒绝删除运行中的 AVD，不改变原有配置。
- Control API 创建和删除接口均要求管理员权限，控制台提供创建测试 AVD 和删除 JingCang 测试 AVD 按钮。
- **实际验收：** API 24 与 API 27 两套配置均通过 CREATE/DISCOVERY/DELETE；不支持的 API 34 返回 400，原有 `Pixel_2` 的删除请求返回 400；测试后 `emulator -list-avds` 仍然只显示原来的三个配置。
- **仍待验收：** 由新生成的 AVD 成功冷启动并运行，磁盘配额与多实例调度、Android 14 系统镜像安装及 UI 人工操作。当前后端采用固定名字/单实例安全边界，不是完整的自动设备工厂。

### 2026-10-08 · 托管设备启动与活动租约冲突保护
- 修复固定端口 emulator-5580 的资源保护：控制 API 对受控 AVD 的启动和停止都检查未过期的 READY 会话；设备被租用时返回 409 DEVICE_BUSY，避免抢占其他用户。
- 仅在本次移动开发 Docker 数据库内更新租约到期状态，不接触原 8088 平台。
- Lint 已通过，其他动态测试依据独立开发环境可用性继续执行。

### 2026-10-08 · 新 AVD 冷启动预检与活动会话保护
- 追加 `scripts/test-mobile-avd-create.ps1` 的可选 `JINGCANG_TEST_COLD_BOOT=1` 冷启动流程：使用临时测试 AVD，轮询 Agent 生命周期、尝试正常关机，只有不冲突时执行；测试脚本不会覆盖已有 AVD。
- **本次真实检查**：API27 的 JingCang_Test_API27_x86 已存在，保护规则拒绝覆盖；API24 配置成功创建、发现和删除，但由于 emulator-5580 仍有 READY 会话，启动被正确返回 409 DEVICE_BUSY。后续改为测试前先检查租约，输出 `AVD_COLD_BOOT_SKIPPED_DEVICE_BUSY=PASS` 而不误报启动成功。
- 控制台在存在 emulator-5580 READY 会话时禁用 AVD 启停按钮，避免误操作。没有主动释放已有租约，没有结束原 emulator-5554。
- TypeScript Lint 和 26 项单元测试通过；**新建 AVD 的实际启动尚未验证通过**，本次不能将自动开机任务标记完成。

### 2026-10-08 · 连续画面 MJPEG 试验通道
- Fastify 增加受登录与移动会话所有权验证的 `GET /api/v1/mobile/sessions/:id/stream`，以 multipart/x-mixed-replace 返回连续 PNG 截图，启用 no-store 与代理禁用缓冲。流长最多 100 秒，服务端会在断开连接后停止轮询，进行背压控制。
- 移动端控制台新增“开启连续画面（MJPEG）”切换，可退回原有每 1.8 秒的定时截图，90 秒重建连接；底层仍复用受令牌保护的 Windows Agent，不暴露未认证的宿主 API。
- Lint、26 项现有单元测试、Build 均通过。增加 `scripts/test-mobile-stream.mjs`，在本机已有活动会话上只检查帧格式、不保存画面：实际 `STREAM_HTTP=200`、`multipart/x-mixed-replace`、`MJPEG_FIRST_PNG=PASS`，首帧约 448ms；未登录请求返回 401，两套独立网关均 HTTP 200。
- **MJPEG 仍是连续 PNG 截图，不是 scrcpy/H.264/WebRTC 低延迟编码视频**；多人并发、持续传输帧率、实际触控延迟、断线恢复与长时间稳定性仍待验收，不能将低延迟流媒体任务标记完成。

### 2026-10-08 · P0/P1/P2 继续推进：应用控制、租约状态、Linux KVM 预检
- Android Agent 新增 `uninstallApp`，先以 `pm list packages -3` 验证确为已安装第三方应用，再执行 ADB 卸载。拒绝不存在/系统 App，测试中对不存在包返回 403，未删除任何真实应用。新增 `rotate` 横竖屏操作，UI 增加旋转按钮；横竖屏实际交互测试仍待独立空闲设备验收。
- Web 设备列表中加入可用/已租用状态。Control API 在 `/api/v1/mobile/devices` 查询当前 READY 租约，前端禁用已占用设备的云手机/浏览器模式创建按钮。继续使用数据库唯一索引作为并发独占保障。
- P2 新增 `scripts/check-linux-android-kvm.sh` Linux 主机 KVM、CPU 虚拟化标志、剩余存储、Android SDK 镜像目录预检。**当前独立 Docker 容器实测 `/dev/kvm` 缺失**、CPU 虚拟化标志存在，返回 `ANDROID_KVM_EMULATOR_READY=false`，退出码 2。Linux KVM 模拟器生产部署目前不具备条件，不能标记完成。
- 全项目 Lint、26 项单元测试、构建通过；独立开发环境部署情况及接口回归记录以当前实测为准。
- 仍未完成：P0 Android 14 镜像及新设备冷启动、APK 安装/卸载实测、H.264/WebRTC 低延迟链路；P1 设备 Agent 注册与心跳、多节点租约调度、正式权限/审计；P2 Linux KVM 设备权限与生产容器、真机池、离线镜像包、可靠性及压力测试。

### 2026-10-08 · 移动会话显式心跳与 Android 14 安装前置工作
- P1 新增 `POST /api/v1/mobile/sessions/:id/heartbeat`，要求现有会话所有权且状态为 READY，自动拒绝已过期或终止会话，更新活跃时间并返回 30 秒心跳间隔。
- 控制台选中移动会话后每 30 秒发送保活请求，断线时提示；不存在或不可用的会话会退出选中状态。原有截图、动作、MJPEG 继续采用既有鉴权。
- 全项目 Lint、26 项单元测试和 Build 通过；独立 Docker 重建成功，未登录心跳返回 HTTP 401，28088 和原有 8088 均返回 200。尚需使用新建的专用移动会话进行心跳成功/过期的端到端回归。
- P0 新增 `scripts/install-android14-image.ps1`，限定 Android 官方 `system-images;android-34;google_apis;x86_64` 并在安装后检查 system.img。SDK Command-Line Tools 原始下载来自 Android 开发者页面列出的 Windows 官方 ZIP，预期 SHA-256 `90ae805d20434428bffcb699c290860f19bb5f66a67e6b330067e3de801fb04a`；本次网络下载较慢，**Android 14 镜像并未安装或验收**。

### 2026-10-08 · Android 14 官方系统镜像安装与 AVD 验证
- 官方 Windows Android Command-Line Tools ZIP `commandlinetools-win-15859902_latest.zip` 已完整获取并通过 SHA-256 `90ae805d20434428bffcb699c290860f19bb5f66a67e6b330067e3de801fb04a` 校验，成功安装 sdkmanager。增加 `scripts/setup-android-sdk-cli.ps1` 可重复安装脚本。
- 通过 `scripts/install-android14-image.ps1` 安装官方 `system-images;android-34;google_apis;x86_64`，真实 system.img 存在（4,306,501,632 字节），SDK Manager 安装流程返回 `ANDROID_14_IMAGE_INSTALLED=PASS`。
- Windows Agent 和 Control API/前端已支持创建、发现和删除 `JingCang_Test_API34_x86_64`（仅镜像确实安装时展示）；API34 CREATE、DISCOVERY、DELETE 和管理员会话心跳真实回归全部 PASS，原有 AVD 不被改变。
- 修复 AVD 创建器从旧 Pixel_2 模板继承 `abi.type=x86` / `hw.cpu.arch=x86` 的架构错误，新 AVD 配置现在同时设置 `abi.type=x86_64`、`hw.cpu.arch=x86_64`、`tag.id=google_apis`，启动器正确选择 qemu-system-x86_64-headless。
- **Android 14 冷启动尚未通过**：Windows WHPX 执行时曾报告 `Unexpected VP exit code 4`；架构修复后 QEMU 又报告 `VirtualAlloc failed`，当时系统可用虚拟内存约 4.8GB，设备未达到 sys.boot_completed=1。已停止仅该 Android14 测试进程并通过受控 API 清理测试 AVD，保留 emulator-5554 及其他三个原有 AVD。
- AVD 删除改为先尝试处理 `multiinstance.lock`：被模拟器持有时拒绝删除，避免先删配置再碰到 Windows 文件锁造成部分删除。新增 `scripts/test-android14-cold-boot.ps1`，以隔离端口 5584 测试并尽力回收；测试失败时必须明确保留 FAIL，不得宣称 Android14 可开机。
- 剩余：解决 Windows 虚拟内存或 WHPX 资源问题后重测；验证联网/Chrome/ADB；Android14 的多实例调度和生产化、Appium 全链路及 H.264 流媒体仍未完成。

### 2026-10-08 · Android 14 宿主资源预检与安全跳过
- 新增 `scripts/check-android-host-resources.ps1`：只读检查 Windows 可用物理/虚拟内存、分页文件、运行中的模拟器数及 CPU 固件虚拟化字段，JSON 输出，不更改分页文件或关闭任何容器。
- `scripts/test-android14-cold-boot.ps1` 现在在创建 AVD 前检查物理内存至少 8GB、虚拟内存至少 10GB（审慎的本地预检阈值，并非官方硬件要求），不足时输出 `ANDROID14_COLD_BOOT_SKIPPED_INSUFFICIENT_HOST_MEMORY=YES` 并退出码 2，不启动 QEMU。
- 实测预检正确跳过：可用物理内存约 11.17GB、可用虚拟内存约 3.98GB；没有新建模拟器。独立资源检测在另一次采样中可用虚拟内存为 7.26GB，仍低于预检阈值。原有在线 emulator-5554 保持不变。
- 当前 Android14 冷启动未通过，资源恢复、WHPX/QEMU 稳定性和 Android14 Chrome/APK 实测继续列为未完成项。不自动调整 Windows 全局分页文件配置。

### 2026-10-08 · P1 Android Agent 节点健康信息与控制台诊断
- Windows Agent 的受 Bearer Token 保护 `/health` 扩展节点标识、Agent 启动时间、进程运行秒数、托管模拟器数量和自动化运行数量；不暴露认证令牌或本机私密配置。
- Fastify 新增需登录的 `/api/v1/mobile/agent-health`，成功透传节点健康信息并记录 checkedAt，离线时返回 503；Web 控制台设备池展示节点 ID、运行时间和托管模拟器数量，10 秒刷新。
- 实测开发环境：`AGENT_NODE_HEALTH=PASS NODE=windows-local-dev`，匿名访问返回 HTTP 401，活动会话心跳及原有租约安全检查全部通过。全项目 Lint、26 项既有单元测试、Build 通过，独立 Docker 重建成功，8088 原业务网关 HTTP 200。
- **这只是单节点健康状态可观测性**。正式的多节点 Agent 注册、服务端心跳失联判定、租约回收和跨节点调度仍未开发完成。

### 2026-10-08 · P1 节点观测登记表与心跳超时状态
- Control API 添加 `mobile_agent_nodes` SQLite 表，在经过服务端 Token 认证的现有 `/agent-health` 拉取成功后，按 Agent 返回的 nodeId 更新平台、Agent 启动时间、最后观测时间、运行秒数、托管设备数量，不接受浏览器自报节点信息。
- 新增需登录的 `GET /api/v1/mobile/nodes`，列出已记录节点和最近心跳；最后观测超过 45 秒展示 offline（**仅状态标识，不自动停止或清理设备会话**）。移动设备控制台新增节点登记状态显示。
- 真实 Docker 验证：`AGENT_NODE_REGISTRY=PASS NODE=windows-local-dev`、`ANONYMOUS_NODES_HTTP=401`、原有移动会话心跳及租约检查 PASS；原 8088 网关 HTTP 200；全项目 Lint、26 项单元测试与构建通过。
- 此阶段仍是单个已配置 Windows Agent 的轮询观测登记；多节点独立令牌/证书注册、跨节点路由与设备租约回收仍待完整实现。

### 2026-10-08 · P1 移动会话节点归属及错误路由保护
- 为已有 mobile_sessions 表增加向后兼容的 node_id 字段迁移，旧会话默认归属 windows-local-dev；插入新会话改用显式列名，避免表结构增加后 INSERT VALUES 参数数目不符。
- 移动设备列表通过 node_id + device_id 复合标识计算租用状态，同时在响应中展示节点归属。目前设备操作仍只路由到已配置 windows-local-dev Agent；请求未配置节点返回 409 NODE_NOT_ROUTABLE，不会错误操作同名序列号的其他主机。
- 已在隔离 28088 环境验证旧会话 node_id 迁移及未配置节点拒绝：SESSION_NODE_OWNERSHIP_MIGRATION=PASS、UNKNOWN_NODE_ROUTING_REJECTION=PASS；节点登记、活动会话心跳、租约保护检查均通过。Lint、26 项既有单元测试与 Build 均通过；原 8088 服务保持 HTTP 200。
- 注意：这只是多节点模型的兼容性基础；唯一索引、租约分配、设备路由与多个 Agent 的凭证隔离尚未升级为真正多节点生产调度，不能标记多节点 P1 完成。

### 2026-10-08 · P1 节点与设备复合唯一租约约束
- 将 SQLite 的旧唯一索引 `idx_mobile_device_active(device_id)` 升级为 `idx_mobile_node_device_active(node_id,device_id)`（仅 READY 状态），使用 BEGIN IMMEDIATE/COMMIT 和失败 ROLLBACK，保留历史会话与 node_id 兼容迁移。
- 新增 `scripts/test-mobile-node-lease-index.mjs` 专项内存数据库回归：旧数据默认节点迁移、同节点同设备重复 READY 租约拒绝、不同节点相同序列号可并存、旧唯一索引删除，全部 PASS。
- 独立 28088 环境重建成功，旧会话迁移、未知节点拒绝、原有会话心跳与设备保护回归通过，28088/8088 健康检查均 HTTP 200。Control API 独立类型检查通过；完整并行 Lint 曾因 Windows 主机可用虚拟内存仅约 1.5GB 而出现 Node OOM，容器构建和专项 SQLite 测试通过。
- 注意：当前 Agent 路由仍固定到 windows-local-dev，未开放跨节点租用；独立 Agent 身份认证、设备路由与安全回收仍属 P1 待完成任务。

### 2026-10-08 · P1 会话所有权节点路由保护
- 在移动会话统一 owner 授权检查中，额外拒绝 node_id 与当前唯一已配置 Agent 节点 `windows-local-dev` 不一致的会话，返回 409 NODE_NOT_ROUTABLE；截图、连续画面、APP、安装、自动化、动作和会话心跳等路径不会误转发到本机 Agent。
- 保留原有管理员/会话拥有者授权与 READY 状态检查；目前只是错误路由拒绝，未实现真正跨节点请求转发。
- Control API 类型检查和构建、复合租约 SQLite 专项测试通过；独立开发 Docker 部署回归：Agent 节点登记、已有活动会话心跳、节点未知请求拒绝均 PASS，28088/8088 HTTP 200。

### 2026-10-08 · P1 多节点独立凭证与认证心跳
- 新增 `mobile_node_credentials` SQLite 凭证表，管理员通过 `POST /api/v1/mobile/nodes/enroll` 为非本地节点领取随机 256 位 Bearer Token，服务端仅保存 SHA-256 摘要，不重复返回凭证；已登记 nodeId 不允许重复领取。
- 新增 `POST /api/v1/mobile/nodes/:id/heartbeat`，使用节点独立 Bearer Token（时序安全摘要比较）认证节点身份，严格校验节点状态字段后登记/更新心跳；新增管理员 `POST /api/v1/mobile/nodes/:id/revoke` 撤销凭证。
- 新增 `scripts/test-mobile-node-enrollment.ps1`：使用临时节点测试发放凭证、正确心跳、节点登记、错误凭证 401、撤销、撤销后 401，六项均 PASS，测试不打印凭证明文。原有会话创建、重复租约保护、APK 错误拒绝、截图与会话释放也完成端到端回归。
- Control API 类型检查、构建、独立 Docker 重建成功。**当前仍不允许新节点调度或访问设备**：注册和心跳验证是基础功能，尚需节点级证书或网络信任保护、真实 Agent 主动连接、心跳服务进程、跨节点路由、失联后安全回收与审计。

### 2026-10-08 · P1 Agent 进程内主动认证心跳
- 新增 `scripts/mobile-node-heartbeat.mjs`，使用服务端签发的节点专属 256 位凭证，默认每 15 秒向 Control API `/api/v1/mobile/nodes/:id/heartbeat` 上报启动时间、运行秒数、平台和托管 AVD 数；网络故障保留定时重试，401/403 凭证撤销后禁用主动上报，`stop()` 可退出循环。
- Agent 仅在同时配置 `JINGCANG_ANDROID_NODE_ID`、`JINGCANG_NODE_CREDENTIAL` 和 `JINGCANG_NODE_CONTROL_URL`（环境变量）时使用主动心跳；沿用原有 Agent 的其他能力，未更改现有 Windows 单节点启动脚本。
- 安全约束：远程节点控制地址必须为 HTTPS；HTTP 仅可使用本地/开发专用回环地址。不要将节点凭证提交到仓库、写入日志或通过不受信任的 HTTP 网络传输。开发环境多节点认证和上报仍未形成生产级 mTLS 及跨节点设备控制链路。
- 新增 `scripts/test-mobile-node-heartbeat.mjs`，4 项测试：正常定时上报及停止、撤销停报、暂时故障重试、非安全 URL/无效凭证拒绝，全部 PASS；Control API TypeScript 检查及构建 PASS。真实多节点 Agent 主动心跳端到端和断网可靠性仍待独立节点实测。

### 2026-10-08 · P1 视频会话释放后的流租约校验
- MJPEG 流循环增加每帧会话租约检查，截图请求前及收到帧后再次检查数据库中的 READY 状态、node_id、device_id 与 user_id，避免客户端在会话终止后继续通过旧连接生成新的截图帧。
- 新增 `scripts/test-mobile-stream-lease-revocation.mjs`，仅在设备没有被租用时创建独立测试会话、打开 MJPEG、读取首帧、释放会话并验证连接停止；不会释放已有用户会话。实测首帧、释放及流终止通过；释放后仍读取两段网络已缓冲数据，不能视为新产生的帧。
- Control API 类型检查及构建、SQLite 复合租约 4 项、Agent 心跳 4 项测试通过，开发 Docker 成功重建；Android14 冷启动仍受主机虚拟内存影响，Linux KVM/iOS 真机与 H.264/WebRTC 未验收。

### 2026-10-08 · P1 节点凭证撤销立即离线
- `/api/v1/mobile/nodes` 将节点登记与 `mobile_node_credentials` 凭证表关联，撤销状态强制 offline，即使最后心跳在 45 秒有效窗口内也不会显示在线；返回 revoked 布尔值但不返回凭证内容。
- 管理员撤销接口新增 nodeId 格式检查。凭证撤销不会自动释放活动设备会话，避免离线/不可信节点上的设备仍在使用时被误分配。
- `scripts/test-mobile-node-enrollment.ps1` 增加撤销后节点列表立即离线校验 `REVOKED_NODE_IMMEDIATELY_OFFLINE=PASS`；认证心跳、错误凭证拒绝、撤销后凭证拒绝及原有会话、APK、截图、浏览器回归通过，Control API 类型检查/构建、4 项节点心跳与 4 项复合租约测试通过。独立 28088 开发环境成功重建。
- 这项是节点失联隔离的局部完善：真正跨节点设备路由、隔离设备租约恢复、H.264/WebRTC、Android14 启动、Linux KVM 和 iOS 仍未完成。

### 2026-10-08 · P1 多节点设备发现与隔离式只读目录
- Agent 主动认证心跳增加可选设备清单（id、kind、state、booted），每次上报经凭证校验且严格验证字段、设备条数和重复 ID；以 node_id + device_id 保存独立设备归属，空清单可移除离线设备缓存。
- Control API 新增登录后只读 `GET /api/v1/mobile/node-devices`，展示各节点上报设备与节点在线状态；撤销节点/心跳过期后，设备目录同步显示 offline，并强制 `available=false`、`routable=false`。此阶段远程设备不可创建会话、不可跨节点操作。
- 测试节点模拟上报与查询真实 Docker 接口 `REMOTE_NODE_DEVICE_DISCOVERY=PASS`；节点凭证校验/撤销、移动设备租约、APK 和截图及浏览器会话回归通过；Control API 类型检查与构建、4 项 Agent 心跳测试通过，开发 Docker 已重建。
- Android14 冷启动按用户要求暂时跳过，不继续调整主机内存；剩余 P0 视频链路、P1 可信远程路由/失联回收、P2 Linux KVM/真机与离线部署继续推进。

### 2026-10-08 · P0 H.264 低延迟视频传输与 WebCodecs 播放器
- Windows Android Agent 增加带 Token 认证的 `GET /devices/:serial/h264`，调用 Android 原生 `screenrecord --output-format=h264` 输出 H.264 Annex-B 字节流（无宿主 FFmpeg/scrcpy 依赖），每个设备限制一个编码进程，客户端关闭时释放进程。
- Control API 新增需会话授权的 `GET /api/v1/mobile/sessions/:id/h264`，代理 H.264 视频到浏览器；按 1 秒周期复核会话 READY 和节点归属，释放会话时中断上游，禁用缓冲。避免转发其他 Agent 节点的会话。
- Web 控制台新增 `H264Canvas` WebCodecs 解码播放器，解析 Annex-B SPS/PPS/IDR 并自动识别 AVC Profile，Canvas 显示画面并保留点按/滑动。首次连接优先 H.264，在 WebCodecs 不可用、未解出画面或流结束时回退 MJPEG；静态画面空闲时提交末尾 NAL，避免等待后续帧。
- 已验证真实 Android 设备 `H264_STREAM_HTTP=200`、`Content-Type=video/h264`、SPS/PPS/IDR NAL，`H264_ANNEXB_REAL_DEVICE=PASS`；用采集到的真实 H.264 样本在本机 Chrome 无头 WebCodecs 成功解码 `H264_BROWSER_DECODE=PASS FRAMES=1 CODEC=avc1.42C029`；现有 26 项单测、前后端 Lint/Build 均通过。
- Android screenrecord 单次输出受 60 秒限制，已为正常流结束增加自动重连；实际解码故障和不支持 WebCodecs 的浏览器自动回退 MJPEG。控制台点击“连接画面”时默认尝试 H.264。
- 端到端 UI 已在真实设备会话和本机 Chrome 无头浏览器通过：`H264_UI_SESSION_SELECTED=PASS`、`H264_UI_DECODED_CANVAS=PASS 1080x1920`，本次从点击连接到首帧渲染 1427ms（包含接口与浏览器解码，不等于持续视频单向延迟）。新增 `scripts/test-mobile-h264-ui.mjs`，默认仅在设备空闲时创建并在退出时清理自己的测试会话；复用外部明确指定的测试会话时不主动释放。
- 限制：链路为 H.264 over HTTP + WebCodecs，并非 WebRTC；实时连续多帧的吞吐、长期稳定性、网络抖动/断链恢复和生产级端到端时延仍待正式压力测试。不可宣称 WebRTC 或跨浏览器全部完成。

### 2026-10-08 · 跨节点真实设备控制与调度 + 失联节点恢复确认与安全释放 + Android 真机池
- **跨节点真实设备控制与调度（P1）**：新增 `NodeRouterService`（`apps/control-api/src/services/node-router.service.ts`），按会话归属 node_id 解析"控制面可达的 Agent 端点 + 调用凭证"，所有设备操作（截图/控制/H.264/App/自动化）不再固定转发本机 windows-local-dev；远程节点登记时可选登记 `agentUrl`/`agentToken`（AES-256-GCM 加密落库，密钥派生自服务端 viewerSecret，不落明文、不对外返回），心跳可上报 `agentUrl`；`/devices` 聚合多节点设备池，`POST /sessions` 允许指定任意已登记在线节点并独占调度，`owner()` 改为动态路由拒绝不可路由节点。新增 DB 迁移 2/3（节点端点列、旧库 mobile_sessions 缺失列幂等补齐）。
- **失联节点恢复确认与安全释放（P1）**：新增 `NodeRecoveryService`（周期 20s）：先依据心跳新鲜度/凭证撤销得到候选失联节点，再对每个候选做主动 `GET /health` 健康探测确认（避免网络抖动误杀），确认失联后置 `device_nodes.status=OFFLINE` 并调用 `SessionCore.recoverLostLeases` 把该节点上 READY/BOOTING/ALLOCATING 会话标记 LOST 并释放租约；心跳处理器新增设备级断线回收 `recoverDeviceLease`（节点在线但真机从 ADB 清单消失/失效时安全释放）。
- **Android 真机池（P2 AND-018 前半）**：ADB 发现的 `android-real` 真机纳入可调度设备池：节点心跳上报真机清单（已有），`/api/v1/mobile/node-devices` 对在线可路由节点真机返回 `available/routable=true`，前端新增"Android 真机池"区并可创建完整云手机/浏览器独占会话；真机断线（拔出/USB 失效）由心跳检测自动安全释放会话。
- Agent 心跳脚本 `mobile-node-heartbeat.mjs` 支持 `agentUrl` 上报（http 仅回环/host.docker.internal，远程须 https）；`run-android-agent.ps1` 默认上报 `http://host.docker.internal:19879`；前端移动设备页按节点展示设备、真机池与远程节点可调度入口。
- **端到端验证（28088 独立开发环境）**：mock 远程节点登记+心跳（真机+模拟器清单）→ 节点列表 `routable=true`、真机池 `available=true`、聚合设备池跨节点列出、跨节点创建独占会话（READY）、跨节点截图（image/png）与控制动作（HOME）全部 PASS；停止 mock 节点后等待失联确认窗口（45s 心跳阈值 + 20s 探测周期），会话被标记 `LOST` 且租约释放、设备重新可调度，`scripts/test-mobile-cross-node.mjs` 输出 `ALL_PASS`。
- 全项目 Lint、47 项 control-api 单测（新增 NodeRouter 8 项、NodeRecovery 6 项）、全 workspace 测试、Build 全部通过；Docker 独立开发环境重建成功；主平台 8088 网关/容器保持正常。
- 仍待：真实 Android 14 冷启动与 Chrome/APK 全链路复测（宿主虚拟内存）、Appium 脚本生产化、H.264/WebRTC 正式压力、Linux KVM、iOS 真机、正式 mTLS 与多租户安全加固。

### 2026-10-08 · 治理横向任务：设备权限策略 + 会话产物归档 + 移动审计 + Schema 修复
- **CORE-002 设备访问策略**：`users.mobile_access_policy`（ALL / EMULATOR_ONLY，默认 ALL 兼容）+ `AuthService.checkMobileDeviceAccess`；会话创建时按节点上报的设备 kind 校验，EMULATOR_ONLY 用户对 `android-real` 返回 403 `DEVICE_POLICY_DENIED`；管理员在权限弹窗与用户列表可配置/查看策略，`UpdateUserPermissionsSchema` 扩展 `mobileAccessPolicy`。他人会话越权防护沿用 owner 四元组校验。
- **CORE-005 移动会话产物归档**：新增迁移 4 `mobile_session_artifacts` 与 `MobileArtifactsService`：`POST /api/v1/mobile/sessions/:id/screenshots` 归档当前画面（PNG 校验、SHA-256、按会话目录隔离、路径穿越防护）、`GET .../screenshots` 列表、`GET .../screenshots/:artifactId` 下载（所有者/管理员校验）；`WorkerService` 复用 `artifactRetentionDays` 过期清理；前端会话控制台提供"归档当前画面"与产物下载列表。
- **CORE-006 移动审计**：节点登记/撤销（MOBILE_NODE_ENROLLED / MOBILE_NODE_REVOKED）、会话创建/终止（MOBILE_SESSION_CREATED / MOBILE_SESSION_TERMINATED）、产物归档（MOBILE_ARTIFACT_ARCHIVED）、真机断线安全释放（MOBILE_SESSION_LOST_DEVICE_OFFLINE，绑定会话所有者）、节点失联确认回收（MOBILE_NODE_CONFIRMED_LOST + 逐会话 MOBILE_SESSION_LOST_NODE_OFFLINE，`SessionCore.recoverLostLeasesDetailed` 返回明细）全部写入统一 `audit_events`，管理员审计页可见。
- **CORE-007 Schema 修复**：`CatalogService.deduplicateCatalogItems` 中 `UPDATE sessions SET browser_id` 旧列名修复为 `browser_catalog_id`（原先静默失败导致历史会话引用无法迁移、删除被外键阻断）；新增真实 Schema 回归用例覆盖 sessions / browser_install_jobs 引用迁移。
- **端到端验证（`scripts/test-mobile-governance.mjs`，28088）**：默认策略真机会话放行 → EMULATOR_ONLY 真机 403/模拟器 201 → 归档（SHA-256）/列表/下载 PNG → 未授权用户列产物 401 → 管理员审计页五类事件全部可见，`ALL_PASS`；跨节点回归脚本 `test-mobile-cross-node.mjs` 重跑 `ALL_PASS` 无回退。
- 全项目 Lint、单测 89 项（control-api 62，新增 16 项）、全 workspace 测试、Build 全部通过；Docker 移动开发环境重建成功；8088 主平台与 28088 开发网关均 HTTP 200。
- 仍待：录屏产物与 H.264 压力、审计告警外发通道、CORE-008 文档中英同步、CORE-009 CI workflow、CORE-010 容量指标、真机 scrcpy/Appium 实测、Linux KVM、iOS 真机、mTLS。

### 下一阶段任务
优先 AND-003/004/005/006 的剩余部分：Android 14 等镜像、自动建机、实时流媒体与 Appium。随后 AND-007～016 的正式 Provider、会话资源调度、权限与独立 Agent 注册体系。之后处理 Linux KVM/真机/离线，最后 iOS 真机。

> AI生成
### 2026-10-09 · Android 14 APK / ChromeDriver / H.264 验收收尾

- 明确暂缓云设备接入；继续使用本机 Android Emulator、Windows Agent 和独立 `28088` 开发平台，未操作原有 `8088`。
- 修正 100 MiB APK 安装的超时链：Windows PoC Agent 的 `adb install` 180 秒、Control API 转发 210 秒、Nginx 移动接口读取/发送 240 秒；`apps/device-agent` 标准 Provider 同步 180 秒。
- 新增 `scripts/build-mobile-smoke-apk.ps1` 构造无 Activity 的签名测试 APK（约 10 MiB、随机资源），以及 `scripts/test-mobile-apk-e2e.ps1`；实际通过 `28088` 上传、Android 14 安装、平台 App 列表查询及安全卸载，测试包已从 Android 14 删除。测试 APK 仅用于兼容性回归，不包含业务代码。
- 本机通过 Google 官方分发源安装 `D:\codex\jingcang-mobile-toolchain\chromedriver-113\chromedriver.exe`，二进制 `--version` 验证为 113.0.5672.63；`scripts/chromedriver-resolver.mjs` 读取设备 Chrome 版本并匹配对应 major 的 ChromeDriver，错误版本不再虚假报告就绪。原有 ChromeDriver 101 保留。
- `scripts/android-webdriver-automation.mjs` 和 `scripts/test-appium-android.mjs` 已使用按设备的 ChromeDriver；`/capabilities` 新增设备级 `chromeVersion/chromedriverReady/driverError`，UI 按当前设备禁用不具备 ChromeDriver 的自动化按钮。
- Android 14（`emulator-5554`，Chrome 113.0.5672.136）实测 Appium UiAutomator2 原生页面树、Chrome WebDriver 会话、`https://example.com/` 导航成功；Chrome 浏览器冒烟标题 `Example Domain`。
- Android 7（`emulator-5580`，Chrome 51）未安装兼容 ChromeDriver，设备级诊断准确显示 `CHROMEDRIVER_MISSING_FOR_CHROME_51`，不得宣称 Chrome 自动化可用。
- `scripts/test-mobile-h264-ui.mjs` 先打开「会话管理」选项卡后选择现有会话；Headless Chrome 在已借用的 Android 14 READY 会话上成功将 H.264 解码为 `1080x1920` canvas，首帧约 1.4 秒。本次未释放借用会话，画面质量/长期稳定性/网络抖动仍应单独压力测试。
- 编译：Console Web 与 Control API TypeScript 构建通过；开发平台 `28088` 已部署新前端/API/Agent。单元：Control API 68/68 通过；ChromeDriver Resolver 4/4 通过；移动平台烟雾检查、Android 14 APK 真安装与卸载、原生和 Chrome 自动化、H.264 Canvas 解码均通过。

### 2026-10-09 · Agent 节点与远程目录去重及页面改造

- 反馈：节点信息混杂为长行文本，远程目录同时显示大量重复的 `emulator-5591` 与 `R58M23ABC789`。核查 `28088` 生产中的独立移动开发库：13 个节点（在线 1），18 条远程设备行（当前在线 0），其中 16 条是以前 `mock-remote-*` / `mock-gov-*` 集成测试遗留的离线设备快照。
- 改为 `MobileNodeDirectory.tsx`：节点运行状态和更新时间的卡片；在线节点数量/远程设备/可分配设备/离线历史摘要；在线远程设备目录提供按类型筛选、序列号或节点 ID 搜索、独占会话操作；历史节点使用折叠区，模拟测试节点醒目标注。
- 默认 `GET /api/v1/mobile/node-devices` 只返回在线且未撤销节点的设备，并返回 `hiddenOfflineCount`；管理员显式查询 `?includeOffline=1` 仍可排障，未删除数据库中的节点凭据、会话、审计与历史。
- `GET /api/v1/mobile/nodes` 增加 `device_count` 便于在历史折叠区显示原上报数量；维持现有 45s 心跳过期窗口。
- `/api/v1/device-nodes/:id/heartbeat` 的统一目录/legacy 桥接逻辑现在在空设备数组时清除上次上报（原来空清单被忽略，导致在线节点可能保留过时设备）。新增独立 SQLite 回归测试。
- 真实部署验收：`CURRENT_REMOTE_DEVICES=0`, `HISTORIC_HIDDEN=18`, `HISTORIC_MOCK_RECORDS=16`, `ONLINE_NODES=1`，管理员可查历史，默认远程目录无离线重复。Control API 69 项单元测试全部通过、全工作区 TypeScript lint 通过、Docker 重建成功、LAN `28088` HTTP 200、移动烟雾测试通过。
- 范围：此次仅优化移动开发平台 `28088`，不改动原 `8088`；不清理历史数据，不重启 Android Agent，不释放现有设备/会话。

### 2026-10-09 · 「运行环境」卡片化与 OEM Tab 暂时隐藏

- 用户反馈「Android 系统镜像」「本机模拟器配置」列表密度高、按钮设计不一致，`external` 等原始运行状态需要中文。
- 新增 `apps/console-web/src/components/MobileEnvironmentInventory.tsx`：系统镜像卡片（Android 版本、API、架构、镜像类型、是否允许一键创建），以及本机 AVD 卡片（名称、镜像路径、状态、启动/停止/删除操作）。
- 运行状态统一中文展示：「未启动」「运行中」「外部进程运行」「启动中」「停止中」「启动超时」「运行失败」「运行异常」「已离线」「已结束」。外部进程占用禁止接管，删除仍限定 JingCang 创建且已停止的测试 AVD，并通过原有统一确认弹窗二次确认。
- 因 PoC Windows Agent 当前固定端口 5580 启动托管 AVD，端口被现有活动会话占用时禁用启动按钮并明确提示原因；不阻止安全删除其他已停止的测试 AVD。
- 「厂商机型 / 浏览器」Tab 从主导航移除，组件/API/固件资源保留，不删除已有数据。
- 测试：真实 Headless Chrome 登录 `28088` 并点击「运行环境」：5 张镜像卡片、7 张 AVD 卡片全部渲染；英文状态未出现，外部占用翻译正常；已有 3 个 AVD 的重复创建按钮禁用；端口占用提示显示；已停止测试 AVD 仍可删除；OEM Tab 不存在；页面无告警。浏览器实测 `MOBILE_ENVIRONMENT_UI=PASS`。
- 构建：Vite + TypeScript 通过，全工作区 lint 通过，Control API 69/69 测试通过。Docker 重建和 `28088` 局域网 HTTP 200，Agent 烟雾测试通过，两个 ADB 模拟器在线。
- 未启动/停止/删除模拟器，未修改 `8088` 生产服务；未自动提交或推送远端。

### 2026-10-09 · 连续滚轮回弹与手机画面控制区位置修复

- 用户提供的 11 秒操作录屏中，连续向下滚轮时应用内容出现不稳定回弹；控制按钮被放在 APK 应用管理面板下方，离视频画面过远。
- 根因之一：旧版 `useMobileTouch` 每隔约 110ms 下发新 `input swipe`，但每次 swipe 的模拟触控持续 240ms，且 API 请求未等待完成；多条 Android 手势存在重叠风险。
- 新增 `mobileWheelQueue.ts` 异步手势队列：同一时刻只允许一条 swipe 在执行，等待服务端/ADB 完成后小幅缓冲，再执行最新积压手势，舍弃过期方向/多余指令。调整距离上限避免单次巨幅跳动，仍支持 Shift + 滚轮横向滑动。
- 父页面 `useMobileTouch` 及 H.264 `onCommand` 均返回 `action()` Promise，使队列真正等待 Android 完成，保留双击 tap、长按、右键返回及触摸拖动现有能力。
- 文本输入/旋转/返回/主页/多任务按钮由 APK 面板下方移到视频画面与 APK 面板之间，新增紧凑、响应式 `mobile-device-command-panel`，画面与操作区距离约 12px。
- `scripts/test-mobile-wheel-queue.mjs`：4/4 通过，覆盖不并发、最新方向保留、组件销毁时清空队列、单次调用失败后仍可恢复。
- `scripts/test-mobile-scroll-layout.mjs`：真实 Headless Chrome 登录 `28088` 并连接现有 H.264 画面，通过 CDP 模拟 24 次滚轮事件，使用受控模拟响应测试串行与布局（不向设备实际发送模拟手势）：产生 5 次 swipe，最大并发 1，全部向下，外层页面滚动位移 0px，Shift 横滑正确；操作栏与画面距离 12px，且在应用管理前，所有检查通过。首次外层滚动测到 29px 来自初始 `scrollIntoView` 未完全稳定，延长定位稳定时间复测为 0px。
- Console Web / TypeScript 工作区 build、lint 通过，`28088` Docker 镜像已重建部署。没有重启 Android Agent、没有删除 AVD 和真实设备会话。此次测试证明事件传输序列稳定，不自动保证第三方 App 在内容边界不会执行自身的过度滚动回弹动画。

### 2026-10-09 · 修复新模拟器 PORT_IN_USE 与动态端口分配

- 用户在 `28088` 启动模拟器失败 `PORT_IN_USE`。检查 Docker `control-api` 容器日志：模拟器 `POST /api/v1/mobile/profiles/.../start` 返回 409；Windows Agent 代码明确对 `emulator-5580` 在线时提前报 `PORT_IN_USE`，启动命令固定 `-port 5580`。实际 ADB 设备包括 `emulator-5554`（Android 14）和 `emulator-5580`（Android 7），QEMU TCP 端口分别占用 5554/5555 和 5580/5581。
- Agent 改为基于 ADB 序列号和 TCP（IPv4+IPv6）双端口探测，选择空闲的偶数 Console+ADB 端口，从 5582 开始，向上可选至 5620。新增 `scripts/mobile-emulator-ports.mjs`，4/4 测试通过。Agent 托管状态为每个 AVD 维护自己的 serial，stop 命令核对对应的 AVD 名称，运行状态及外部进程检测不再依赖单一 `emulator-5580`。
- Control API 删除固定 5580 的全局 start/stop 租约限制：启动其他设备不受 5580 READY 会话影响；停止之前按目标 AVD lifecycle.serial 检查实际 READY/ALLOCATING/BOOTING 会话。UI 按实际目标 lease 禁用停止，其他 AVD 的启动按钮可以正常使用。
- Docker Control API 重建并部署，Windows Agent 热重启，原有 Android 7/14 虚拟机未关闭。回归：原有两台 ADB 设备在线、移动烟雾测试通过、Control API 69 项测试及全 workspace TypeScript lint 通过；浏览器真实渲染 5 镜像、7 配置、外部进程识别准确、可启动按钮恢复，`MOBILE_ENVIRONMENT_UI=PASS`。
- 真实端到端启动测试：通过 `28088` 为 `JingCang_Test_API27_x86` 发送 POST /start，返回 HTTP 202，动态序列号 `emulator-5582`；经 Android 冷启动约 100 秒进入 READY，再经 /stop 返回 200 并成功退出；最后 ADB 仅保留原有 `emulator-5554` 与 `emulator-5580`。
- 截图「0 台有效设备」代表当前在线的**远程节点设备**为空，与本机已有 2 台 ADB 模拟器无关。

### 2026-10-09 · H.264 无提示自动回退 MJPEG 修复

- 用户发现选择 H.264 视频后若干秒会自动切换 MJPEG。直接根因在 `MobileDevicesPage.tsx` 的 `H264Canvas.onFailure`，在视频连接/解码/12 秒首帧失败时直接 `setH264(false);setStreaming(true)`，无视用户选定模式。
- 进一步修复 `H264Canvas.tsx` 每次流空闲约 700ms 就调用 `VideoDecoder.flush()` 的解码器状态风险：WebCodecs 的 `flush()` 会使下一增量帧要求重新提供关键帧；这会造成解码错误、触发上述模式回退。空闲时仍提交末尾 Annex-B NAL，但不再把正在工作的解码器 flush。
- 明确锁定用户模式：H.264 失败只重新建立 H.264 连接，不再私自切到 MJPEG；在自动重试最多 3 次且错误持续存在时显示具体错误代码和「重新连接 H.264」按钮，由用户手动选择 MJPEG。失败时主动 abort 清理流，避免上游 `VIDEO_ALREADY_RUNNING` 长时间阻塞。正常 60 秒 `screenrecord` 视频结束后进行续流。
- 首帧 watchdog 扩至 18 秒；对 WebCodecs 缺失、HTTP 错误、解码器错误、帧缓冲等区分原因并展示；在首帧出现之后等待约 20 秒稳定播放才重置故障预算。
- 构建：Console Web `tsc + vite` 与全部工作区 `tsc --noEmit` 通过。Docker `jingcang/mobile-dev-api:local` 重建并部署 `28088`；LAN HTTP 200，两台原有模拟器继续在线。
- 真实浏览器播放：Headless Chrome 登录会话，H.264 成功渲染 `1080x1920` Canvas；连续保持 32 秒，仍选中 H.264，未进入 MJPEG，屏幕无错误提示，`H264_MODE_STABLE=PASS`。
- 故障注入：拦截浏览器 H.264 请求，将连续响应替换成 `HTTP 503 + H264_UNAVAILABLE`，实测 4 次请求（初次 + 3 次自动重试），自动重连暂停后显示错误和重试按钮；选择保持 H.264，没有 MJPEG 请求，`H264_FAILURE_KEEPS_SELECTION=PASS`。
- 测试覆盖局限：模拟的 HTTP 503 回退路径和当前 Android 14 设备；其它浏览器的硬件解码支持仍受系统能力限制，不自动承诺所有端上的稳定 H.264。

### 2026-10-09 · H.264 点击/操作延迟专项优化

- 用户反馈：H.264 模式点击后反应慢、卡顿。基线：在原有 Android 14 (`emulator-5554`) READY 会话中，4 次 /actions tap 耗时 3993/2077/1210/1628 ms，平均约 2227 ms；直接独立 ADB input tap 耗时 738/978/571 ms，说明既有 Agent 前置扫描损耗又有 Android/ADB 本身延迟。
- 发现 Agent 的每一次 /devices/:serial/action 先执行 `devices()`，为多台 Android 设备并发执行大量 ADB getprop 命令，导致点击被多秒延迟。现仅对交互指令跳过全设备扫描，直接由针对目标序列号的 ADB input 命令验证设备。
- 新增 `scripts/adb-fast-input.mjs`：每台设备维持一个可复用的 `adb shell -T`，以 shell 确认标记按设备串行执行 tap/keyevent/swipe；只接受经过正则验证的设备序列号和白名单整数参数，20 条队列上限，10 秒超时，120 秒空闲自动断开。超时不自动重放，避免重复点击。已有 `scripts/test-adb-fast-input.mjs` 2/2 测试通过。
- 前端 `useMobileTouch.ts` 单击/双击识别等待 320ms 改为 200ms；双击只下发一次 tap 的原有行为保留。
- H.264 Agent `screenrecord` 码率从设备默认值显式限制到 4 Mbps，保持原始 1080x1920 触控坐标，避免改低分辨率后产生坐标失配。
- H264Canvas 使用 requestAnimationFrame 只绘制最新解码完成的 VideoFrame 并丢弃未绘制的旧帧（不丢弃解码器所需的 H.264 参考帧），Canvas 使用 `alpha:false`、`desynchronized:true`；静止画面末帧缓存提交 700ms 改为 140ms，且保留 H.264 失败重试与手动选择 MJPEG 的能力。
- 镜像重建并部署 `28088`，Windows Agent 重新加载。真实 H.264 播放会话中，新版 API 4 次 tap 为 574/153/380/311 ms，平均约 **355 ms**（较原来约 2227ms 降低约 84%；不含前端点击识别等待和可视化帧反馈）。直接 ADB 同时测得 585/394/452ms。
- `scripts/test-mobile-h264-ui.mjs` 新建并自动释放隔离租约后的浏览器实测：解码 Canvas 为 1080x1920，连续 22 秒依然保持 H.264，无 MJPEG 及错误提示，`H264_MODE_STABLE=PASS`；偶发使用已终止的历史租约造成的首轮错误并非解码器失败。
- Vite 构建/全工作区 TypeScript lint、Agent JS 语法检查通过；未改动原 8088 服务、未停止其他设备或占用会话。

### 2026-10-09 · 模拟器托管容量、Android 4.4 AVD 和会话版本标识

- 修复 Windows Android Agent `MAX_MANAGED_EMULATORS` 固定 2 台限制。改为 `emulatorCapacity` 动态检查全部运行模拟器、当前 Agent 托管数量与主机可用内存；默认最多 8 台本机、6 台托管，至少预留 4 GB 且启动新设备预估需 2 GB。用户可通过 `JINGCANG_MAX_LOCAL_EMULATORS`、`JINGCANG_MAX_MANAGED_EMULATORS`、`JINGCANG_EMULATOR_MEMORY_RESERVE_GB` 和 `JINGCANG_EMULATOR_NEW_MEMORY_GB` 调整阈值。
- 防止 Agent 重启后丢失 AVD 归属：持久化记录于 `data/runtime/android-agent-managed-avds.json`，重启后对实际 ADB 串号和 AVD 名称做校验；不停止已运行的外部模拟器。
- 修复启动时 `Unexpected token '<'`：针对 Nginx/代理返回非 JSON 的 502/503/504/甚至 200 HTML，新增 `mobileApiResponse.ts` 通用 Content-Type 解析和中文可理解的服务异常/容量信息，启动/停止/创建/删除均采用统一响应处理。HTML 接口、容量错误及正常 JSON 4 项测试通过。
- Android 4.4 系统镜像已在 `C:\Users\A\AppData\Local\Android\Sdk\system-images\android-19\google_apis\x86\system.img` 存在，原无对应 AVD。已开放 API 19 Google APIs x86 创建入口，修正 Agent 创建配置的 `target=android-19`、标签与系统镜像参数，采用 1536 MB RAM、720x1280、320dpi、双核且不要求 Google Play Store。
- 实际从 `28088` 创建 `JingCang_Test_API19_x86`，创建后 `/profiles` 返回 `apiLevel=19`；真实启动后分配 `emulator-5588`，经 ADB 查询 `ro.build.version.release=4.4.2`、`ro.build.version.sdk=19`，进入 READY，然后执行受管理的 Stop 返回 200；原有四台设备全部保留在线。Android 4.4 AVD 配置保留，可在页面下次启动。
- 会话列表和远程控制标题使用 `mobileSessionDeviceLabel` 显示序列号与真实 Android 版本；当设备正在刷新且可根据 AVD lifecycle 还原时使用 API-level 映射，不跨节点猜测型号，信息不存在时明确“Android 版本待检测”。5 项格式化测试通过。
- Headless Chrome 实际打开 `28088`「运行环境」，显示 5 个系统镜像卡片、8 个 AVD 卡片，Android 4.4 已安装且关联 AVD 已创建，重复创建按钮禁用。再以独立临时会话检查「会话管理」真实显示 `emulator-5580 · Android 7.0 · 完整云手机`，会话释放成功 HTTP 200。
- 构建：Console Web 和 Control API 构建通过、全工作区 TypeScript lint 通过、Control API 69/69、容量/持久化 5/5、HTML/JSON 4/4、会话版本 5/5。Docker `control-api` 镜像已重建并部署于 `28088`，Agent 在线，移动烟雾检查通过；未触碰原 `8088` 服务。

### 2026-10-09 · 相同 Android 版本多个独立模拟器的分组显示

- 用户指出「运行环境」并排显示两个 Android 7.0 AVD：`Android_7_0_API24`、`JingCang_Test_API24_x86`，视觉上疑似重复数据。
- 实际检查 ADB `emu avd name` 发现前者运行在 `emulator-5580`、后者运行在 `emulator-5582`，两者虽然都用 `system-images/android-24/google_apis_playstore/x86` 镜像，但配置目录和用户数据独立，均在运行，不能直接删其一。
- 前端 `MobileEnvironmentInventory.tsx` 将「本机模拟器配置」改为按 Android API 系统版本折叠分组；相同版本的多个 AVD 默认收起为一行，显示「Android 7.0 · API 24 / 2 个独立实例 / 2 个运行中」；展开后展示各自真实 AVD 名称、来源（原有本机/JingCang 测试）、`emulator-xxxx` 端口、镜像路径以及启停和删除按钮。单实例分组默认展开。
- 增加响应式版本分组样式及展开图标，避免重复版本卡片占满页面。没有修改 API/Agent、没有删除模拟器数据或会话。
- Headless Chrome 实际登录部署后的 `28088`：5 个 Android 版本组、8 个 AVD 配置；Android 7 分组默认收起，点击后能看到两个独立 AVD 和 `emulator-5580`、`emulator-5582`；10 秒自动刷新后展开状态仍保留。结果 `MOBILE_ENVIRONMENT_UI=PASS`、`ANDROID7_GROUP_EXPANDS_WITH_BOTH_SERIALS=PASS`、`AVD_GROUP_REMAINS_OPEN_AFTER_REFRESH=PASS`。
- Console Web Vite 构建/全 workspace TypeScript lint、Docker mobile-dev 镜像构建并重启 Control API 成功，未触碰原 8088。

### 2026-10-09 · 设备池卡片内容与按钮对齐

- 用户提供截图：设备池中 Android SDK built for x86 / x86_64 等设备名称换行导致各卡片的状态信息和两枚会话操作按钮上下错位。
- 仅修改 `apps/console-web/src/pages/MobileDevicesPage.tsx` 和 `mobile-page.css`。设备卡片改为纵向 Flex 布局，标题保留统一两行空间并显示最多两行；设备系统及节点信息保留三行高度、长内容可悬停查看；状态使用独立预留高度；底部两按钮改为等宽两列 Grid、统一 36px 最小高度并固定贴底。
- 不更改任何设备可用性与启动行为，原有 `disabled={!d.available}`、完整云手机及浏览器会话操作仍保持。
- 真实浏览器回归：Headless Chrome 登录 `28088` 并检查 5 张现有设备卡片的计算布局；桌面视口 `DESKTOP_ALIGNED=PASS CARDS=5 ROWS=3`、390px 视口 `MOBILE_ALIGNED=PASS CARDS=5 ROWS=5`、`DEVICE_CARD_ALIGNMENT=PASS`。核对标题、描述、状态以及两个操作按钮纵向对齐、按钮等宽等高。
- Console Web / 全工作区 TypeScript 构建通过，Docker `control-api` 镜像重建并应用到 `28088`。没有启动或停止任何模拟器，未修改原 8088 服务。

### 2026-10-09 · Android 4.4 黑屏与 H.264 / MJPEG 点击延迟统一优化

- Android 4.4.2 运行在 emulator-5588、旧会话 READY，可以安装 APK，但网页画面黑屏：请求 `/screenshot` 实测 HTTP 503，MJPEG 返回 200 却无任何 PNG 帧。根因是 Android 4.4 不支持 `adb exec-out screencap -p`（error: closed），`adb shell -T` 也不支持（device only supports allocating a pty）；`adb shell screencap -p` 在 PTY 中直接 stdout 输出又因 CRLF 转换损坏 PNG。
- 新增 `scripts/mobile-screenshot-capture.mjs`：旧系统截到设备私有 `/data/local/tmp` 临时文件，再经 `adb pull` 保持二进制不变，验证 PNG 签名和上限，最后无论是否成功均清理双端临时文件；Android 5+ 继续用 `exec-out`，避免性能回退。实测 Android 4.4 4.4.2 截图 PNG 1080×1920，3 次纯 ADB 采集/拉取约 200ms。
- 修复移动 Agent 每次视频帧都先 `devices()` 扫描所有 Android 模拟器并对每个执行大量 getprop 的冗余耗时：H264/screenshot 仅对目标 serial 获取 ro.build.version.release，缓存 120 秒，再截图或建流。
- Android 4.4 持久化 adb shell -T 无法正常接受输入指令，改为兼容的独立 `adb shell input`（白名单参数仍严格验证，target serial 与设备版本受限制）；其它系统继续使用持久化快速 ADB 输入（正常测试通过）。
- MJPEG 接口每帧固定空等 550ms 改为 90ms；仍按 backpressure 正确串行读取 PNG，限制 CPU 过度争用。浏览器 `useMobileTouch` 单击由双击检测时先等待 200ms 修改为立即下发第一个 tap，200ms 内发生同位置第二下点击仅吞掉第二次，满足“双击 = 一次 tap”，长按、拖动、Shift 滚轮与右键保持原行为。
- Android 4.4 页面自动选择 MJPEG 并禁用该系统不支持的 H.264 选项（显示明确中文说明）；Android 7+ 默认为 H.264，可以手动选 MJPEG 或定时截图。
- 真实服务验收：旧会话 `mob-efeb297c-e5ff-453e-bf32-996062d920aa` 截图 HTTP 200、正确 PNG，MJPEG 流 200 并连续输出真实 PNG。Headless Chrome 连接 Android 4.4 MJPEG 显示 1080x1920，Android 7 H264 Canvas 解码到 1080x1920；两模式通过 CDP mouse down/up 并拦截 actions 请求，均在 65ms 内检测到第一个 tap，双击 1 次、隔开后第二次单击也正常。Android 7 创建临时测试会话并在测试后释放成功 HTTP 200，原有用户会话不改动。
- 端到端 HTTP 基准通过登录后的 `28088` API：Android 4.4 /actions tap 5 次 357/341/345/337/343 ms 平均 345ms，截图 5 次 294/323/285/295/297 ms 平均 299ms，MJPEG 帧间隔 382/361/356/368/360ms 平均 365ms。Android 7 tap 163/144/138/135/133ms 平均 143ms，截图 184/188/192/177/174ms 平均 183ms，MJPEG 帧间隔 263/262/258/327/395ms 平均 301ms。注意这是输入请求 RTT 与视频帧间隔，非完整点击到可见像素变化耗时。
- `scripts/test-mobile-screenshot-capture.mjs` 4/4 通过；`scripts/test-adb-fast-input.mjs` 2/2 通过，Control API 69/69 通过，console Vite + TSC / 全 workspace lint 通过。Docker Control API 重建部署，Windows Agent 重启，LAN `28088` HTTP 200，移动烟雾测试通过。

### 2026-10-09 · APK 文件选择区域重构

- 用户截图显示 `应用管理` 上传区域仍是原生 `<input type=file>`，出现「选择文件 / 未选择任何文件」等浏览器系统控件。将其替换为项目主题统一的 `MobileApkUploader.tsx` 上传区：自定义 dashed dropzone、图标、格式与大小说明、键盘焦点、点击文件选择、拖放单个 APK，使用隐藏但可访问的原生 input。
- 文件选择后会在单独行展示名称、格式、大小（KB/MB）、待安装/已安装状态，以及清除和更换操作；下方显示目标设备和「安装到设备」按钮。合法文件要明确点击安装才触发上传，避免误选后自动安装；安装期间禁用重复提交并显示状态，成功后禁用重复安装。保持现有 API `/api/v1/mobile/sessions/:id/install`、文件 100 MB 上限、成功后 App 列表刷新。
- 新增 `apkUploadValidation.ts`：检查 .apk 扩展名（大小写不敏感）、文件至少 128 Bytes、最大 100 MiB，并格式化文件大小。4/4 单元测试通过。
- Headless Chrome 登录真实 `28088`，以现有 Android 4.4.2 会话检查空状态、非法 ZIP 拖放提示、合法 APK 拖拽选择后文件信息和不会自动发安装请求、显式安装后完成标识、移除文件、原生 file input change、键盘可聚焦、390px 视口不溢出且安装按钮占满宽度；`APK_UPLOAD_UI=PASS`。安装请求在浏览器测试页临时拦截并返回模拟成功响应，没有向模拟器真实安装文件。
- Console Web 构建、全 workspace TypeScript lint、Git diff --check 通过；Docker mobile-dev Control API 重建部署，LAN `28088` HTTP 200。
- 回归烟雾测试原本硬编码认为 `Android_7_0_API24` 已在运行；在当前仅有 Android 4.4 设备在线的情况下误触发了 Android 7 AVD 启动并以“重复启动未被拒绝”失败。本轮识别到误启动的 `emulator-5582`，确认 Agent 管理、60 秒内启动、无活动租约后，通过 API 正常停止 HTTP 200，不删除 AVD。烟雾脚本已改成仅对真实已运行的托管 AVD 测重复启动拒绝，避免测试自发启动额外设备；复测通过 `DUPLICATE_AVD_REJECTION=PASS`，且 Android 4.4 用户 READY 租约仍正常。
- 仅改应用上传展示和测试防误启动；没有触碰生产 8088 服务，尚未提交 Git 远端。

### 2026-10-09 · 远程画面键盘输入与删除功能

- 用户反馈 MJPEG/H.264 手机画面只能用页面下方「发送文本」，无法直接用电脑键盘输入文字或删除。根因：`useMobileTouch` 仅处理鼠标/手势，Canvas / IMG 不可键盘聚焦，且 Host Agent `allowedKeys` 仅含 HOME/BACK/APP_SWITCH/ENTER，缺少 DEL 和 FORWARD_DEL。
- 在远程 Canvas 和 MJPEG Image 增加 `tabIndex=0`、聚焦轮廓、关联可访问的中文帮助提示；鼠标按下画面自动聚焦，不抢占网页输入框和浏览器 Ctrl/Alt/Command 快捷键。
- 新增 `mobileKeyboardMapping.ts` 对物理键盘的英文、数字、空格、受支持常用符号映射 `{type:'text'}`；Backspace 映射 DEL (KEYCODE 67)、Delete 映射 FORWARD_DEL (112)、Enter 66、方向键 19/20/21/22、Escape BACK 4，Tab 留给网页焦点导航。字符采用约 45 ms 合并批次，和点击动作串行，确保点击设备文字框后键盘输入与删除顺序正确。
- 更新 `scripts/android-poc-agent.mjs` 按键允许列表与相应 Android keyevent 白名单（只允许既定代号，无任意 shell 执行）。`scripts/test-mobile-keyboard-mapping.mjs` 4/4 通过；Console Web 和全工作区 TypeScript lint 构建通过，Agent JS 语法通过。
- 重建 Docker mobile-dev API 并部署 28088，重新加载 Windows Agent，LAN HTTP 200。Headless Chrome 实际登录用户现存 READY 会话，并分别连接 Android 4.4 MJPEG `emulator-5588` 的 IMG、Android 14 H.264 `emulator-5582` 的 Canvas，点击画面确认焦点；依次键入 hi、Backspace、Delete、Enter、ArrowLeft，接收动作顺序 text(hi)/DEL/FORWARD_DEL/ENTER/DPAD_LEFT，全程通过。Ctrl+C 作为网页快捷键不被拦截。浏览器端动作接口在测试环境被临时 mock，仅测试 UI 端逻辑，不修改用户设备编辑内容。结果 `MJPEG_H264_REMOTE_KEYBOARD=PASS`。
- 仅保证 Agent 原有文本白名单（英文、数字、空格、部分安全符号）可直接键入；中文 IME/全 Unicode 字符仍需专用 Android 输入法方案，不声称已经支持。
- 现有 Android 4.4、Android 14 模拟器和活动会话未删除；`scripts/test-mobile-smoke.ps1` 复测通过。原生产 8088 未修改，未提交远端。

### 2026-10-09 · Android 4.4 MJPEG 真正降低画面采集/转发延迟

- 用户持续反馈画面延迟、卡顿。实测当前唯一在线的 Android 模拟器为 `emulator-5588`、Android 4.4.2（现有 READY 会话），Android 14 已不在线，不能把旧的 H.264 实测冒充本轮结果。
- 真正瓶颈：旧方案 `adb shell screencap -p /data/local/tmp/...` + `adb pull` + 清理远端文件，每帧需多次 ADB 进程与 Android 内截图。8 次基准平均 **298ms**，Chrome 先前完整接口平均 299ms、MJPEG 帧间隔 365ms。
- 在 Android Emulator Host 端发现 `adb -s emulator-5588 emu screenrecord screenshot <host-path>` 命令，可绕过旧 Android guest screencap 与 adb pull，直接将模拟器显示截图写入 Windows Host 唯一临时路径。Windows 绝对路径需使用正斜杠 `C:/...`，反斜杠会被控制台错误解析而返回 KO。实测 8 次平均 **102ms**，而旧 ADB pull 8 次平均 **298ms**；完整 PNG 仍是 1080x1920，不会产生触控坐标偏移。
- `scripts/mobile-screenshot-capture.mjs` 接入此路径：仅允许 Windows 上的本机 `emulator-[0-9]+` 且 Android 4.4 走 Host Console；随机临时目录+文件、验证 PNG 签名与大小、成功/异常都清理缓存文件；若 emulator 控制台不支持或失败，按序列号 2 分钟内暂停尝试新路径，自动使用此前已验证的旧截图/拉取方案。新测试截图通过，当前无 Android 7/14 在线，现代 `exec-out` 检查跳过而非误报失败。
- `apps/control-api/src/routes/mobile-devices.ts` MJPEG 每帧 90ms 固定空等待改为 45ms，同时 `PassThrough` highWaterMark 从 1MiB 降为 256KiB，减少慢客户端排队旧 PNG 帧；`deploy/nginx/nginx.mobile-dev.conf` 为 `stream|h264` 设独立实时反向代理 location，关闭 `proxy_buffering` / `proxy_request_buffering` / `proxy_cache` / gzip，`tcp_nodelay` 启用。Nginx `nginx -t` 验证通过且热重载成功。
- 对现代 H.264 仅做保守改动：Agent `screenrecord --time-limit` 从 60 秒延长为 175 秒，页面视频正常结束时再次连接的等待从 1500ms 缩短为 350ms，降低周期性停顿。没有更改 WebCodecs delta 参考帧行为，不声称已在当前仅 Android 4.4 在线环境实机验证现代 H.264，待现代系统回归。
- 改动 Docker Control API 和 Windows Agent 均已部署至 `28088`，未触碰 `8088`。对用户原 Android 4.4 READY 会话只进行只读截图与视频采集，不触摸或安装/停止应用，也不结束租约。
- 端到端 `scripts/test-android44-live-latency.mjs` 验收：HTTP `/screenshot` 6次 [143,122,130,131,116,122]ms，**平均127ms**；12个连续 MJPEG 帧间隔 [162,172,177,166,176,178,162,181,152,173,169,170]ms，**平均170ms**（约5.9 fps），13帧 PNG 签名+1080x1920 验证通过。旧记录截图平均299ms、MJPEG间隔365ms。Headless Chrome `test-android44-mjpeg-browser.mjs` 验证初始及6.5秒后依然正常显示1080x1920、MJPEG选择有效、无页面错误。
- Agent 健康、Nginx 语法、全工作区 TypeScript、Console Web、Control API 构建、`test-mobile-smoke.ps1` 以及 `28088` LAN HTTP200 检查通过。存在自然的逐帧 PNG 方案上限（当前约6fps），未声称已达到 20-60fps 或完整操作到最终像素改变的端到端延迟目标。要进一步流畅需考虑 Android Emulator Host 连续采集/WebRTC 或帧编码器与低延迟浏览器播放，不应把截图基准当成全链路体验。

### 2026-10-09 · 页面右上角通知与移动提示自动关闭

- 用户反馈“APK 安装完成”等成功提示需要人工关闭，始终占用页面。排查两个独立通知实现：`MobileDevicesPage` 的 `mobile-notice` 和 `AdminDashboardPage` 的右上角固定 notice 均只支持手动关闭，没有自动计时。
- 增加可复用的 `apps/console-web/src/components/useAutoDismissNotice.ts`，成功 3500ms、错误 8000ms、信息 5000ms；React effect 及时清除旧定时器，并且在超时回调中只清除创建定时器时的同一消息对象，避免新通知被旧计时器误删。挂载/卸载后会清理定时器。
- 移动页面操作期间 `busyAction` 的 info 进度通知暂停自动关闭，保证未完成操作不会提前隐藏状态；成功/失败结束后执行正常计时。将 `notify(error)` 中对持久 `error` 的赋值改为清空，防止临时错误 Toast 消失后又变成永久错误横幅；独立的 Agent/会话诊断错误仍保留。
- 管理后台通知使用同一自动关闭 hook，右上角手动关闭按钮增加 `type=button`、`aria-label=关闭提示`，原视觉样式不变。
- 单元测试 `scripts/test-auto-dismiss-notice.mjs` 3/3 通过，前端 Vite 构建与工作区 TypeScript 检查通过。
- Headless Chrome 登录真实 `28088`，模拟 API（不真实清理、不安装 APK）验收：移动页面成功通知可见与 3.5s 自动清除、错误可读后 8s 清除且不会出现常驻错误横幅、连续相同提示的旧计时器不会提前关闭新通知、用户手动关闭可立即移除；管理后台右上角手动清理成功/失败消息分别按 3.5s/8s 自动清除。测试输出 `TOAST_AUTODISMISS_BROWSER_E2E=PASS`，运行耗时 32s。
- 已重新构建并部署 Docker mobile-dev Control API/UI 到局域网 28088，HTTP 200，移动平台烟雾回归通过；保留既有 emulator-5588 会话，未修改原 8088，代码尚未提交远端。

## 运行环境 → 设备池 → 会话管理：真实 AVD 设备使用顺序

- 页面默认进入「运行环境」，先选择官方 SDK 镜像下载（必要时完成 SDK 授权），创建 AVD，然后在「本机模拟器配置」启动相应 AVD。Appium/ChromeDriver 自动化诊断移到页面末尾并折叠，不干扰下载与开机。
- 「运行环境」「设备池」「会话管理」顶部共用三步操作导航。AVD 启动属于异步操作，只有 Android Agent 报告对应 AVD 的 serial，而且该设备状态为 device、已完成 booted、未被会话占用且 available，才展示「选择此设备」按钮；启动中明确提示等待就绪。运行中设备可点击该按钮进入设备池并预选正确序列号。
- 设备池和会话管理使用统一的设备选择组件，默认只显示 Android 模拟器，按类型及可用状态排序。可以切到全部设备查看真机。未开机、离线或已有租约的设备不可被选中创建新会话。
- 选择可用设备后选择「完整云手机」或「浏览器模式」（浏览器模式可以指定起始网址），点击「创建并连接会话」。同一 API POST /api/v1/mobile/sessions 负责设备绑定与租约；创建成功后进入「会话管理」中的远程控制画面。原有会话的「连接画面 / 结束」继续保留。
- 在会话管理中可以直接选择已启动的模拟器，无须返回设备池；三个页面的当前设备选择状态同步，手动更换模拟器后不会因为列表轮询或 Tab 切换恢复旧的选项。
- 运行环境、设备池、会话管理每约 6 秒刷新状态；AVD 正在启动/停止时约 3.5 秒刷新一次。服务端继续维护真实 booted、设备租约与访问控制，前端禁用状态不能替代服务端最终校验。
- 回归：node scripts/test-mobile-three-tab-flow.mjs 使用浏览器内隔离的虚拟设备与请求替身验证环境到设备池预选、不同启动状态、会话管理直接创建、设备池直接创建、同设备不可重复占用、选择状态跨 Tab / 刷新保留。该测试不会实际创建 AVD 或占用生产会话。真实开机仍需对实际 Windows Agent 进行集成验收。
