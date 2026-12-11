import crypto from 'node:crypto';
import type { Express } from 'express';
import {
  gradeExerciseSubmission,
  mergeLearningProgress,
  type ExerciseSet,
  type HskLevel,
  type HskVersion,
  type LearningProgressRecord,
  type QuizQuestion,
  type SectionCategory,
} from '@hanzigo/shared';
import type { AppDatabase } from '../db/database.js';
import { requireAuth, type AuthedRequest } from '../app.js';

/**
 * Generates a real PCM 16-bit WAV audio buffer illustrating Mandarin pitch contours (Tones 1-5)
 * so audio playback ALWAYS works offline/headless even if the OS lacks a zh-CN TTS voice!
 */
function synthesizeMandarinToneContourWav(tonesParam: string): Buffer {
  const sampleRate = 22050;
  const tones = tonesParam
    .split('-')
    .map((n) => Number(n))
    .filter((n) => n >= 1 && n <= 5);
  const activeTones = tones.length > 0 ? tones : [1];
  const sylDuration = 0.28;
  const gapDuration = 0.06;
  const totalSec = activeTones.length * (sylDuration + gapDuration);
  const numSamples = Math.max(1000, Math.floor(sampleRate * totalSec));

  const pcm = Buffer.alloc(numSamples * 2);
  let phase = 0;

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const block = sylDuration + gapDuration;
    const sylIdx = Math.min(activeTones.length - 1, Math.floor(t / block));
    const localT = t - sylIdx * block;

    if (localT > sylDuration) {
      pcm.writeInt16LE(0, i * 2);
      continue;
    }

    const p = localT / sylDuration; // 0..1 within syllable
    const tone = activeTones[sylIdx];
    let freq = 260;
    if (tone === 1) freq = 310; // High level (55)
    else if (tone === 2) freq = 215 + 105 * p; // Rising (35)
    else if (tone === 3) freq = p < 0.45 ? 210 - 55 * (p / 0.45) : 155 + 95 * ((p - 0.45) / 0.55); // Dipping (214)
    else if (tone === 4) freq = 330 - 155 * p; // Falling (51)
    else freq = 225; // Neutral

    const env =
      p < 0.08 ? p / 0.08 : p > 0.85 ? Math.max(0, (1 - p) / 0.15) : 1.0;

    phase += (2 * Math.PI * freq) / sampleRate;
    const sample =
      (Math.sin(phase) * 0.7 + Math.sin(phase * 2) * 0.2 + Math.sin(phase * 3) * 0.1) *
      env *
      0.35;
    pcm.writeInt16LE(Math.round(sample * 32767), i * 2);
  }

  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // Mono
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);

  return Buffer.concat([header, pcm]);
}

export async function loadVocabularyDetail(db: AppDatabase, vocabId: string, version?: HskVersion) {
  const row = await db.get<Record<string, unknown>>('SELECT * FROM vocabulary WHERE id = ?', [vocabId]);
  if (!row) return null;

  const meanings = await db.all<Record<string, unknown>>(
    'SELECT * FROM vocabulary_meanings WHERE vocabulary_id = ? ORDER BY order_index ASC',
    [vocabId]
  );
  const examples = await db.all<Record<string, unknown>>(
    'SELECT * FROM examples WHERE vocabulary_id = ?',
    [vocabId]
  );
  const mappings = await db.all<Record<string, unknown>>(
    'SELECT * FROM vocabulary_hsk_mappings WHERE vocabulary_id = ?',
    [vocabId]
  );

  if (version && !mappings.some((m) => m.hsk_version === version)) {
    return null;
  }

  return {
    id: String(row.id),
    simplified: String(row.simplified),
    traditional: row.traditional ? String(row.traditional) : undefined,
    pinyin: String(row.pinyin),
    pinyinPlain: String(row.pinyin_plain),
    pinyinNumbered: String(row.pinyin_numbered),
    tones: String(row.tones),
    audioUrl: `/api/audio/tone?tones=${encodeURIComponent(String(row.tones || '1'))}`,
    sourceCode: 'HANZIGO_EDITORIAL',
    reviewStatus: String(row.review_status),
    meanings: meanings.map((m) => ({
      id: String(m.id),
      partOfSpeech: String(m.part_of_speech),
      meaningVi: String(m.meaning_vi),
      meaningEn: m.meaning_en ? String(m.meaning_en) : undefined,
      topic: String(m.topic),
      usageNoteVi: m.usage_note_vi ? String(m.usage_note_vi) : undefined,
    })),
    examples: examples.map((e) => ({
      id: String(e.id),
      chinese: String(e.chinese),
      pinyin: String(e.pinyin),
      meaningVi: String(e.meaning_vi),
    })),
    hskMappings: mappings.map((m) => ({
      hskVersion: String(m.hsk_version) as HskVersion,
      hskLevel: Number(m.hsk_level) as HskLevel,
      topic: String(m.topic),
    })),
  };
}

