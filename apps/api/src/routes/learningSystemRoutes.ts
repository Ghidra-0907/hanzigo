import crypto from 'node:crypto';
import type { Express } from 'express';
import {
  calculateNextSrsState,
  createInitialSrsCard,
  normalizePinyin,
  stripVietnameseAccents,
  summarizeSrsPortfolio,
  type HskVersion,
  type SrsCardState,
  type SrsGrade,
} from '@hanzigo/shared';
import type { AppDatabase } from '../db/database.js';
import { requireAuth, type AuthedRequest } from '../app.js';
import { loadVocabularyDetail } from './curriculumRoutes.js';

function mapSrsRow(row: Record<string, unknown>): SrsCardState {
  return {
    targetType: String(row.target_type) as SrsCardState['targetType'],
    targetId: String(row.target_id),
    easeFactor: Number(row.ease_factor),
    intervalDays: Number(row.interval_days),
    repetitions: Number(row.repetitions),
    lapses: Number(row.lapses),
    correctCount: Number(row.correct_count),
    incorrectCount: Number(row.incorrect_count),
    memoryRetention: Number(row.memory_retention),
    nextReviewAt: String(row.next_review_at),
    lastReviewedAt: row.last_reviewed_at ? String(row.last_reviewed_at) : null,
  };
}

