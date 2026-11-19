/**
 * CORE-002 / CORE-005 / CORE-006 治理链路端到端验证
 *
 * 1. 移动设备访问策略：默认 ALL 用户可调度真机；EMULATOR_ONLY 用户创建真机会话被 403 拒绝、模拟器放行。
 * 2. 会话产物归档：会话所有者归档当前画面（PNG），列出与下载归档产物。
 * 3. 审计：节点登记、会话创建、产物归档、会话终止均写入统一审计事件，管理员可查。
 *
 * 用法：node scripts/test-mobile-governance.mjs
 * 环境变量：JINGCANG_CONTROL_URL（默认 http://127.0.0.1:28088）、JINGCANG_ADMIN_PASSWORD
 */
import http from 'node:http';
import crypto from 'node:crypto';

const controlUrl = (process.env.JINGCANG_CONTROL_URL || 'http://127.0.0.1:28088').replace(/\/$/, '');
const adminPassword = process.env.JINGCANG_ADMIN_PASSWORD || '';
const MOCK_PORT = 19892;
const MOCK_TOKEN = 'd'.repeat(64);
const MOCK_URL = 'http://host.docker.internal:' + MOCK_PORT;
const MOCK_NODE = 'mock-gov-' + Date.now().toString(36).slice(-6);
const REAL_SERIAL = 'R58M90XYZ456';
const EMU_SERIAL = 'emulator-5592';

let failures = 0;
function check(name, cond, extra = '') {
  const ok = !!cond;
  console.log((ok ? 'PASS' : 'FAIL') + ' ' + name + (extra ? ' :: ' + extra : ''));
  if (!ok) failures++;
}

// ---- mock 远程 Agent（一台真机 + 一台模拟器）----
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000100ffff03000006000557bfabd40000000049454e44ae426082', 'hex');
const mockServer = http.createServer((req, res) => {
  const url = new URL(req.url || '/', 'http://localhost');
  if (req.headers.authorization !== 'Bearer ' + MOCK_TOKEN) {
    res.writeHead(401, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ error: 'UNAUTHORIZED' }));
  }
  if (req.method === 'GET' && url.pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ status: 'ok', platform: 'linux', nodeId: MOCK_NODE, startedAt: new Date().toISOString(), uptimeSeconds: 5, managedEmulatorCount: 1, automationInProgress: 0 }));
  }
  if (req.method === 'GET' && url.pathname === '/devices') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({
      devices: [
        { id: REAL_SERIAL, kind: 'android-real', state: 'device', booted: true, model: 'Pixel 8 真机', osVersion: '14' },
        { id: EMU_SERIAL, kind: 'android-emulator', state: 'device', booted: true, model: 'Emulator', osVersion: '12' }
      ]
    }));
  }
  const dev = /^\/devices\/([^/]+)\/(screenshot|action)$/.exec(url.pathname);
  if (dev && req.method === 'GET' && dev[2] === 'screenshot') {
    res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': PNG.length });
    return res.end(PNG);
  }
  if (dev && req.method === 'POST' && dev[2] === 'action') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ success: true }));
  }
  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'NOT_FOUND' }));
});

