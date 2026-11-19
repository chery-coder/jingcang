import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Config } from '../config.js';
import { getDb } from '../db/index.js';

/**
 * Mobile Session Artifacts（CORE-005）
 *
 * 移动会话产物统一管理：截图等文件按会话隔离归档，记录 SHA-256 校验值与字节数，
 * 复用桌面产物保留策略（artifactRetentionDays）过期清理，防止敏感截图/录屏长期残留。
 *
 * 安全边界：
 * - 文件仅保存在服务端 artifactsDir 下，relative_path 做路径穿越校验；
 * - 下载接口必须校验会话所有权（user 或 admin），产物不得跨会话访问；
 * - 不允许调用方指定宿主任意路径。
 */
export interface MobileArtifactRecord {
  id: string;
  sessionId: string;
  nodeId: string;
  deviceId: string;
  type: string;
  relativePath: string;
  sizeBytes: number;
  sha256: string | null;
  userId: string;
  createdAt: string;
}

const ALLOWED_ARTIFACT_TYPES = new Set(['screenshot']);
const MAX_SCREENSHOT_BYTES = 12 * 1024 * 1024;

export class MobileArtifactsService {
  constructor(
    private config: Config,
    private db: DatabaseSync = getDb(config)
  ) {}

  /** 归档一帧画面（PNG）。返回记录；buffer 非法/过大抛错。 */
  public archiveScreenshot(input: {
    sessionId: string;
    nodeId: string;
    deviceId: string;
    userId: string;
    buffer: Buffer;
  }): MobileArtifactRecord {
    const { sessionId, nodeId, deviceId, userId } = input;
    const buffer = input.buffer;
    if (
      !/^[A-Za-z0-9._:-]{1,80}$/.test(sessionId) ||
      !/^[A-Za-z0-9._:-]{1,80}$/.test(nodeId) ||
      !/^[A-Za-z0-9._:-]{1,80}$/.test(deviceId)
    ) {
      throw Object.assign(new Error('非法会话标识'), { code: 'INVALID_IDENTIFIER' });
    }
    if (!buffer || buffer.length < 8 || buffer.length > MAX_SCREENSHOT_BYTES) {
      throw Object.assign(new Error('截图数据无效'), { code: 'INVALID_SCREENSHOT' });
    }
    if (buffer.subarray(0, 4).toString('hex') !== '89504e47') {
      throw Object.assign(new Error('仅支持 PNG 截图归档'), { code: 'INVALID_SCREENSHOT_FORMAT' });
    }

    const id = 'mshot-' + crypto.randomUUID();
    const now = new Date().toISOString();
    const stamp = now.replace(/[:.]/g, '-');
    const relativePath = path.posix.join('mobile-sessions', sessionId, `${id}-${stamp}.png`);
    const fullPath = this.resolveSafePath(relativePath);

    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, buffer);
    const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');

    this.db
      .prepare(`INSERT INTO mobile_session_artifacts
        (id, session_id, node_id, device_id, type, relative_path, size_bytes, sha256, user_id, created_at)
        VALUES (?, ?, ?, ?, 'screenshot', ?, ?, ?, ?, ?)`)
      .run(id, sessionId, nodeId, deviceId, relativePath, buffer.length, sha256, userId, now);

    return {
      id,
      sessionId,
      nodeId,
      deviceId,
      type: 'screenshot',
      relativePath,
      sizeBytes: buffer.length,
      sha256,
      userId,
      createdAt: now
    };
  }

  /** 列出某会话的归档产物（供所有者/管理员查看）。 */
  public listBySession(sessionId: string): MobileArtifactRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM mobile_session_artifacts WHERE session_id = ? ORDER BY created_at DESC LIMIT 200')
      .all(sessionId) as any[];
    return rows.map((r) => this.toRecord(r));
  }

  /**
   * 读取产物文件。校验 requestedByUserId（会话产物所有者）或 isAdmin；
   * 任何用户无法读取其他会话的产物。
   */
  public readFile(artifactId: string, requestedByUserId: string, isAdmin: boolean): { buffer: Buffer; record: MobileArtifactRecord } | null {
    const row = this.db
      .prepare('SELECT * FROM mobile_session_artifacts WHERE id = ?')
      .get(artifactId) as any;
    if (!row) return null;
    if (!isAdmin && row.user_id !== requestedByUserId) return null;
    const fullPath = this.resolveSafePath(row.relative_path);
    if (!fs.existsSync(fullPath)) return null;
    return { buffer: fs.readFileSync(fullPath), record: this.toRecord(row) };
  }

  /** 过期清理：按 artifactRetentionDays 删除过期文件与记录。返回清理数量。 */
  public cleanupExpired(retentionDays: number): number {
    if (retentionDays < 0) return 0;
    const cutoff = new Date(Date.now() - retentionDays * 86400 * 1000).toISOString();
    const rows = this.db
      .prepare('SELECT id, relative_path FROM mobile_session_artifacts WHERE created_at < ?')
      .all(cutoff) as Array<{ id: string; relative_path: string }>;
    let cleaned = 0;
    for (const row of rows) {
      try {
        const fullPath = this.resolveSafePath(row.relative_path);
        if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
        this.db.prepare('DELETE FROM mobile_session_artifacts WHERE id = ?').run(row.id);
        cleaned++;
      } catch {
        // 单个文件删除失败不影响其余清理
      }
    }
    return cleaned;
  }

  /** relative_path 必须落在 artifactsDir 内，防止路径穿越。 */
  private resolveSafePath(relativePath: string): string {
    const root = path.resolve(this.config.artifactsDir);
    const fullPath = path.resolve(root, relativePath);
    const relative = path.relative(root, fullPath);
    if (!relative || relative === '.' || relative.startsWith('..') || path.isAbsolute(relative)) {
      throw Object.assign(new Error('产物路径非法'), { code: 'INVALID_ARTIFACT_PATH' });
    }
    return fullPath;
  }

  private toRecord(r: any): MobileArtifactRecord {
    return {
      id: r.id,
      sessionId: r.session_id,
      nodeId: r.node_id,
      deviceId: r.device_id,
      type: r.type,
      relativePath: r.relative_path,
      sizeBytes: r.size_bytes,
      sha256: r.sha256 ?? null,
      userId: r.user_id,
      createdAt: r.created_at
    };
  }
}

export { ALLOWED_ARTIFACT_TYPES, MAX_SCREENSHOT_BYTES };