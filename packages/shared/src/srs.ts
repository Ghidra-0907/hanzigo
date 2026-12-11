import type { SrsCardState, SrsGrade } from './types.js';

const MIN_EASE_FACTOR = 1.3;
const DEFAULT_EASE_FACTOR = 2.5;

export function createInitialSrsCard(
  targetType: SrsCardState['targetType'],
  targetId: string,
  now: Date = new Date()
): SrsCardState {
  return {
    targetType,
    targetId,
    easeFactor: DEFAULT_EASE_FACTOR,
    intervalDays: 0,
    repetitions: 0,
    lapses: 0,
    correctCount: 0,
    incorrectCount: 0,
    memoryRetention: 0,
    nextReviewAt: now.toISOString(),
    lastReviewedAt: null,
  };
}

/**
 * Enhanced SM-2 Spaced Repetition scheduler:
 * - Grade 0..2: Lapse / forgotten -> shortens interval immediately (10 mins / same-day or 1 day), increments lapses.
 * - Grade 3: Hard recall -> modest interval growth.
 * - Grade 4: Good recall -> standard interval expansion.
 * - Grade 5: Easy/instant mastery -> accelerated interval expansion.
 */
export function calculateNextSrsState(
  current: SrsCardState,
  grade: SrsGrade,
  now: Date = new Date()
): SrsCardState {
  let { easeFactor, intervalDays, repetitions, lapses, correctCount, incorrectCount } = current;

  if (grade < 3) {
    // Forgotten or frequently wrong: shorten review schedule immediately
    repetitions = 0;
    lapses += 1;
    incorrectCount += 1;
    easeFactor = Math.max(MIN_EASE_FACTOR, Number((easeFactor - 0.2).toFixed(2)));
    // Grade 0-1 reviews again within 10 minutes (0.007 days); Grade 2 reviews tomorrow (0.5 day)
    intervalDays = grade <= 1 ? 0 : 0.5;
  } else {
    correctCount += 1;
    if (repetitions === 0) {
      intervalDays = grade === 5 ? 3 : 1;
    } else if (repetitions === 1) {
      intervalDays = grade === 5 ? 7 : 4;
    } else {
      const multiplier = grade === 3 ? easeFactor * 0.85 : grade === 5 ? easeFactor * 1.2 : easeFactor;
      intervalDays = Math.max(1, Math.round(intervalDays * multiplier));
    }
    repetitions += 1;
    const delta = 0.1 - (5 - grade) * (0.08 + (5 - grade) * 0.02);
    easeFactor = Math.max(MIN_EASE_FACTOR, Number((easeFactor + delta).toFixed(2)));
  }

  const totalAttempts = correctCount + incorrectCount;
  const accuracyRatio = totalAttempts > 0 ? correctCount / totalAttempts : 0;
  const stabilityBonus = Math.min(0.25, repetitions * 0.05);
  const memoryRetention = Math.min(
    100,
    Math.max(0, Math.round((accuracyRatio * 0.75 + (grade >= 3 ? stabilityBonus : 0)) * 100))
  );

  const nextMs =
    intervalDays === 0
      ? now.getTime() + 10 * 60 * 1000 // 10 minutes for immediate re-drill
      : now.getTime() + intervalDays * 24 * 60 * 60 * 1000;

  return {
    ...current,
    easeFactor,
    intervalDays,
    repetitions,
    lapses,
    correctCount,
    incorrectCount,
    memoryRetention,
    lastReviewedAt: now.toISOString(),
    nextReviewAt: new Date(nextMs).toISOString(),
  };
}

export function isSrsCardDue(card: SrsCardState, referenceDate: Date = new Date()): boolean {
  return new Date(card.nextReviewAt).getTime() <= referenceDate.getTime();
}

export function summarizeSrsPortfolio(cards: SrsCardState[], now: Date = new Date()) {
  const totalCards = cards.length;
  const dueToday = cards.filter((c) => isSrsCardDue(c, now)).length;
  const masteredCards = cards.filter((c) => c.repetitions >= 3 && c.intervalDays >= 7).length;
  const avgRetention =
    totalCards > 0
      ? Math.round(cards.reduce((acc, c) => acc + c.memoryRetention, 0) / totalCards)
      : 0;

  return {
    totalCards,
    dueToday,
    masteredCards,
    learningCards: totalCards - masteredCards,
    avgRetention,
  };
}
