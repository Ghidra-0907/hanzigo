import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { HSK_SECTION_CATEGORIES } from '@hanzigo/shared';
import { createDatabase, type AppDatabase } from '../src/db/database.js';
import { seedFoundationMetadata } from '../src/db/seedFoundation.js';
import { seedHsk1 } from '../src/db/seedCurriculum.js';
import { createApp } from '../src/app.js';

describe('Phase 2 — Complete HSK 1 Curriculum (All 8 Sections, HSK 2.0 & 3.0)', () => {
  let db: AppDatabase;
  let server: Server;
  let baseUrl: string;
  let token: string;

  before(async () => {
    db = await createDatabase({ sqlitePath: ':memory:' });
    await seedFoundationMetadata(db);
    await seedHsk1(db);
    const app = createApp(db);
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => resolve());
    });
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 4000;
    baseUrl = `http://127.0.0.1:${port}`;

    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'hsk1student@hanzigo.vn',
        password: 'Password123!',
        displayName: 'Lan Học HSK 1',
      }),
    });
    const reg = (await regRes.json()) as { token: string };
    token = reg.token;
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await db.close();
  });

  it('populates all 8 required HSK 1 sections for both HSK 2.0 and HSK 3.0', async () => {
    for (const ver of ['2.0', '3.0']) {
      const res = await fetch(`${baseUrl}/api/hsk/levels/1?version=${ver}`);
      assert.equal(res.status, 200);
      const body = (await res.json()) as {
        sections: Array<{ id: string; totalLessons: number; lessons: Array<{ id: string }> }>;
      };

      assert.equal(body.sections.length, 8);
      for (const expectedCat of HSK_SECTION_CATEGORIES) {
        const sec = body.sections.find((s) => s.id === expectedCat.id);
        assert.ok(sec, `Missing section ${expectedCat.id} for HSK ${ver}`);
        assert.ok(
          sec.totalLessons >= 1,
          `Expected at least 1 lesson in HSK 1 (${ver}) section ${expectedCat.id}`
        );
      }
    }
  });

  it('strictly separates HSK 2.0 Level 1 vs HSK 3.0 Level 1 vocabulary without duplicate rows', async () => {
    const dupCheck = await db.all<{ simplified: string; cnt: number }>(
      'SELECT simplified, pinyin, COUNT(*) as cnt FROM vocabulary GROUP BY simplified, pinyin HAVING cnt > 1'
    );
    assert.equal(dupCheck.length, 0, 'Found duplicate rows in vocabulary table!');

    const v2L1 = await db.all<{ simplified: string }>(
      `SELECT v.simplified FROM vocabulary v
       JOIN vocabulary_hsk_mappings m ON m.vocabulary_id = v.id
       WHERE m.hsk_version = '2.0' AND m.hsk_level = 1`
    );
    const v3L1 = await db.all<{ simplified: string }>(
      `SELECT v.simplified FROM vocabulary v
       JOIN vocabulary_hsk_mappings m ON m.vocabulary_id = v.id
       WHERE m.hsk_version = '3.0' AND m.hsk_level = 1`
    );

    const v2Words = new Set(v2L1.map((r) => r.simplified));
    const v3Words = new Set(v3L1.map((r) => r.simplified));

    // Words newly introduced at Level 1 in HSK 3.0 (were Level 2/3 in HSK 2.0)
    assert.equal(v3Words.has('汉字'), true);
    assert.equal(v2Words.has('汉字'), false);
    assert.equal(v3Words.has('准备'), true);
    assert.equal(v2Words.has('准备'), false);
  });

  it('hydrates lesson content, serves real WAV audio, grades mock exam, and tracks progress', async () => {
    // 1. Audio WAV verification
    const wavRes = await fetch(`${baseUrl}/api/audio/tone?tones=3-3`);
    assert.equal(wavRes.status, 200);
    assert.equal(wavRes.headers.get('content-type'), 'audio/wav');
    const wavBuf = Buffer.from(await wavRes.arrayBuffer());
    assert.equal(wavBuf.subarray(0, 4).toString('ascii'), 'RIFF');
    assert.equal(wavBuf.subarray(8, 12).toString('ascii'), 'WAVE');

    // 2. Writing lesson hydration & stroke attempt recording
    const writeRes = await fetch(`${baseUrl}/api/lessons/les_hsk1_v30_writing_1`);
    assert.equal(writeRes.status, 200);
    const writeData = (await writeRes.json()) as {
      content: { characters: Array<{ id: string; character: string; strokes: string[] }> };
    };
    assert.ok(writeData.content.characters.length >= 10);
    const hanChar = writeData.content.characters.find((c) => c.character === '汉')!;
    assert.ok(hanChar);
    assert.equal(hanChar.strokes.length, 5);

    const wrtAttempt = await fetch(`${baseUrl}/api/writing/attempts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ characterId: hanChar.id, totalStrokes: 5, mistakes: 1 }),
    });
    assert.equal(wrtAttempt.status, 201);

    // 3. Mock exam grading
    const testLessonRes = await fetch(`${baseUrl}/api/lessons/les_hsk1_v30_test_1`);
    const testLesson = (await testLessonRes.json()) as {
      content: {
        exercises: Array<{
          id: string;
          questions: Array<{ id: string; options: Array<{ id: string; isCorrect: boolean }> }>;
        }>;
      };
    };
    const mockExam = testLesson.content.exercises[0];
    const answers: Record<string, string> = {};
    for (const q of mockExam.questions) {
      answers[q.id] = q.options.find((o) => o.isCorrect)!.id;
    }

    const submitRes = await fetch(`${baseUrl}/api/exercises/${mockExam.id}/submit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ answers }),
    });
    assert.equal(submitRes.status, 200);
    const graded = (await submitRes.json()) as { result: { scorePercent: number; passed: boolean } };
    assert.equal(graded.result.scorePercent, 100);
    assert.equal(graded.result.passed, true);

    // 4. Save lesson completion & verify streak update
    const progRes = await fetch(`${baseUrl}/api/progress/lessons/les_hsk1_v30_test_1`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ status: 'completed', score: 100, timeSpentSec: 300 }),
    });
    assert.equal(progRes.status, 200);

    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const me = (await meRes.json()) as { user: { streakDays: number } };
    assert.equal(me.user.streakDays, 1);
  });
});
