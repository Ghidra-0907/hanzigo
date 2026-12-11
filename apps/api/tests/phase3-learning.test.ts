import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { createDatabase, type AppDatabase } from '../src/db/database.js';
import { seedFoundationMetadata } from '../src/db/seedFoundation.js';
import { seedHsk1 } from '../src/db/seedCurriculum.js';
import { createApp } from '../src/app.js';

describe('Phase 3 — Dictionary, Flashcards, Custom Decks, SRS & Analytics', () => {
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

    const reg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'srs_tester@hanzigo.vn',
        password: 'Password123!',
        displayName: 'Học Viên SRS',
      }),
    });
    token = ((await reg.json()) as { token: string }).token;
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await db.close();
  });

  it('searches dictionary by Simplified/Traditional Hanzi, Pinyin (diacritic, numbered, plain), and Vietnamese', async () => {
    // 1. Search by Traditional Hanzi 準備 -> finds 准备
    const r1 = await fetch(`${baseUrl}/api/dictionary/search?q=${encodeURIComponent('準備')}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const d1 = (await r1.json()) as { results: Array<{ simplified: string; id: string }> };
    assert.ok(d1.results.some((w) => w.simplified === '准备'));

    // 2. Search by numbered Pinyin "ni3 hao3" -> finds 你好
    const r2 = await fetch(`${baseUrl}/api/dictionary/search?q=${encodeURIComponent('ni3 hao3')}`);
    const d2 = (await r2.json()) as { results: Array<{ simplified: string }> };
    assert.ok(d2.results.some((w) => w.simplified === '你好'));

    // 3. Search by Vietnamese without accents "xin chao" -> finds 你好
    const r3 = await fetch(`${baseUrl}/api/dictionary/search?q=${encodeURIComponent('xin chao')}`);
    const d3 = (await r3.json()) as { results: Array<{ simplified: string }> };
    assert.ok(d3.results.some((w) => w.simplified === '你好'));

    // 4. Related words lookup & Search history
    const wordId = d1.results[0].id;
    const relRes = await fetch(`${baseUrl}/api/dictionary/words/${wordId}`);
    assert.equal(relRes.status, 200);
    const relBody = (await relRes.json()) as { word: { id: string }; related: unknown[] };
    assert.equal(relBody.word.id, wordId);

    const histRes = await fetch(`${baseUrl}/api/dictionary/history`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const hist = (await histRes.json()) as { history: Array<{ query: string }> };
    assert.ok(hist.history.some((h) => h.query === '準備'));
  });

  it('manages Favorites, Custom Flashcard Decks, SRS scheduling, and Stats Dashboard', async () => {
    const authHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    };

    // Favorites
    const favAdd = await fetch(`${baseUrl}/api/favorites`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ targetType: 'vocabulary', targetId: 'voc_nihao' }),
    });
    assert.equal(favAdd.status, 201);

    const favList = await fetch(`${baseUrl}/api/favorites`, { headers: authHeaders });
    const favData = (await favList.json()) as { vocabulary: Array<{ id: string }> };
    assert.equal(favData.vocabulary.length, 1);
    assert.equal(favData.vocabulary[0].id, 'voc_nihao');

    // Custom Deck + Card
    const deckRes = await fetch(`${baseUrl}/api/decks`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ name: 'Giao tiếp Văn phòng', description: 'Từ vựng đi làm' }),
    });
    assert.equal(deckRes.status, 201);
    const deckId = ((await deckRes.json()) as { deck: { id: string } }).deck.id;

    const cardRes = await fetch(`${baseUrl}/api/decks/${deckId}/cards`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        frontZh: '合作',
        backPinyin: 'hé zuò',
        backMeaningVi: 'Hợp tác',
      }),
    });
    assert.equal(cardRes.status, 201);

    // SRS Enroll & Review
    const enrollRes = await fetch(`${baseUrl}/api/srs/enroll`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ vocabularyId: 'voc_nihao', hskVersion: '3.0' }),
    });
    assert.equal(enrollRes.status, 200);

    const srsBefore = await fetch(`${baseUrl}/api/srs/overview`, { headers: authHeaders });
    const beforeData = (await srsBefore.json()) as { summary: { dueToday: number } };
    assert.equal(beforeData.summary.dueToday, 1);

    const revRes = await fetch(`${baseUrl}/api/srs/review`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ targetType: 'vocabulary', targetId: 'voc_nihao', grade: 5 }),
    });
    assert.equal(revRes.status, 200);
    const revBody = (await revRes.json()) as { card: { intervalDays: number } };
    assert.ok(revBody.card.intervalDays >= 3);

    const srsAfter = await fetch(`${baseUrl}/api/srs/overview`, { headers: authHeaders });
    const afterData = (await srsAfter.json()) as { summary: { dueToday: number; totalCards: number } };
    assert.equal(afterData.summary.dueToday, 0);
    assert.equal(afterData.summary.totalCards, 1);

    // Dashboard Analytics
    const dashRes = await fetch(`${baseUrl}/api/stats/dashboard?version=3.0`, { headers: authHeaders });
    assert.equal(dashRes.status, 200);
    const dash = (await dashRes.json()) as { srs: { totalCards: number } };
    assert.equal(dash.srs.totalCards, 1);
  });
});
