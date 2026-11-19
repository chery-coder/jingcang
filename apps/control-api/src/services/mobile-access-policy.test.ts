import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { AuthService } from './auth.service.js';
import { getDb } from '../db/index.js';
import { Config } from '../config.js';

/**
 * CORE-002 回归：移动设备访问策略 —— EMULATOR_ONLY 用户不能越权控制 Android 真机。
 */
function createMockConfig(): Config {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jc-policy-'));
  const dbPath = path.join(tmpDir, 'test.sqlite');
  return {
    rootDir: tmpDir,
    port: 9999,
    bindHost: '127.0.0.1',
    baseUrl: 'http://127.0.0.1:9999',
    publicHostname: '127.0.0.1',
    timezone: 'Asia/Shanghai',
    sessionDefaultMinutes: 60,
    sessionMaxMinutes: 120,
    sessionIdleMinutes: 15,
    sessionMaxConcurrency: 5,
    sessionQueueLimit: 10,
    artifactRetentionDays: 7,
    artifactMaxTotalGb: 10,
    gridUrl: 'http://127.0.0.1:4444',
    viewerTokenTtlSeconds: 300,
    lanAccessEnabled: false,
    trustProxy: false,
    sessionSecret: 'test-secret-1234567890123456789012',
    viewerSecret: 'test-secret-1234567890123456789012',
    adminInitialPassword: 'test-admin-pwd',
    dbPath,
    artifactsDir: path.join(tmpDir, 'artifacts'),
    logsDir: path.join(tmpDir, 'logs'),
    catalogYamlPath: path.join(tmpDir, 'catalog.yaml')
  } as unknown as Config;
}

function insertUser(db: any, id: string, role: string, policy: string): void {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO users (id, username, password_hash, role, enabled, auth_version, browser_access_policy, mobile_access_policy, created_at, updated_at)
    VALUES (?, ?, 'x', ?, 1, 1, 'ALL', ?, ?, ?)
  `).run(id, 'user-' + id, role, policy, now, now);
}

test('默认策略 ALL：模拟器与真机均允许', () => {
  const config = createMockConfig();
  const auth = new AuthService(config);
  const db = getDb(config);
  insertUser(db, 'u-default', 'tester', 'ALL');
  assert.equal(auth.checkMobileDeviceAccess('u-default', 'android-emulator').permitted, true);
  assert.equal(auth.checkMobileDeviceAccess('u-default', 'android-real').permitted, true);
});

test('EMULATOR_ONLY 用户禁止控制 Android 真机，模拟器可用', () => {
  const config = createMockConfig();
  const auth = new AuthService(config);
  const db = getDb(config);
  insertUser(db, 'u-emu', 'tester', 'EMULATOR_ONLY');
  const real = auth.checkMobileDeviceAccess('u-emu', 'android-real');
  assert.equal(real.permitted, false);
  assert.match(real.reason || '', /真机/);
  assert.equal(auth.checkMobileDeviceAccess('u-emu', 'android-emulator').permitted, true);
});

test('管理员不受移动策略限制', () => {
  const config = createMockConfig();
  const auth = new AuthService(config);
  const db = getDb(config);
  insertUser(db, 'u-admin', 'admin', 'EMULATOR_ONLY');
  assert.equal(auth.checkMobileDeviceAccess('u-admin', 'android-real').permitted, true);
});

test('updateUserBrowserPermissions 可更新移动策略并审计', () => {
  const config = createMockConfig();
  const auth = new AuthService(config);
  const db = getDb(config);
  insertUser(db, 'u-77', 'tester', 'ALL');
  auth.updateUserBrowserPermissions('u-77', 'ALL', [], '127.0.0.1', 'EMULATOR_ONLY');
  const row = db.prepare('SELECT mobile_access_policy FROM users WHERE id = ?').get('u-77') as any;
  assert.equal(row.mobile_access_policy, 'EMULATOR_ONLY');
  const audit = db.prepare("SELECT details_json FROM audit_events WHERE event_type='USER_PERMISSIONS_UPDATED' ORDER BY created_at DESC LIMIT 1").get() as any;
  const details = JSON.parse(audit.details_json);
  assert.equal(details.mobileAccessPolicy, 'EMULATOR_ONLY');
  // 策略生效
  assert.equal(auth.checkMobileDeviceAccess('u-77', 'android-real').permitted, false);
});

test('listUsers 返回 mobileAccessPolicy', () => {
  const config = createMockConfig();
  const auth = new AuthService(config);
  const db = getDb(config);
  insertUser(db, 'u-list', 'tester', 'EMULATOR_ONLY');
  const item = auth.listUsers().find((u) => u.id === 'u-list');
  assert.ok(item);
  assert.equal(item!.mobileAccessPolicy, 'EMULATOR_ONLY');
});

test('停用用户被拒绝访问移动设备', () => {
  const config = createMockConfig();
  const auth = new AuthService(config);
  const db = getDb(config);
  insertUser(db, 'u-off', 'tester', 'ALL');
  db.prepare('UPDATE users SET enabled = 0 WHERE id = ?').run('u-off');
  assert.equal(auth.checkMobileDeviceAccess('u-off', 'android-emulator').permitted, false);
});