export function registerLearningSystemRoutes(app: Express, db: AppDatabase) {
  // ==========================================================================
  // 1. DICTIONARY SEARCH, RELATED WORDS, FAVORITES & SEARCH HISTORY
  // ==========================================================================
  app.get('/api/dictionary/search', async (req: AuthedRequest, res) => {
    const rawQuery = String(req.query.q ?? '').trim();
    const version =
      req.query.version === '2.0' || req.query.version === '3.0'
        ? (req.query.version as HskVersion)
        : undefined;
    const level = req.query.level ? Number(req.query.level) : undefined;

    if (rawQuery && req.userId) {
      await db.run(
        `INSERT INTO search_history (id, user_id, query, searched_at) VALUES (?, ?, ?, ?)`,
        [`sh_${crypto.randomUUID()}`, req.userId, rawQuery, new Date().toISOString()]
      );
    }

    let candidateIds: Array<{ id: string }> = [];

    if (!rawQuery) {
      if (version && level) {
        candidateIds = await db.all<{ id: string }>(
          `SELECT DISTINCT v.id FROM vocabulary v
           JOIN vocabulary_hsk_mappings m ON m.vocabulary_id = v.id
           WHERE m.hsk_version = ? AND m.hsk_level = ?
           ORDER BY v.id ASC LIMIT 80`,
          [version, level]
        );
      } else if (version) {
        candidateIds = await db.all<{ id: string }>(
          `SELECT DISTINCT v.id FROM vocabulary v
           JOIN vocabulary_hsk_mappings m ON m.vocabulary_id = v.id
           WHERE m.hsk_version = ?
           ORDER BY m.hsk_level ASC LIMIT 80`,
          [version]
        );
      } else {
        candidateIds = await db.all<{ id: string }>('SELECT id FROM vocabulary LIMIT 80');
      }
    } else {
      const normPy = normalizePinyin(rawQuery);
      const viPlain = stripVietnameseAccents(rawQuery);
      const likeRaw = `%${rawQuery.toLowerCase()}%`;
      const likePyPlain = normPy.plain ? `%${normPy.plain}%` : likeRaw;
      const likePyCompact = normPy.compact ? `%${normPy.compact}%` : likeRaw;
      const likePyNum = normPy.numbered ? `%${normPy.numbered}%` : likeRaw;
      const likeViPlain = `%${viPlain}%`;

      candidateIds = await db.all<{ id: string }>(
        `SELECT DISTINCT v.id
         FROM vocabulary v
         LEFT JOIN vocabulary_meanings vm ON vm.vocabulary_id = v.id
         LEFT JOIN vocabulary_hsk_mappings hm ON hm.vocabulary_id = v.id
         WHERE (
           v.simplified LIKE ?
           OR v.traditional LIKE ?
           OR LOWER(v.pinyin) LIKE ?
           OR v.pinyin_plain LIKE ?
           OR REPLACE(v.pinyin_plain, ' ', '') LIKE ?
           OR v.pinyin_numbered LIKE ?
           OR LOWER(vm.meaning_vi) LIKE ?
           OR vm.meaning_vi_plain LIKE ?
           OR LOWER(COALESCE(vm.meaning_en, '')) LIKE ?
         )
         ${version ? 'AND hm.hsk_version = ?' : ''}
         ${level ? 'AND hm.hsk_level = ?' : ''}
         LIMIT 60`,
        [
          likeRaw,
          likeRaw,
          likeRaw,
          likePyPlain,
          likePyCompact,
          likePyNum,
          likeRaw,
          likeViPlain,
          likeRaw,
          ...(version ? [version] : []),
          ...(level ? [level] : []),
        ]
      );
    }

    const items = [];
    for (const c of candidateIds) {
      const detail = await loadVocabularyDetail(db, c.id);
      if (detail) items.push(detail);
    }

    res.json({ query: rawQuery, count: items.length, results: items });
  });

  app.get('/api/dictionary/words/:vocabId', async (req, res) => {
    const vocabId = String(req.params.vocabId);
    const word = await loadVocabularyDetail(db, vocabId);
    if (!word) {
      res.status(404).json({ error: 'Không tìm thấy từ vựng.' });
      return;
    }

    // Find related words sharing a character or topic
    const chars = Array.from(word.simplified).filter((c) => c.trim().length > 0);
    const firstCharPattern = chars.length > 0 ? `%${chars[0]}%` : '';
    const primaryTopic = word.meanings[0]?.topic ?? '';

    const relatedRows = await db.all<{ id: string }>(
      `SELECT DISTINCT v.id
       FROM vocabulary v
       LEFT JOIN vocabulary_meanings vm ON vm.vocabulary_id = v.id
       WHERE v.id != ?
         AND (
           (? != '' AND v.simplified LIKE ?)
           OR vm.topic = ?
         )
       LIMIT 6`,
      [vocabId, firstCharPattern, firstCharPattern, primaryTopic]
    );

    const related = [];
    for (const r of relatedRows) {
      const d = await loadVocabularyDetail(db, r.id);
      if (d) related.push(d);
    }

    res.json({ word, related });
  });

  app.get('/api/dictionary/history', requireAuth, async (req: AuthedRequest, res) => {
    const rows = await db.all<{ query: string; searched_at: string }>(
      `SELECT query, MAX(searched_at) as searched_at
       FROM search_history
       WHERE user_id = ?
       GROUP BY query
       ORDER BY searched_at DESC
       LIMIT 15`,
      [req.userId!]
    );
    res.json({ history: rows });
  });

  app.delete('/api/dictionary/history', requireAuth, async (req: AuthedRequest, res) => {
    await db.run('DELETE FROM search_history WHERE user_id = ?', [req.userId!]);
    res.json({ cleared: true });
  });

  // Favorites
  app.get('/api/favorites', requireAuth, async (req: AuthedRequest, res) => {
    const rows = await db.all<{ target_type: string; target_id: string; created_at: string }>(
      'SELECT target_type, target_id, created_at FROM user_favorites WHERE user_id = ? ORDER BY created_at DESC',
      [req.userId!]
    );
    const vocabulary = [];
    for (const r of rows) {
      if (r.target_type === 'vocabulary') {
        const v = await loadVocabularyDetail(db, r.target_id);
        if (v) vocabulary.push(v);
      }
    }
    res.json({ favorites: rows, vocabulary });
  });

  app.post('/api/favorites', requireAuth, async (req: AuthedRequest, res) => {
    const targetType = String(req.body?.targetType ?? 'vocabulary');
    const targetId = String(req.body?.targetId ?? '');
    if (!targetId) {
      res.status(400).json({ error: 'Thiếu targetId.' });
      return;
    }

    await db.run(
      `INSERT INTO user_favorites (id, user_id, target_type, target_id, created_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(user_id, target_type, target_id) DO NOTHING`,
      [`fav_${crypto.randomUUID()}`, req.userId!, targetType, targetId, new Date().toISOString()]
    );
    res.status(201).json({ saved: true, targetType, targetId });
  });

  app.delete('/api/favorites/:targetType/:targetId', requireAuth, async (req: AuthedRequest, res) => {
    await db.run(
      'DELETE FROM user_favorites WHERE user_id = ? AND target_type = ? AND target_id = ?',
      [req.userId!, String(req.params.targetType), String(req.params.targetId)]
    );
    res.json({ removed: true });
  });

  // ==========================================================================
  // 2. FLASHCARDS & USER CUSTOM DECKS
  // ==========================================================================
  app.get('/api/flashcards/hsk', async (req, res) => {
    const version: HskVersion = req.query.version === '2.0' ? '2.0' : '3.0';
    const level = Math.max(1, Math.min(9, Number(req.query.level ?? 1)));

    const rows = await db.all<{ vocabulary_id: string }>(
      `SELECT vocabulary_id FROM vocabulary_hsk_mappings
       WHERE hsk_version = ? AND hsk_level = ?`,
      [version, level]
    );
    const cards = [];
    for (const r of rows) {
      const v = await loadVocabularyDetail(db, r.vocabulary_id);
      if (v) cards.push(v);
    }
    res.json({ hskVersion: version, level, cards });
  });

  app.get('/api/decks', requireAuth, async (req: AuthedRequest, res) => {
    const decks = await db.all<Record<string, unknown>>(
      'SELECT * FROM custom_decks WHERE user_id = ? ORDER BY created_at DESC',
      [req.userId!]
    );
    const hydrated = [];
    for (const d of decks) {
      const cards = await db.all<Record<string, unknown>>(
        'SELECT * FROM custom_deck_cards WHERE deck_id = ? ORDER BY created_at ASC',
        [String(d.id)]
      );
      hydrated.push({
        id: String(d.id),
        name: String(d.name),
        description: String(d.description),
        createdAt: String(d.created_at),
        cards: cards.map((c) => ({
          id: String(c.id),
          vocabularyId: c.vocabulary_id ? String(c.vocabulary_id) : null,
          frontZh: String(c.front_zh),
          backPinyin: String(c.back_pinyin),
          backMeaningVi: String(c.back_meaning_vi),
        })),
      });
    }
    res.json({ decks: hydrated });
  });

  app.post('/api/decks', requireAuth, async (req: AuthedRequest, res) => {
    const name = String(req.body?.name ?? '').trim();
    const description = String(req.body?.description ?? '').trim();
    if (!name) {
      res.status(400).json({ error: 'Vui lòng nhập tên bộ thẻ.' });
      return;
    }
    const id = `deck_${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    await db.run(
      'INSERT INTO custom_decks (id, user_id, name, description, created_at) VALUES (?, ?, ?, ?, ?)',
      [id, req.userId!, name, description, now]
    );
    res.status(201).json({ deck: { id, name, description, createdAt: now, cards: [] } });
  });

  app.post('/api/decks/:deckId/cards', requireAuth, async (req: AuthedRequest, res) => {
    const deckId = String(req.params.deckId);
    const deck = await db.get('SELECT id FROM custom_decks WHERE id = ? AND user_id = ?', [
      deckId,
      req.userId!,
    ]);
    if (!deck) {
      res.status(404).json({ error: 'Không tìm thấy bộ thẻ.' });
      return;
    }

    const frontZh = String(req.body?.frontZh ?? '').trim();
    const backPinyin = String(req.body?.backPinyin ?? '').trim();
    const backMeaningVi = String(req.body?.backMeaningVi ?? '').trim();
    if (!frontZh || !backMeaningVi) {
      res.status(400).json({ error: 'Cần nhập đầy đủ chữ Hán và nghĩa tiếng Việt.' });
      return;
    }

    const cardId = `dcard_${crypto.randomUUID()}`;
    await db.run(
      `INSERT INTO custom_deck_cards (id, deck_id, vocabulary_id, front_zh, back_pinyin, back_meaning_vi, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        cardId,
        deckId,
        req.body?.vocabularyId ? String(req.body.vocabularyId) : null,
        frontZh,
        backPinyin || normalizePinyin(frontZh).original,
        backMeaningVi,
        new Date().toISOString(),
      ]
    );
    res.status(201).json({
      card: { id: cardId, deckId, frontZh, backPinyin, backMeaningVi },
    });
  });

  app.delete('/api/decks/:deckId', requireAuth, async (req: AuthedRequest, res) => {
    await db.run('DELETE FROM custom_decks WHERE id = ? AND user_id = ?', [
      String(req.params.deckId),
      req.userId!,
    ]);
    res.json({ deleted: true });
  });

  // ==========================================================================
  // 3. SPACED REPETITION SYSTEM (SRS)
  // ==========================================================================
  app.get('/api/srs/overview', requireAuth, async (req: AuthedRequest, res) => {
    const rows = await db.all<Record<string, unknown>>(
      'SELECT * FROM review_schedule WHERE user_id = ? ORDER BY next_review_at ASC',
      [req.userId!]
    );
    const allCards = rows.map(mapSrsRow);
    const now = new Date();
    const summary = summarizeSrsPortfolio(allCards, now);

    const dueCards = [];
    for (const card of allCards) {
      if (new Date(card.nextReviewAt).getTime() <= now.getTime()) {
        const vocab =
          card.targetType === 'vocabulary'
            ? await loadVocabularyDetail(db, card.targetId)
            : null;
        if (vocab) {
          dueCards.push({ state: card, vocabulary: vocab });
        }
      }
    }

    res.json({ summary, dueCards });
  });

  app.post('/api/srs/enroll', requireAuth, async (req: AuthedRequest, res) => {
    const version: HskVersion = req.body?.hskVersion === '2.0' ? '2.0' : '3.0';
    const level = Math.max(1, Math.min(9, Number(req.body?.hskLevel ?? 1)));
    const vocabId = req.body?.vocabularyId ? String(req.body.vocabularyId) : null;
    const nowIso = new Date().toISOString();

    let targetIds: string[] = [];
    if (vocabId) {
      targetIds = [vocabId];
    } else {
      const mapped = await db.all<{ vocabulary_id: string }>(
        'SELECT vocabulary_id FROM vocabulary_hsk_mappings WHERE hsk_version = ? AND hsk_level = ? LIMIT 30',
        [version, level]
      );
      targetIds = mapped.map((m) => m.vocabulary_id);
    }

    let added = 0;
    for (const tid of targetIds) {
      const result = await db.run(
        `INSERT INTO review_schedule
         (id, user_id, target_type, target_id, ease_factor, interval_days, repetitions, lapses, correct_count, incorrect_count, memory_retention, next_review_at)
         VALUES (?, ?, 'vocabulary', ?, 2.5, 0, 0, 0, 0, 0, 0, ?)
         ON CONFLICT(user_id, target_type, target_id) DO NOTHING`,
        [`srs_${crypto.randomUUID()}`, req.userId!, tid, nowIso]
      );
      added += result.changes;
    }

    res.json({ enrolledCount: added, totalRequested: targetIds.length });
  });

  app.post('/api/srs/review', requireAuth, async (req: AuthedRequest, res) => {
    const targetType = (req.body?.targetType ?? 'vocabulary') as SrsCardState['targetType'];
    const targetId = String(req.body?.targetId ?? '');
    const gradeNum = Number(req.body?.grade ?? 4);
    const grade = Math.max(0, Math.min(5, Math.round(gradeNum))) as SrsGrade;

    if (!targetId) {
      res.status(400).json({ error: 'Thiếu targetId.' });
      return;
    }

    const existingRow = await db.get<Record<string, unknown>>(
      'SELECT * FROM review_schedule WHERE user_id = ? AND target_type = ? AND target_id = ?',
      [req.userId!, targetType, targetId]
    );

    const baseState = existingRow
      ? mapSrsRow(existingRow)
      : createInitialSrsCard(targetType, targetId);
    const nextState = calculateNextSrsState(baseState, grade, new Date());

    if (existingRow) {
      await db.run(
        `UPDATE review_schedule
         SET ease_factor = ?, interval_days = ?, repetitions = ?, lapses = ?,
             correct_count = ?, incorrect_count = ?, memory_retention = ?,
             next_review_at = ?, last_reviewed_at = ?
         WHERE user_id = ? AND target_type = ? AND target_id = ?`,
        [
          nextState.easeFactor,
          nextState.intervalDays,
          nextState.repetitions,
          nextState.lapses,
          nextState.correctCount,
          nextState.incorrectCount,
          nextState.memoryRetention,
          nextState.nextReviewAt,
          nextState.lastReviewedAt,
          req.userId!,
          targetType,
          targetId,
        ]
      );
    } else {
      await db.run(
        `INSERT INTO review_schedule
         (id, user_id, target_type, target_id, ease_factor, interval_days, repetitions, lapses,
          correct_count, incorrect_count, memory_retention, next_review_at, last_reviewed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          `srs_${crypto.randomUUID()}`,
          req.userId!,
          targetType,
          targetId,
          nextState.easeFactor,
          nextState.intervalDays,
          nextState.repetitions,
          nextState.lapses,
          nextState.correctCount,
          nextState.incorrectCount,
          nextState.memoryRetention,
          nextState.nextReviewAt,
          nextState.lastReviewedAt,
        ]
      );
    }

    res.json({ card: nextState });
  });

  // ==========================================================================
  // 4. PROGRESS & ANALYTICS DASHBOARD
  // ==========================================================================
  app.get('/api/stats/dashboard', requireAuth, async (req: AuthedRequest, res) => {
    const version: HskVersion = req.query.version === '2.0' ? '2.0' : '3.0';
    const userRow = await db.get<Record<string, unknown>>('SELECT * FROM users WHERE id = ?', [
      req.userId!,
    ]);

    const completedLessons = await db.get<{ cnt: number }>(
      `SELECT COUNT(*) as cnt FROM learning_progress p
       JOIN lessons l ON p.lesson_id = l.id
       WHERE p.user_id = ? AND p.status = 'completed' AND l.hsk_version = ?`,
      [req.userId!, version]
    );

    const totalLessons = await db.get<{ cnt: number }>(
      'SELECT COUNT(*) as cnt FROM lessons WHERE hsk_version = ?',
      [version]
    );

    const totalStudySecRow = await db.get<{ total_sec: number }>(
      'SELECT COALESCE(SUM(duration_sec), 0) as total_sec FROM study_sessions WHERE user_id = ?',
      [req.userId!]
    );

    const dailySessions = await db.all<{ study_date: string; sec: number }>(
      `SELECT study_date, SUM(duration_sec) as sec
       FROM study_sessions
       WHERE user_id = ?
       GROUP BY study_date
       ORDER BY study_date DESC
       LIMIT 7`,
      [req.userId!]
    );

    const srsRows = await db.all<Record<string, unknown>>(
      'SELECT * FROM review_schedule WHERE user_id = ?',
      [req.userId!]
    );
    const srsSummary = summarizeSrsPortfolio(srsRows.map(mapSrsRow));

    const recentExams = await db.all<Record<string, unknown>>(
      `SELECT ea.*, e.title_vi, e.hsk_level, e.hsk_version
       FROM exam_attempts ea
       JOIN exercises e ON ea.exercise_id = e.id
       WHERE ea.user_id = ?
       ORDER BY ea.created_at DESC
       LIMIT 10`,
      [req.userId!]
    );

    const writingCount = await db.get<{ cnt: number; avg_acc: number }>(
      `SELECT COUNT(*) as cnt, COALESCE(AVG(accuracy_percent), 0) as avg_acc
       FROM writing_attempts WHERE user_id = ?`,
      [req.userId!]
    );

    res.json({
      hskVersion: version,
      streakDays: Number(userRow?.streak_days ?? 0),
      completedLessons: Number(completedLessons?.cnt ?? 0),
      totalLessons: Number(totalLessons?.cnt ?? 0),
      totalStudyMinutes: Math.round(Number(totalStudySecRow?.total_sec ?? 0) / 60),
      dailyStudy: dailySessions.map((d) => ({
        date: d.study_date,
        minutes: Math.max(1, Math.round(Number(d.sec) / 60)),
      })),
      srs: srsSummary,
      writing: {
        totalPractices: Number(writingCount?.cnt ?? 0),
        averageAccuracy: Math.round(Number(writingCount?.avg_acc ?? 0)),
      },
      recentExams: recentExams.map((ex) => ({
        id: String(ex.id),
        titleVi: String(ex.title_vi),
        hskLevel: Number(ex.hsk_level),
        hskVersion: String(ex.hsk_version),
        scorePercent: Number(ex.score_percent),
        passed: Boolean(Number(ex.passed)),
        createdAt: String(ex.created_at),
        breakdown:
          typeof ex.breakdown_json === 'string'
            ? JSON.parse(ex.breakdown_json)
            : ex.breakdown_json,
      })),
    });
  });
}
