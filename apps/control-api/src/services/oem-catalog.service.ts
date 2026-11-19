/**
 * Verified OEM support entry points, NOT downloadable/bootable emulator images.
 * Model examples are not an exhaustive release matrix; actual builds vary by SKU,
 * region, carrier, bootloader and anti-rollback policy.
 * Keep entries on manufacturer-owned domains only.
 */
export type OemCatalogEntry = {
 id: string;
 name: string;
 osFamily: string;
 browser: string;
 browserPackages: string[];
 models: string[];
 sourceUrl: string;
 sourceLabel: string;
 sourceType: 'factory-images'|'vendor-updater'|'firmware-portal'|'support';
 installation: string;
};
export const OEM_CATALOG: readonly OemCatalogEntry[] = [
 {id:'apple',name:'Apple iPhone',osFamily:'iOS',browser:'Safari',browserPackages:[],
  models:['iPhone 15','iPhone 15 Pro','iPhone 16','iPhone 16 Pro','iPhone 17','iPhone 17 Pro'],
  sourceUrl:'https://support.apple.com/guide/devices-windows/update-the-software-on-your-apple-device-mchl0e5e3d56/1.4/windows/10',sourceLabel:'Apple 官方设备软件更新',sourceType:'vendor-updater',
  installation:'仅适用于 iPhone 真机；iOS Simulator 需要 Apple 的 macOS 开发环境，无法用 Windows Android 模拟器加载 Safari 或 iOS 固件。'},
 {id:'google',name:'Google Pixel',osFamily:'Pixel Android',browser:'Chrome（默认）',
  browserPackages:['com.android.chrome'],models:['Pixel 8','Pixel 8 Pro','Pixel 9','Pixel 9 Pro','Pixel 10','Pixel 10 Pro'],
  sourceUrl:'https://developers.google.com/android/images',sourceLabel:'Google 官方工厂镜像',sourceType:'factory-images',
  installation:'仅匹配 Pixel 真机；部分版本通过 OTA 更新。不是 Android Emulator 厂商镜像。'},
 {id:'samsung',name:'三星 Samsung',osFamily:'One UI',browser:'Samsung Internet',
  browserPackages:['com.sec.android.app.sbrowser'],models:['Galaxy S24','Galaxy S24 Ultra','Galaxy S25','Galaxy S25 Ultra','Galaxy Z Fold6','Galaxy A55'],
  sourceUrl:'https://www.samsung.com/sg/support/mobile-devices/how-to-update-your-samsung-galaxy-phone-or-tablet/',sourceLabel:'Samsung 官方系统升级 / Smart Switch',sourceType:'vendor-updater',
  installation:'通过三星官方设备升级渠道；不同地区/运营商的固件不通用，不能直接启动为 AVD。'},
 {id:'xiaomi',name:'小米 Xiaomi',osFamily:'HyperOS',browser:'小米浏览器 / Mi Browser（地区相关）',
  browserPackages:['com.android.browser','com.mi.globalbrowser'],models:['Xiaomi 14','Xiaomi 15','Xiaomi 15 Ultra','Xiaomi 17','Xiaomi 17 Ultra'],
  sourceUrl:'https://www.mi.com/global/support/hyperos/',sourceLabel:'Xiaomi HyperOS 官方支持',sourceType:'firmware-portal',
  installation:'在官方页面按型号、地区和渠道查询升级包；必须由匹配的小米真机安装。'},
 {id:'redmi',name:'红米 REDMI',osFamily:'HyperOS',browser:'小米浏览器 / Mi Browser（地区相关）',
  browserPackages:['com.android.browser','com.mi.globalbrowser'],models:['REDMI Note 13 Pro 5G','REDMI Note 14 5G','REDMI Note 14 Pro'],
  sourceUrl:'https://www.mi.com/global/hyperos',sourceLabel:'REDMI 官方 HyperOS 系统信息',sourceType:'support',
  installation:'版本依型号与地区逐批推送；此目录不提供未经核实的第三方 ROM 下载。'},
 {id:'poco',name:'POCO',osFamily:'HyperOS',browser:'小米浏览器 / Mi Browser（地区相关）',
  browserPackages:['com.android.browser','com.mi.globalbrowser'],models:['POCO F5','POCO F6','POCO X6 Pro'],
  sourceUrl:'https://www.mi.com/global/hyperos',sourceLabel:'POCO 官方 HyperOS 系统信息',sourceType:'support',
  installation:'以官方机型列表和设备 OTA 为准；厂商固件不作为模拟器镜像导入。'},
 {id:'huawei',name:'华为 HUAWEI',osFamily:'HarmonyOS / EMUI',browser:'华为浏览器',
  browserPackages:['com.huawei.browser'],models:['Pura 70','Mate 60','Mate X5','P60 Pro'],
  sourceUrl:'https://consumer.huawei.com/cn/support/hisuite/',sourceLabel:'华为 HiSuite 手机助手',sourceType:'vendor-updater',
  installation:'依 HarmonyOS / EMUI 版本使用官方设备工具；HarmonyOS NEXT 非 Android，不能当 Android AVD 运行。'},
 {id:'honor',name:'荣耀 HONOR',osFamily:'MagicOS',browser:'荣耀浏览器（依机型）',
  browserPackages:['com.hihonor.browser'],models:['HONOR Magic7 Pro','HONOR Magic V3','HONOR 200 Pro','HONOR Magic8 Pro'],
  sourceUrl:'https://www.honor.com/global/support/bulletin/',sourceLabel:'荣耀官方系统维护信息',sourceType:'support',
  installation:'该入口为官方公告而非固件直链；系统更新以设备 OTA/官方服务为准。'},
 {id:'oppo',name:'OPPO',osFamily:'ColorOS',browser:'OPPO 浏览器（依地区）',
  browserPackages:['com.heytap.browser','com.coloros.browser'],models:['OPPO Find X8 Pro','OPPO Find N3','OPPO Reno12 Pro 5G'],
  sourceUrl:'https://support.oppo.com/en/',sourceLabel:'OPPO 官方支持 / 软件更新',sourceType:'vendor-updater',
  installation:'官方 ColorOS 软件升级工具面向连接的真机；不同地区提供的版本可能不同。'},
 {id:'oneplus',name:'一加 OnePlus',osFamily:'OxygenOS / ColorOS',browser:'系统浏览器（依地区）',
  browserPackages:['com.heytap.browser','com.coloros.browser'],models:['OnePlus 12','OnePlus 13','OnePlus Open'],
  sourceUrl:'https://service.oneplus.com/global',sourceLabel:'OnePlus 官方 Software Upgrade',sourceType:'firmware-portal',
  installation:'官方升级页面选择具体机型与地区；不能将手机固件直接转换成模拟器内核。'},
 {id:'vivo',name:'vivo',osFamily:'OriginOS / Funtouch OS',browser:'vivo 浏览器',
  browserPackages:['com.vivo.browser'],models:['vivo X100','vivo X200 Pro','vivo V25 Pro'],
  sourceUrl:'https://www.vivo.com/en/support/',sourceLabel:'vivo 官方系统升级入口',sourceType:'firmware-portal',
  installation:'按型号和地区查询系统版本；厂商原生浏览器需要兼容的真机环境。'},
 {id:'iqoo',name:'iQOO',osFamily:'OriginOS / Funtouch OS',browser:'vivo / iQOO 系统浏览器',
  browserPackages:['com.vivo.browser'],models:['iQOO 12','iQOO 13','iQOO Neo 10','iQOO Z10'],
  sourceUrl:'https://www.iqoo.com/in/support/system-update',sourceLabel:'iQOO 官方机型固件查询',sourceType:'firmware-portal',
  installation:'需按地区/机型选择相应固件，网站可列出多个版本；仅匹配真机安装。'},
 {id:'motorola',name:'摩托罗拉 Motorola',osFamily:'Hello UI / My UX',browser:'Chrome / 预装浏览器',
  browserPackages:['com.android.chrome'],models:['motorola edge 50 pro','motorola razr 50 ultra'],
  sourceUrl:'https://help.motorola.com/hc/apps/service/rsa/58/en-us/CGT1908244451.html',sourceLabel:'Motorola 官方 Rescue and Smart Assistant',sourceType:'vendor-updater',
  installation:'通过官方 RSA 查询支持机型并恢复固件；需要连接真机。'},
 {id:'sony',name:'索尼 Sony Xperia',osFamily:'Xperia Android',browser:'Chrome（依地区）',
  browserPackages:['com.android.chrome'],models:['Xperia 1 VI','Xperia 5 V','Xperia 1 V'],
  sourceUrl:'https://www.sony.com/electronics/support/mobile-phones-tablets-mobile-phones/xperia-z/articles/00236877',sourceLabel:'Sony 官方 Xperia Companion',sourceType:'vendor-updater',
  installation:'Xperia Companion 提供系统修复而非通用模拟器镜像；修复可能清除用户数据。'}
];