export async function loadExerciseSet(db: AppDatabase, exerciseId: string): Promise<ExerciseSet | null> {
  const ex = await db.get<Record<string, unknown>>('SELECT * FROM exercises WHERE id = ?', [exerciseId]);
  if (!ex) return null;

  const qRows = await db.all<Record<string, unknown>>(
    'SELECT * FROM questions WHERE exercise_id = ? ORDER BY order_index ASC',
    [exerciseId]
  );

  const questions: QuizQuestion[] = [];
  for (const q of qRows) {
    const aRows = await db.all<Record<string, unknown>>(
      'SELECT * FROM answers WHERE question_id = ? ORDER BY label ASC',
      [String(q.id)]
    );
    questions.push({
      id: String(q.id),
      questionType: String(q.question_type) as QuizQuestion['questionType'],
      skill: String(q.skill) as SectionCategory,
      promptVi: String(q.prompt_vi),
      promptZh: q.prompt_zh ? String(q.prompt_zh) : undefined,
      promptPinyin: q.prompt_pinyin ? String(q.prompt_pinyin) : undefined,
      transcriptZh: q.transcript_zh ? String(q.transcript_zh) : undefined,
      transcriptPinyin: q.transcript_pinyin ? String(q.transcript_pinyin) : undefined,
      audioText: q.audio_text ? String(q.audio_text) : undefined,
      options: aRows.map((a) => ({
        id: String(a.id),
        label: String(a.label),
        text: String(a.answer_text),
        isCorrect: Boolean(Number(a.is_correct)),
        explanationVi: a.explanation_vi ? String(a.explanation_vi) : undefined,
      })),
    });
  }

  return {
    id: String(ex.id),
    hskVersion: String(ex.hsk_version) as HskVersion,
    hskLevel: Number(ex.hsk_level) as HskLevel,
    exerciseType: String(ex.exercise_type) as ExerciseSet['exerciseType'],
    titleVi: String(ex.title_vi),
    descriptionVi: String(ex.description_vi),
    durationMinutes: Number(ex.duration_minutes),
    passingScore: Number(ex.passing_score),
    questions,
  };
}