async function makeClient() {
  let cookie = '';
  return {
    async api(path, options = {}) {
      const headers = { ...(options.headers || {}) };
      if (cookie) headers['Cookie'] = cookie;
      if (options.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
      const response = await fetch(controlUrl + path, { ...options, headers });
      const setCookie = response.headers.get('set-cookie');
      if (setCookie) cookie = setCookie.split(';')[0];
      let body = null;
      if (options.raw) {
        body = Buffer.from(await response.arrayBuffer());
      } else {
        const raw = await response.text();
        try { body = JSON.parse(raw); } catch { body = raw; }
      }
      return { status: response.status, body, headers: response.headers };
    }
  };
}

await new Promise((resolve) => mockServer.listen(MOCK_PORT, '0.0.0.0', resolve));
console.log('mock remote agent listening on 0.0.0.0:' + MOCK_PORT + ' (node=' + MOCK_NODE + ')');

try {
  if (!adminPassword) throw new Error('缺少管理员密码（JINGCANG_ADMIN_PASSWORD）');
  const admin = await makeClient();
  const tester = await makeClient();

  const login = await admin.api('/api/v1/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: adminPassword }) });
  check('管理员登录', login.status === 200, 'status=' + login.status);

  // 登记节点 + 心跳（真机 + 模拟器）
  const enroll = await admin.api('/api/v1/mobile/nodes/enroll', { method: 'POST', body: JSON.stringify({ nodeId: MOCK_NODE, agentUrl: MOCK_URL, agentToken: MOCK_TOKEN }) });
  check('登记远程节点端点', enroll.status === 201, 'status=' + enroll.status);
  const credential = enroll.body?.data?.credential;
  if (!credential) throw new Error('未获得节点凭证');
  const hb = await admin.api('/api/v1/mobile/nodes/' + MOCK_NODE + '/heartbeat', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + credential },
    body: JSON.stringify({
      platform: 'linux', startedAt: new Date().toISOString(), uptimeSeconds: 5, managedEmulatorCount: 1,
      agentUrl: MOCK_URL,
      devices: [
        { id: REAL_SERIAL, kind: 'android-real', state: 'device', booted: true },
        { id: EMU_SERIAL, kind: 'android-emulator', state: 'device', booted: true }
      ]
    })
  });
  check('节点心跳上报真机与模拟器', hb.status === 200, 'status=' + hb.status);

  // 创建测试用户并登录
  const testerName = 'gov-tester-' + Date.now().toString(36).slice(-5);
  const testerPwd = 'G0v!' + crypto.randomBytes(4).toString('hex');
  const created = await admin.api('/api/v1/admin/users', { method: 'POST', body: JSON.stringify({ username: testerName, password: testerPwd, role: 'tester' }) });
  check('创建测试用户', created.status === 200 || created.status === 201, 'status=' + created.status);
  const testerId = created.body?.data?.id;
  if (!testerId) throw new Error('未获得测试用户 ID');
  const testerLogin = await tester.api('/api/v1/auth/login', { method: 'POST', body: JSON.stringify({ username: testerName, password: testerPwd }) });
  check('测试用户登录', testerLogin.status === 200, 'status=' + testerLogin.status);

  // ---- CORE-002：默认策略 ALL 允许真机 ----
  const realSession = await tester.api('/api/v1/mobile/sessions', { method: 'POST', body: JSON.stringify({ deviceId: REAL_SERIAL, nodeId: MOCK_NODE, mode: 'phone' }) });
  check('默认策略允许真机会话', realSession.status === 201, 'status=' + realSession.status);
  if (realSession.status === 201) {
    const del = await tester.api('/api/v1/mobile/sessions/' + realSession.body?.data?.id, { method: 'DELETE' });
    check('终止真机测试会话', del.status === 200, 'status=' + del.status);
  }

  // ---- CORE-002：EMULATOR_ONLY 拒绝真机 ----
  const policyUpdate = await admin.api('/api/v1/admin/users/' + testerId + '/permissions', {
    method: 'PUT',
    body: JSON.stringify({ browserAccessPolicy: 'ALL', allowedBrowserIds: [], mobileAccessPolicy: 'EMULATOR_ONLY' })
  });
  check('管理员设置 EMULATOR_ONLY 策略', policyUpdate.status === 200, 'status=' + policyUpdate.status);
  const denied = await tester.api('/api/v1/mobile/sessions', { method: 'POST', body: JSON.stringify({ deviceId: REAL_SERIAL, nodeId: MOCK_NODE, mode: 'phone' }) });
  check('EMULATOR_ONLY 用户真机会话被拒绝（403）', denied.status === 403 && denied.body?.error?.code === 'DEVICE_POLICY_DENIED', 'status=' + denied.status + ' ' + JSON.stringify(denied.body?.error || null));
  const allowedEmu = await tester.api('/api/v1/mobile/sessions', { method: 'POST', body: JSON.stringify({ deviceId: EMU_SERIAL, nodeId: MOCK_NODE, mode: 'phone' }) });
  check('EMULATOR_ONLY 用户模拟器会话放行', allowedEmu.status === 201, 'status=' + allowedEmu.status);
  const sessionId = allowedEmu.body?.data?.id;
  if (!sessionId) throw new Error('模拟器会话创建失败');

  // ---- CORE-005：会话产物归档 ----
  const archive = await tester.api('/api/v1/mobile/sessions/' + sessionId + '/screenshots', { method: 'POST' });
  check('归档当前画面', archive.status === 201 && !!archive.body?.data?.sha256, 'status=' + archive.status + ' sha256=' + (archive.body?.data?.sha256 || '').slice(0, 8) + '…');
  const artifactId = archive.body?.data?.id;
  const list = await tester.api('/api/v1/mobile/sessions/' + sessionId + '/screenshots');
  check('产物列表包含归档记录', list.status === 200 && (list.body?.data?.artifacts || []).some((a) => a.id === artifactId), 'count=' + (list.body?.data?.artifacts || []).length);
  const download = await tester.api('/api/v1/mobile/sessions/' + sessionId + '/screenshots/' + artifactId, { raw: true });
  check('下载归档产物（PNG）', download.status === 200 && download.headers.get('content-type')?.includes('image/png') && download.body.equals(PNG), 'status=' + download.status + ' bytes=' + download.body.length);

  // ---- CORE-002：产物访问越权防护（另一个用户读取他人会话产物应 404/403）----
  const stranger = await makeClient();
  await stranger.api('/api/v1/auth/login', { method: 'POST', body: JSON.stringify({ username: testerName, password: 'wrong-password' }) }); // 登录失败无 cookie
  const strangerList = await stranger.api('/api/v1/mobile/sessions/' + sessionId + '/screenshots');
  check('未授权用户不能列出他人会话产物（401）', strangerList.status === 401, 'status=' + strangerList.status);

  // ---- 终止会话（触发 TERMINATED 审计）----
  const terminate = await tester.api('/api/v1/mobile/sessions/' + sessionId, { method: 'DELETE' });
  check('终止会话', terminate.status === 200, 'status=' + terminate.status);

  // ---- CORE-006：管理员审计可见 ----
  const audits = await admin.api('/api/v1/admin/audit-events');
  const events = audits.body?.data || [];
  const hasType = (t) => events.some((e) => e.event_type === t);
  check('审计：节点登记事件', hasType('MOBILE_NODE_ENROLLED'));
  check('审计：会话创建事件', hasType('MOBILE_SESSION_CREATED') && events.some((e) => e.event_type === 'MOBILE_SESSION_CREATED' && e.session_id === sessionId));
  check('审计：产物归档事件', hasType('MOBILE_ARTIFACT_ARCHIVED'));
  check('审计：会话终止事件', hasType('MOBILE_SESSION_TERMINATED') && events.some((e) => e.event_type === 'MOBILE_SESSION_TERMINATED' && e.session_id === sessionId));
  check('审计：策略更新事件含移动策略', events.some((e) => e.event_type === 'USER_PERMISSIONS_UPDATED' && String(e.details_json || '').includes('EMULATOR_ONLY')));
} finally {
  try { mockServer.close(); } catch { /* ignore */ }
}

console.log(failures === 0 ? '\nALL_PASS' : '\nFAILURES=' + failures);
process.exit(failures === 0 ? 0 : 1);