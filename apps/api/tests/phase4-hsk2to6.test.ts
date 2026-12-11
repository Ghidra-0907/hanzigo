import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { HSK_SECTION_CATEGORIES } from '@hanzigo/shared';
import { createDatabase, type AppDatabase } from '../src/db/database.js';
import { seedFoundationMetadata } from '../src/db/seedFoundation.js';
import { seedAllHskLevels } from '../src/db/seedCurriculum.js';
import { createApp } from '../src/app.js';

describe('Phase 4 — Full HSK 1–6 Curriculum Across HSK 2.0 & HSK 3.0', () => {
  let db: AppDatabase;
  let server: Server;
  let baseUrl: string;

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
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await db.close();
  });

  it('populates all 8 required skill sections for EVERY level HSK 1–6 in both HSK 2.0 and HSK 3.0 (96 section matrices)', async () => {
    for (const ver of ['2.0', '3.0']) {
      const overviewRes = await fetch(`${baseUrl}/api/hsk/levels?version=${ver}`);
      assert.equal(overviewRes.status, 200);
      const overview = (await overviewRes.json()) as {
        levels: Array<{ level: number; vocabularyCount: number; lessonCount: number }>;
      };
      assert.equal(overview.levels.length, 6);

      for (let lvl = 1; lvl <= 6; lvl++) {
        const lvlCard = overview.levels.find((l) => l.level === lvl)!;
        assert.ok(lvlCard.vocabularyCount >= 5, `HSK ${lvl} (${ver}) should have verified vocabulary`);
        assert.ok(lvlCard.lessonCount >= 8, `HSK ${lvl} (${ver}) should have at least 8 lessons`);

        const detailRes = await fetch(`${baseUrl}/api/hsk/levels/${lvl}?version=${ver}`);
        assert.equal(detailRes.status, 200);
        const detail = (await detailRes.json()) as {
          sections: Array<{ id: string; totalLessons: number }>;
        };
        assert.equal(detail.sections.length, 8);
        for (const cat of HSK_SECTION_CATEGORIES) {
          const sec = detail.sections.find((s) => s.id === cat.id)!;
          assert.ok(sec.totalLessons >= 1, `Missing lesson in HSK ${lvl} (${ver}) -> ${cat.id}`);
        }
      }
    }
  });

  it('maintains zero vocabulary duplication when cross-level words (准备, 决定, 经验, 效率) map across HSK 2.0 and 3.0', async () => {
    const dupRows = await db.all(
      'SELECT simplified, pinyin, COUNT(*) as cnt FROM vocabulary GROUP BY simplified, pinyin HAVING cnt > 1'
    );
    assert.equal(dupRows.length, 0);

    // 决定 was seeded in HSK 2 bundle with mappings: 3.0->L2, 2.0->L3
    const juedingMaps = await db.all<{ hsk_version: string; hsk_level: number }>(
      `SELECT m.hsk_version, m.hsk_level
       FROM vocabulary_hsk_mappings m
       JOIN vocabulary v ON m.vocabulary_id = v.id
       WHERE v.simplified = '决定'`
    );
    assert.equal(juedingMaps.length, 2);
    assert.equal(juedingMaps.find((m) => m.hsk_version === '3.0')?.hsk_level, 2);
    assert.equal(juedingMaps.find((m) => m.hsk_version === '2.0')?.hsk_level, 3);

    // Unverified records must be 0
    const unverified = await db.get<{ cnt: number }>(
      "SELECT COUNT(*) as cnt FROM vocabulary WHERE review_status != 'verified'"
    );
    assert.equal(Number(unverified?.cnt ?? 0), 0);
  });
});
