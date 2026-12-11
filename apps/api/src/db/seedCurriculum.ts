import {
  normalizePinyin,
  stripVietnameseAccents,
  type HskLevel,
  type HskVersion,
  type QuestionType,
  type SectionCategory,
} from '@hanzigo/shared';
import type { AppDatabase } from './database.js';
import { HSK1_CHARACTERS } from '../data/hsk1Characters.js';
import {
  HSK1_DIALOGUES,
  HSK1_EXERCISES,
  HSK1_GRAMMAR,
  HSK1_READING_PASSAGES,
  HSK1_VOCABULARY,
  type SeedGrammarEntry,
  type SeedVocabEntry,
} from '../data/hsk1Curriculum.js';
import { HSK_2_TO_6_BUNDLES } from '../data/hsk2to6Curriculum.js';

export interface SeedReadingEntry {
  id: string;
  versions: HskVersion[];
  level: HskLevel;
  titleZh: string;
  titleVi: string;
  topic: string;
  sentences: Array<{
    chinese: string;
    pinyin: string;
    meaningVi: string;
    tokens: Array<{ text: string; pinyin?: string; meaningVi?: string }>;
  }>;
  questions: Array<{
    id: string;
    promptVi: string;
    options: Array<{ label: string; text: string; isCorrect: boolean; explanationVi?: string }>;
  }>;
}

export interface SeedDialogueEntry {
  id: string;
  versions: HskVersion[];
  level: HskLevel;
  titleVi: string;
  titleZh: string;
  topic: string;
  situationVi: string;
  turns: Array<{
    speaker: string;
    roleVi: string;
    chinese: string;
    pinyin: string;
    meaningVi: string;
  }>;
}

export interface SeedExerciseEntry {
  id: string;
  versions: HskVersion[];
  level: HskLevel;
  category: 'listening' | 'test';
  exerciseType: 'lesson_quiz' | 'level_test' | 'mock_exam';
  titleVi: string;
  descriptionVi: string;
  durationMinutes: number;
  passingScore: number;
  questions: Array<{
    id: string;
    questionType: QuestionType;
    skill: SectionCategory;
    promptVi: string;
    promptZh?: string;
    promptPinyin?: string;
    transcriptZh?: string;
    transcriptPinyin?: string;
    audioText?: string;
    options: Array<{ label: string; text: string; isCorrect: boolean; explanationVi?: string }>;
  }>;
}

export interface LevelCurriculumInput {
  level: HskLevel;
  vocabulary: SeedVocabEntry[];
  grammar: SeedGrammarEntry[];
  readingPassages: SeedReadingEntry[];
  dialogues: SeedDialogueEntry[];
  exercises: SeedExerciseEntry[];
  characters?: typeof HSK1_CHARACTERS;
}

