import {
  calculateNextSrsState,
  createInitialSrsCard,
  mergeLearningProgress,
  mergeSrsCardState,
  type HskVersion,
  type LearningProgressRecord,
  type SrsCardState,
  type SrsGrade,
  type SyncMutationBatch,
} from '@hanzigo/shared';

export interface MobileOfflinePack {
  packId: string;
  datasetVersion: string;
  downloadedAt: string;
  hskVersion: HskVersion;
  hskLevel: number;
  sections: Array<{
    id: string;
    labelVi: string;
    labelZh: string;
    descriptionVi: string;
    lessons: Array<{
      id: string;
      titleVi: string;
      titleZh: string;
      summaryVi: string;
      category: string;
      estimatedMinutes: number;
    }>;
  }>;
  lessonsById: Record<string, unknown>;
}

export class MobileOfflineStore {
  private packs = new Map<string, MobileOfflinePack>();
  private progress = new Map<string, { record: LearningProgressRecord; dirty: boolean }>();
  private srs = new Map<string, { card: SrsCardState; dirty: boolean }>();
  private sqliteReady = false;
  private sqliteDb: {
    execAsync: (sql: string) => Promise<void>;
    runAsync: (sql: string, params?: unknown[]) => Promise<unknown>;
    getAllAsync: <T>(sql: string, params?: unknown[]) => Promise<T[]>;
  } | null = null;

  async initNativeSqliteIfAvailable(): Promise<void> {
    if (this.sqliteReady) return;
    try {
      const SQLite = await import('expo-sqlite');
      if (SQLite && typeof SQLite.openDatabaseAsync === 'function') {
        const db = await SQLite.openDatabaseAsync('hanzigo_mobile.db');
        await db.execAsync(`
          CREATE TABLE IF NOT EXISTS offline_packs (
            pack_id TEXT PRIMARY KEY,
            payload_json TEXT NOT NULL
          );
          CREATE TABLE IF NOT EXISTS local_progress (
            lesson_id TEXT PRIMARY KEY,
            record_json TEXT NOT NULL,
            dirty INTEGER NOT NULL DEFAULT 1
          );
          CREATE TABLE IF NOT EXISTS local_srs (
            target_id TEXT PRIMARY KEY,
            card_json TEXT NOT NULL,
            dirty INTEGER NOT NULL DEFAULT 1
          );
        `);
        this.sqliteDb = db as unknown as typeof this.sqliteDb;

        const packRows = await this.sqliteDb!.getAllAsync<{ pack_id: string; payload_json: string }>(
          'SELECT pack_id, payload_json FROM offline_packs'
        );
        for (const r of packRows) {
          this.packs.set(r.pack_id, JSON.parse(r.payload_json));
        }

        const progRows = await this.sqliteDb!.getAllAsync<{
          lesson_id: string;
          record_json: string;
          dirty: number;
        }>('SELECT lesson_id, record_json, dirty FROM local_progress');
        for (const r of progRows) {
          this.progress.set(r.lesson_id, {
            record: JSON.parse(r.record_json),
            dirty: Boolean(r.dirty),
          });
        }

        const srsRows = await this.sqliteDb!.getAllAsync<{
          target_id: string;
          card_json: string;
          dirty: number;
        }>('SELECT target_id, card_json, dirty FROM local_srs');
        for (const r of srsRows) {
          this.srs.set(r.target_id, {
            card: JSON.parse(r.card_json),
            dirty: Boolean(r.dirty),
          });
        }
      }
    } catch {
      // Running in pure Node test harness without native Expo runtime: uses in-memory map seamlessly
    }
    this.sqliteReady = true;
  }

  async savePack(pack: MobileOfflinePack): Promise<void> {
    this.packs.set(pack.packId, pack);
    if (this.sqliteDb) {
      await this.sqliteDb.runAsync(
        'INSERT OR REPLACE INTO offline_packs (pack_id, payload_json) VALUES (?, ?)',
        [pack.packId, JSON.stringify(pack)]
      );
    }
  }

