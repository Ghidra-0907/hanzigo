import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizePinyin,
  createInitialSrsCard,
  calculateNextSrsState,
  isSrsCardDue,
  mergeLearningProgress,
  gradeExerciseSubmission,
} from '../src/index.js';

describe('@hanzigo/shared core domain logic', () => {
  it('normalizes diacritic and numbered Pinyin accurately', () => {
    const p1 = normalizePinyin('Nǐ hǎo!');
    assert.equal(p1.plain, 'ni hao');
    assert.equal(p1.compact, 'nihao');
    assert.equal(p1.numbered, 'ni3 hao3');
    assert.equal(p1.tones, '3-3');

    const p2 = normalizePinyin('nǚ rén');
    assert.equal(p2.plain, 'nv ren');
    assert.equal(p2.numbered, 'nv3 ren2');
    assert.equal(p2.tones, '3-2');

    const p3 = normalizePinyin('xie4 xie5');
    assert.equal(p3.plain, 'xie xie');
    assert.equal(p3.tones, '4-5');
  });

  it('expands SRS interval on correct answers and shortens immediately on lapses', () => {
    const now = new Date('2026-12-11T10:00:00.000Z');
    let card = createInitialSrsCard('vocabulary', 'voc_nihao', now);
    assert.equal(isSrsCardDue(card, now), true);

    card = calculateNextSrsState(card, 4, now);
    assert.equal(card.intervalDays, 1);
    assert.equal(card.repetitions, 1);

    const day2 = new Date('2026-12-12T10:05:00.000Z');
    card = calculateNextSrsState(card, 5, day2);
    assert.equal(card.intervalDays, 7);
    assert.equal(card.repetitions, 2);

    // Lapse (wrong answer) shortens interval back to 0 (10-min re-drill)
    const day9 = new Date('2026-12-19T10:05:00.000Z');
    card = calculateNextSrsState(card, 1, day9);
    assert.equal(card.intervalDays, 0);
    assert.equal(card.repetitions, 0);
    assert.equal(card.lapses, 1);
  });

  it('merges offline learning progress without ever losing completion or best score', () => {
    const serverRecord = {
      lessonId: 'hsk1-v2-vocab-1',
      status: 'completed' as const,
      score: 90,
      timeSpentSec: 300,
      completedAt: '2026-12-11T08:00:00.000Z',
      updatedAt: '2026-12-11T08:00:00.000Z',
      clientMutationId: 'mut-1',
    };

    const staleOfflineAttempt = {
      lessonId: 'hsk1-v2-vocab-1',
      status: 'in_progress' as const,
      score: 70,
      timeSpentSec: 420,
      completedAt: null,
      updatedAt: '2026-12-11T09:00:00.000Z',
      clientMutationId: 'mut-2',
    };

    const merged = mergeLearningProgress(serverRecord, staleOfflineAttempt);
    assert.equal(merged.status, 'completed');
    assert.equal(merged.score, 90);
    assert.equal(merged.timeSpentSec, 420);
  });

  it('grades exercises and identifies strong and weak skills', () => {
    const result = gradeExerciseSubmission(
      {
        id: 'ex-1',
        hskVersion: '2.0',
        hskLevel: 1,
        exerciseType: 'lesson_quiz',
        titleVi: 'Kiểm tra bài 1',
        descriptionVi: 'Kiểm tra từ vựng và ngữ pháp',
        durationMinutes: 10,
        passingScore: 60,
        questions: [
          {
            id: 'q1',
            questionType: 'multiple_choice',
            skill: 'vocabulary',
            promptVi: '“你好” nghĩa là gì?',
            options: [
              { id: 'a', label: 'A', text: 'Xin chào', isCorrect: true },
              { id: 'b', label: 'B', text: 'Tạm biệt', isCorrect: false },
            ],
          },
          {
            id: 'q2',
            questionType: 'grammar_choice',
            skill: 'grammar',
            promptVi: 'Chọn câu hỏi đúng với 吗',
            options: [
              { id: 'a', label: 'A', text: '你好吗？', isCorrect: true },
              { id: 'b', label: 'B', text: '吗你好？', isCorrect: false },
            ],
          },
        ],
      },
      { q1: 'a', q2: 'b' }
    );

    assert.equal(result.scorePercent, 50);
    assert.equal(result.passed, false);
    assert.deepEqual(result.strongSkills, ['vocabulary']);
    assert.deepEqual(result.weakSkills, ['grammar']);
  });
});
