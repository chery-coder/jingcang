import type { FastifyInstance } from 'fastify';
import type { AuthService } from '../services/auth.service.js';
import { getDb } from '../db/index.js';
import crypto from 'node:crypto';
import { PassThrough } from 'node:stream';
import { SessionCoreService } from '../services/session-core.service.js';
import { ViewerTokenService } from '../services/viewer-token.service.js';
import { NodeRouterService } from '../services/node-router.service.js';
import { MobileArtifactsService } from '../services/mobile-artifacts.service.js';
import { OEM_CATALOG } from '../services/oem-catalog.service.js';
import {modelStats,searchModels,searchBrands,getOtaVersions} from '../services/oem-models.service.js';
import {createFirmwareDownload,getFirmwareDownload,listFirmwareDownloads,cancelFirmwareDownload,completedFirmwareFile} from '../services/firmware-download.service.js';
import fs from 'node:fs';

/**
 * 移动设备会话路由（跨节点真实设备控制与调度 + 失联恢复 + Android 真机池
 * + 设备访问策略 CORE-002 + 会话/节点审计 CORE-006 + 产物归档 CORE-005）
 *
 * 会话生命周期与独占租约统一由 SessionCoreService 管理；流媒体/截图/控制通道
 * 受 Viewer Token（绑定 user/session/device/lease）保护。
 *
 * 跨节点调度：所有设备操作不再固定转发到本机 windows-local-dev，而是通过
 * NodeRouterService 按会话归属 node_id 解析"节点端点 + 调用凭证"动态路由。
 * 节点心跳/凭证撤销/健康探测由 NodeRecoveryService 周期性确认并安全释放。
 */