  getPack(version: HskVersion, level: number): MobileOfflinePack | undefined {
    return this.packs.get(`pack_hsk${level}_v${version.replace('.', '')}`);
  }

  listPacks(): MobileOfflinePack[] {
    return Array.from(this.packs.values());
  }

  async recordLessonCompletion(lessonId: string, score = 100, timeSpentSec = 180): Promise<LearningProgressRecord> {
    const now = new Date().toISOString();
    const existing = this.progress.get(lessonId)?.record;
    const merged = mergeLearningProgress(existing, {
      lessonId,
      status: 'completed',
      score,
      timeSpentSec,
      completedAt: now,
      updatedAt: now,
      clientMutationId: `mob_${lessonId}_${Date.now()}`,
    });
    this.progress.set(lessonId, { record: merged, dirty: true });
    if (this.sqliteDb) {
      await this.sqliteDb.runAsync(
        'INSERT OR REPLACE INTO local_progress (lesson_id, record_json, dirty) VALUES (?, ?, 1)',
        [lessonId, JSON.stringify(merged)]
      );
    }
    return merged;
  }

  getLessonProgress(lessonId: string): LearningProgressRecord | undefined {
    return this.progress.get(lessonId)?.record;
  }

  async recordSrsReview(vocabId: string, grade: SrsGrade): Promise<SrsCardState> {
    const existing = this.srs.get(vocabId)?.card ?? createInitialSrsCard('vocabulary', vocabId);
    const next = calculateNextSrsState(existing, grade, new Date());
    this.srs.set(vocabId, { card: next, dirty: true });
    if (this.sqliteDb) {
      await this.sqliteDb.runAsync(
        'INSERT OR REPLACE INTO local_srs (target_id, card_json, dirty) VALUES (?, ?, 1)',
        [vocabId, JSON.stringify(next)]
      );
    }
    return next;
  }

  getAllSrsCards(): SrsCardState[] {
    return Array.from(this.srs.values()).map((v) => v.card);
  }

  getPendingMutationCount(): number {
    let cnt = 0;
    for (const p of this.progress.values()) if (p.dirty) cnt += 1;
    for (const s of this.srs.values()) if (s.dirty) cnt += 1;
    return cnt;
  }

  buildSyncBatch(deviceId = 'hanzigo-mobile-client'): SyncMutationBatch {
    const progressUpdates: LearningProgressRecord[] = [];
    const srsUpdates: SrsCardState[] = [];

    for (const p of this.progress.values()) {
      if (p.dirty) progressUpdates.push(p.record);
    }
    for (const s of this.srs.values()) {
      if (s.dirty) srsUpdates.push(s.card);
    }

    return {
      deviceId,
      syncedAt: new Date().toISOString(),
      progressUpdates,
      srsUpdates,
      favoritesAdded: [],
      favoritesRemoved: [],
    };
  }

  async applyServerSyncResponse(serverPayload: {
    serverProgress: LearningProgressRecord[];
    serverSrs: SrsCardState[];
  }): Promise<void> {
    for (const sp of serverPayload.serverProgress) {
      const local = this.progress.get(sp.lessonId)?.record;
      const merged = mergeLearningProgress(local, sp);
      this.progress.set(sp.lessonId, { record: merged, dirty: false });
      if (this.sqliteDb) {
        await this.sqliteDb.runAsync(
          'INSERT OR REPLACE INTO local_progress (lesson_id, record_json, dirty) VALUES (?, ?, 0)',
          [sp.lessonId, JSON.stringify(merged)]
        );
      }
    }

    for (const ss of serverPayload.serverSrs) {
      const local = this.srs.get(ss.targetId)?.card;
      const merged = mergeSrsCardState(local, ss);
      this.srs.set(ss.targetId, { card: merged, dirty: false });
      if (this.sqliteDb) {
        await this.sqliteDb.runAsync(
          'INSERT OR REPLACE INTO local_srs (target_id, card_json, dirty) VALUES (?, ?, 0)',
          [ss.targetId, JSON.stringify(merged)]
        );
      }
    }
  }
}

export const mobileOfflineStore = new MobileOfflineStore();
