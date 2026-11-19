import assert from 'node:assert';
import { test } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { MobileArtifactsService } from './mobile-artifacts.service.js';
import { runMigrations } from '../db/migrations.js';
import type { Config } from '../config.js';

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'jc-mart-'));
const cfg = {
  rootDir: tmpRoot,
  artifactsDir: path.join(tmpRoot, 'artifacts'),
  viewerSecret: 'test-viewer-secret-key-32chars-xxxx'
} as unknown as Config;

function freshDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON;');
  runMigrations(db);
  return db;
}

// 1x1 PNG（合法 PNG 头）
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000100ffff03000006000557bfabd40000000049454e44ae426082', 'hex');

test('archiveScreenshot 归档文件并记录 SHA-256 与会话归属', () => {
  const db = freshDb();
  const service = new MobileArtifactsService(cfg, db);
  const record = service.archiveScreenshot({
    sessionId: 'mob-1',
    nodeId: 'node-A',
    deviceId: 'emulator-5554',
    userId: 'u1',
    buffer: PNG
  });
  assert.ok(record.id.startsWith('mshot-'));
  assert.strictEqual(record.sizeBytes, PNG.length);
  assert.strictEqual(record.sha256?.length, 64);
  // 文件真实落盘且在会话目录内
  const fullPath = path.join(cfg.artifactsDir, record.relativePath);
  assert.ok(fs.existsSync(fullPath));
  assert.ok(record.relativePath.startsWith('mobile-sessions/mob-1/'));
  assert.deepStrictEqual(fs.readFileSync(fullPath), PNG);
});

test('非 PNG 数据被拒绝，不落盘不落库', () => {
  const db = freshDb();
  const service = new MobileArtifactsService(cfg, db);
  assert.throws(() =>
    service.archiveScreenshot({ sessionId: 'mob-2', nodeId: 'n', deviceId: 'd', userId: 'u1', buffer: Buffer.from('not-a-png-data-xx') })
  );
  assert.throws(() =>
    service.archiveScreenshot({ sessionId: 'mob-2', nodeId: 'n', deviceId: 'd', userId: 'u1', buffer: Buffer.alloc(4) })
  );
  const rows = db.prepare('SELECT COUNT(*) AS c FROM mobile_session_artifacts').get() as any;
  assert.strictEqual(rows.c, 0);
});

test('readFile 会话所有者可读、他人被拒绝、admin 放行', () => {
  const db = freshDb();
  const service = new MobileArtifactsService(cfg, db);
  const record = service.archiveScreenshot({
    sessionId: 'mob-3', nodeId: 'node-B', deviceId: 'R58M1', userId: 'owner-1', buffer: PNG
  });
  const byOwner = service.readFile(record.id, 'owner-1', false);
  assert.ok(byOwner && byOwner.buffer.equals(PNG));
  const byOther = service.readFile(record.id, 'intruder-2', false);
  assert.strictEqual(byOther, null);
  const byAdmin = service.readFile(record.id, 'someone-else', true);
  assert.ok(byAdmin && byAdmin.buffer.equals(PNG));
});

test('listBySession 仅列出该会话产物', () => {
  const db = freshDb();
  const service = new MobileArtifactsService(cfg, db);
  service.archiveScreenshot({ sessionId: 'mob-a', nodeId: 'n', deviceId: 'd', userId: 'u1', buffer: PNG });
  service.archiveScreenshot({ sessionId: 'mob-a', nodeId: 'n', deviceId: 'd', userId: 'u1', buffer: PNG });
  service.archiveScreenshot({ sessionId: 'mob-b', nodeId: 'n', deviceId: 'd', userId: 'u1', buffer: PNG });
  assert.strictEqual(service.listBySession('mob-a').length, 2);
  assert.strictEqual(service.listBySession('mob-b').length, 1);
  assert.strictEqual(service.listBySession('mob-none').length, 0);
});

test('cleanupExpired 按保留天数删除文件与记录', () => {
  const db = freshDb();
  const service = new MobileArtifactsService(cfg, db);
  const fresh = service.archiveScreenshot({ sessionId: 'mob-c', nodeId: 'n', deviceId: 'd', userId: 'u1', buffer: PNG });
  const old = service.archiveScreenshot({ sessionId: 'mob-c', nodeId: 'n', deviceId: 'd', userId: 'u1', buffer: PNG });
  // 将第二条产物时间回拨 10 天
  db.prepare('UPDATE mobile_session_artifacts SET created_at = ? WHERE id = ?')
    .run(new Date(Date.now() - 10 * 86400 * 1000).toISOString(), old.id);

  const cleaned = service.cleanupExpired(7);
  assert.strictEqual(cleaned, 1);
  assert.strictEqual(fs.existsSync(path.join(cfg.artifactsDir, old.relativePath)), false);
  assert.strictEqual(fs.existsSync(path.join(cfg.artifactsDir, fresh.relativePath)), true);
  const remaining = service.listBySession('mob-c');
  assert.strictEqual(remaining.length, 1);
  assert.strictEqual(remaining[0].id, fresh.id);
});

test('路径穿越防护：非法 relative_path 读取被拒绝', () => {
  const db = freshDb();
  const service = new MobileArtifactsService(cfg, db);
  db.prepare(`INSERT INTO mobile_session_artifacts
    (id, session_id, node_id, device_id, type, relative_path, size_bytes, sha256, user_id, created_at)
    VALUES ('evil', 'mob-x', 'n', 'd', 'screenshot', '../../etc/passwd', 1, NULL, 'u1', ?)`)
    .run(new Date().toISOString());
  assert.throws(() => service.readFile('evil', 'u1', false));
});