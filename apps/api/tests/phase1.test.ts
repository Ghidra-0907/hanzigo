import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { createDatabase, type AppDatabase } from '../src/db/database.js';
import { seedFoundationMetadata } from '../src/db/seedFoundation.js';
import { createApp } from '../src/app.js';

describe('Phase 1 — Foundation API, Database Schema & Auth', () => {
  let db: AppDatabase;
  let server: Server;
  let baseUrl: string;

  before(async () => {
    db = await createDatabase({ sqlitePath: ':memory:' });
    await seedFoundationMetadata(db);
    const app = createApp(db);
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => resolve());
    });
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 4000;
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await db.close();
  });

  it('returns healthy status and seeded open license provenance metadata', async () => {
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = (await healthRes.json()) as { status: string; licensesRegistered: number };
    assert.equal(health.status, 'ok');
    assert.ok(health.licensesRegistered >= 3);

    const metaRes = await fetch(`${baseUrl}/api/metadata/sources`);
    assert.equal(metaRes.status, 200);
    const meta = (await metaRes.json()) as { sources: Array<{ code: string }> };
    const codes = meta.sources.map((s) => s.code);
    assert.ok(codes.includes('CC_CEDICT'));
    assert.ok(codes.includes('MAKEMEAHANZI'));
    assert.ok(codes.includes('HANZIGO_EDITORIAL'));
  });

  it('registers, logs in, reads profile, and updates HSK 2.0/3.0 preference', async () => {
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'learner@hanzigo.vn',
        password: 'Password123!',
        displayName: 'Minh Học Hán Ngữ',
        preferredHskVersion: '3.0',
      }),
    });
    assert.equal(regRes.status, 201);
    const regBody = (await regRes.json()) as { token: string; user: { id: string; preferredHskVersion: string } };
    assert.ok(regBody.token);
    assert.equal(regBody.user.preferredHskVersion, '3.0');

    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'learner@hanzigo.vn',
        password: 'Password123!',
      }),
    });
    assert.equal(loginRes.status, 200);

    const patchRes = await fetch(`${baseUrl}/api/auth/profile`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${regBody.token}`,
      },
      body: JSON.stringify({
        preferredHskVersion: '2.0',
        targetHskLevel: 4,
      }),
    });
    assert.equal(patchRes.status, 200);
    const patchBody = (await patchRes.json()) as { user: { preferredHskVersion: string; targetHskLevel: number } };
    assert.equal(patchBody.user.preferredHskVersion, '2.0');
    assert.equal(patchBody.user.targetHskLevel, 4);
  });

  it('enforces deduplicated vocabulary while supporting separate HSK 2.0 and HSK 3.0 mappings', async () => {
    await db.run(
      `INSERT INTO vocabulary (id, simplified, traditional, pinyin, pinyin_plain, pinyin_numbered, tones, source_id, review_status)
       VALUES ('voc_test_1', '准备', '準備', 'zhǔn bèi', 'zhun bei', 'zhun3 bei4', '3-4', 'src_hanzigo_editorial', 'verified')`
    );

    // Map single vocabulary entry to HSK 2.0 Level 2 AND HSK 3.0 Level 1 without duplicating vocabulary row!
    await db.run(
      `INSERT INTO vocabulary_hsk_mappings (id, vocabulary_id, hsk_version, hsk_level, topic)
       VALUES ('map_1', 'voc_test_1', '2.0', 2, 'Kế hoạch'),
              ('map_2', 'voc_test_1', '3.0', 1, 'Học tập & Đời sống')`
    );

    // Duplicate simplified+pinyin insert must be rejected by UNIQUE constraint
    await assert.rejects(async () => {
      await db.run(
        `INSERT INTO vocabulary (id, simplified, pinyin, pinyin_plain, pinyin_numbered, tones, source_id)
         VALUES ('voc_dup', '准备', 'zhǔn bèi', 'zhun bei', 'zhun3 bei4', '3-4', 'src_hanzigo_editorial')`
      );
    });

    const v2Res = await fetch(`${baseUrl}/api/hsk/levels?version=2.0`);
    const v2Data = (await v2Res.json()) as { levels: Array<{ level: number; vocabularyCount: number }> };
    assert.equal(v2Data.levels.find((l) => l.level === 2)?.vocabularyCount, 1);
    assert.equal(v2Data.levels.find((l) => l.level === 1)?.vocabularyCount, 0);

    const v3Res = await fetch(`${baseUrl}/api/hsk/levels?version=3.0`);
    const v3Data = (await v3Res.json()) as { levels: Array<{ level: number; vocabularyCount: number }> };
    assert.equal(v3Data.levels.find((l) => l.level === 1)?.vocabularyCount, 1);
    assert.equal(v3Data.levels.find((l) => l.level === 2)?.vocabularyCount, 0);
  });
});