export async function seedCurriculumBundle(
  db: AppDatabase,
  bundle: LevelCurriculumInput
): Promise<void> {
  const b = (v: boolean) => (db.dialect === 'postgres' ? (v as unknown as number) : v ? 1 : 0);

  // 1. Characters (for Writing practice)
  if (bundle.characters) {
    for (const ch of bundle.characters) {
      const charId = `char_${ch.character.codePointAt(0)?.toString(16)}`;
      await db.run(
        `INSERT INTO characters
         (id, character, pinyin, meaning_vi, radical, stroke_count, stroke_order_guide_vi, strokes_json, medians_json, source_id, review_status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'src_makemeahanzi', 'verified')
         ON CONFLICT(id) DO NOTHING`,
        [
          charId,
          ch.character,
          ch.pinyin,
          ch.meaningVi,
          ch.radical,
          ch.strokeCount,
          ch.strokeOrderGuideVi,
          JSON.stringify(ch.strokes),
          JSON.stringify(ch.medians),
        ]
      );
    }
  }

  // 2. Vocabulary (Deduplicated canonical record + HSK 2.0 / 3.0 mappings + Meanings + Examples)
  for (const v of bundle.vocabulary) {
    const norm = normalizePinyin(v.pinyin);
    const audioId = `aud_${v.id}`;

    await db.run(
      `INSERT INTO audio (id, file_url, mime_type, transcript_zh, pinyin, duration_ms, source_id)
       VALUES (?, ?, 'audio/wav', ?, ?, 1400, 'src_hanzigo_editorial')
       ON CONFLICT(id) DO NOTHING`,
      [audioId, `/api/audio/tone?tones=${encodeURIComponent(norm.tones || '1')}`, v.simplified, v.pinyin]
    );

    await db.run(
      `INSERT INTO vocabulary
       (id, simplified, traditional, pinyin, pinyin_plain, pinyin_numbered, tones, audio_id, source_id, dataset_version_id, review_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'src_hanzigo_editorial', 'ds_hanzigo_v1_0', 'verified')
       ON CONFLICT(simplified, pinyin) DO NOTHING`,
      [
        v.id,
        v.simplified,
        v.traditional ?? v.simplified,
        v.pinyin,
        norm.plain,
        norm.numbered,
        norm.tones,
        audioId,
      ]
    );

    const actualVocab = await db.get<{ id: string }>(
      'SELECT id FROM vocabulary WHERE simplified = ? AND pinyin = ?',
      [v.simplified, v.pinyin]
    );
    const vocabId = actualVocab?.id ?? v.id;

    for (const m of v.mappings) {
      const mapId = `vmap_${vocabId}_${m.version.replace('.', '')}_l${m.level}`;
      await db.run(
        `INSERT INTO vocabulary_hsk_mappings (id, vocabulary_id, hsk_version, hsk_level, topic)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(vocabulary_id, hsk_version, hsk_level) DO NOTHING`,
        [mapId, vocabId, m.version, m.level, m.topic ?? v.topic]
      );
    }

    const meaningId = `vmean_${vocabId}_0`;
    await db.run(
      `INSERT INTO vocabulary_meanings
       (id, vocabulary_id, part_of_speech, meaning_vi, meaning_vi_plain, meaning_en, topic, usage_note_vi, order_index)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)
       ON CONFLICT(id) DO NOTHING`,
      [
        meaningId,
        vocabId,
        v.partOfSpeech,
        v.meaningVi,
        stripVietnameseAccents(v.meaningVi),
        v.meaningEn,
        v.topic,
        v.usageNoteVi ?? null,
      ]
    );

    const exId = `exmp_${vocabId}_0`;
    await db.run(
      `INSERT INTO examples (id, vocabulary_id, grammar_id, chinese, pinyin, meaning_vi, source_id)
       VALUES (?, ?, NULL, ?, ?, ?, 'src_hanzigo_editorial')
       ON CONFLICT(id) DO NOTHING`,
      [exId, vocabId, v.exampleZh, v.examplePinyin, v.exampleVi]
    );
  }

  // 3. Grammar points
  for (let i = 0; i < bundle.grammar.length; i++) {
    const g = bundle.grammar[i];
    for (const ver of g.versions) {
      const gId = `${g.id}_v${ver.replace('.', '')}`;
      await db.run(
        `INSERT INTO grammar
         (id, hsk_version, hsk_level, title_vi, structure, explanation_vi, usage_vi, common_mistakes_json, source_id, review_status, order_index)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'src_hanzigo_editorial', 'verified', ?)
         ON CONFLICT(id) DO NOTHING`,
        [
          gId,
          ver,
          g.level,
          g.titleVi,
          g.structure,
          g.explanationVi,
          g.usageVi,
          JSON.stringify(g.commonMistakesVi),
          i + 1,
        ]
      );

      for (let ei = 0; ei < g.examples.length; ei++) {
        const ex = g.examples[ei];
        await db.run(
          `INSERT INTO examples (id, vocabulary_id, grammar_id, chinese, pinyin, meaning_vi, source_id)
           VALUES (?, NULL, ?, ?, ?, ?, 'src_hanzigo_editorial')
           ON CONFLICT(id) DO NOTHING`,
          [`exmp_${gId}_${ei}`, gId, ex.zh, ex.pinyin, ex.vi]
        );
      }
    }
  }

  // 4. Reading passages & Reading exercises
  for (const rp of bundle.readingPassages) {
    for (const ver of rp.versions) {
      const rpId = `${rp.id}_v${ver.replace('.', '')}`;
      await db.run(
        `INSERT INTO reading_passages
         (id, hsk_version, hsk_level, title_zh, title_vi, topic, sentences_json, source_id, review_status)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'src_hanzigo_editorial', 'verified')
         ON CONFLICT(id) DO NOTHING`,
        [rpId, ver, rp.level, rp.titleZh, rp.titleVi, rp.topic, JSON.stringify(rp.sentences)]
      );

      const exSetId = `ex_${rpId}`;
      await db.run(
        `INSERT INTO exercises
         (id, lesson_id, hsk_version, hsk_level, exercise_type, title_vi, description_vi, duration_minutes, passing_score)
         VALUES (?, NULL, ?, ?, 'lesson_quiz', ?, 'Trả lời câu hỏi đọc hiểu dựa trên đoạn văn.', 5, 60)
         ON CONFLICT(id) DO NOTHING`,
        [exSetId, ver, rp.level, `Câu hỏi đọc hiểu: ${rp.titleVi}`]
      );

      for (let qi = 0; qi < rp.questions.length; qi++) {
        const q = rp.questions[qi];
        const qId = `${q.id}_v${ver.replace('.', '')}`;
        await db.run(
          `INSERT INTO questions
           (id, exercise_id, reading_passage_id, order_index, question_type, skill, prompt_vi)
           VALUES (?, ?, ?, ?, 'reading_comprehension', 'reading', ?)
           ON CONFLICT(id) DO NOTHING`,
          [qId, exSetId, rpId, qi + 1, q.promptVi]
        );
        for (const opt of q.options) {
          await db.run(
            `INSERT INTO answers (id, question_id, label, answer_text, is_correct, explanation_vi)
             VALUES (?, ?, ?, ?, ?, ?)
             ON CONFLICT(id) DO NOTHING`,
            [
              `ans_${qId}_${opt.label}`,
              qId,
              opt.label,
              opt.text,
              b(opt.isCorrect),
              opt.explanationVi ?? null,
            ]
          );
        }
      }
    }
  }

  // 5. Dialogues
  for (const dlg of bundle.dialogues) {
    for (const ver of dlg.versions) {
      const dlgId = `${dlg.id}_v${ver.replace('.', '')}`;
      await db.run(
        `INSERT INTO dialogues
         (id, hsk_version, hsk_level, title_vi, title_zh, topic, situation_vi, source_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'src_hanzigo_editorial')
         ON CONFLICT(id) DO NOTHING`,
        [dlgId, ver, dlg.level, dlg.titleVi, dlg.titleZh, dlg.topic, dlg.situationVi]
      );

      for (let ti = 0; ti < dlg.turns.length; ti++) {
        const turn = dlg.turns[ti];
        await db.run(
          `INSERT INTO dialogue_turns
           (id, dialogue_id, turn_index, speaker, role_vi, chinese, pinyin, meaning_vi)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO NOTHING`,
          [
            `turn_${dlgId}_${ti}`,
            dlgId,
            ti + 1,
            turn.speaker,
            turn.roleVi,
            turn.chinese,
            turn.pinyin,
            turn.meaningVi,
          ]
        );
      }
    }
  }

  // 6. Exercises (Listening drills & Level / Mock Exams)
  for (const ex of bundle.exercises) {
    for (const ver of ex.versions) {
      const exId = `${ex.id}_v${ver.replace('.', '')}`;
      await db.run(
        `INSERT INTO exercises
         (id, lesson_id, hsk_version, hsk_level, exercise_type, title_vi, description_vi, duration_minutes, passing_score)
         VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO NOTHING`,
        [
          exId,
          ver,
          ex.level,
          ex.exerciseType,
          ex.titleVi,
          ex.descriptionVi,
          ex.durationMinutes,
          ex.passingScore,
        ]
      );

      for (let qi = 0; qi < ex.questions.length; qi++) {
        const q = ex.questions[qi];
        const qId = `${q.id}_v${ver.replace('.', '')}`;
        await db.run(
          `INSERT INTO questions
           (id, exercise_id, order_index, question_type, skill, prompt_vi, prompt_zh, prompt_pinyin, transcript_zh, transcript_pinyin, audio_text)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO NOTHING`,
          [
            qId,
            exId,
            qi + 1,
            q.questionType,
            q.skill,
            q.promptVi,
            'promptZh' in q ? (q.promptZh ?? null) : null,
            'promptPinyin' in q ? (q.promptPinyin ?? null) : null,
            'transcriptZh' in q ? (q.transcriptZh ?? null) : null,
            'transcriptPinyin' in q ? (q.transcriptPinyin ?? null) : null,
            'audioText' in q ? (q.audioText ?? null) : null,
          ]
        );

        for (const opt of q.options) {
          await db.run(
            `INSERT INTO answers (id, question_id, label, answer_text, is_correct, explanation_vi)
             VALUES (?, ?, ?, ?, ?, ?)
             ON CONFLICT(id) DO NOTHING`,
            [
              `ans_${qId}_${opt.label}`,
              qId,
              opt.label,
              opt.text,
              b(opt.isCorrect),
              'explanationVi' in opt ? (opt.explanationVi ?? null) : null,
            ]
          );
        }
      }
    }
  }

  // 7. Build structured Lessons across ALL 8 sections for both HSK 2.0 and HSK 3.0
  const versions: HskVersion[] = ['2.0', '3.0'];
  const lvl = bundle.level;

  for (const ver of versions) {
    const vTag = ver.replace('.', '');

    // 7.1 Vocabulary Lessons grouped by topic for this specific HSK version & level
    const mappedVocabs = await db.all<{ vocabulary_id: string; topic: string }>(
      `SELECT vocabulary_id, topic FROM vocabulary_hsk_mappings
       WHERE hsk_version = ? AND hsk_level = ?`,
      [ver, lvl]
    );
    const topicsMap = new Map<string, string[]>();
    for (const mv of mappedVocabs) {
      const list = topicsMap.get(mv.topic) ?? [];
      list.push(mv.vocabulary_id);
      topicsMap.set(mv.topic, list);
    }

    let topicIdx = 1;
    for (const [topic, vocabIds] of topicsMap.entries()) {
      const lessonId = `les_hsk${lvl}_v${vTag}_vocab_${topicIdx}`;
      await db.run(
        `INSERT INTO lessons (id, hsk_version, hsk_level, category, order_index, title_vi, title_zh, summary_vi, estimated_minutes)
         VALUES (?, ?, ?, 'vocabulary', ?, ?, '词汇课', ?, 12)
         ON CONFLICT(id) DO NOTHING`,
        [
          lessonId,
          ver,
          lvl,
          topicIdx,
          `Từ vựng HSK ${lvl} (${ver}) — Chủ đề: ${topic}`,
          `Nắm vững ${vocabIds.length} từ vựng chuẩn HSK ${ver} thuộc chủ đề ${topic} kèm ví dụ & phát âm.`,
        ]
      );
      for (let i = 0; i < vocabIds.length; i++) {
        await db.run(
          `INSERT INTO lesson_items (id, lesson_id, item_type, item_ref_id, order_index)
           VALUES (?, ?, 'vocabulary', ?, ?)
           ON CONFLICT(id) DO NOTHING`,
          [`li_${lessonId}_${i}`, lessonId, vocabIds[i], i + 1]
        );
      }
      topicIdx += 1;
    }

    // 7.2 Grammar Lesson
    const gramRows = await db.all<{ id: string }>(
      `SELECT id FROM grammar WHERE hsk_version = ? AND hsk_level = ? ORDER BY order_index ASC`,
      [ver, lvl]
    );
    if (gramRows.length > 0) {
      const gramLessonId = `les_hsk${lvl}_v${vTag}_grammar_1`;
      await db.run(
        `INSERT INTO lessons (id, hsk_version, hsk_level, category, order_index, title_vi, title_zh, summary_vi, estimated_minutes)
         VALUES (?, ?, ?, 'grammar', 1, ?, '语法精讲', ?, 15)
         ON CONFLICT(id) DO NOTHING`,
        [
          gramLessonId,
          ver,
          lvl,
          `Trọng điểm Ngữ pháp HSK ${lvl} (Hệ ${ver})`,
          `Hệ thống ${gramRows.length} cấu trúc ngữ pháp cốt lõi, cách dùng và các lỗi người Việt thường gặp.`,
        ]
      );
      for (let i = 0; i < gramRows.length; i++) {
        await db.run(
          `INSERT INTO lesson_items (id, lesson_id, item_type, item_ref_id, order_index)
           VALUES (?, ?, 'grammar', ?, ?)
           ON CONFLICT(id) DO NOTHING`,
          [`li_${gramLessonId}_${i}`, gramLessonId, gramRows[i].id, i + 1]
        );
      }
    }

    // 7.3 Listening Lesson
    const listeningEx = bundle.exercises.filter((e) => e.category === 'listening' && e.versions.includes(ver));
    for (let i = 0; i < listeningEx.length; i++) {
      const exId = `${listeningEx[i].id}_v${vTag}`;
      const listenLessonId = `les_hsk${lvl}_v${vTag}_listening_${i + 1}`;
      await db.run(
        `INSERT INTO lessons (id, hsk_version, hsk_level, category, order_index, title_vi, title_zh, summary_vi, estimated_minutes)
         VALUES (?, ?, ?, 'listening', ?, ?, '听力训练', ?, 12)
         ON CONFLICT(id) DO NOTHING`,
        [
          listenLessonId,
          ver,
          lvl,
          i + 1,
          listeningEx[i].titleVi,
          listeningEx[i].descriptionVi,
        ]
      );
      await db.run(
        `INSERT INTO lesson_items (id, lesson_id, item_type, item_ref_id, order_index)
         VALUES (?, ?, 'exercise', ?, 1)
         ON CONFLICT(id) DO NOTHING`,
        [`li_${listenLessonId}_0`, listenLessonId, exId]
      );
    }

    // 7.4 Speaking Lesson (links to key vocabulary sentences & dialogues for voice recording comparison)
    const speakLessonId = `les_hsk${lvl}_v${vTag}_speaking_1`;
    await db.run(
      `INSERT INTO lessons (id, hsk_version, hsk_level, category, order_index, title_vi, title_zh, summary_vi, estimated_minutes)
       VALUES (?, ?, ?, 'speaking', 1, ?, '口语跟读', ?, 12)
       ON CONFLICT(id) DO NOTHING`,
      [
        speakLessonId,
        ver,
        lvl,
        `Luyện nói & Phản xạ phát âm HSK ${lvl}`,
        'Nghe audio mẫu chuẩn, ghi âm giọng đọc của bạn và phát đối chiếu theo từng mẫu câu & hội thoại.',
      ]
    );
    const speakVocabs = mappedVocabs.slice(0, 8);
    for (let i = 0; i < speakVocabs.length; i++) {
      await db.run(
        `INSERT INTO lesson_items (id, lesson_id, item_type, item_ref_id, order_index)
         VALUES (?, ?, 'vocabulary', ?, ?)
         ON CONFLICT(id) DO NOTHING`,
        [`li_${speakLessonId}_${i}`, speakLessonId, speakVocabs[i].vocabulary_id, i + 1]
      );
    }

    // 7.5 Reading Lessons
    const readRows = await db.all<{ id: string; title_vi: string }>(
      `SELECT id, title_vi FROM reading_passages WHERE hsk_version = ? AND hsk_level = ?`,
      [ver, lvl]
    );
    for (let i = 0; i < readRows.length; i++) {
      const readLessonId = `les_hsk${lvl}_v${vTag}_reading_${i + 1}`;
      await db.run(
        `INSERT INTO lessons (id, hsk_version, hsk_level, category, order_index, title_vi, title_zh, summary_vi, estimated_minutes)
         VALUES (?, ?, ?, 'reading', ?, ?, '阅读理解', 'Đọc đoạn văn bật/tắt Pinyin, chạm tra nghĩa từng từ và trả lời câu hỏi đọc hiểu.', 10)
         ON CONFLICT(id) DO NOTHING`,
        [readLessonId, ver, lvl, i + 1, `Luyện đọc: ${readRows[i].title_vi}`]
      );
      await db.run(
        `INSERT INTO lesson_items (id, lesson_id, item_type, item_ref_id, order_index)
         VALUES (?, ?, 'reading', ?, 1)
         ON CONFLICT(id) DO NOTHING`,
        [`li_${readLessonId}_0`, readLessonId, readRows[i].id]
      );
    }

    // 7.6 Writing Lesson
    const charRows = await db.all<{ id: string }>('SELECT id FROM characters LIMIT 14');
    if (charRows.length > 0) {
      const writeLessonId = `les_hsk${lvl}_v${vTag}_writing_1`;
      await db.run(
        `INSERT INTO lessons (id, hsk_version, hsk_level, category, order_index, title_vi, title_zh, summary_vi, estimated_minutes)
         VALUES (?, ?, ?, 'writing', 1, ?, '汉字书写', 'Học quy tắc bút thuận, xem hoạt ảnh từng nét và tự viết chữ Hán trực tiếp trên màn hình.', 15)
         ON CONFLICT(id) DO NOTHING`,
        [writeLessonId, ver, lvl, `Luyện viết chữ Hán chuẩn bút thuận HSK ${lvl}`]
      );
      for (let i = 0; i < charRows.length; i++) {
        await db.run(
          `INSERT INTO lesson_items (id, lesson_id, item_type, item_ref_id, order_index)
           VALUES (?, ?, 'character', ?, ?)
           ON CONFLICT(id) DO NOTHING`,
          [`li_${writeLessonId}_${i}`, writeLessonId, charRows[i].id, i + 1]
        );
      }
    }

    // 7.7 Dialogue Lessons
    const dlgRows = await db.all<{ id: string; title_vi: string; situation_vi: string }>(
      `SELECT id, title_vi, situation_vi FROM dialogues WHERE hsk_version = ? AND hsk_level = ?`,
      [ver, lvl]
    );
    for (let i = 0; i < dlgRows.length; i++) {
      const dlgLessonId = `les_hsk${lvl}_v${vTag}_dialogue_${i + 1}`;
      await db.run(
        `INSERT INTO lessons (id, hsk_version, hsk_level, category, order_index, title_vi, title_zh, summary_vi, estimated_minutes)
         VALUES (?, ?, ?, 'dialogue', ?, ?, '情景会话', ?, 10)
         ON CONFLICT(id) DO NOTHING`,
        [dlgLessonId, ver, lvl, i + 1, `Hội thoại: ${dlgRows[i].title_vi}`, dlgRows[i].situation_vi]
      );
      await db.run(
        `INSERT INTO lesson_items (id, lesson_id, item_type, item_ref_id, order_index)
         VALUES (?, ?, 'dialogue', ?, 1)
         ON CONFLICT(id) DO NOTHING`,
        [`li_${dlgLessonId}_0`, dlgLessonId, dlgRows[i].id]
      );
    }

    // 7.8 Test & Mock Exam Lessons
    const testEx = bundle.exercises.filter((e) => e.category === 'test' && e.versions.includes(ver));
    for (let i = 0; i < testEx.length; i++) {
      const exId = `${testEx[i].id}_v${vTag}`;
      const testLessonId = `les_hsk${lvl}_v${vTag}_test_${i + 1}`;
      await db.run(
        `INSERT INTO lessons (id, hsk_version, hsk_level, category, order_index, title_vi, title_zh, summary_vi, estimated_minutes)
         VALUES (?, ?, ?, 'test', ?, ?, '模拟测试', ?, ?)
         ON CONFLICT(id) DO NOTHING`,
        [
          testLessonId,
          ver,
          lvl,
          i + 1,
          testEx[i].titleVi,
          testEx[i].descriptionVi,
          testEx[i].durationMinutes,
        ]
      );
      await db.run(
        `INSERT INTO lesson_items (id, lesson_id, item_type, item_ref_id, order_index)
         VALUES (?, ?, 'exercise', ?, 1)
         ON CONFLICT(id) DO NOTHING`,
        [`li_${testLessonId}_0`, testLessonId, exId]
      );
    }
  }

  // Update dataset_versions record count accurately
  const vocabTotal = await db.get<{ cnt: number }>('SELECT COUNT(*) as cnt FROM vocabulary');
  await db.run('UPDATE dataset_versions SET record_count = ? WHERE id = ?', [
    Number(vocabTotal?.cnt ?? 0),
    'ds_hanzigo_v1_0',
  ]);
}

export async function seedHsk1(db: AppDatabase): Promise<void> {
  await seedCurriculumBundle(db, {
    level: 1,
    vocabulary: HSK1_VOCABULARY,
    grammar: HSK1_GRAMMAR,
    readingPassages: HSK1_READING_PASSAGES,
    dialogues: HSK1_DIALOGUES,
    exercises: HSK1_EXERCISES,
    characters: HSK1_CHARACTERS,
  });
}

export async function seedAllHskLevels(db: AppDatabase): Promise<void> {
  await seedHsk1(db);
  for (const bundle of HSK_2_TO_6_BUNDLES) {
    await seedCurriculumBundle(db, bundle);
  }
}
