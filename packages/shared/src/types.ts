export type HskVersion = '2.0' | '3.0';
export type HskLevel = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

export type SectionCategory =
  | 'vocabulary'
  | 'grammar'
  | 'listening'
  | 'speaking'
  | 'reading'
  | 'writing'
  | 'dialogue'
  | 'test';

export const HSK_SECTION_CATEGORIES: Array<{
  id: SectionCategory;
  labelVi: string;
  labelZh: string;
  descriptionVi: string;
}> = [
  { id: 'vocabulary', labelVi: 'Từ vựng', labelZh: '词汇', descriptionVi: 'Học chữ Hán, Pinyin, thanh điệu và ví dụ theo chủ đề.' },
  { id: 'grammar', labelVi: 'Ngữ pháp', labelZh: '语法', descriptionVi: 'Cấu trúc câu, cách dùng, lỗi thường gặp và bài tập vận dụng.' },
  { id: 'listening', labelVi: 'Luyện nghe', labelZh: '听力', descriptionVi: 'Nghe từng câu/toàn đoạn, chỉnh tốc độ, điền từ và nghe hiểu.' },
  { id: 'speaking', labelVi: 'Luyện nói', labelZh: '口语', descriptionVi: 'Nghe mẫu, ghi âm giọng đọc và phát đối chiếu trực tiếp.' },
  { id: 'reading', labelVi: 'Luyện đọc', labelZh: '阅读', descriptionVi: 'Đọc đoạn văn bật/tắt Pinyin, chạm tra từ ngay trong bài và câu hỏi đọc hiểu.' },
  { id: 'writing', labelVi: 'Luyện viết', labelZh: '书写', descriptionVi: 'Xem hoạt ảnh thứ tự nét và tự viết chữ Hán trực tiếp trên màn hình.' },
  { id: 'dialogue', labelVi: 'Hội thoại', labelZh: '会话', descriptionVi: 'Hội thoại phân vai theo tình huống giao tiếp đời sống.' },
  { id: 'test', labelVi: 'Kiểm tra', labelZh: '测试', descriptionVi: 'Kiểm tra theo bài, theo cấp và đề thi thử HSK chấm điểm tự động.' },
];

export const BRAND_COLORS = {
  chineseRed: '#D91E1D',
  chineseRedDark: '#A80E0E',
  chineseRedLight: '#FEEAEA',
  softGold: '#FCD89C',
  warmGold: '#E8A838',
  white: '#FFFFFF',
  paperLight: '#FFFDFB',
  inkDark: '#191314',
  surfaceDark: '#241B1C',
} as const;

export type ReviewStatus = 'verified' | 'reviewing' | 'draft';

export interface DataLicenseInfo {
  id: string;
  code: string;
  name: string;
  url: string;
  requiresAttribution: boolean;
  requiresShareAlike: boolean;
  allowsCommercial: boolean;
  allowsRedistribution: boolean;
}

export interface DataSourceInfo {
  id: string;
  code: string;
  name: string;
  url: string;
  licenseId: string;
  attributionText: string;
}

export interface VocabularyMeaning {
  id: string;
  partOfSpeech: string;
  meaningVi: string;
  meaningEn?: string;
  topic: string;
  usageNoteVi?: string;
}

export interface ExampleSentence {
  id: string;
  chinese: string;
  pinyin: string;
  meaningVi: string;
  audioUrl?: string;
}

export interface VocabularyHskTag {
  hskVersion: HskVersion;
  hskLevel: HskLevel;
  topic: string;
}

export interface VocabularyItem {
  id: string;
  simplified: string;
  traditional?: string;
  pinyin: string;
  pinyinPlain: string;
  pinyinNumbered: string;
  tones: string;
  meanings: VocabularyMeaning[];
  examples: ExampleSentence[];
  hskMappings: VocabularyHskTag[];
  audioUrl?: string;
  sourceCode: string;
  reviewStatus: ReviewStatus;
}

export interface CharacterStrokeData {
  character: string;
  pinyin: string;
  meaningVi: string;
  radical: string;
  strokeCount: number;
  strokeOrderGuideVi: string;
  strokes: string[];
  medians: number[][][];
  sourceCode: string;
}