export function registerMobileDeviceRoutes(
  server: FastifyInstance,
  auth: AuthService,
  sessionCore: SessionCoreService,
  viewerToken: ViewerTokenService,
  router: NodeRouterService,
  mobileArtifacts: MobileArtifactsService
) {
  const LOCAL_NODE = NodeRouterService.LOCAL_NODE;
  const db = getDb();

  function userFor(req: any) {
    const token = req.cookies.jc_token || req.headers.authorization?.replace('Bearer ', '');
    return auth.getUserFromToken(token || '');
  }

  /** 移动域审计（CORE-006）：所有敏感操作写入统一审计表。 */
  function audit(eventType: string, userId: string | null, sessionId: string | null, details: unknown, ip: string) {
    auth.logAudit(eventType, userId, sessionId, details, ip);
  }

  /**
   * 按节点路由到对应 Agent（跨节点调度核心）。
   * 节点端点由 NodeRouterService 解析；windows-local-dev 沿用环境变量，
   * 远程节点使用登记/上报的端点与解密后的调用凭证。
   */
  async function agent(nodeId: string, path: string, options: RequestInit = {}) {
    const endpoint = router.resolve(nodeId);
    if (!endpoint) throw Object.assign(new Error('节点不可路由'), { code: 'NODE_NOT_ROUTABLE' });
    const timeout = path.endsWith('/automation') ? 180000 : path.endsWith('/install') ? 210000 : path.includes('/system-images/catalog') ? 95000 : path.includes('/system-images/remove') ? 135000 : path.includes('/system-images/licenses') ? 135000 : path.startsWith('/oem/skins/import') ? 60000 : 15000;
    const result = await fetch(new URL(path, endpoint.agentUrl + '/'), {
      ...options,
      headers: { ...options.headers, Authorization: 'Bearer ' + endpoint.agentToken },
      signal: AbortSignal.timeout(timeout)
    });
    return result;
  }

  /** 本机节点快捷方式（capabilities / profiles / system-images / health 仍面向本机 Agent）。 */
  async function localAgent(path: string, options: RequestInit = {}) {
    return agent(LOCAL_NODE, path, options);
  }

  /** 节点端点是否合法：http 仅限回环/开发主机，其余必须 https。 */
  function validAgentUrl(raw: unknown): raw is string {
    if (typeof raw !== 'string' || raw.length > 500) return false;
    let parsed: URL;
    try {
      parsed = new URL(raw);
    } catch {
      return false;
    }
    if (!['http:', 'https:'].includes(parsed.protocol)) return false;
    if (parsed.protocol === 'http:' && !['127.0.0.1', 'localhost', 'host.docker.internal'].includes(parsed.hostname)) {
      return false;
    }
    return true;
  }

  function validAgentToken(raw: unknown): raw is string {
    return typeof raw === 'string' && /^[a-f0-9]{64}$/.test(raw);
  }

  // Samsung provides downloadable Android emulator *skins*, not Samsung One UI ROMs.
  server.get('/api/v1/mobile/oem/skins', async (req,reply)=>{
    if(!userFor(req))return reply.code(401).send({success:false,error:{code:'UNAUTHORIZED'}});
    try{const response=await localAgent('/oem/skins');return reply.code(response.status).send(response.ok?{success:true,data:await response.json()}:{success:false,error:await response.json()});}
    catch{return reply.code(503).send({success:false,error:{code:'AGENT_OFFLINE'}});}
  });
  server.post('/api/v1/mobile/oem/skins/import', {bodyLimit:28*1024*1024}, async (req,reply)=>{
    const user=userFor(req);
    if(!user)return reply.code(401).send({success:false,error:{code:'UNAUTHORIZED'}});
    if(user.role!=='admin')return reply.code(403).send({success:false,error:{code:'ADMIN_ONLY'}});
    const body=req.body as {modelId?:unknown;base64?:unknown};
    if(typeof body?.modelId!=='string'||!/^galaxy-(?:s25-ultra|s24-ultra|a55|z-fold6)$/.test(body.modelId)||typeof body.base64!=='string'||body.base64.length>Math.ceil(20*1024*1024/3)*4+4)
      return reply.code(400).send({success:false,error:{code:'INVALID_GALAXY_SKIN'}});
    try{
      const response=await localAgent('/oem/skins/import',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
      const result=await response.json();
      if(response.ok)audit('MOBILE_GALAXY_SKIN_IMPORTED',user.id,null,{modelId:body.modelId},req.ip);
      return reply.code(response.status).send(response.ok?{success:true,data:result}:{success:false,error:result});
    }catch{return reply.code(503).send({success:false,error:{code:'AGENT_OFFLINE'}});}
  });
  server.post('/api/v1/mobile/oem/avds/create', async (req,reply)=>{
    const user=userFor(req);
    if(!user)return reply.code(401).send({success:false,error:{code:'UNAUTHORIZED'}});
    if(user.role!=='admin')return reply.code(403).send({success:false,error:{code:'ADMIN_ONLY'}});
    const body=req.body as {modelId?:unknown;imageId?:unknown};
    if(typeof body?.modelId!=='string'||!/^galaxy-(?:s25-ultra|s24-ultra|a55|z-fold6)$/.test(body.modelId)||typeof body.imageId!=='string'||!/^system-images;android-[0-9]{2};(?:default|google_apis|google_apis_playstore);(?:x86|x86_64)$/.test(body.imageId))
      return reply.code(400).send({success:false,error:{code:'INVALID_GALAXY_AVD'}});
    try{
      const response=await localAgent('/oem/avds/create',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
      const result=await response.json();
      if(response.ok)audit('MOBILE_GALAXY_AVD_CREATED',user.id,null,{modelId:body.modelId,imageId:body.imageId},req.ip);
      return reply.code(response.status).send(response.ok?{success:true,data:result}:{success:false,error:result});
    }catch{return reply.code(503).send({success:false,error:{code:'AGENT_OFFLINE'}});}
  });
  // OEM 目录为官方支持入口，不宣称厂商 ROM 能在通用 AVD 上运行。
  server.get('/api/v1/mobile/oem-catalog', async (req, reply) => {
    if (!userFor(req)) return reply.code(401).send({ success: false, error: { code: 'UNAUTHORIZED' } });
    reply.header('Cache-Control', 'private, max-age=3600');
    return { success: true, data: { manufacturers: OEM_CATALOG, runtime: 'vendor-device-required' } };
  });

  // Official Google Play device catalog and verified Pixel OTA files.
  server.get('/api/v1/mobile/oem-brands', async (req, reply) => {
    if(!userFor(req))return reply.code(401).send({success:false,error:{code:'UNAUTHORIZED'}});
    const query=(req.query||{}) as {q?:string};
    return {success:true,data:{...searchBrands(String(query.q||'').slice(0,80),100),stats:modelStats()}};
  });
  server.get('/api/v1/mobile/oem-models', async (req, reply) => {
    if(!userFor(req))return reply.code(401).send({success:false,error:{code:'UNAUTHORIZED'}});
    const q=(req.query||{}) as {brand?:string;q?:string;page?:string;limit?:string};
    if(String(q.brand||'').length>100||String(q.q||'').length>100)return reply.code(400).send({success:false,error:{code:'INVALID_QUERY'}});
    return {success:true,data:searchModels(q.brand||'',q.q||'',Number(q.page)||1,Number(q.limit)||40)};
  });
  server.get('/api/v1/mobile/firmware/releases', async (req, reply) => {
    if(!userFor(req))return reply.code(401).send({success:false,error:{code:'UNAUTHORIZED'}});
    const q=(req.query||{}) as {model?:string;q?:string;page?:string};
    if(String(q.model||'').length>100)return reply.code(400).send({success:false,error:{code:'INVALID_MODEL'}});
    return {success:true,data:getOtaVersions(q.model||'',String(q.q||'').slice(0,100),Number(q.page)||1)};
  });
  server.get('/api/v1/mobile/firmware/downloads', async (req, reply) => {
    if(!userFor(req))return reply.code(401).send({success:false,error:{code:'UNAUTHORIZED'}});
    return {success:true,data:{jobs:listFirmwareDownloads()}};
  });
  server.post('/api/v1/mobile/firmware/downloads', async (req, reply) => {
    const user=userFor(req);
    if(!user)return reply.code(401).send({success:false,error:{code:'UNAUTHORIZED'}});
    if(user.role!=='admin')return reply.code(403).send({success:false,error:{code:'ADMIN_ONLY'}});
    const body=req.body as {releaseId?:string;acceptedTerms?:boolean};
    if(typeof body?.releaseId!=='string'||!/^[a-f0-9]{64}$/.test(body.releaseId)||body.acceptedTerms!==true)
      return reply.code(400).send({success:false,error:{code:'RELEASE_OR_TERMS_REQUIRED'}});
    try{
      const job=createFirmwareDownload(body.releaseId);
      audit('MOBILE_FIRMWARE_DOWNLOAD_STARTED',user.id,null,{releaseId:body.releaseId,jobId:job.id},req.ip||'127.0.0.1');
      return reply.code(202).send({success:true,data:job});
    }catch(e){
      const msg=e instanceof Error?e.message:'DOWNLOAD_ERROR';
      return reply.code(msg==='RELEASE_NOT_FOUND'?404:409).send({success:false,error:{code:msg}});
    }
  });
  server.get('/api/v1/mobile/firmware/downloads/:id', async (req, reply) => {
    if(!userFor(req))return reply.code(401).send({success:false,error:{code:'UNAUTHORIZED'}});
    const {id}=req.params as {id:string};
    const job=/^fw-[a-f0-9-]{36}$/.test(id)?getFirmwareDownload(id):null;
    return job?{success:true,data:job}:reply.code(404).send({success:false,error:{code:'JOB_NOT_FOUND'}});
  });
  server.post('/api/v1/mobile/firmware/downloads/:id/cancel', async (req, reply) => {
    const user=userFor(req);
    if(!user)return reply.code(401).send({success:false,error:{code:'UNAUTHORIZED'}});
    if(user.role!=='admin')return reply.code(403).send({success:false,error:{code:'ADMIN_ONLY'}});
    const {id}=req.params as {id:string};
    const job=cancelFirmwareDownload(id);
    return job?{success:true,data:job}:reply.code(404).send({success:false,error:{code:'JOB_NOT_FOUND'}});
  });
  server.get('/api/v1/mobile/firmware/downloads/:id/file', async (req, reply) => {
    const user=userFor(req);
    if(!user)return reply.code(401).send({success:false,error:{code:'UNAUTHORIZED'}});
    if(user.role!=='admin')return reply.code(403).send({success:false,error:{code:'ADMIN_ONLY'}});
    const {id}=req.params as {id:string};
    const file=completedFirmwareFile(id);
    if(!file)return reply.code(404).send({success:false,error:{code:'FILE_NOT_READY'}});
    return reply.header('Content-Disposition','attachment; filename="'+file.filename+'"')
      .type('application/zip').send(fs.createReadStream(file.filePath));
  });

  // Honor 100 (MAA-AN00) priority: OTA announcements are not downloadable ROMs.
  // This endpoint only serves the genuine, SHA-256-verified Windows HonorSuite helper.
  const honor100SuitePath=process.env.JINGCANG_HONOR100_SUITE_FILE || '/app/data/oem/honor-100/HonorSuite_11.0.0.736.exe';
  const honor100SuiteSha256='1052aac09e9085d0f6fa989bd3cdb87d6fec8c431165568b8788e47291b29cea';
  const honor100Releases=[
    {version:'10.0.0.170',date:'2026-07-22',source:'https://club.honor.com/cn/thread-30306680-1-1.html'},
    {version:'10.0.0.150',date:'2026-04-14',source:'https://club.honor.com/thread-30151024-1-1.html'},
    {version:'10.0.0.135',date:'2026-03-12',source:'https://club.honor.com/cn/thread-30090600-1-1.html'}
  ];
  function officialSuiteAvailable(){
    try{
      const stat=fs.statSync(honor100SuitePath);
      if(!stat.isFile()||stat.size!==46523744)return false;
      return crypto.createHash('sha256').update(fs.readFileSync(honor100SuitePath)).digest('hex')===honor100SuiteSha256;
    }catch{return false}
  }
  // Return only resources verified for the requested manufacturer AND exact model.
  // Unknown OEM ROMs are never presented as downloadable Android emulator images.
  server.get('/api/v1/mobile/firmware/model-resources', async (req,reply)=>{
    if(!userFor(req))return reply.code(401).send({success:false,error:{code:'UNAUTHORIZED'}});
    const query=req.query as {brand?:unknown;model?:unknown;sku?:unknown};
    const brand=typeof query.brand==='string'?query.brand.trim().toLowerCase():'';
    const model=typeof query.model==='string'?query.model.trim():'';
    const sku=typeof query.sku==='string'?query.sku.trim().toUpperCase():'';
    if(!/^[a-z0-9-]{1,40}$/.test(brand)||!model||model.length>160||sku.length>100)
      return reply.code(400).send({success:false,error:{code:'INVALID_MODEL_SELECTION'}});
    const manufacturer=OEM_CATALOG.find(entry=>entry.id===brand);
    if(!manufacturer)return reply.code(404).send({success:false,error:{code:'UNKNOWN_MANUFACTURER'}});
    reply.header('Cache-Control','no-store');
    const support={url:manufacturer.sourceUrl,label:manufacturer.sourceLabel,type:manufacturer.sourceType};
    const generic={brand,model,status:'no_verified_firmware',hardwareModel:null as string|null,
      firmwareDownloadReady:false,officialVersions:[] as {version:string;date:string|null;source:string}[],
      tools:[] as {name:string;version:string;available:boolean;type:string;downloadUrl:string|null}[],
      support,note:'目前没有此机型已核验的官方完整固件直链或版本记录。请通过厂商官方渠道按型号、地区和构建版本查询。'};
    const isHonor100=brand==='honor'&&/^(?:HONOR\s*100|荣耀\s*100)$/i.test(model)&&(!sku||sku==='MAA-AN00');
    if(isHonor100){
      const suiteAvailable=officialSuiteAvailable();
      return {success:true,data:{...generic,status:'official_ota_records',hardwareModel:'MAA-AN00',
        officialVersions:honor100Releases.map(v=>({version:v.version,date:v.date,source:v.source})),
        tools:[{name:'荣耀手机助理',version:'11.0.0.736',available:suiteAvailable,
          type:'windows-assistant',downloadUrl:suiteAvailable?'/api/v1/mobile/firmware/honor100-suite':null}],
        support:{url:'https://www.honor.com/cn/support/products/mobile-phones/honor-100/',label:'荣耀 100 官方支持',type:'support'},
        note:'此记录仅适用于荣耀 100 标准版 MAA-AN00（Mia），不适用于荣耀 100 Pro。版本为已核实的历史官方发布记录；尚无可验证的完整 ROM 直链，当前不支持下载 ROM。'}};
    }
    if(brand==='google'){
      const ota=getOtaVersions(model,'',1,10);
      if(ota.total>0)return {success:true,data:{...generic,status:'official_ota_available',firmwareDownloadReady:true,
        officialVersions:ota.items.map(v=>({version:v.version,date:null,source:v.sourceUrl})),
        note:'发现 '+ota.total+' 条 Google 官方 OTA 清单记录（此处只显示部分），请在下方核对型号、地区和 Build 后下载。OTA 仅用于匹配真机，不是 AVD 镜像。'}};
    }
    return {success:true,data:generic};
  });

  server.get('/api/v1/mobile/firmware/honor100-priority', async (req,reply)=>{
    if(!userFor(req))return reply.code(401).send({success:false,error:{code:'UNAUTHORIZED'}});
    reply.header('Cache-Control','no-store');
    return {success:true,data:{
      model:'HONOR 100',hardwareModel:'MAA-AN00',codeName:'Mia',priority:true,
      officialVersions:honor100Releases,
      firmwareStatus:'OFFICIAL_OTA_ONLY_NO_VERIFIED_DIRECT_ROM',
      firmwareDownloadReady:false,
      source:'https://www.honor.com/cn/support/products/mobile-phones/honor-100/',
      suiteVersion:'11.0.0.736',suiteSha256:honor100SuiteSha256,
      suiteAvailable:officialSuiteAvailable()
    }};
  });
  server.get('/api/v1/mobile/firmware/honor100-suite', async (req,reply)=>{
    const user=userFor(req);
    if(!user)return reply.code(401).send({success:false,error:{code:'UNAUTHORIZED'}});
    if(user.role!=='admin')return reply.code(403).send({success:false,error:{code:'ADMIN_ONLY'}});
    if(!officialSuiteAvailable())return reply.code(404).send({success:false,error:{code:'OFFICIAL_SUITE_UNAVAILABLE'}});
    reply.header('Cache-Control','no-store');
    reply.header('Content-Disposition','attachment; filename="HonorSuite_11.0.0.736.exe"');
    return reply.type('application/octet-stream').send(fs.createReadStream(honor100SuitePath));
  });

  // ---- 节点注册 / 心跳 / 吊销（含端点登记与设备级断线回收）----
  server.post('/api/v1/mobile/nodes/enroll', async (req, reply) => {
    const user = userFor(req);
    if (!user) return reply.code(401).send({ success: false, error: { code: 'UNAUTHORIZED' } });
    if (user.role !== 'admin') return reply.code(403).send({ success: false, error: { code: 'ADMIN_ONLY' } });
    const body = req.body as { nodeId?: string; agentUrl?: string; agentToken?: string } | undefined;
    const nodeId = body?.nodeId;
    if (!nodeId || !/^[A-Za-z0-9._-]{1,80}$/.test(nodeId) || nodeId === LOCAL_NODE)
      return reply.code(400).send({ success: false, error: { code: 'INVALID_NODE_ID' } });
    if (db.prepare('SELECT node_id FROM mobile_node_credentials WHERE node_id = ?').get(nodeId))
      return reply.code(409).send({ success: false, error: { code: 'NODE_ALREADY_ENROLLED' } });
    // 跨节点调度：登记控制面可达端点与调用凭证（可选，Agent 也可通过心跳上报 agentUrl）
    if (body?.agentUrl !== undefined && body?.agentUrl !== '' && !validAgentUrl(body.agentUrl))
      return reply.code(400).send({ success: false, error: { code: 'INVALID_AGENT_URL' } });
    if (body?.agentToken !== undefined && body?.agentToken !== '' && !validAgentToken(body.agentToken))
      return reply.code(400).send({ success: false, error: { code: 'INVALID_AGENT_TOKEN' } });
    const credential = crypto.randomBytes(32).toString('hex');
    const digest = crypto.createHash('sha256').update(credential).digest('hex');
    db.prepare('INSERT INTO mobile_node_credentials(node_id,token_hash,created_at) VALUES(?,?,?)').run(
      nodeId,
      digest,
      new Date().toISOString()
    );
    if (body?.agentUrl) {
      router.upsertEndpoint(
        nodeId,
        body.agentUrl,
        body.agentToken ? router.encryptSecret(body.agentToken) : undefined
      );
    }
    audit('MOBILE_NODE_ENROLLED', user.id, null, { nodeId, routable: !!body?.agentUrl, byAdmin: user.username }, req.ip || '127.0.0.1');
    return reply.code(201).send({ success: true, data: { nodeId, credential, routable: !!body?.agentUrl } });
  });

  server.post('/api/v1/mobile/nodes/:id/heartbeat', async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!/^[A-Za-z0-9._-]{1,80}$/.test(id))
      return reply.code(400).send({ success: false, error: { code: 'INVALID_NODE_ID' } });
    const bearer = req.headers.authorization;
    if (!bearer || !/^Bearer [a-f0-9]{64}$/.test(bearer))
      return reply.code(401).send({ success: false, error: { code: 'UNAUTHORIZED' } });
    const tokenHash = crypto.createHash('sha256').update(bearer.slice(7)).digest('hex');
    const record = db
      .prepare('SELECT token_hash,revoked_at FROM mobile_node_credentials WHERE node_id=?')
      .get(id) as { token_hash: string; revoked_at: string | null } | undefined;
    if (!record || record.revoked_at || !crypto.timingSafeEqual(Buffer.from(record.token_hash, 'hex'), Buffer.from(tokenHash, 'hex')))
      return reply.code(401).send({ success: false, error: { code: 'UNAUTHORIZED' } });
    const body = req.body as {
      platform?: string;
      uptimeSeconds?: number;
      managedEmulatorCount?: number;
      startedAt?: string;
      agentUrl?: string;
      devices?: Array<{ id: string; kind: string; state: string; booted?: boolean }>;
    } | undefined;
    const platform = body?.platform;
    if (
      !platform ||
      !/^[a-z0-9._-]{1,32}$/i.test(platform) ||
      !Number.isSafeInteger(body?.uptimeSeconds) ||
      (body!.uptimeSeconds as number) < 0 ||
      !Number.isSafeInteger(body?.managedEmulatorCount) ||
      (body!.managedEmulatorCount as number) < 0
    )
      return reply.code(400).send({ success: false, error: { code: 'INVALID_HEARTBEAT' } });
    if (body?.agentUrl !== undefined && body?.agentUrl !== '' && !validAgentUrl(body.agentUrl))
      return reply.code(400).send({ success: false, error: { code: 'INVALID_AGENT_URL' } });
    if (
      body?.devices !== undefined &&
      (!Array.isArray(body.devices) ||
        body.devices.length > 100 ||
        body.devices.some(
          (x) =>
            !x ||
            typeof x.id !== 'string' ||
            !/^[a-zA-Z0-9._:-]{1,80}$/.test(x.id) ||
            !['android-emulator', 'android-real'].includes(x.kind) ||
            !['device', 'offline', 'unauthorized'].includes(x.state) ||
            typeof x.booted !== 'boolean'
        ))
    )
      return reply.code(400).send({ success: false, error: { code: 'INVALID_DEVICE_INVENTORY' } });
    if (body?.devices && new Set(body.devices.map((x) => x.id)).size !== body.devices.length)
      return reply.code(400).send({ success: false, error: { code: 'DUPLICATE_DEVICE_ID' } });
    const now = new Date().toISOString();
    const startedAt =
      typeof body?.startedAt === 'string' && !Number.isNaN(Date.parse(body.startedAt))
        ? new Date(body.startedAt).toISOString()
        : now;
    db.prepare(`INSERT INTO mobile_agent_nodes(node_id,platform,started_at,last_seen_at,uptime_seconds,managed_count)
      VALUES(?,?,?,?,?,?)
      ON CONFLICT(node_id) DO UPDATE SET platform=excluded.platform,started_at=excluded.started_at,
        last_seen_at=excluded.last_seen_at,uptime_seconds=excluded.uptime_seconds,managed_count=excluded.managed_count`)
      .run(id, platform, startedAt, now, body!.uptimeSeconds!, body!.managedEmulatorCount!);
    // 心跳上报控制面可达端点 → 节点可被跨节点调度
    if (body?.agentUrl) router.upsertEndpoint(id, body.agentUrl);
    if (body?.devices) {
      db.exec('BEGIN IMMEDIATE');
      try {
        db.prepare('DELETE FROM mobile_node_devices WHERE node_id=?').run(id);
        const insert = db.prepare('INSERT INTO mobile_node_devices(node_id,device_id,kind,state,booted,last_seen_at) VALUES(?,?,?,?,?,?)');
        for (const device of body.devices) insert.run(id, device.id, device.kind, device.state, device.booted ? 1 : 0, now);
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
      // Android 真机/模拟器断线检测：节点在线但设备从 ADB 清单消失或失效
      // → 安全释放该设备上的活动会话与租约，避免真机拔出后设备被"幽灵占用"。
      const reported = new Set(
        body.devices.filter((d) => d.state === 'device' && d.booted).map((d) => d.id)
      );
      const active = db
        .prepare("SELECT id, device_id, user_id FROM mobile_sessions WHERE node_id=? AND status='READY'")
        .all(id) as Array<{ id: string; device_id: string; user_id: string }>;
      for (const s of active) {
        if (!reported.has(s.device_id)) {
          const recoveredNow = sessionCore.recoverDeviceLease(id, s.device_id, '设备断线（ADB 清单消失或失效），会话已安全释放');
          if (recoveredNow) {
            // CORE-006 审计：真机/设备断线导致的安全释放（绑定会话所有者）
            audit('MOBILE_SESSION_LOST_DEVICE_OFFLINE', s.user_id, s.id, {
              sessionId: s.id,
              nodeId: id,
              deviceId: s.device_id,
              reason: '设备断线，会话已安全释放'
            }, req.ip || '127.0.0.1');
          }
        }
      }
    }
    return { success: true, data: { nodeId: id, lastSeenAt: now } };
  });

  server.post('/api/v1/mobile/nodes/:id/revoke', async (req, reply) => {
    const user = userFor(req);
    if (!user) return reply.code(401).send({ success: false, error: { code: 'UNAUTHORIZED' } });
    if (user.role !== 'admin') return reply.code(403).send({ success: false, error: { code: 'ADMIN_ONLY' } });
    const { id } = req.params as { id: string };
    if (!/^[A-Za-z0-9._-]{1,80}$/.test(id)) return reply.code(400).send({ success: false, error: { code: 'INVALID_NODE_ID' } });
    const result = db
      .prepare('UPDATE mobile_node_credentials SET revoked_at=? WHERE node_id=? AND revoked_at IS NULL')
      .run(new Date().toISOString(), id);
    if (result.changes > 0) {
      // CORE-006 审计：节点凭证撤销（撤销即失联隔离）
      audit('MOBILE_NODE_REVOKED', user.id, null, { nodeId: id, byAdmin: user.username }, req.ip || '127.0.0.1');
    }
    return { success: true, data: { revoked: result.changes > 0 } };
  });

  server.get('/api/v1/mobile/agent-health', async (req, reply) => {
    if (!userFor(req)) return reply.code(401).send({ success: false, error: { code: 'UNAUTHORIZED' } });
    try {
      const response = await localAgent('/health');
      if (!response.ok) throw new Error('AGENT_UNHEALTHY');
      const data = (await response.json()) as {
        nodeId?: string;
        platform?: string;
        startedAt?: string;
        uptimeSeconds?: number;
        managedEmulatorCount?: number;
      };
      const now = new Date().toISOString();
      if (typeof data.nodeId === 'string' && /^[A-Za-z0-9._-]{1,80}$/.test(data.nodeId)) {
        db.prepare(`INSERT INTO mobile_agent_nodes(node_id,platform,started_at,last_seen_at,uptime_seconds,managed_count)
          VALUES(?,?,?,?,?,?) ON CONFLICT(node_id) DO UPDATE SET platform=excluded.platform,started_at=excluded.started_at,
          last_seen_at=excluded.last_seen_at,uptime_seconds=excluded.uptime_seconds,managed_count=excluded.managed_count`)
          .run(
            data.nodeId,
            String(data.platform || 'unknown').slice(0, 32),
            String(data.startedAt || now),
            now,
            Math.max(0, Math.floor(data.uptimeSeconds || 0)),
            Math.max(0, Math.floor(data.managedEmulatorCount || 0))
          );
      }
      return { success: true, data: { ...data, reachable: true, checkedAt: now } };
    } catch {
      return reply.code(503).send({ success: false, error: { code: 'AGENT_OFFLINE' } });
    }
  });

  server.get('/api/v1/mobile/nodes', async (req, reply) => {
    if (!userFor(req)) return reply.code(401).send({ success: false, error: { code: 'UNAUTHORIZED' } });
    const now = Date.now();
    const rows = db
      .prepare(`SELECT n.node_id,n.platform,n.started_at,n.last_seen_at,n.uptime_seconds,n.managed_count,n.agent_url,c.revoked_at,
        (SELECT COUNT(*) FROM mobile_node_devices d WHERE d.node_id=n.node_id) AS device_count
        FROM mobile_agent_nodes n LEFT JOIN mobile_node_credentials c ON c.node_id=n.node_id
        ORDER BY n.last_seen_at DESC`)
      .all() as Array<{
        node_id: string;
        platform: string;
        started_at: string;
        last_seen_at: string;
        uptime_seconds: number;
        managed_count: number;
        agent_url: string | null;
        revoked_at: string | null;
        device_count: number;
      }>;
    return {
      success: true,
      data: {
        nodes: rows.map(({ revoked_at, agent_url, ...row }) => {
          const online = !revoked_at && now - Date.parse(row.last_seen_at) < 45000;
          return {
            ...row,
            online,
            revoked: !!revoked_at,
            routable: online && !!agent_url && !revoked_at
          };
        }),
        staleAfterMs: 45000
      }
    };
  });

  server.get('/api/v1/mobile/node-devices', async (req, reply) => {
    const user = userFor(req);
    if (!user) return reply.code(401).send({ success: false, error: { code: 'UNAUTHORIZED' } });
    // Default is the current inventory, not the historical rows left by test/offline nodes.
    // An admin can explicitly request offline records for troubleshooting.
    const query = req.query as { includeOffline?: string };
    const includeOffline = query?.includeOffline === '1' && user.role === 'admin';
    const now = Date.now();
    const rows = db
      .prepare(`SELECT d.node_id,d.device_id,d.kind,d.state,d.booted,d.last_seen_at,n.last_seen_at AS node_seen_at,
        n.agent_url, c.revoked_at
        FROM mobile_node_devices d JOIN mobile_agent_nodes n ON n.node_id=d.node_id
        LEFT JOIN mobile_node_credentials c ON c.node_id=d.node_id ORDER BY d.node_id,d.device_id`)
      .all() as Array<{
        node_id: string;
        device_id: string;
        kind: string;
        state: string;
        booted: number;
        last_seen_at: string;
        node_seen_at: string;
        agent_url: string | null;
        revoked_at: string | null;
      }>;
    const busy = new Set(
      (
        db.prepare("SELECT node_id || ':' || device_id AS key FROM device_leases WHERE released_at IS NULL").all() as Array<{
          key: string;
        }>
      ).map((s) => s.key)
    );
    return {
      success: true,
      data: {
        devices: rows.filter((d) => includeOffline || (!d.revoked_at && now - Date.parse(d.node_seen_at) < 45000)).map((d) => {
          const online = !d.revoked_at && now - Date.parse(d.node_seen_at) < 45000;
          const routable = online && !!d.agent_url && !d.revoked_at;
          return {
            nodeId: d.node_id,
            id: d.device_id,
            kind: d.kind,
            state: d.state,
            booted: !!d.booted,
            online,
            routable,
            // Android 真机/模拟器已纳入可调度设备池：节点在线、设备可用、无占用租约即可分配
            available: routable && d.state === 'device' && !!d.booted && !busy.has(d.node_id + ':' + d.device_id),
            leased: busy.has(d.node_id + ':' + d.device_id)
          };
        }),
        hiddenOfflineCount: includeOffline ? 0 : rows.filter((d) => !!d.revoked_at || now - Date.parse(d.node_seen_at) >= 45000).length
      }
    };
  });

  // ---- 多节点设备池（含 Android 真机）----
  server.get('/api/v1/mobile/devices', async (req, reply) => {
    if (!userFor(req)) return reply.code(401).send({ success: false, error: { code: 'UNAUTHORIZED' } });
    sessionCore.expireIdleSessions();
    const busy = new Set(
      (
        db.prepare("SELECT node_id || ':' || device_id AS key FROM mobile_sessions WHERE status='READY'").all() as Array<{
          key: string;
        }>
      ).map((s) => s.key)
    );
    // 优先列出已登记端点的在线节点；无任何节点时回退到本机（向后兼容）
    const nodeIds = router.routableNodeIds();
    if (!nodeIds.length && router.hasNode(LOCAL_NODE)) nodeIds.push(LOCAL_NODE);
    if (!nodeIds.length) {
      return { success: true, data: { status: 'offline', devices: [] } };
    }
    const devices: any[] = [];
    let anyReachable = false;
    for (const nodeId of nodeIds) {
      try {
        const result = await agent(nodeId, '/devices');
        if (!result.ok) continue;
        anyReachable = true;
        const payload = (await result.json()) as {
          devices: Array<{ id: string; kind: string; state: string; booted?: boolean; model?: string; osVersion?: string }>;
        };
        for (const d of payload.devices) {
          devices.push({
            ...d,
            nodeId,
            available: d.state === 'device' && d.booted === true && !busy.has(nodeId + ':' + d.id),
            leased: busy.has(nodeId + ':' + d.id)
          });
        }
      } catch {
        // 单节点不可达不影响其它节点聚合
      }
    }
    return {
      success: true,
      data: { status: anyReachable ? 'online' : 'offline', devices }
    };
  });

  server.get('/api/v1/mobile/capabilities', async (req, reply) => {
    if (!userFor(req)) return reply.code(401).send({ success: false, error: { code: 'UNAUTHORIZED' } });
    try {
      const response = await localAgent('/capabilities');
      if (!response.ok) throw Error('CAPABILITIES_UNAVAILABLE');
      return { success: true, data: await response.json() };
    } catch {
      return reply.code(503).send({ success: false, error: { code: 'AGENT_OFFLINE' } });
    }
  });

  server.get('/api/v1/mobile/system-images', async (req, reply) => {
    if (!userFor(req)) return reply.code(401).send({ success: false, error: { code: 'AGENT_OFFLINE' } });
    try {
      const response = await localAgent('/system-images');
      if (!response.ok) throw Error('IMAGES_UNAVAILABLE');
      return { success: true, data: await response.json() };
    } catch {
      return reply.code(503).send({ success: false, error: { code: 'AGENT_OFFLINE' } });
    }
  });

  server.get('/api/v1/mobile/system-images/catalog', async (req, reply) => {
    const user=userFor(req);
    if(!user)return reply.code(401).send({success:false,error:{code:'UNAUTHORIZED'}});
    try{
      const response=await localAgent('/system-images/catalog'+((req.query as {refresh?:string})?.refresh==='1'?'?refresh=1':''));
      const data=await response.json();
      return reply.code(response.status).send(response.ok?{success:true,data}:{success:false,error:data});
    }catch{return reply.code(503).send({success:false,error:{code:'OFFICIAL_CATALOG_UNAVAILABLE'}});}
  });
  server.get('/api/v1/mobile/system-images/licenses', async (req,reply)=>{
    const user=userFor(req);
    if(!user)return reply.code(401).send({success:false,error:{code:'UNAUTHORIZED'}});
    if(user.role!=='admin')return reply.code(403).send({success:false,error:{code:'ADMIN_ONLY'}});
    try{
      const response=await localAgent('/system-images/licenses');
      const data=await response.json();
      return reply.code(response.status).send(response.ok?{success:true,data}:{success:false,error:data});
    }catch{return reply.code(503).send({success:false,error:{code:'LICENSE_STATUS_UNAVAILABLE'}});}
  });
  server.post('/api/v1/mobile/system-images/licenses/accept', async (req,reply)=>{
    const user=userFor(req);
    if(!user)return reply.code(401).send({success:false,error:{code:'UNAUTHORIZED'}});
    if(user.role!=='admin')return reply.code(403).send({success:false,error:{code:'ADMIN_ONLY'}});
    const acceptedTerms=(req.body as {acceptedTerms?:unknown})?.acceptedTerms;
    if(acceptedTerms!==true)return reply.code(400).send({success:false,error:{code:'SDK_LICENSE_CONSENT_REQUIRED'}});
    try{
      const response=await localAgent('/system-images/licenses/accept',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({acceptedTerms:true})});
      const data=await response.json();
      if(response.ok)audit('mobile.sdk.licenses.accepted',user.id,null,{status:data.licenses?.status,pending:data.licenses?.pending},req.ip);
      return reply.code(response.status).send(response.ok?{success:true,data}:{success:false,error:data});
    }catch{return reply.code(503).send({success:false,error:{code:'LICENSE_ACCEPT_FAILED'}});}
  });

  server.get('/api/v1/mobile/system-images/download', async (req, reply) => {
    if(!userFor(req))return reply.code(401).send({success:false,error:{code:'UNAUTHORIZED'}});
    try{
      const response=await localAgent('/system-images/download');
      const data=await response.json();
      return reply.code(response.status).send(response.ok?{success:true,data}:{success:false,error:data});
    }catch{return reply.code(503).send({success:false,error:{code:'AGENT_OFFLINE'}});}
  });
  server.post('/api/v1/mobile/system-images/download', async (req, reply) => {
    const user=userFor(req);
    if(!user)return reply.code(401).send({success:false,error:{code:'UNAUTHORIZED'}});
    if(user.role!=='admin')return reply.code(403).send({success:false,error:{code:'ADMIN_ONLY'}});
    const packageId=(req.body as {packageId?:unknown})?.packageId;
    if(typeof packageId!=='string'||!/^system-images;android-([1-9][0-9]?);(default|google_apis|google_apis_playstore);(x86|x86_64|arm64-v8a)$/.test(packageId))
      return reply.code(400).send({success:false,error:{code:'INVALID_OFFICIAL_IMAGE'}});
    try{
      const response=await localAgent('/system-images/download',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({packageId})});
      const data=await response.json();
      if(response.ok)audit('mobile.image.download',user.id,null,{packageId},req.ip);
      return reply.code(response.status).send(response.ok?{success:true,data}:{success:false,error:data});
    }catch{return reply.code(503).send({success:false,error:{code:'AGENT_OFFLINE'}});}
  });

  server.post('/api/v1/mobile/system-images/remove', async (req, reply) => {
    const user=userFor(req);
    if(!user)return reply.code(401).send({success:false,error:{code:'UNAUTHORIZED'}});
    if(user.role!=='admin')return reply.code(403).send({success:false,error:{code:'ADMIN_ONLY'}});
    const packageId=(req.body as {packageId?:unknown})?.packageId;
    if(typeof packageId!=='string'||!/^system-images;android-([1-9][0-9]?);(default|google_apis|google_apis_playstore);(x86|x86_64|arm64-v8a)$/.test(packageId)||Number(packageId.split(';')[1]?.slice(8))<19)
      return reply.code(400).send({success:false,error:{code:'INVALID_OFFICIAL_IMAGE'}});
    try{
      const response=await localAgent('/system-images/remove',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({packageId})});
      const data=await response.json();
      if(response.ok)audit('mobile.image.remove',user.id,null,{packageId},req.ip);
      return reply.code(response.status).send(response.ok?{success:true,data}:{success:false,error:data});
    }catch{return reply.code(503).send({success:false,error:{code:'AGENT_OFFLINE'}});}
  });

  server.get('/api/v1/mobile/profiles', async (req, reply) => {
    if (!userFor(req)) return reply.code(401).send({ success: false, error: { code: 'UNAUTHORIZED' } });
    try {
      const response = await localAgent('/profiles');
      if (!response.ok) throw Error('PROFILES_UNAVAILABLE');
      return { success: true, data: await response.json() };
    } catch {
      return reply.code(503).send({ success: false, error: { code: 'AGENT_OFFLINE' } });
    }
  });

  server.post('/api/v1/mobile/profiles/create', async (req, reply) => {
    const user = userFor(req);
    if (!user) return reply.code(401).send({ success: false });
    if (user.role !== 'admin') return reply.code(403).send({ success: false, error: { code: 'ADMIN_ONLY' } });
    const body = req.body as { apiLevel?: number; imageId?: string };
    const match=typeof body?.imageId==='string'?/^system-images;android-([1-9][0-9]?);(default|google_apis|google_apis_playstore);(x86|x86_64|arm64-v8a)$/.exec(body.imageId):null;
    if(!match||Number(match[1])<17||Number(match[1])!==body.apiLevel)return reply.code(400).send({success:false,error:{code:'INVALID_OFFICIAL_IMAGE'}});
    try {
      const response = await localAgent('/profiles/create', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ apiLevel: body.apiLevel, imageId:body.imageId }) });
      const result = await response.json();
      return reply.code(response.status).send(response.ok ? { success: true, data: result } : { success: false, error: result });
    } catch {
      return reply.code(503).send({ success: false, error: { code: 'AGENT_OFFLINE' } });
    }
  });

  server.post('/api/v1/mobile/profiles/:id/delete', async (req, reply) => {
    const user = userFor(req);
    if (!user) return reply.code(401).send({ success: false });
    if (user.role !== 'admin') return reply.code(403).send({ success: false, error: { code: 'ADMIN_ONLY' } });
    const { id } = req.params as { id: string };
    if (!/^JingCang_Test_API[0-9]{2,3}_(?:(?:default|google_apis|google_apis_playstore)_)?(?:x86|x86_64|arm64-v8a)$/.test(id)&&!/^JingCang_Samsung_galaxy-(?:s25-ultra|s24-ultra|a55|z-fold6)_API[0-9]{2}_(?:default|google_apis|google_apis_playstore)_(?:x86|x86_64)$/.test(id))
      return reply.code(400).send({ success: false, error: { code: 'INVALID_MANAGED_AVD' } });
    try {
      const response = await localAgent('/profiles/' + id + '/delete', { method: 'POST' });
      const result = await response.json();
      return reply.code(response.status).send(response.ok ? { success: true, data: result } : { success: false, error: result });
    } catch {
      return reply.code(503).send({ success: false, error: { code: 'AGENT_OFFLINE' } });
    }
  });

  server.post('/api/v1/mobile/profiles/:id/:operation', async (req, reply) => {
    const user = userFor(req);
    if (!user) return reply.code(401).send({ success: false });
    if (user.role !== 'admin') return reply.code(403).send({ success: false, error: { code: 'ADMIN_ONLY' } });
    const { id, operation } = req.params as { id: string; operation: string };
    if (!/^[A-Za-z0-9._-]{1,80}$/.test(id) || !['start', 'stop'].includes(operation))
      return reply.code(400).send({ success: false, error: { code: 'INVALID_REQUEST' } });
    if (operation === 'stop') {
      // Guard the actual serial of this AVD, not the old hard-coded emulator-5580.
      // Starting another AVD on a different free port must not disturb existing leases.
      sessionCore.expireIdleSessions();
      try {
        const profilesResponse = await localAgent('/profiles');
        if (!profilesResponse.ok) throw Error('PROFILES_UNAVAILABLE');
        const info = await profilesResponse.json() as { profiles?: Array<{ id: string; lifecycle?: { serial?: string } }> };
        const serial = info.profiles?.find(p => p.id === id)?.lifecycle?.serial;
        if (serial) {
          const inUse = db.prepare("SELECT id FROM mobile_sessions WHERE node_id=? AND device_id=? AND status IN ('READY','ALLOCATING','BOOTING') LIMIT 1").get(LOCAL_NODE, serial);
          if (inUse) return reply.code(409).send({ success: false, error: { code: 'DEVICE_BUSY' } });
        }
      } catch {
        return reply.code(503).send({ success: false, error: { code: 'AGENT_OFFLINE' } });
      }
    }
    try {
      const response = await localAgent('/profiles/' + encodeURIComponent(id) + '/' + operation, { method: 'POST' });
      const result = await response.json();
      return reply.code(response.status).send(response.ok ? { success: true, data: result } : { success: false, error: result });
    } catch {
      return reply.code(503).send({ success: false, error: { code: 'AGENT_OFFLINE' } });
    }
  });

  // ---- 会话生命周期（统一 Session Core + Lease，跨节点调度）----
  server.get('/api/v1/mobile/sessions', async (req, reply) => {
    const user = userFor(req);
    if (!user) return reply.code(401).send({ success: false });
    const rows = sessionCore.listSessions(user.id, user.role === 'admin');
    return { success: true, data: rows };
  });

  server.post('/api/v1/mobile/sessions', async (req, reply) => {
    const user = userFor(req);
    if (!user) return reply.code(401).send({ success: false });
    const data = req.body as { deviceId?: string; nodeId?: string; mode?: string; startUrl?: string };
    if (!data || !/^[\w.:-]{1,80}$/.test(data.deviceId || '') || !['phone', 'browser'].includes(data.mode || ''))
      return reply.code(400).send({ success: false, error: { code: 'INVALID_REQUEST' } });
    // 跨节点调度：允许指定任意已登记端点且离线的节点（默认 windows-local-dev）
    const nodeId = typeof data.nodeId === 'string' && data.nodeId !== '' ? data.nodeId : LOCAL_NODE;
    if (!/^[A-Za-z0-9._-]{1,80}$/.test(nodeId) || !router.hasNode(nodeId))
      return reply.code(409).send({ success: false, error: { code: 'NODE_NOT_ROUTABLE' } });
    // 本机节点仅需端点配置即可调度；远程节点要求心跳在线（避免调度到失联节点）
    const reachable = nodeId === LOCAL_NODE || router.isOnline(nodeId);
    if (!reachable)
      return reply.code(409).send({ success: false, error: { code: 'NODE_OFFLINE' } });
    try {
      const response = await agent(nodeId, '/devices');
      if (!response.ok) throw Error('AGENT_OFFLINE');
      const info = (await response.json()) as { devices: Array<{ id: string; kind: string; state: string; booted?: boolean }> };
      const targetDevice = info.devices.find((d) => d.id === data.deviceId);
      if (!targetDevice || targetDevice.state !== 'device' || !targetDevice.booted)
        return reply.code(409).send({ success: false, error: { code: 'DEVICE_UNAVAILABLE' } });
      // CORE-002：移动设备访问策略校验（EMULATOR_ONLY 用户禁止越权控制 Android 真机）
      const access = auth.checkMobileDeviceAccess(user.id, targetDevice.kind || 'android-emulator');
      if (!access.permitted) {
        return reply.code(403).send({ success: false, error: { code: 'DEVICE_POLICY_DENIED', message: access.reason } });
      }

      const { id, leaseId } = sessionCore.createSession({
        userId: user.id,
        deviceId: data.deviceId!,
        nodeId,
        mode: data.mode as 'phone' | 'browser',
        startUrl: data.startUrl,
        durationMinutes: 60
      });

      if (data.mode === 'browser') {
        try {
          const url = new URL(data.startUrl || 'https://example.com');
          if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw Error('INVALID_URL');
          const started = await agent(nodeId, '/devices/' + encodeURIComponent(data.deviceId!) + '/action', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ type: 'navigate', url: url.href })
          });
          if (!started.ok) throw Error('CHROME_LAUNCH_FAILED');
        } catch (e) {
          sessionCore.fail(id, 'CHROME_LAUNCH_FAILED', String((e as Error).message));
          throw e;
        }
      }
      // 状态机：ALLOCATING → BOOTING → READY
      sessionCore.markBooting(id);
      sessionCore.markReady(id);

      const viewerTokenStr = viewerToken.issue({
        sub: user.id,
        sid: id,
        did: data.deviceId!,
        lid: leaseId,
        node: nodeId,
        mode: data.mode as 'phone' | 'browser'
      });
      db.prepare('UPDATE mobile_sessions SET viewer_token_hash = ? WHERE id = ?').run(
        viewerToken.digest(viewerTokenStr),
        id
      );

      // CORE-006 审计：移动会话创建（含设备形态与节点归属）
      audit('MOBILE_SESSION_CREATED', user.id, id, {
        sessionId: id,
        deviceId: data.deviceId,
        nodeId,
        deviceKind: targetDevice.kind,
        mode: data.mode,
        byUser: user.username
      }, req.ip || '127.0.0.1');

      return reply.code(201).send({
        success: true,
        data: {
          id,
          deviceId: data.deviceId,
          nodeId,
          mode: data.mode,
          status: 'READY',
          leaseId,
          viewerToken: viewerTokenStr
        }
      });
    } catch (e: any) {
      return reply.code(409).send({ success: false, error: { code: 'DEVICE_BUSY_OR_OFFLINE', message: String(e.message) } });
    }
  });

  async function owner(req: any, reply: any) {
    const user = userFor(req);
    if (!user) {
      reply.code(401).send({ success: false });
      return null;
    }
    const { id } = req.params as { id: string };
    const row = db.prepare('SELECT * FROM mobile_sessions WHERE id=?').get(id) as any;
    if (!row) {
      reply.code(404).send({ success: false });
      return null;
    }
    if (row.user_id !== user.id && user.role !== 'admin') {
      reply.code(403).send({ success: false });
      return null;
    }
    // 跨节点动态路由：会话归属节点必须可被 NodeRouter 解析（端点+凭证），
    // 否则拒绝设备操作，避免误转发到其他节点或不可信主机。
    if (!router.hasNode(row.node_id)) {
      reply.code(409).send({ success: false, error: { code: 'NODE_NOT_ROUTABLE' } });
      return null;
    }
    // 可选 Viewer Token 校验（CORE-004）：绑定四元组
    const vt = (req.query as any)?.vt as string | undefined;
    if (vt) {
      const claims = viewerToken.verify(vt);
      if (!claims || claims.sid !== id || claims.did !== row.device_id || claims.lid !== row.lease_id) {
        reply.code(401).send({ success: false, error: { code: 'INVALID_VIEWER_TOKEN' } });
        return null;
      }
    }
    return row;
  }

  server.post('/api/v1/mobile/sessions/:id/heartbeat', async (req, reply) => {
    const row = await owner(req, reply);
    if (!row) return;
    if (!sessionCore.isLeaseActive(row.id, row.node_id, row.device_id, row.user_id))
      return reply.code(409).send({ success: false, error: { code: 'SESSION_NOT_READY' } });
    sessionCore.touch(row.id);
    return { success: true, data: { id: row.id, status: 'READY', heartbeatIntervalMs: 30000 } };
  });

  server.delete('/api/v1/mobile/sessions/:id', async (req, reply) => {
    const row = await owner(req, reply);
    if (!row) return;
    const user = userFor(req);
    sessionCore.terminate(row.id);
    // CORE-006 审计：移动会话主动终止
    audit('MOBILE_SESSION_TERMINATED', row.user_id, row.id, {
      sessionId: row.id,
      deviceId: row.device_id,
      nodeId: row.node_id,
      terminatedBy: user?.username || 'unknown'
    }, req.ip || '127.0.0.1');
    return { success: true };
  });

  server.get('/api/v1/mobile/sessions/:id/stream', async (req, reply) => {
    const row = await owner(req, reply);
    if (!row) return;
    if (row.status !== 'READY') return reply.code(409).send({ success: false, error: { code: 'SESSION_NOT_READY' } });
    const boundary = 'jingcang-frame';
    // Keep at most approximately one PNG frame of writable buffering.
    // A megabyte queue could put several old screenshots ahead of live input feedback.
    const output = new PassThrough({ highWaterMark: 256 * 1024 });
    let closed = false;
    const stop = () => {
      closed = true;
      output.end();
    };
    reply.raw.on('close', stop);
    reply.header('Content-Type', 'multipart/x-mixed-replace; boundary=' + boundary);
    reply.header('Cache-Control', 'no-store, no-cache, must-revalidate');
    reply.header('X-Accel-Buffering', 'no');
    reply.header('Connection', 'keep-alive');
    reply.send(output);
    void (async () => {
      const deadline = Date.now() + 100000;
      while (!closed && Date.now() < deadline) {
        if (!sessionCore.isLeaseActive(row.id, row.node_id, row.device_id, row.user_id)) break;
        try {
          const shot = await agent(row.node_id, '/devices/' + encodeURIComponent(row.device_id) + '/screenshot');
          if (!shot.ok) break;
          const buffer = Buffer.from(await shot.arrayBuffer());
          if (buffer.length < 8 || buffer.length > 12 * 1024 * 1024) break;
          if (closed || !sessionCore.isLeaseActive(row.id, row.node_id, row.device_id, row.user_id)) break;
          const chunk = Buffer.concat([
            Buffer.from('--' + boundary + '\r\nContent-Type: image/png\r\nContent-Length: ' + buffer.length + '\r\n\r\n'),
            buffer,
            Buffer.from('\r\n')
          ]);
          if (!output.write(chunk)) await new Promise<void>((resolve) => output.once('drain', resolve));
          sessionCore.touch(row.id);
        } catch {
          break;
        }
        // Capture already takes time; avoid an additional 550 ms of idle latency per frame.
        // A short pacing delay bounds CPU/ADB load while keeping interactive MJPEG responsive.
        if (!closed) await new Promise((resolve) => setTimeout(resolve, 45));
      }
      if (!closed) output.end();
    })();
    return reply;
  });

  server.get('/api/v1/mobile/sessions/:id/h264', async (req, reply) => {
    const row = await owner(req, reply);
    if (!row) return;
    if (row.status !== 'READY') return reply.code(409).send({ success: false, error: { code: 'SESSION_NOT_READY' } });
    const endpoint = router.resolve(row.node_id);
    if (!endpoint) return reply.code(409).send({ success: false, error: { code: 'NODE_NOT_ROUTABLE' } });
    const controller = new AbortController();
    let upstream: Response;
    try {
      upstream = await fetch(new URL('/devices/' + encodeURIComponent(row.device_id) + '/h264', endpoint.agentUrl + '/'), {
        headers: { Authorization: 'Bearer ' + endpoint.agentToken },
        signal: controller.signal
      });
      if (!upstream.ok || !upstream.body) {
        controller.abort();
        return reply.code(503).send({ success: false, error: { code: 'H264_UNAVAILABLE' } });
      }
    } catch {
      controller.abort();
      return reply.code(503).send({ success: false, error: { code: 'AGENT_OFFLINE' } });
    }
    reply.hijack();
    const raw = reply.raw;
    raw.writeHead(200, { 'Content-Type': 'video/h264', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no', 'X-Content-Type-Options': 'nosniff' });
    raw.on('close', () => controller.abort());
    const leaseMonitor = setInterval(() => {
      if (!sessionCore.isLeaseActive(row.id, row.node_id, row.device_id, row.user_id)) controller.abort();
    }, 1000);
    const reader = upstream.body.getReader();
    try {
      while (!raw.destroyed && sessionCore.isLeaseActive(row.id, row.node_id, row.device_id, row.user_id)) {
        const item = await reader.read();
        if (item.done || !sessionCore.isLeaseActive(row.id, row.node_id, row.device_id, row.user_id)) break;
        if (!raw.write(Buffer.from(item.value))) await new Promise<void>((resolve) => raw.once('drain', resolve));
      }
    } catch {
      /* Client disconnected, revoked lease or Agent stopped. */
    } finally {
      clearInterval(leaseMonitor);
      controller.abort();
      void reader.cancel().catch(() => {});
      if (!raw.destroyed) raw.end();
    }
  });

  server.get('/api/v1/mobile/sessions/:id/screenshot', async (req, reply) => {
    const row = await owner(req, reply);
    if (!row) return;
    if (row.status !== 'READY') return reply.code(409).send({ success: false });
    try {
      const response = await agent(row.node_id, '/devices/' + encodeURIComponent(row.device_id) + '/screenshot');
      if (!response.ok) throw Error('SCREENSHOT_FAILED');
      sessionCore.touch(row.id);
      reply.header('Cache-Control', 'no-store').type('image/png');
      return reply.send(Buffer.from(await response.arrayBuffer()));
    } catch {
      return reply.code(503).send({ success: false, error: { code: 'AGENT_OFFLINE' } });
    }
  });

  // ---- 会话产物归档（CORE-005）：截图按会话隔离落盘、SHA-256 校验、过期清理 ----
  server.post('/api/v1/mobile/sessions/:id/screenshots', async (req, reply) => {
    const row = await owner(req, reply);
    if (!row) return;
    if (row.status !== 'READY') return reply.code(409).send({ success: false, error: { code: 'SESSION_NOT_READY' } });
    try {
      const response = await agent(row.node_id, '/devices/' + encodeURIComponent(row.device_id) + '/screenshot');
      if (!response.ok) throw Error('SCREENSHOT_FAILED');
      const buffer = Buffer.from(await response.arrayBuffer());
      const record = mobileArtifacts.archiveScreenshot({
        sessionId: row.id,
        nodeId: row.node_id,
        deviceId: row.device_id,
        userId: row.user_id,
        buffer
      });
      sessionCore.touch(row.id);
      // CORE-006 审计：产物归档
      audit('MOBILE_ARTIFACT_ARCHIVED', row.user_id, row.id, {
        artifactId: record.id,
        sessionId: row.id,
        deviceId: row.device_id,
        nodeId: row.node_id,
        type: record.type,
        sizeBytes: record.sizeBytes
      }, req.ip || '127.0.0.1');
      return reply.code(201).send({ success: true, data: record });
    } catch (e: any) {
      return reply.code(503).send({ success: false, error: { code: e?.code || 'ARCHIVE_FAILED', message: String(e?.message || e) } });
    }
  });

  server.get('/api/v1/mobile/sessions/:id/screenshots', async (req, reply) => {
    const row = await owner(req, reply);
    if (!row) return;
    return { success: true, data: { artifacts: mobileArtifacts.listBySession(row.id) } };
  });

  server.get('/api/v1/mobile/sessions/:id/screenshots/:artifactId', async (req, reply) => {
    const row = await owner(req, reply);
    if (!row) return;
    const user = userFor(req);
    const { artifactId } = req.params as { artifactId: string };
    if (!/^mshot-[a-f0-9-]{1,80}$/.test(artifactId)) return reply.code(400).send({ success: false });
    const file = mobileArtifacts.readFile(artifactId, row.user_id, user?.role === 'admin');
    if (!file) return reply.code(404).send({ success: false });
    reply.header('Cache-Control', 'no-store').type('image/png');
    reply.header('Content-Disposition', 'attachment; filename="' + artifactId + '.png"');
    return reply.send(file.buffer);
  });

  server.get('/api/v1/mobile/sessions/:id/apps', async (req, reply) => {
    const row = await owner(req, reply);
    if (!row) return;
    if (row.status !== 'READY') return reply.code(409).send({ success: false });
    try {
      const response = await agent(row.node_id, '/devices/' + encodeURIComponent(row.device_id) + '/apps');
      if (!response.ok) throw Error('APP_LIST_FAILED');
      sessionCore.touch(row.id);
      return { success: true, data: await response.json() };
    } catch {
      return reply.code(503).send({ success: false, error: { code: 'AGENT_OFFLINE' } });
    }
  });

  // Read-only inventory of browsers actually installed on the leased device.
  server.get('/api/v1/mobile/sessions/:id/browsers', async (req, reply) => {
    const row = await owner(req, reply);
    if (!row) return;
    if (row.status !== 'READY') return reply.code(409).send({ success: false, error: { code: 'SESSION_NOT_READY' } });
    try {
      const response = await agent(row.node_id, '/devices/' + encodeURIComponent(row.device_id) + '/browsers');
      if (!response.ok) return reply.code(response.status).send({ success: false, error: { code: 'BROWSER_DISCOVERY_FAILED' } });
      sessionCore.touch(row.id);
      reply.header('Cache-Control', 'no-store');
      return { success: true, data: await response.json() };
    } catch {
      return reply.code(503).send({ success: false, error: { code: 'AGENT_OFFLINE' } });
    }
  });

  server.post(
    '/api/v1/mobile/sessions/:id/install',
    { bodyLimit: 140 * 1024 * 1024 },
    async (req, reply) => {
      const row = await owner(req, reply);
      if (!row) return;
      if (row.status !== 'READY') return reply.code(409).send({ success: false });
      const payload = req.body as { base64?: unknown };
      if (typeof payload?.base64 !== 'string' || payload.base64.length > Math.ceil(100 * 1024 * 1024 / 3) * 4 || payload.base64.length < 100)
        return reply.code(400).send({ success: false, error: { code: 'INVALID_APK' } });
      try {
        const response = await agent(row.node_id, '/devices/' + encodeURIComponent(row.device_id) + '/install', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ base64: payload.base64 })
        });
        if (!response.ok) return reply.code(response.status).send({ success: false, error: { code: 'INSTALL_FAILED' } });
        sessionCore.touch(row.id);
        return { success: true, data: await response.json() };
      } catch {
        return reply.code(503).send({ success: false, error: { code: 'AGENT_OFFLINE' } });
      }
    }
  );

  server.post('/api/v1/mobile/sessions/:id/automation', async (req, reply) => {
    const row = await owner(req, reply);
    if (!row) return;
    if (row.status !== 'READY') return reply.code(409).send({ success: false, error: { code: 'SESSION_NOT_READY' } });
    if (row.mode !== 'browser') return reply.code(400).send({ success: false, error: { code: 'BROWSER_MODE_REQUIRED' } });
    try {
      const response = await agent(row.node_id, '/devices/' + encodeURIComponent(row.device_id) + '/automation', { method: 'POST' });
      const result = await response.json();
      if (!response.ok) return reply.code(response.status).send({ success: false, error: { code: 'AUTOMATION_FAILED', message: String(result.message || '').slice(0, 350) } });
      sessionCore.touch(row.id);
      return { success: true, data: result };
    } catch {
      return reply.code(503).send({ success: false, error: { code: 'AGENT_OFFLINE' } });
    }
  });

  server.post('/api/v1/mobile/sessions/:id/actions', async (req, reply) => {
    const row = await owner(req, reply);
    if (!row) return;
    if (row.status !== 'READY') return reply.code(409).send({ success: false });
    try {
      const result = await agent(row.node_id, '/devices/' + encodeURIComponent(row.device_id) + '/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(req.body)
      });
      if (!result.ok) return reply.code(result.status).send({ success: false, error: { code: 'ACTION_REJECTED' } });
      sessionCore.touch(row.id);
      return { success: true };
    } catch {
      return reply.code(503).send({ success: false, error: { code: 'AGENT_OFFLINE' } });
    }
  });
}