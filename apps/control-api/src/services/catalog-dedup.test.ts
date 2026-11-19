import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { CatalogService } from './catalog.service.js';
import { getDb } from '../db/index.js';
import { Config } from '../config.js';

/**
 * CORE-007 回归：deduplicateCatalogItems 必须把历史引用（sessions / install jobs）
 * 迁移到保留目录项后再删除重复项。
 *
 * 旧实现误用列名 sessions.browser_id（真实列为 browser_catalog_id），导致引用迁移
 * 静默失败、DELETE 因外键被阻断。此测试用真实 Schema 验证修复。
 */
function createMockConfig(): Config {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jc-catalog-'));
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

test('deduplicateCatalogItems 迁移 sessions/browser_install_jobs 引用到保留项并删除重复目录（CORE-007 回归）', () => {
  const config = createMockConfig();
  const service = new CatalogService(config);
  const database = getDb(config); // 初始化真实 Schema（全局单例）
  const now = new Date().toISOString();

  // 准备用户（sessions 外键）
  database.prepare(`
    INSERT INTO users (id, username, password_hash, role, enabled, auth_version, browser_access_policy, created_at, updated_at)
    VALUES ('u1', 'alice', 'x', 'tester', 1, 1, 'ALL', ?, ?)
  `).run(now, now);

  // 准备目录：chrome-103(builtin, keep) 与 chrome-103-custom(dynamic, 同 image → 等价重复)
  const insertCatalog = database.prepare(`
    INSERT INTO browser_catalog (id, browser_name, display_name, version, channel, image, platform, enabled, is_default, source)
    VALUES (?, 'chrome', ?, ?, 'stable', ?, 'linux-amd64', 1, 0, ?)
  `);
  insertCatalog.run('chrome-103', 'Chrome 103', '103.0', 'selenium/standalone-chrome:103.0', 'builtin');
  insertCatalog.run('chrome-103-custom', 'Chrome 103 (custom)', '103', 'selenium/standalone-chrome:103.0', 'dynamic');

  // 历史会话引用重复目录项
  database.prepare(`
    INSERT INTO sessions (id, user_id, browser_catalog_id, status, start_url, created_at, expires_at)
    VALUES ('sess-1', 'u1', 'chrome-103-custom', 'TERMINATED', 'https://example.com', ?, ?)
  `).run(now, now);

  // 安装任务引用重复目录项
  database.prepare(`
    INSERT INTO browser_install_jobs (id, user_id, browser_name, version, image, status, status_message, browser_id, created_at, updated_at)
    VALUES ('job-1', 'u1', 'chrome', '103', 'selenium/standalone-chrome:103.0', 'DONE', 'ok', 'chrome-103-custom', ?, ?)
  `).run(now, now);

  const result = service.deduplicateCatalogItems();

  // 重复项被识别并删除
  assert.ok(result.removedIds.includes('chrome-103-custom'), '重复目录应被删除');
  const stillThere = database.prepare("SELECT id FROM browser_catalog WHERE id = 'chrome-103-custom'").get();
  assert.equal(stillThere, undefined, '重复目录项应从 browser_catalog 移除');

  // sessions 引用迁移到保留项（旧 bug：browser_id 列名错误导致迁移失败）
  const sessionRow = database.prepare('SELECT browser_catalog_id FROM sessions WHERE id = ?').get('sess-1') as any;
  assert.equal(sessionRow.browser_catalog_id, 'chrome-103');

  // browser_install_jobs 引用迁移到保留项
  const jobRow = database.prepare('SELECT browser_id FROM browser_install_jobs WHERE id = ?').get('job-1') as any;
  assert.equal(jobRow.browser_id, 'chrome-103');

  // 保留项仍在
  const kept = database.prepare("SELECT id FROM browser_catalog WHERE id = 'chrome-103'").get();
  assert.ok(kept, '保留目录项应存在');
});