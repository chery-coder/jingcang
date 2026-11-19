# JingCang 厂商机型与原生浏览器兼容性

## 产品目标

从 Android API + Chrome 的兼容测试扩展为：

厂商 → 精确型号（含 SKU / 地区 / 运营商）→ 厂商 OS 与具体 Build → 实际可运行的设备 → 原生浏览器包与版本 → 页面访问 / Appium / 截图和录像。

**重要：官方手机固件不等于 Android Emulator 可启动的系统镜像。** 芯片、内核、vendor/HAL、bootloader 和签名校验通常与真实硬件绑定。GSI 缺少厂商定制。不可将 One UI、HyperOS、HarmonyOS ROM 等虚假映射为 Google API AVD。

## 已加入的功能（第一阶段）

- 新增「移动设备池 → 厂商机型 / 浏览器」分类。
- 按厂商 → 型号选择，显示系统系列、原生浏览器预期名称、原厂系统维护/固件资源入口和接入条件。
- 后端 `GET /api/v1/mobile/oem-catalog` 提供受登录保护的厂商目录，官方资源只使用固定厂商 HTTPS 来源；不抓取第三方刷机站。
- Local Android Agent 提供 `GET /devices/:serial/browsers`，ADB 查询真实安装包，识别 Chrome、Samsung Internet、小米浏览器、华为浏览器、vivo/ColorOS、Firefox、Edge 等，返回包名和 versionName。
- 控制 API `GET /api/v1/mobile/sessions/:id/browsers` 经当前会话所有者和 READY 状态校验，转发到会话所属节点。
- `navigate` 动作可选择已安装且在允许列表内的浏览器包；UI 不会把“命令已下发”当作页面兼容性测试成功。
- APK 上传前端、API、Agent 请求体调整为最大 100 MB；安装依然需通过 APK 格式、ADB install 和 Android 平台签名兼容性校验。
- Apple/iOS 仅展示官方入口；Windows 无法运行 Xcode iOS Simulator，Safari 测试需要 iPhone 真机或具备 Xcode 的 Mac 节点。

## 可运行性与验证等级

| 类型 | 文件来源 | 运行环境 | 浏览器真实性 |
| --- | --- | --- | --- |
| Google SDK Android System Image | Android SDK 官方镜像 | AVD / Emulator | Google Android 生态；非其他厂商 |
| 厂商 OTA / 工厂固件 | 对应厂商官网 | 特定真机，需安全备份及设备认证 | 在匹配真机上完整 |
| 浏览器 APK | 官方应用市场或厂商合法发布渠道 | 兼容的 Android 真机或 AVD，依赖服务可能导致无法运行 | 只覆盖浏览器本体，不保证厂商系统行为 |
| 通用 GSI | Android 官方 GSI | 合规且 Bootloader 解锁的真机 | 不包含厂商系统定制 |
| iOS 固件 | Apple 官方更新工具 | iPhone 真机（Simulator 通过 macOS / Xcode 安装运行时） | Safari 需 iOS 真实环境 |

## 尚未实现 / 后续工作

1. **精确固件版本目录**：每个型号须区分 SKU、国家/地区、运营商、Build fingerprint 和反回滚版本。厂商若无公开版本 API，必须由人员通过官网选择，不得伪造“可下载列表”。
2. **官方固件下载队列与制品管理**：只有在许可条款和官方固定下载地址允许时才进行后端下载；必须支持 HTTPS 来源白名单、重定向域名校验、大小限制、流式写入、暂停/续传、SHA-256、磁盘容量、离线导入、权限与审计。不得使用通用 URL 代理抓内网。
3. **可运行性判断**：按包格式和硬件前置条件标记“真机固件”“AVD 镜像”“APK”“iOS 系统”，不允许把手机 ROM 导入普通 AVD。仅由具备校验的受控流程按型号下载 Android SDK AVD。
4. **安全系统恢复**：不自动解锁 Bootloader、不自动刷入/降级、不修改用户设备分区。任何刷机行为均需设备识别、备份、风险确认及官方流程；当前不开放自动刷机。
5. **厂商浏览器自动化**：为原生浏览器优先选择 UiAutomator2 页面交互。只有兼容 Chromedriver 或相应浏览器调试协议时，才声明 DOM / WebDriver 自动化兼容；否则报告 UI 级结果。
6. **跨节点 Agent**：各节点实现标准 browser discovery 能力；不支持的 Agent 应返回明确 501，不冒充已支持。
7. **验证矩阵**：记录真实 device SKU、OS Build、browser version、测试网址、加载结果、截图、网络和视频日志，支持多型号报告聚合。
8. **更新策略**：目录维护应通过经审核的官方更新源/型号目录定期更新，不采用未经许可的官网内容抓取或不受信任的第三方镜像源。

