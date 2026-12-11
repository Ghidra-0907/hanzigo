import crypto from 'node:crypto';
import type { Express } from 'express';
import {
  HSK_SECTION_CATEGORIES,
  mergeLearningProgress,
  mergeSrsCardState,
  type HskVersion,
  type LearningProgressRecord,
  type SrsCardState,
  type SyncMutationBatch,
} from '@hanzigo/shared';
import type { AppDatabase } from '../db/database.js';
import { requireAuth, type AuthedRequest } from '../app.js';
import { loadExerciseSet, loadVocabularyDetail } from './curriculumRoutes.js';

export function registerOfflineSyncRoutes(app: Express, db: AppDatabase) {
  // ==========================================================================
  // 1. DOWNLOADABLE OFFLINE PACK BY HSK VERSION & LEVEL
  // ==========================================================================
  app.get('/api/offline/packs/:version/:level', async (req, res) => {
    const version: HskVersion = req.params.version === '2.0' ? '2.0' : '3.0';
    const level = Number(req.params.level);
    if (!Number.isInteger(level) || level < 1 || level > 9) {
      res.status(400).json({ error: 'Cấp HSK không hợp lệ.' });
      return;
    }

    const dsVer = await db.get<{ version_tag: string }>(
      'SELECT version_tag FROM dataset_versions ORDER BY imported_at DESC LIMIT 1'
    );

    const lessons = await db.all<Record<string, unknown>>(
      'SELECT * FROM lessons WHERE hsk_version = ? AND hsk_level = ? ORDER BY category ASC, order_index ASC',
      [version, level]
    );

    const hydratedLessons: Record<string, unknown> = {};
    for (const les of lessons) {
      const lessonId = String(les.id);
      const rawItems = await db.all<Record<string, unknown>>(
        'SELECT * FROM lesson_items WHERE lesson_id = ? ORDER BY order_index ASC',
        [lessonId]
      );

      const vocabulary = [];
      const grammar = [];
      const readingPassages = [];
      const dialogues = [];
      const characters = [];
      const exercises = [];

      for (const item of rawItems) {
        const refId = String(item.item_ref_id);
        const itemType = String(item.item_type);
        if (itemType === 'vocabulary') {
          const v = await loadVocabularyDetail(db, refId);
          if (v) vocabulary.push(v);
        } else if (itemType === 'grammar') {
          const g = await db.get<Record<string, unknown>>('SELECT * FROM grammar WHERE id = ?', [refId]);
          if (g) {
            const exs = await db.all<Record<string, unknown>>(
              'SELECT * FROM examples WHERE grammar_id = ?',
              [refId]
            );
            grammar.push({
              id: String(g.id),
              hskVersion: String(g.hsk_version),
              hskLevel: Number(g.hsk_level),
              titleVi: String(g.title_vi),
              structure: String(g.structure),
              explanationVi: String(g.explanation_vi),
              usageVi: String(g.usage_vi),
              commonMistakesVi:
                typeof g.common_mistakes_json === 'string'
                  ? JSON.parse(g.common_mistakes_json)
                  : g.common_mistakes_json,
              examples: exs.map((e) => ({
                id: String(e.id),
                chinese: String(e.chinese),
                pinyin: String(e.pinyin),
                meaningVi: String(e.meaning_vi),
              })),
            });
          }
        } else if (itemType === 'reading') {
          const rp = await db.get<Record<string, unknown>>(
            'SELECT * FROM reading_passages WHERE id = ?',
            [refId]
          );
          if (rp) {
            readingPassages.push({
              id: String(rp.id),
              hskVersion: String(rp.hsk_version),
              hskLevel: Number(rp.hsk_level),
              titleZh: String(rp.title_zh),
              titleVi: String(rp.title_vi),
              topic: String(rp.topic),
              sentences:
                typeof rp.sentences_json === 'string'
                  ? JSON.parse(rp.sentences_json)
                  : rp.sentences_json,
              exercise: await loadExerciseSet(db, `ex_${refId}`),
            });
          }
        } else if (itemType === 'dialogue') {
          const dlg = await db.get<Record<string, unknown>>(
            'SELECT * FROM dialogues WHERE id = ?',
            [refId]
          );
          if (dlg) {
            const turns = await db.all<Record<string, unknown>>(
              'SELECT * FROM dialogue_turns WHERE dialogue_id = ? ORDER BY turn_index ASC',
              [refId]
            );
            dialogues.push({
              id: String(dlg.id),
              hskVersion: String(dlg.hsk_version),
              hskLevel: Number(dlg.hsk_level),
              titleVi: String(dlg.title_vi),
              titleZh: String(dlg.title_zh),
              topic: String(dlg.topic),
              situationVi: String(dlg.situation_vi),
              turns: turns.map((t) => ({
                speaker: String(t.speaker),
                roleVi: String(t.role_vi),
                chinese: String(t.chinese),
                pinyin: String(t.pinyin),
                meaningVi: String(t.meaning_vi),
              })),
            });
          }
        } else if (itemType === 'character') {
          const ch = await db.get<Record<string, unknown>>(
            'SELECT * FROM characters WHERE id = ?',
            [refId]
          );
          if (ch) {
            characters.push({
              id: String(ch.id),
              character: String(ch.character),
              pinyin: String(ch.pinyin),
              meaningVi: String(ch.meaning_vi),
              radical: String(ch.radical),
              strokeCount: Number(ch.stroke_count),
              strokeOrderGuideVi: String(ch.stroke_order_guide_vi),
              strokes:
                typeof ch.strokes_json === 'string'
                  ? JSON.parse(ch.strokes_json)
                  : ch.strokes_json,
              medians:
                typeof ch.medians_json === 'string'
                  ? JSON.parse(ch.medians_json)
                  : ch.medians_json,
            });
          }
        } else if (itemType === 'exercise') {
          const exSet = await loadExerciseSet(db, refId);
          if (exSet) exercises.push(exSet);
        }
      }

      hydratedLessons[lessonId] = {
        lesson: {
          id: lessonId,
          hskVersion: String(les.hsk_version),
          hskLevel: Number(les.hsk_level),
          category: String(les.category),
          orderIndex: Number(les.order_index),
          titleVi: String(les.title_vi),
          titleZh: String(les.title_zh),
          summaryVi: String(les.summary_vi),
          estimatedMinutes: Number(les.estimated_minutes),
          itemCount: rawItems.length,
        },
        content: {
          vocabulary,
          grammar,
          readingPassages,
          dialogues,
          characters,
          exercises,
        },
      };
    }

    const sections = HSK_SECTION_CATEGORIES.map((sec) => {
      const secLessons = lessons
        .filter((l) => l.category === sec.id)
        .map((l) => (hydratedLessons[String(l.id)] as { lesson: Record<string, unknown> }).lesson);
      return {
        ...sec,
        lessons: secLessons,
        totalLessons: secLessons.length,
        completedLessons: 0,
      };
    });

    res.json({
      packId: `pack_hsk${level}_v${version.replace('.', '')}`,
      datasetVersion: dsVer?.version_tag ?? '2026.12.1',
      downloadedAt: new Date().toISOString(),
      hskVersion: version,
      hskLevel: level,
      sections,
      lessonsById: hydratedLessons,
    });
  });

  // ==========================================================================
  // 2. BIDIRECTIONAL CONFLICT-FREE OFFLINE SYNC
  // ==========================================================================
  app.post('/api/sync', requireAuth, async (req: AuthedRequest, res) => {
    const batch = req.body as Partial<SyncMutationBatch>;
    const userId = req.userId!;
    const nowIso = new Date().toISOString();

    let appliedProgress = 0;
    let appliedSrs = 0;

    // 2.1 Merge Lesson Progress updates without ever losing completed status or max score
    if (Array.isArray(batch.progressUpdates)) {
      for (const incoming of batch.progressUpdates) {
        if (!incoming?.lessonId) continue;
        const lessonExists = await db.get('SELECT id FROM lessons WHERE id = ?', [incoming.lessonId]);
        if (!lessonExists) continue;

        const existingRow = await db.get<Record<string, unknown>>(
          'SELECT * FROM learning_progress WHERE user_id = ? AND lesson_id = ?',
          [userId, incoming.lessonId]
        );

        const existingRecord: LearningProgressRecord | undefined = existingRow
          ? {
              lessonId: incoming.lessonId,
              status: String(existingRow.status) as LearningProgressRecord['status'],
              score: existingRow.score !== null ? Number(existingRow.score) : null,
              timeSpentSec: Number(existingRow.time_spent_sec),
              completedAt: existingRow.completed_at ? String(existingRow.completed_at) : null,
              updatedAt: String(existingRow.updated_at),
              clientMutationId: existingRow.client_mutation_id
                ? String(existingRow.client_mutation_id)
                : undefined,
            }
          : undefined;

        const merged = mergeLearningProgress(existingRecord, {
          lessonId: incoming.lessonId,
          status: incoming.status || 'in_progress',
          score: typeof incoming.score === 'number' ? incoming.score : null,
          timeSpentSec: Number(incoming.timeSpentSec ?? 0),
          completedAt: incoming.completedAt ?? null,
          updatedAt: incoming.updatedAt || nowIso,
          clientMutationId: incoming.clientMutationId,
        });

        if (existingRow) {
          await db.run(
            `UPDATE learning_progress
             SET status = ?, score = ?, time_spent_sec = ?, completed_at = ?, client_mutation_id = ?, updated_at = ?
             WHERE user_id = ? AND lesson_id = ?`,
            [
              merged.status,
              merged.score,
              merged.timeSpentSec,
              merged.completedAt,
              merged.clientMutationId ?? null,
              merged.updatedAt,
              userId,
              incoming.lessonId,
            ]
          );
        } else {
          await db.run(
            `INSERT INTO learning_progress
             (id, user_id, lesson_id, status, score, time_spent_sec, completed_at, client_mutation_id, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              `prog_${crypto.randomUUID()}`,
              userId,
              incoming.lessonId,
              merged.status,
              merged.score,
              merged.timeSpentSec,
              merged.completedAt,
              merged.clientMutationId ?? null,
              merged.updatedAt,
            ]
          );
        }
        appliedProgress += 1;
      }
    }

    // 2.2 Merge SRS Card updates via Last-Review-Wins
    if (Array.isArray(batch.srsUpdates)) {
      for (const incoming of batch.srsUpdates) {
        if (!incoming?.targetId) continue;
        const tType = incoming.targetType || 'vocabulary';

        const existingRow = await db.get<Record<string, unknown>>(
          'SELECT * FROM review_schedule WHERE user_id = ? AND target_type = ? AND target_id = ?',
          [userId, tType, incoming.targetId]
        );

        const existingCard: SrsCardState | undefined = existingRow
          ? {
              targetType: String(existingRow.target_type) as SrsCardState['targetType'],
              targetId: String(existingRow.target_id),
              easeFactor: Number(existingRow.ease_factor),
              intervalDays: Number(existingRow.interval_days),
              repetitions: Number(existingRow.repetitions),
              lapses: Number(existingRow.lapses),
              correctCount: Number(existingRow.correct_count),
              incorrectCount: Number(existingRow.incorrect_count),
              memoryRetention: Number(existingRow.memory_retention),
              nextReviewAt: String(existingRow.next_review_at),
              lastReviewedAt: existingRow.last_reviewed_at
                ? String(existingRow.last_reviewed_at)
                : null,
            }
          : undefined;

        const merged = mergeSrsCardState(existingCard, incoming);

        if (existingRow) {
          await db.run(
            `UPDATE review_schedule
             SET ease_factor = ?, interval_days = ?, repetitions = ?, lapses = ?,
                 correct_count = ?, incorrect_count = ?, memory_retention = ?,
                 next_review_at = ?, last_reviewed_at = ?
             WHERE user_id = ? AND target_type = ? AND target_id = ?`,
            [
              merged.easeFactor,
              merged.intervalDays,
              merged.repetitions,
              merged.lapses,
              merged.correctCount,
              merged.incorrectCount,
              merged.memoryRetention,
              merged.nextReviewAt,
              merged.lastReviewedAt,
              userId,
              tType,
              incoming.targetId,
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
              userId,
              tType,
              incoming.targetId,
              merged.easeFactor,
              merged.intervalDays,
              merged.repetitions,
              merged.lapses,
              merged.correctCount,
              merged.incorrectCount,
              merged.memoryRetention,
              merged.nextReviewAt,
              merged.lastReviewedAt,
            ]
          );
        }
        appliedSrs += 1;
      }
    }

    // 2.3 Favorites Added & Removed
    if (Array.isArray(batch.favoritesAdded)) {
      for (const fav of batch.favoritesAdded) {
        if (!fav?.targetId) continue;
        await db.run(
          `INSERT INTO user_favorites (id, user_id, target_type, target_id, created_at)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(user_id, target_type, target_id) DO NOTHING`,
          [`fav_${crypto.randomUUID()}`, userId, fav.targetType || 'vocabulary', fav.targetId, nowIso]
        );
      }
    }
    if (Array.isArray(batch.favoritesRemoved)) {
      for (const fav of batch.favoritesRemoved) {
        if (!fav?.targetId) continue;
        await db.run(
          'DELETE FROM user_favorites WHERE user_id = ? AND target_type = ? AND target_id = ?',
          [userId, fav.targetType || 'vocabulary', fav.targetId]
        );
      }
    }

    // 2.4 Idempotent Study Session Delta
    if (batch.studyMinutesDelta?.mutationId && batch.studyMinutesDelta.durationSec > 0) {
      await db.run(
        `INSERT INTO study_sessions (id, user_id, study_date, duration_sec, activity_type, mutation_id)
         VALUES (?, ?, ?, ?, 'offline_sync', ?)
         ON CONFLICT(mutation_id) DO NOTHING`,
        [
          `sess_${crypto.randomUUID()}`,
          userId,
          batch.studyMinutesDelta.studyDate || nowIso.slice(0, 10),
          batch.studyMinutesDelta.durationSec,
          batch.studyMinutesDelta.mutationId,
        ]
      );
    }

    // Return full authoritative snapshot back to client
    const serverProgress = await db.all<Record<string, unknown>>(
      'SELECT lesson_id, status, score, time_spent_sec, completed_at, updated_at FROM learning_progress WHERE user_id = ?',
      [userId]
    );
    const serverSrs = await db.all<Record<string, unknown>>(
      'SELECT target_type, target_id, ease_factor, interval_days, repetitions, lapses, correct_count, incorrect_count, memory_retention, next_review_at, last_reviewed_at FROM review_schedule WHERE user_id = ?',
      [userId]
    );
    const serverFavorites = await db.all<Record<string, unknown>>(
      'SELECT target_type, target_id FROM user_favorites WHERE user_id = ?',
      [userId]
    );

    res.json({
      syncedAt: nowIso,
      appliedProgress,
      appliedSrs,
      serverProgress: serverProgress.map((p) => ({
        lessonId: String(p.lesson_id),
        status: String(p.status),
        score: p.score !== null ? Number(p.score) : null,
        timeSpentSec: Number(p.time_spent_sec),
        completedAt: p.completed_at ? String(p.completed_at) : null,
        updatedAt: String(p.updated_at),
      })),
      serverSrs: serverSrs.map((s) => ({
        targetType: String(s.target_type),
        targetId: String(s.target_id),
        easeFactor: Number(s.ease_factor),
        intervalDays: Number(s.interval_days),
        repetitions: Number(s.repetitions),
        lapses: Number(s.lapses),
        correctCount: Number(s.correct_count),
        incorrectCount: Number(s.incorrect_count),
        memoryRetention: Number(s.memory_retention),
        nextReviewAt: String(s.next_review_at),
        lastReviewedAt: s.last_reviewed_at ? String(s.last_reviewed_at) : null,
      })),
      serverFavorites: serverFavorites.map((f) => ({
        targetType: String(f.target_type),
        targetId: String(f.target_id),
      })),
    });
  });
}