export function registerCurriculumRoutes(app: Express, db: AppDatabase) {
  // Real WAV Audio Generator for Mandarin Tones
  app.get('/api/audio/tone', (req, res) => {
    const tones = String(req.query.tones || '1');
    const wav = synthesizeMandarinToneContourWav(tones);
    res.setHeader('Content-Type', 'audio/wav');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(wav);
  });

  // Full Lesson Detail (Hydrates items for all 8 section types!)
  app.get('/api/lessons/:lessonId', async (req: AuthedRequest, res) => {
    const lesson = await db.get<Record<string, unknown>>(
      'SELECT * FROM lessons WHERE id = ?',
      [String(req.params.lessonId)]
    );
    if (!lesson) {
      res.status(404).json({ error: 'Không tìm thấy bài học.' });
      return;
    }

    const rawItems = await db.all<Record<string, unknown>>(
      'SELECT * FROM lesson_items WHERE lesson_id = ? ORDER BY order_index ASC',
      [String(lesson.id)]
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
          const rawMistakes =
            typeof g.common_mistakes_json === 'string'
              ? JSON.parse(g.common_mistakes_json)
              : g.common_mistakes_json;
          grammar.push({
            id: String(g.id),
            hskVersion: String(g.hsk_version),
            hskLevel: Number(g.hsk_level),
            titleVi: String(g.title_vi),
            structure: String(g.structure),
            explanationVi: String(g.explanation_vi),
            usageVi: String(g.usage_vi),
            commonMistakesVi: Array.isArray(rawMistakes) ? rawMistakes : [],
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
          const sentences =
            typeof rp.sentences_json === 'string'
              ? JSON.parse(rp.sentences_json)
              : rp.sentences_json;
          const exSet = await loadExerciseSet(db, `ex_${refId}`);
          readingPassages.push({
            id: String(rp.id),
            hskVersion: String(rp.hsk_version),
            hskLevel: Number(rp.hsk_level),
            titleZh: String(rp.title_zh),
            titleVi: String(rp.title_vi),
            topic: String(rp.topic),
            sentences,
            exercise: exSet,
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

    let progress = null;
    if (req.userId) {
      const pRow = await db.get<Record<string, unknown>>(
        'SELECT * FROM learning_progress WHERE user_id = ? AND lesson_id = ?',
        [req.userId, String(lesson.id)]
      );
      if (pRow) {
        progress = {
          status: String(pRow.status),
          score: pRow.score !== null ? Number(pRow.score) : null,
          timeSpentSec: Number(pRow.time_spent_sec),
          completedAt: pRow.completed_at ? String(pRow.completed_at) : null,
        };
      }
    }

    res.json({
      lesson: {
        id: String(lesson.id),
        hskVersion: String(lesson.hsk_version),
        hskLevel: Number(lesson.hsk_level),
        category: String(lesson.category),
        orderIndex: Number(lesson.order_index),
        titleVi: String(lesson.title_vi),
        titleZh: String(lesson.title_zh),
        summaryVi: String(lesson.summary_vi),
        estimatedMinutes: Number(lesson.estimated_minutes),
      },
      progress,
      content: {
        vocabulary,
        grammar,
        readingPassages,
        dialogues,
        characters,
        exercises,
      },
    });
  });

  // Grade Exercise / Mock Exam & Save Attempt History
  app.post('/api/exercises/:exerciseId/submit', async (req: AuthedRequest, res) => {
    const exSet = await loadExerciseSet(db, String(req.params.exerciseId));
    if (!exSet) {
      res.status(404).json({ error: 'Không tìm thấy bài kiểm tra.' });
      return;
    }

    const selectedAnswers = (req.body?.answers ?? {}) as Record<string, string>;
    const graded = gradeExerciseSubmission(exSet, selectedAnswers);

    if (req.userId) {
      const b = (v: boolean) => (db.dialect === 'postgres' ? (v as unknown as number) : v ? 1 : 0);
      await db.run(
        `INSERT INTO exam_attempts
         (id, user_id, exercise_id, score_percent, correct_answers, total_questions, passed, breakdown_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          `att_${crypto.randomUUID()}`,
          req.userId,
          exSet.id,
          graded.scorePercent,
          graded.correctAnswers,
          graded.totalQuestions,
          b(graded.passed),
          JSON.stringify(graded.skillBreakdown),
          new Date().toISOString(),
        ]
      );
    }

    res.json({ result: graded });
  });

  // Save Lesson Progress (Authenticated)
  app.post('/api/progress/lessons/:lessonId', requireAuth, async (req: AuthedRequest, res) => {
    const lessonId = String(req.params.lessonId);
    const lessonExists = await db.get('SELECT id FROM lessons WHERE id = ?', [lessonId]);
    if (!lessonExists) {
      res.status(404).json({ error: 'Bài học không tồn tại.' });
      return;
    }

    const existingRow = await db.get<Record<string, unknown>>(
      'SELECT * FROM learning_progress WHERE user_id = ? AND lesson_id = ?',
      [req.userId!, lessonId]
    );

    const existingRecord: LearningProgressRecord | undefined = existingRow
      ? {
          lessonId,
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

    const now = new Date().toISOString();
    const incoming: LearningProgressRecord = {
      lessonId,
      status: req.body?.status === 'completed' ? 'completed' : 'in_progress',
      score: typeof req.body?.score === 'number' ? Math.round(req.body.score) : null,
      timeSpentSec: Number(req.body?.timeSpentSec ?? 60),
      completedAt: req.body?.status === 'completed' ? now : null,
      updatedAt: now,
      clientMutationId: req.body?.clientMutationId ? String(req.body.clientMutationId) : undefined,
    };

    const merged = mergeLearningProgress(existingRecord, incoming);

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
          req.userId!,
          lessonId,
        ]
      );
    } else {
      await db.run(
        `INSERT INTO learning_progress
         (id, user_id, lesson_id, status, score, time_spent_sec, completed_at, client_mutation_id, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          `prog_${crypto.randomUUID()}`,
          req.userId!,
          lessonId,
          merged.status,
          merged.score,
          merged.timeSpentSec,
          merged.completedAt,
          merged.clientMutationId ?? null,
          merged.updatedAt,
        ]
      );
    }

    // Update user daily streak & study session
    const today = now.slice(0, 10);
    const user = await db.get<Record<string, unknown>>('SELECT * FROM users WHERE id = ?', [req.userId!]);
    if (user) {
      const lastDate = user.last_study_date ? String(user.last_study_date) : null;
      let newStreak = Number(user.streak_days || 0);
      if (lastDate !== today) {
        const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
        newStreak = lastDate === yesterday ? newStreak + 1 : 1;
        await db.run('UPDATE users SET streak_days = ?, last_study_date = ? WHERE id = ?', [
          newStreak,
          today,
          req.userId!,
        ]);
      }
    }

    await db.run(
      `INSERT INTO study_sessions (id, user_id, study_date, duration_sec, activity_type)
       VALUES (?, ?, ?, ?, 'lesson')`,
      [`sess_${crypto.randomUUID()}`, req.userId!, today, Math.max(10, Number(req.body?.timeSpentSec ?? 60))]
    );

    res.json({ progress: merged });
  });

  // Save Character Stroke Writing Result
  app.post('/api/writing/attempts', requireAuth, async (req: AuthedRequest, res) => {
    const characterId = String(req.body?.characterId ?? '');
    const totalStrokes = Math.max(1, Number(req.body?.totalStrokes ?? 1));
    const mistakes = Math.max(0, Number(req.body?.mistakes ?? 0));
    const accuracyPercent = Math.max(0, Math.min(100, Math.round((totalStrokes / (totalStrokes + mistakes)) * 100)));

    await db.run(
      `INSERT INTO writing_attempts (id, user_id, character_id, total_strokes, mistakes, accuracy_percent, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        `wrt_${crypto.randomUUID()}`,
        req.userId!,
        characterId,
        totalStrokes,
        mistakes,
        accuracyPercent,
        new Date().toISOString(),
      ]
    );
    res.status(201).json({ accuracyPercent, mistakes, totalStrokes });
  });

  // List Characters for Writing Practice
  app.get('/api/characters', async (_req, res) => {
    const rows = await db.all<Record<string, unknown>>('SELECT * FROM characters ORDER BY stroke_count ASC');
    res.json({
      characters: rows.map((ch) => ({
        id: String(ch.id),
        character: String(ch.character),
        pinyin: String(ch.pinyin),
        meaningVi: String(ch.meaning_vi),
        radical: String(ch.radical),
        strokeCount: Number(ch.stroke_count),
        strokeOrderGuideVi: String(ch.stroke_order_guide_vi),
        strokes: typeof ch.strokes_json === 'string' ? JSON.parse(ch.strokes_json) : ch.strokes_json,
        medians: typeof ch.medians_json === 'string' ? JSON.parse(ch.medians_json) : ch.medians_json,
      })),
    });
  });
}
