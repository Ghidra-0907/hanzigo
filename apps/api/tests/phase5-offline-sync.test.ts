import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { createDatabase, type AppDatabase } from '../src/db/database.js';
import { seedFoundationMetadata } from '../src/db/seedFoundation.js';
import { seedAllHskLevels } from '../src/db/seedCurriculum.js';
import { createApp } from '../src/app.js';

describe('Phase 5 — Offline Pack Download & Conflict-Free Bidirectional Sync API', () => {
  let db: AppDatabase;
  let server: Server;
  let baseUrl: string;
  let token: string;

  before(async () => {
    db = await createDatabase({ sqlitePath: ':memory:' });
    await seedFoundationMetadata(db);
    await seedAllHskLevels(db);
    const app = createApp(db);
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => resolve());
    });
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 4000;
    baseUrl = `http://127.0.0.1:${port}`;

    const reg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'offline_user@hanzigo.vn',
        password: 'Password123!',
        displayName: 'Học Viên Offline',
      }),
    });
    token = ((await reg.json()) as { token: string }).token;
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await db.close();
  });

  it('exports self-contained offline level pack with all 8 sections hydrated', async () => {
    const res = await fetch(`${baseUrl}/api/offline/packs/3.0/1`);
    assert.equal(res.status, 200);
    const pack = (await res.json()) as {
      packId: string;
      sections: Array<{ id: string; totalLessons: number }>;
      lessonsById: Record<string, { content: Record<string, unknown[]> }>;
    };
    assert.equal(pack.packId, 'pack_hsk1_v30');
    assert.equal(pack.sections.length, 8);
    assert.ok(Object.keys(pack.lessonsById).length >= 8);
    assert.ok(pack.lessonsById['les_hsk1_v30_writing_1'].content.characters.length >= 10);
  });

  it('merges multi-device offline progress and SRS updates without ever losing completed status or highest score', async () => {
    const authHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    };

    // Device A (Web) completes lesson with score 92
    await fetch(`${baseUrl}/api/progress/lessons/les_hsk1_v30_vocab_1`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ status: 'completed', score: 92, timeSpentSec: 200 }),
    });

    // Device B (Mobile, was offline) syncs an older in_progress score 75 on vocab_1 + completed grammar_1 + SRS card
    const syncRes = await fetch(`${baseUrl}/api/sync`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        deviceId: 'android-device-b',
        syncedAt: new Date().toISOString(),
        progressUpdates: [
          {
            lessonId: 'les_hsk1_v30_vocab_1',
            status: 'in_progress',
            score: 75,
            timeSpentSec: 340,
            completedAt: null,
            updatedAt: new Date().toISOString(),
            clientMutationId: 'mob-mut-1',
          },
          {
            lessonId: 'les_hsk1_v30_grammar_1',
            status: 'completed',
            score: 100,
            timeSpentSec: 250,
            completedAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            clientMutationId: 'mob-mut-2',
          },
        ],
        srsUpdates: [
          {
            targetType: 'vocabulary',
            targetId: 'voc_nihao',
            easeFactor: 2.6,
            intervalDays: 4,
            repetitions: 2,
            lapses: 0,
            correctCount: 2,
            incorrectCount: 0,
            memoryRetention: 85,
            nextReviewAt: new Date(Date.now() + 86400000 * 4).toISOString(),
            lastReviewedAt: new Date().toISOString(),
          },
        ],
        favoritesAdded: [{ targetType: 'vocabulary', targetId: 'voc_hanzi' }],
        favoritesRemoved: [],
        studyMinutesDelta: {
          mutationId: 'sess-mut-unique-1',
          studyDate: '2026-12-11',
          durationSec: 600,
        },
      }),
    });

    assert.equal(syncRes.status, 200);
    const synced = (await syncRes.json()) as {
      serverProgress: Array<{ lessonId: string; status: string; score: number; timeSpentSec: number }>;
      serverSrs: Array<{ targetId: string; intervalDays: number }>;
      serverFavorites: Array<{ targetId: string }>;
    };

    const vocab1 = synced.serverProgress.find((p) => p.lessonId === 'les_hsk1_v30_vocab_1')!;
    // Must NOT lose 'completed' or downgrade score 92 -> 75!
    assert.equal(vocab1.status, 'completed');
    assert.equal(vocab1.score, 92);
    assert.equal(vocab1.timeSpentSec, 340);

    const gram1 = synced.serverProgress.find((p) => p.lessonId === 'les_hsk1_v30_grammar_1')!;
    assert.equal(gram1.status, 'completed');
    assert.equal(synced.serverSrs[0].targetId, 'voc_nihao');
    assert.equal(synced.serverFavorites[0].targetId, 'voc_hanzi');
  });
});