export interface GrammarPoint {
  id: string;
  hskVersion: HskVersion;
  hskLevel: HskLevel;
  titleVi: string;
  structure: string;
  explanationVi: string;
  usageVi: string;
  commonMistakesVi: string[];
  examples: ExampleSentence[];
  sourceCode: string;
  reviewStatus: ReviewStatus;
}

export interface ReadingSentence {
  chinese: string;
  pinyin: string;
  meaningVi: string;
  tokens: Array<{
    text: string;
    pinyin?: string;
    meaningVi?: string;
    vocabId?: string;
  }>;
}

export interface ReadingPassage {
  id: string;
  hskVersion: HskVersion;
  hskLevel: HskLevel;
  titleZh: string;
  titleVi: string;
  topic: string;
  sentences: ReadingSentence[];
  questions: QuizQuestion[];
  sourceCode: string;
}

export interface DialogueTurn {
  speaker: string;
  roleVi: string;
  chinese: string;
  pinyin: string;
  meaningVi: string;
  audioUrl?: string;
}

export interface DialogueScenario {
  id: string;
  hskVersion: HskVersion;
  hskLevel: HskLevel;
  titleVi: string;
  titleZh: string;
  topic: string;
  situationVi: string;
  turns: DialogueTurn[];
  sourceCode: string;
}

export type QuestionType =
  | 'multiple_choice'
  | 'listening_comprehension'
  | 'fill_blank'
  | 'reading_comprehension'
  | 'grammar_choice';

export interface QuizAnswerOption {
  id: string;
  label: string;
  text: string;
  isCorrect: boolean;
  explanationVi?: string;
}

export interface QuizQuestion {
  id: string;
  questionType: QuestionType;
  skill: SectionCategory;
  promptVi: string;
  promptZh?: string;
  promptPinyin?: string;
  transcriptZh?: string;
  transcriptPinyin?: string;
  audioText?: string;
  audioUrl?: string;
  options: QuizAnswerOption[];
}

export interface ExerciseSet {
  id: string;
  hskVersion: HskVersion;
  hskLevel: HskLevel;
  exerciseType: 'lesson_quiz' | 'level_test' | 'mock_exam';
  titleVi: string;
  descriptionVi: string;
  durationMinutes: number;
  passingScore: number;
  questions: QuizQuestion[];
}

export interface LessonSummary {
  id: string;
  hskVersion: HskVersion;
  hskLevel: HskLevel;
  category: SectionCategory;
  orderIndex: number;
  titleVi: string;
  titleZh: string;
  summaryVi: string;
  estimatedMinutes: number;
  itemCount: number;
}

export type ProgressStatus = 'not_started' | 'in_progress' | 'completed';

export interface LearningProgressRecord {
  lessonId: string;
  status: ProgressStatus;
  score: number | null;
  timeSpentSec: number;
  completedAt: string | null;
  updatedAt: string;
  clientMutationId?: string;
}

export interface SrsCardState {
  targetType: 'vocabulary' | 'character' | 'grammar';
  targetId: string;
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
  lapses: number;
  correctCount: number;
  incorrectCount: number;
  memoryRetention: number;
  nextReviewAt: string;
  lastReviewedAt: string | null;
}

export type SrsGrade = 0 | 1 | 2 | 3 | 4 | 5;

export interface UserProfile {
  id: string;
  email: string;
  displayName: string;
  preferredHskVersion: HskVersion;
  targetHskLevel: HskLevel;
  streakDays: number;
  lastStudyDate: string | null;
  createdAt: string;
}

export interface SyncMutationBatch {
  deviceId: string;
  syncedAt: string;
  progressUpdates: LearningProgressRecord[];
  srsUpdates: SrsCardState[];
  favoritesAdded: Array<{ targetType: string; targetId: string }>;
  favoritesRemoved: Array<{ targetType: string; targetId: string }>;
  studyMinutesDelta?: {
    mutationId: string;
    studyDate: string;
    durationSec: number;
  };
}
