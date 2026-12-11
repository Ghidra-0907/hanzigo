-- ============================================================================
-- HanziGo (汉字 Go) — Canonical SQLite Schema Migration (001_initial_schema)
-- Supports HSK 1-9, separate HSK 2.0 & HSK 3.0 mappings, zero vocabulary
-- duplication, full provenance/licensing metadata, SRS, and Offline Sync.
-- ============================================================================

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS data_licenses (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  requires_attribution INTEGER NOT NULL DEFAULT 1,
  requires_share_alike INTEGER NOT NULL DEFAULT 0,
  allows_commercial INTEGER NOT NULL DEFAULT 1,
  allows_redistribution INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS data_sources (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  license_id TEXT NOT NULL REFERENCES data_licenses(id),
  attribution_text TEXT NOT NULL,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS dataset_versions (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL REFERENCES data_sources(id),
  version_tag TEXT NOT NULL,
  hsk_version TEXT,
  record_count INTEGER NOT NULL DEFAULT 0,
  checksum TEXT,
  imported_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(source_id, version_tag)
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  display_name TEXT NOT NULL,
  preferred_hsk_version TEXT NOT NULL DEFAULT '3.0' CHECK (preferred_hsk_version IN ('2.0', '3.0')),
  target_hsk_level INTEGER NOT NULL DEFAULT 1 CHECK (target_hsk_level BETWEEN 1 AND 9),
  streak_days INTEGER NOT NULL DEFAULT 0,
  last_study_date TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS audio (
  id TEXT PRIMARY KEY,
  file_url TEXT NOT NULL,
  mime_type TEXT NOT NULL DEFAULT 'audio/wav',
  transcript_zh TEXT NOT NULL,
  pinyin TEXT,
  duration_ms INTEGER NOT NULL DEFAULT 1200,
  voice_type TEXT NOT NULL DEFAULT 'standard-mandarin',
  source_id TEXT NOT NULL REFERENCES data_sources(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS characters (
  id TEXT PRIMARY KEY,
  character TEXT NOT NULL UNIQUE,
  pinyin TEXT NOT NULL,
  meaning_vi TEXT NOT NULL,
  radical TEXT NOT NULL,
  stroke_count INTEGER NOT NULL,
  stroke_order_guide_vi TEXT NOT NULL,
  strokes_json TEXT NOT NULL,
  medians_json TEXT NOT NULL,
  source_id TEXT NOT NULL REFERENCES data_sources(id),
  review_status TEXT NOT NULL DEFAULT 'verified' CHECK (review_status IN ('verified', 'reviewing', 'draft'))
);

CREATE TABLE IF NOT EXISTS vocabulary (
  id TEXT PRIMARY KEY,
  simplified TEXT NOT NULL,
  traditional TEXT,
  pinyin TEXT NOT NULL,
  pinyin_plain TEXT NOT NULL,
  pinyin_numbered TEXT NOT NULL,
  tones TEXT NOT NULL,
  audio_id TEXT REFERENCES audio(id),
  source_id TEXT NOT NULL REFERENCES data_sources(id),
  dataset_version_id TEXT REFERENCES dataset_versions(id),
  review_status TEXT NOT NULL DEFAULT 'verified' CHECK (review_status IN ('verified', 'reviewing', 'draft')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(simplified, pinyin)
);

CREATE TABLE IF NOT EXISTS vocabulary_hsk_mappings (
  id TEXT PRIMARY KEY,
  vocabulary_id TEXT NOT NULL REFERENCES vocabulary(id) ON DELETE CASCADE,
  hsk_version TEXT NOT NULL CHECK (hsk_version IN ('2.0', '3.0')),
  hsk_level INTEGER NOT NULL CHECK (hsk_level BETWEEN 1 AND 9),
  topic TEXT NOT NULL DEFAULT 'Giao tiếp cơ bản',
  UNIQUE(vocabulary_id, hsk_version, hsk_level)
);

CREATE TABLE IF NOT EXISTS vocabulary_meanings (
  id TEXT PRIMARY KEY,
  vocabulary_id TEXT NOT NULL REFERENCES vocabulary(id) ON DELETE CASCADE,
  part_of_speech TEXT NOT NULL,
  meaning_vi TEXT NOT NULL,
  meaning_vi_plain TEXT NOT NULL,
  meaning_en TEXT,
  topic TEXT NOT NULL DEFAULT 'Tổng hợp',
  usage_note_vi TEXT,
  order_index INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS grammar (
  id TEXT PRIMARY KEY,
  hsk_version TEXT NOT NULL CHECK (hsk_version IN ('2.0', '3.0')),
  hsk_level INTEGER NOT NULL CHECK (hsk_level BETWEEN 1 AND 9),
  title_vi TEXT NOT NULL,
  structure TEXT NOT NULL,
  explanation_vi TEXT NOT NULL,
  usage_vi TEXT NOT NULL,
  common_mistakes_json TEXT NOT NULL DEFAULT '[]',
  source_id TEXT NOT NULL REFERENCES data_sources(id),
  review_status TEXT NOT NULL DEFAULT 'verified' CHECK (review_status IN ('verified', 'reviewing', 'draft')),
  order_index INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS examples (
  id TEXT PRIMARY KEY,
  vocabulary_id TEXT REFERENCES vocabulary(id) ON DELETE CASCADE,
  grammar_id TEXT REFERENCES grammar(id) ON DELETE CASCADE,
  chinese TEXT NOT NULL,
  pinyin TEXT NOT NULL,
  meaning_vi TEXT NOT NULL,
  audio_id TEXT REFERENCES audio(id),
  source_id TEXT NOT NULL REFERENCES data_sources(id)
);

CREATE TABLE IF NOT EXISTS reading_passages (
  id TEXT PRIMARY KEY,
  hsk_version TEXT NOT NULL CHECK (hsk_version IN ('2.0', '3.0')),
  hsk_level INTEGER NOT NULL CHECK (hsk_level BETWEEN 1 AND 9),
  title_zh TEXT NOT NULL,
  title_vi TEXT NOT NULL,
  topic TEXT NOT NULL,
  sentences_json TEXT NOT NULL,
  source_id TEXT NOT NULL REFERENCES data_sources(id),
  review_status TEXT NOT NULL DEFAULT 'verified'
);

CREATE TABLE IF NOT EXISTS dialogues (
  id TEXT PRIMARY KEY,
  hsk_version TEXT NOT NULL CHECK (hsk_version IN ('2.0', '3.0')),
  hsk_level INTEGER NOT NULL CHECK (hsk_level BETWEEN 1 AND 9),
  title_vi TEXT NOT NULL,
  title_zh TEXT NOT NULL,
  topic TEXT NOT NULL,
  situation_vi TEXT NOT NULL,
  source_id TEXT NOT NULL REFERENCES data_sources(id)
);

CREATE TABLE IF NOT EXISTS dialogue_turns (
  id TEXT PRIMARY KEY,
  dialogue_id TEXT NOT NULL REFERENCES dialogues(id) ON DELETE CASCADE,
  turn_index INTEGER NOT NULL,
  speaker TEXT NOT NULL,
  role_vi TEXT NOT NULL,
  chinese TEXT NOT NULL,
  pinyin TEXT NOT NULL,
  meaning_vi TEXT NOT NULL,
  audio_id TEXT REFERENCES audio(id)
);

CREATE TABLE IF NOT EXISTS lessons (
  id TEXT PRIMARY KEY,
  hsk_version TEXT NOT NULL CHECK (hsk_version IN ('2.0', '3.0')),
  hsk_level INTEGER NOT NULL CHECK (hsk_level BETWEEN 1 AND 9),
  category TEXT NOT NULL CHECK (category IN ('vocabulary', 'grammar', 'listening', 'speaking', 'reading', 'writing', 'dialogue', 'test')),
  order_index INTEGER NOT NULL DEFAULT 1,
  title_vi TEXT NOT NULL,
  title_zh TEXT NOT NULL,
  summary_vi TEXT NOT NULL,
  estimated_minutes INTEGER NOT NULL DEFAULT 10
);

CREATE TABLE IF NOT EXISTS lesson_items (
  id TEXT PRIMARY KEY,
  lesson_id TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  item_type TEXT NOT NULL CHECK (item_type IN ('vocabulary', 'grammar', 'reading', 'dialogue', 'character', 'exercise')),
  item_ref_id TEXT NOT NULL,
  order_index INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS exercises (
  id TEXT PRIMARY KEY,
  lesson_id TEXT REFERENCES lessons(id) ON DELETE SET NULL,
  hsk_version TEXT NOT NULL CHECK (hsk_version IN ('2.0', '3.0')),
  hsk_level INTEGER NOT NULL CHECK (hsk_level BETWEEN 1 AND 9),
  exercise_type TEXT NOT NULL CHECK (exercise_type IN ('lesson_quiz', 'level_test', 'mock_exam')),
  title_vi TEXT NOT NULL,
  description_vi TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL DEFAULT 15,
  passing_score INTEGER NOT NULL DEFAULT 60
);

CREATE TABLE IF NOT EXISTS questions (
  id TEXT PRIMARY KEY,
  exercise_id TEXT NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
  reading_passage_id TEXT REFERENCES reading_passages(id) ON DELETE SET NULL,
  order_index INTEGER NOT NULL DEFAULT 0,
  question_type TEXT NOT NULL CHECK (question_type IN ('multiple_choice', 'listening_comprehension', 'fill_blank', 'reading_comprehension', 'grammar_choice')),
  skill TEXT NOT NULL,
  prompt_vi TEXT NOT NULL,
  prompt_zh TEXT,
  prompt_pinyin TEXT,
  transcript_zh TEXT,
  transcript_pinyin TEXT,
  audio_text TEXT,
  audio_id TEXT REFERENCES audio(id)
);

CREATE TABLE IF NOT EXISTS answers (
  id TEXT PRIMARY KEY,
  question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  answer_text TEXT NOT NULL,
  is_correct INTEGER NOT NULL DEFAULT 0,
  explanation_vi TEXT
);

CREATE TABLE IF NOT EXISTS learning_progress (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lesson_id TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'not_started' CHECK (status IN ('not_started', 'in_progress', 'completed')),
  score INTEGER,
  time_spent_sec INTEGER NOT NULL DEFAULT 0,
  completed_at TEXT,
  client_mutation_id TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(user_id, lesson_id)
);

CREATE TABLE IF NOT EXISTS review_schedule (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_type TEXT NOT NULL CHECK (target_type IN ('vocabulary', 'character', 'grammar')),
  target_id TEXT NOT NULL,
  ease_factor REAL NOT NULL DEFAULT 2.5,
  interval_days REAL NOT NULL DEFAULT 0,
  repetitions INTEGER NOT NULL DEFAULT 0,
  lapses INTEGER NOT NULL DEFAULT 0,
  correct_count INTEGER NOT NULL DEFAULT 0,
  incorrect_count INTEGER NOT NULL DEFAULT 0,
  memory_retention INTEGER NOT NULL DEFAULT 0,
  next_review_at TEXT NOT NULL,
  last_reviewed_at TEXT,
  UNIQUE(user_id, target_type, target_id)
);

CREATE TABLE IF NOT EXISTS user_favorites (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_type TEXT NOT NULL CHECK (target_type IN ('vocabulary', 'grammar', 'lesson', 'character')),
  target_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(user_id, target_type, target_id)
);

CREATE TABLE IF NOT EXISTS custom_decks (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS custom_deck_cards (
  id TEXT PRIMARY KEY,
  deck_id TEXT NOT NULL REFERENCES custom_decks(id) ON DELETE CASCADE,
  vocabulary_id TEXT REFERENCES vocabulary(id) ON DELETE SET NULL,
  front_zh TEXT NOT NULL,
  back_pinyin TEXT NOT NULL,
  back_meaning_vi TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS study_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  study_date TEXT NOT NULL,
  duration_sec INTEGER NOT NULL DEFAULT 0,
  activity_type TEXT NOT NULL DEFAULT 'general',
  mutation_id TEXT UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS exam_attempts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  exercise_id TEXT NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
  score_percent INTEGER NOT NULL,
  correct_answers INTEGER NOT NULL,
  total_questions INTEGER NOT NULL,
  passed INTEGER NOT NULL DEFAULT 0,
  breakdown_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS writing_attempts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  total_strokes INTEGER NOT NULL,
  mistakes INTEGER NOT NULL DEFAULT 0,
  accuracy_percent INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS search_history (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  query TEXT NOT NULL,
  searched_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Performance Indexes
CREATE INDEX IF NOT EXISTS idx_vocab_simplified ON vocabulary(simplified);
CREATE INDEX IF NOT EXISTS idx_vocab_traditional ON vocabulary(traditional);
CREATE INDEX IF NOT EXISTS idx_vocab_pinyin_plain ON vocabulary(pinyin_plain);
CREATE INDEX IF NOT EXISTS idx_vocab_pinyin_numbered ON vocabulary(pinyin_numbered);
CREATE INDEX IF NOT EXISTS idx_vocab_hsk_ver_lvl ON vocabulary_hsk_mappings(hsk_version, hsk_level);
CREATE INDEX IF NOT EXISTS idx_vocab_meanings_vi ON vocabulary_meanings(meaning_vi_plain);
CREATE INDEX IF NOT EXISTS idx_lessons_hsk_cat ON lessons(hsk_version, hsk_level, category);
CREATE INDEX IF NOT EXISTS idx_grammar_hsk ON grammar(hsk_version, hsk_level);
CREATE INDEX IF NOT EXISTS idx_progress_user ON learning_progress(user_id, lesson_id);
CREATE INDEX IF NOT EXISTS idx_review_due ON review_schedule(user_id, next_review_at);
