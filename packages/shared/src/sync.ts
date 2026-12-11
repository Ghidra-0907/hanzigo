import type {
  ExerciseSet,
  LearningProgressRecord,
  ProgressStatus,
  SectionCategory,
  SrsCardState,
} from './types.js';

const STATUS_RANK: Record<ProgressStatus, number> = {
  not_started: 0,
  in_progress: 1,
  completed: 2,
};

/**
 * Conflict-free progress merge:
 * Never loses completed status, keeps highest score, preserves earliest/valid completedAt,
 * and accumulates or reconciles timeSpentSec safely.
 */
export function mergeLearningProgress(
  existing: LearningProgressRecord | undefined,
  incoming: LearningProgressRecord
): LearningProgressRecord {
  if (!existing) {
    return { ...incoming };
  }

  // Idempotent replay of exact same mutation
  if (
    incoming.clientMutationId &&
    existing.clientMutationId &&
    incoming.clientMutationId === existing.clientMutationId
  ) {
    return existing;
  }

  const bestStatus =
    STATUS_RANK[incoming.status] >= STATUS_RANK[existing.status]
      ? incoming.status
      : existing.status;

  const bestScore =
    existing.score === null
      ? incoming.score
      : incoming.score === null
        ? existing.score
        : Math.max(existing.score, incoming.score);

  const completedAt = existing.completedAt ?? incoming.completedAt;
  const timeSpentSec = Math.max(existing.timeSpentSec, incoming.timeSpentSec);
  const updatedAt =
    new Date(incoming.updatedAt).getTime() >= new Date(existing.updatedAt).getTime()
      ? incoming.updatedAt
      : existing.updatedAt;

  return {
    lessonId: existing.lessonId,
    status: bestStatus,
    score: bestScore,
    timeSpentSec,
    completedAt: bestStatus === 'completed' ? completedAt ?? updatedAt : null,
    updatedAt,
    clientMutationId: incoming.clientMutationId ?? existing.clientMutationId,
  };
}

/**
 * Conflict-free SRS merge: Last-Review-Wins based on lastReviewedAt timestamp,
 * ensuring offline reviews done on mobile or web are never discarded.
 */
export function mergeSrsCardState(
  existing: SrsCardState | undefined,
  incoming: SrsCardState
): SrsCardState {
  if (!existing) {
    return { ...incoming };
  }
  const existingTime = existing.lastReviewedAt ? new Date(existing.lastReviewedAt).getTime() : 0;
  const incomingTime = incoming.lastReviewedAt ? new Date(incoming.lastReviewedAt).getTime() : 0;

  if (incomingTime >= existingTime) {
    return {
      ...incoming,
      correctCount: Math.max(existing.correctCount, incoming.correctCount),
      incorrectCount: Math.max(existing.incorrectCount, incoming.incorrectCount),
    };
  }
  return existing;
}

export interface GradedAttemptResult {
  exerciseId: string;
  totalQuestions: number;
  correctAnswers: number;
  scorePercent: number;
  passed: boolean;
  skillBreakdown: Array<{
    skill: SectionCategory;
    correct: number;
    total: number;
    accuracyPercent: number;
  }>;
  strongSkills: SectionCategory[];
  weakSkills: SectionCategory[];
  questionFeedback: Array<{
    questionId: string;
    selectedOptionId: string | null;
    correctOptionId: string;
    isCorrect: boolean;
    explanationVi: string;
  }>;
}

export function gradeExerciseSubmission(
  exercise: ExerciseSet,
  selectedAnswers: Record<string, string>
): GradedAttemptResult {
  let correctAnswers = 0;
  const skillStats = new Map<SectionCategory, { correct: number; total: number }>();
  const questionFeedback: GradedAttemptResult['questionFeedback'] = [];

  for (const q of exercise.questions) {
    const selectedId = selectedAnswers[q.id] ?? null;
    const correctOption = q.options.find((o) => o.isCorrect) ?? q.options[0];
    const isCorrect = selectedId !== null && selectedId === correctOption.id;

    if (isCorrect) {
      correctAnswers += 1;
    }

    const stat = skillStats.get(q.skill) ?? { correct: 0, total: 0 };
    stat.total += 1;
    if (isCorrect) stat.correct += 1;
    skillStats.set(q.skill, stat);

    questionFeedback.push({
      questionId: q.id,
      selectedOptionId: selectedId,
      correctOptionId: correctOption.id,
      isCorrect,
      explanationVi:
        correctOption.explanationVi ?? `Đáp án đúng là: ${correctOption.label}. ${correctOption.text}`,
    });
  }

  const totalQuestions = exercise.questions.length;
  const scorePercent = totalQuestions > 0 ? Math.round((correctAnswers / totalQuestions) * 100) : 0;

  const skillBreakdown = Array.from(skillStats.entries()).map(([skill, s]) => ({
    skill,
    correct: s.correct,
    total: s.total,
    accuracyPercent: Math.round((s.correct / s.total) * 100),
  }));

  const strongSkills = skillBreakdown
    .filter((b) => b.accuracyPercent >= 80)
    .map((b) => b.skill);
  const weakSkills = skillBreakdown
    .filter((b) => b.accuracyPercent < 70)
    .map((b) => b.skill);

  return {
    exerciseId: exercise.id,
    totalQuestions,
    correctAnswers,
    scorePercent,
    passed: scorePercent >= exercise.passingScore,
    skillBreakdown,
    strongSkills,
    weakSkills,
    questionFeedback,
  };
}