## 本地验证

```powershell
cd D:\codex\jingcang
pnpm --filter @jingcang/console-web build
pnpm --filter @jingcang/control-api build
node --test apps/control-api/dist/services/oem-catalog.service.test.js
node --check scripts/android-poc-agent.mjs
```

Agent 代码调整后必须重启 Agent 才能使用新浏览器接口；如果有活动会话、H.264 流或受 Agent 管理的 AVD，先安排无流量维护窗口，避免影响已占用的设备。

## 全量机型目录与服务端固件下载（第二阶段）

- 机型源：Google Play 的官方 \`supported_devices.csv\`，包含 Retail Branding / Marketing Name / Device / Model；与少量 iPhone/厂商补充型号合并。**这是 Google Play 支持的 Android 设备目录，不是“全球所有手机”，还可能包含电视、平板、Chromebook。**
- 版本源：Google 官方完整 OTA 页面 \`https://developers.google.cn/android/ota?hl=en\`，保留机型名、代号、版本、SHA-256 和官方下载 ZIP URL。仅 Pixel/Nexus 已核验官方完整 OTA 允许直接下载。
- 本机同步脚本：\`node scripts/sync-official-mobile-catalog.mjs\`，执行前需能够访问 Google 官方域名。生成 \`apps/control-api/resources/supported_devices.csv\` 和 \`pixel-ota-releases.json\`。这两个资源随 Control API Docker 镜像构建，用于离线机型查找；同步后需要重建容器生效。
- API：
  - \`GET /api/v1/mobile/oem-brands?q=...\` 按名称搜厂商。
  - \`GET /api/v1/mobile/oem-models?brand=google&q=Pixel&page=1&limit=30\` 按型号/代号检索及分页。
  - \`GET /api/v1/mobile/firmware/releases?model=Pixel%2011&page=1\` 查看已核验 OTA 版本。
  - \`POST /api/v1/mobile/firmware/downloads\` body \`{"releaseId":"<64字节十六进制 SHA-256>","acceptedTerms":true}\`，仅管理员在明确勾选条款并选择确切版本后创建真实下载任务。
  - \`GET /api/v1/mobile/firmware/downloads\` 查看任务、下载进度、状态与错误信息。
  - \`POST /api/v1/mobile/firmware/downloads/:id/cancel\` 取消任务。
  - \`GET /api/v1/mobile/firmware/downloads/:id/file\` 管理员下载已通过 SHA-256 校验的完整 ZIP 文件。
- 固件持久化位置：Control API \`/app/data/artifacts/firmware\`，位于移动平台持久化 artifact volume。用户可以用 \`JINGCANG_FIRMWARE_STORE\` 环境变量修改目录。下载大包前应确保 Docker Desktop 磁盘镜像和宿主机空间充足。
- 安全约束：仅允许由官方发布清单提供的 \`https://dl.google.com/dl/android/aosp/*.zip\` 或 \`https://googledownloads.cn/dl/android/aosp/*.zip\`；禁止任意 URL 参数、跳转至非允许域名及内网；流式下载限制 6 GiB、先检查磁盘、SHA-256 校验失败时删除临时文件，不对真机刷写，不把官方 ROM 当作 AVD。
- 使用条款：下载前阅读并同意 Google 官方 OTA 的个人设备/再分发条款；没有勾选则 API 直接拒绝。官方 ZIP 不进入 Git、Docker 镜像或公开 CDN。
- 启动下载前需要准确的机型、Build / 地区版本，不能自动下载数千设备的全部固件（体量可能达数 TB，且不满足授权要求）。
- 其他 OEM 若无厂商公开且可直接下载的机型和系统版本文件，只显示“当前没有经过验证的官方固件直链”，不会抓第三方刷机站或伪造下载成功。

## 厂商模拟器资源（恢复第三阶段）

- 移动设备池恢复「厂商机型 / 虚拟器」主导航：完整保留之前的官方机型目录、已认证 Android 设备检索、Pixel OTA 下载和真实设备的原生浏览器检测。
- 三星 Galaxy 官方皮肤下载页：https://developer.samsung.com/galaxy-emulator-skin 。三星部分 ZIP 下载须先登录 Samsung Developer。JingCang 不绕过厂商认证、不伪装任何官网资源为已下载。
- 目前支持 Galaxy S25 Ultra、S24 Ultra、A55 和 Z Fold6 外观皮肤，用户从厂商官网下载 ZIP 后通过 JingCang 导入；Windows Agent 校验 ZIP 中央目录、压缩方式、CRC、解压尺寸与文件数量、路径穿越和符号链接；仅保存静态皮肤文件。
- 皮肤保存至 Windows 宿主机用户目录 .android/jingcang-oem/samsung-skins/，不会篡改 Android SDK 系统镜像。可选择已经安装的 x86 / x86_64 Android SDK 镜像，创建独立 JingCang_Samsung_* AVD 并通过原有 Agent 启动。
- **三星皮肤只模拟设备外观/显示参数，运行的是 Android SDK 原版系统，不提供 One UI、三星专属浏览器或真实的三星 OS Build。** One UI 行为须使用厂商真机或官方远程真机资源。
- 华为 HarmonyOS 使用 DevEco Studio 独立工具链：https://developer.huawei.com/consumer/en/deveco-studio/ ，不能当作 Android SDK AVD 下载运行。
- 小米、OPPO、vivo 等尚未发现可验证的公开厂商通用模拟器 ROM，因此仅展示厂商的官方固件/支持入口；不能将真机 ROM 伪装为模拟器镜像。
- 管理端 API（所有接口登录，写操作必须管理员）：GET /api/v1/mobile/oem/skins、POST /api/v1/mobile/oem/skins/import（{modelId,base64}，单个 ZIP 不超过 20 MiB）、POST /api/v1/mobile/oem/avds/create（{modelId,imageId}）。Agent 使用相同名称的内部路由，统一 Bearer 认证。
- 测试：node --test scripts/test-mobile-oem-skins.mjs；node scripts/test-mobile-oem-endpoints.mjs；node scripts/test-mobile-oem-ui.mjs。未经确认不会自动刷机、解锁 Bootloader 或下载厂商专有 ROM。

## 按机型查询已核验官方资源

- “全量设备机型 / 系统固件”区域不再在任何厂商下固定展示荣耀 100 专项卡片。必须先选择厂商及具体型号；随后才请求匹配的官方固件、已核验版本、工具校验状态及官方支持入口。
- 新接口：GET /api/v1/mobile/firmware/model-resources?brand=honor&model=HONOR%20100&sku=MAA-AN00（需要登录）。仅精确匹配已核验的厂商、型号及明确的硬件 SKU；未知型号返回 no_verified_firmware 和官方支持入口，不允许借用其它品牌或近似型号的版本记录。
- 荣耀 100（标准版 MAA-AN00）历史 OTA 公告和 SHA-256 校验的荣耀手机助理作为已核验的特殊数据保留，仅在选择荣耀 100 标准版时显示。荣耀 100 Pro（MAA-AN10）或其它荣耀型号不会使用这些资料。官方 OTA 公告不是完整 ROM 文件直链；不可作为模拟器镜像。
- Google Pixel / Nexus 已核验的 OTA 元数据复用服务端现有 Pixel OTA 清单；下载入口仍在 Google 机型下，需核对真机型号及系统版本。
- 其它机型如果当前没有可信的官方文件版本/直链，返回明确空状态，并展示厂商官方支持网站。网络查询失败显示错误，不伪装为“没有固件”。切换厂商、机型或修改搜索条件会清除旧选择及旧资源数据。
- 回归测试：node scripts/test-mobile-oem-model-resources.mjs 验证数据隔离、精确机型匹配和兼容旧荣耀端点；node scripts/test-mobile-oem-model-ui.mjs 验证从三星切换荣耀 100、小米、Pixel 时 UI 不遗留其它机型资源。

## 机型目录去重与型号变体

- Google Play 目录中可能包含多个记录共用同一个公开机型名称（如 Xiaomi HM 1SC 对应 HM 1AC、HM 1S、HM 1SC、HM 1SW 四个 SKU）。在所选厂商内按公开机型名称归并为单张卡片，而不是把硬件变体错误地当成重复卡片。
- 每张卡片使用稳定的厂商+机型标识来控制选中状态，同一时间只能选中一张；禁止按显示名称同时高亮多个物理记录。搜索设备代号或 SKU 时仍能够匹配包含对应变体的机型。
- 详情中的“选择具体设备型号 / SKU”保留所有不同设备代号/硬件型号。切换变体会重新加载机型对应的已验证资源，并将具体 SKU 提交给服务端，避免跨型号继承固件资料。
- API：GET /api/v1/mobile/oem-models 的 items 现包含 id 和 variants 数组；total 按去重后的公开机型计数，分页必须在归并之后执行，避免同名卡片跨页重复。原始 Google Play 目录数据不被删除。
- 变更的回归测试：apps/control-api/src/services/oem-models.service.test.ts；scripts/test-mobile-oem-variants-ui.mjs。

## 厂商 / 模拟器任务引导（UI 第四阶段）

- 「厂商机型 / 虚拟器」默认只展示四项任务入口，不同时堆叠模拟器、厂商 ROM、认证设备目录和浏览器测试。
- **运行 Pixel Android 模拟器**：从 Windows Agent 的真实已安装 Android SDK 镜像（仅 x86 / x86_64）选择 Android 版本、服务类型与架构；调用现有受权限保护的 /profiles/create 创建 Pixel_2 模板 AVD，然后调用 /profiles/:id/start 提交启动，最后引导回设备池创建远程会话。已有相同 AVD 则直接启动，不重复创建。无可用镜像时可跳转「运行环境」官方镜像下载与 AVD 管理。
- **模拟厂商手机外观**：仅提供可验证的三星官方 Galaxy Skin ZIP 导入、现有 Android 系统镜像绑定以及模拟器创建/启动。不得冒充 One UI 或真实的厂商系统。
- **查询真机固件与机型**：单独使用原 Google Play 认证设备目录、厂商官方 OTA、型号/SKU 与校验下载。真机固件下载后不能被直接导入 Android AVD；不提供误导性的“运行厂商 ROM”操作。
- **在设备上测试原生浏览器**：单独展示当前会话的浏览器检测和 URL 打开工具，无会话时禁用检测。检测按钮使用 flex 对齐图标及文字。
- 四个工作流通过当前页面内的任务按钮切换。切换不会触发模拟器创建、真机刷机或镜像下载。后端权限和官方资源校验规则保持不变。
- 自动化回归：node scripts/test-mobile-oem-guided-workflow.mjs；node scripts/test-mobile-oem-ui.mjs；node scripts/test-mobile-oem-model-ui.mjs；node scripts/test-mobile-oem-variants-ui.mjs。
