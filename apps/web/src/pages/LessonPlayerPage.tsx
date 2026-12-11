import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Mic,
  Play,
  Square,
  Volume2,
} from 'lucide-react';
import type {
  DialogueScenario,
  ExerciseSet,
  GradedAttemptResult,
  GrammarPoint,
  ReadingSentence,
  VocabularyItem,
} from '@hanzigo/shared';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../lib/api';
import { enqueueOfflineProgress } from '../lib/offlineDb';
import { BrowserVoiceRecorder, playChineseAudio } from '../lib/audio';
import { StrokePracticePad, type CharacterPracticeItem } from '../components/StrokePracticePad';

interface ReadingItem {
  id: string;
  titleZh: string;
  titleVi: string;
  topic: string;
  sentences: ReadingSentence[];
  exercise: ExerciseSet | null;
}

interface LessonDetailPayload {
  lesson: {
    id: string;
    hskVersion: string;
    hskLevel: number;
    category: string;
    titleVi: string;
    titleZh: string;
    summaryVi: string;
  };
  progress: { status: string; score: number | null } | null;
  content: {
    vocabulary: VocabularyItem[];
    grammar: GrammarPoint[];
    readingPassages: ReadingItem[];
    dialogues: DialogueScenario[];
    characters: CharacterPracticeItem[];
    exercises: ExerciseSet[];
  };
}

export function LessonPlayerPage() {
  const { lessonId } = useParams();
  const { token } = useApp();

  const [data, setData] = useState<LessonDetailPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [completedBanner, setCompletedBanner] = useState(false);

  // Controls for Reading, Listening, Speaking, Dialogue, Writing, Testing
  const [audioRate, setAudioRate] = useState<number>(1.0);
  const [showPinyin, setShowPinyin] = useState(true);
  const [showTranslation, setShowTranslation] = useState(true);
  const [showTranscript, setShowTranscript] = useState(false);
  const [selectedToken, setSelectedToken] = useState<{
    text: string;
    pinyin?: string;
    meaningVi?: string;
  } | null>(null);

  const [roleHiddenSpeaker, setRoleHiddenSpeaker] = useState<string>('ALL_VISIBLE');
  const [activeCharIdx, setActiveCharIdx] = useState(0);

  // Speaking voice recorder states
  const recorderRef = useRef<BrowserVoiceRecorder | null>(null);
  const [recordingKey, setRecordingKey] = useState<string | null>(null);
  const [recordedUrls, setRecordedUrls] = useState<Record<string, string>>({});
  const [micError, setMicError] = useState<string | null>(null);

  // Exercise / Quiz answers & grading result
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [gradedResult, setGradedResult] = useState<GradedAttemptResult | null>(null);

  useEffect(() => {
    if (!lessonId) return;
    setLoading(true);
    setError(null);
    setGradedResult(null);
    setAnswers({});
    apiRequest<LessonDetailPayload>(`/lessons/${lessonId}`, {}, token)
      .then((res) => {
        setData(res);
        setCompletedBanner(res.progress?.status === 'completed');
      })
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false));
  }, [lessonId, token]);

  const markLessonCompleted = async (score?: number) => {
    setCompletedBanner(true);
    if (!lessonId) return;
    // Always persist locally for Guest/Offline support
    const localRaw = localStorage.getItem('hanzigo_local_progress');
    const localMap = localRaw ? JSON.parse(localRaw) : {};
    const progressRecord = {
      lessonId,
      status: 'completed' as const,
      score: score ?? 100,
      timeSpentSec: 180,
      completedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      clientMutationId: `mut_${lessonId}_${Date.now()}`,
    };
    localMap[lessonId] = progressRecord;
    localStorage.setItem('hanzigo_local_progress', JSON.stringify(localMap));

    if (token) {
      await apiRequest(
        `/progress/lessons/${lessonId}`,
        {
          method: 'POST',
          body: JSON.stringify(progressRecord),
        },
        token
      ).catch(() => {
        // Network offline or sync failure: safely queue in outbox so progress is NEVER lost!
        enqueueOfflineProgress(progressRecord);
      });
    } else {
      enqueueOfflineProgress(progressRecord);
    }
  };

  const handleStartRecord = async (key: string) => {
    setMicError(null);
    try {
      const rec = new BrowserVoiceRecorder();
      await rec.start();
      recorderRef.current = rec;
      setRecordingKey(key);
    } catch (err) {
      setMicError(err instanceof Error ? err.message : 'Không thể truy cập microphone.');
    }
  };

  const handleStopRecord = async (key: string) => {
    if (!recorderRef.current) return;
    try {
      const url = await recorderRef.current.stop();
      setRecordedUrls((prev) => ({ ...prev, [key]: url }));
    } catch (err) {
      setMicError(err instanceof Error ? err.message : 'Lỗi dừng ghi âm.');
    } finally {
      setRecordingKey(null);
      recorderRef.current = null;
    }
  };

  const handleSubmitExercise = async (exercise: ExerciseSet) => {
    const res = await apiRequest<{ result: GradedAttemptResult }>(
      `/exercises/${exercise.id}/submit`,
      {
        method: 'POST',
        body: JSON.stringify({ answers }),
      },
      token
    );
    setGradedResult(res.result);
    if (res.result.passed) {
      await markLessonCompleted(res.result.scorePercent);
    }
  };

  if (loading) return <div className="card">Đang tải nội dung bài học...</div>;
  if (error || !data) return <div className="card">Lỗi: {error || 'Không có dữ liệu'}</div>;

  const { lesson, content } = data;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div>
        <Link
          to={`/hsk/${lesson.hskLevel}`}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            color: 'var(--text-secondary)',
            textDecoration: 'none',
            fontWeight: 600,
            fontSize: '0.9rem',
            marginBottom: 8,
          }}
        >
          <ArrowLeft size={16} /> Quay lại HSK {lesson.hskLevel}
        </Link>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <span className="badge badge-red">
              HSK {lesson.hskLevel} · Hệ {lesson.hskVersion} · {lesson.titleZh}
            </span>
            <h1 style={{ marginTop: 6 }}>{lesson.titleVi}</h1>
            <p style={{ color: 'var(--text-secondary)' }}>{lesson.summaryVi}</p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <label style={{ fontSize: '0.84rem', fontWeight: 600 }}>Tốc độ đọc:</label>
            <select
              className="input-field"
              style={{ width: 'auto', padding: '6px 10px' }}
              value={audioRate}
              onChange={(e) => setAudioRate(Number(e.target.value))}
            >
              <option value={0.75}>0.75x (Chậm rõ)</option>
              <option value={1.0}>1.0x (Chuẩn)</option>
              <option value={1.2}>1.2x (Nhanh)</option>
            </select>
          </div>
        </div>
      </div>

      {/* 1. VOCABULARY SECTION */}
      {lesson.category === 'vocabulary' && (
        <div className="card-grid">
          {content.vocabulary.map((v) => (
            <div key={v.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <div className="hanzi" style={{ fontSize: '2rem', lineHeight: 1.2 }}>
                    {v.simplified}
                    {v.traditional && v.traditional !== v.simplified && (
                      <span style={{ fontSize: '1.1rem', color: 'var(--text-muted)', marginLeft: 8 }}>
                        ({v.traditional})
                      </span>
                    )}
                  </div>
                  <div className="pinyin" style={{ fontSize: '1.05rem', marginTop: 2 }}>
                    {v.pinyin} <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>[Thanh: {v.tones}]</span>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => playChineseAudio(v.simplified, { rate: audioRate, fallbackTones: v.tones })}
                  aria-label={`Phát âm ${v.simplified}`}
                >
                  <Volume2 size={17} />
                </button>
              </div>

              {v.meanings.map((m) => (
                <div key={m.id}>
                  <span className="badge badge-gold" style={{ marginRight: 8 }}>{m.partOfSpeech}</span>
                  <strong>{m.meaningVi}</strong>
                  {m.meaningEn && (
                    <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginLeft: 6 }}>
                      ({m.meaningEn})
                    </span>
                  )}
                  {m.usageNoteVi && (
                    <p style={{ fontSize: '0.82rem', color: 'var(--warning)', marginTop: 4 }}>
                      Lưu ý: {m.usageNoteVi}
                    </p>
                  )}
                </div>
              ))}

              {v.examples.map((ex) => (
                <div
                  key={ex.id}
                  style={{
                    marginTop: 'auto',
                    padding: 10,
                    borderRadius: 10,
                    background: 'var(--bg-elevated)',
                    fontSize: '0.88rem',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span className="hanzi" style={{ fontSize: '1rem' }}>{ex.chinese}</span>
                    <button
                      type="button"
                      onClick={() => playChineseAudio(ex.chinese, { rate: audioRate, fallbackTones: v.tones })}
                      style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--brand-red)' }}
                    >
                      <Volume2 size={15} />
                    </button>
                  </div>
                  <div className="pinyin" style={{ fontSize: '0.82rem' }}>{ex.pinyin}</div>
                  <div style={{ color: 'var(--text-secondary)' }}>{ex.meaningVi}</div>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}

      {/* 2. GRAMMAR SECTION */}
      {lesson.category === 'grammar' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {content.grammar.map((g, idx) => (
            <div key={g.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <span className="badge badge-red">Điểm ngữ pháp {idx + 1}</span>
                <h2 style={{ marginTop: 6 }}>{g.titleVi}</h2>
              </div>

              <div
                style={{
                  padding: '12px 16px',
                  borderRadius: 12,
                  background: 'var(--brand-red-soft)',
                  borderLeft: '4px solid var(--brand-red)',
                  fontWeight: 700,
                }}
              >
                Cấu trúc: {g.structure}
              </div>

              <p>{g.explanationVi}</p>
              <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
                <strong>Ngữ cảnh sử dụng:</strong> {g.usageVi}
              </p>

              {g.commonMistakesVi.length > 0 && (
                <div style={{ background: 'var(--warning-bg)', padding: 12, borderRadius: 10, fontSize: '0.88rem' }}>
                  <div style={{ fontWeight: 700, color: 'var(--warning)', display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                    <AlertTriangle size={16} /> Lỗi thường gặp cần tránh:
                  </div>
                  <ul style={{ paddingLeft: 20 }}>
                    {g.commonMistakesVi.map((m, mi) => (
                      <li key={mi}>{m}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <strong>Ví dụ minh họa:</strong>
                {g.examples.map((ex) => (
                  <div key={ex.id} style={{ padding: 10, borderRadius: 10, background: 'var(--bg-elevated)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span className="hanzi" style={{ fontSize: '1.08rem' }}>{ex.chinese}</span>
                      <button
                        type="button"
                        className="btn btn-outline"
                        style={{ padding: '4px 10px' }}
                        onClick={() => playChineseAudio(ex.chinese, { rate: audioRate })}
                      >
                        <Volume2 size={15} /> Nghe
                      </button>
                    </div>
                    <div className="pinyin">{ex.pinyin}</div>
                    <div style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>{ex.meaningVi}</div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 3. SPEAKING SECTION */}
      {lesson.category === 'speaking' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="card" style={{ background: 'var(--bg-elevated)' }}>
            <strong>Hướng dẫn luyện nói trung thực:</strong> Nghe câu mẫu chuẩn, nhấn <em>Ghi âm</em> để đọc theo, sau đó nhấn <em>Phát đối chiếu Mẫu → Bản ghi</em> để tự kiểm tra thanh điệu và độ trôi chảy (ứng dụng không chấm điểm phát âm ảo khi chưa qua kiểm định âm học).
            {micError && (
              <div style={{ color: 'var(--danger)', marginTop: 8, fontWeight: 600 }}>{micError}</div>
            )}
          </div>

          {content.vocabulary.map((v) => {
            const sample = v.examples[0];
            const textZh = sample ? sample.chinese : v.simplified;
            const textPy = sample ? sample.pinyin : v.pinyin;
            const textVi = sample ? sample.meaningVi : v.meanings[0]?.meaningVi;
            const isRec = recordingKey === v.id;
            const userAudioUrl = recordedUrls[v.id];

            return (
              <div key={v.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div className="hanzi" style={{ fontSize: '1.35rem' }}>{textZh}</div>
                <div className="pinyin">{textPy}</div>
                <div style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>{textVi}</div>

                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 6 }}>
                  <button
                    type="button"
                    className="btn btn-outline"
                    onClick={() => playChineseAudio(textZh, { rate: audioRate, fallbackTones: v.tones })}
                  >
                    <Volume2 size={16} /> Nghe mẫu
                  </button>

                  {!isRec ? (
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => handleStartRecord(v.id)}
                    >
                      <Mic size={16} /> Ghi âm giọng bạn
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-gold"
                      onClick={() => handleStopRecord(v.id)}
                    >
                      <Square size={16} /> Dừng ghi âm
                    </button>
                  )}

                  {userAudioUrl && (
                    <>
                      <button
                        type="button"
                        className="btn btn-outline"
                        onClick={() => new Audio(userAudioUrl).play()}
                      >
                        <Play size={16} /> Nghe lại bản ghi
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline"
                        onClick={() => {
                          playChineseAudio(textZh, { rate: audioRate, fallbackTones: v.tones });
                          setTimeout(() => {
                            new Audio(userAudioUrl).play().catch(() => {});
                          }, 2200);
                        }}
                      >
                        Đối chiếu Mẫu → Bản ghi
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 4. READING SECTION */}
      {lesson.category === 'reading' &&
        content.readingPassages.map((rp) => (
          <div key={rp.id} style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <div className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
                <div>
                  <h2 className="hanzi">{rp.titleZh}</h2>
                  <div style={{ color: 'var(--text-secondary)' }}>{rp.titleVi}</div>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-outline"
                    onClick={() => setShowPinyin((p) => !p)}
                  >
                    {showPinyin ? <EyeOff size={15} /> : <Eye size={15} />}
                    {showPinyin ? 'Ẩn Pinyin' : 'Hiện Pinyin'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline"
                    onClick={() => setShowTranslation((t) => !t)}
                  >
                    {showTranslation ? 'Ẩn dịch nghĩa' : 'Hiện dịch nghĩa'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() =>
                      playChineseAudio(rp.sentences.map((s) => s.chinese).join(' '), { rate: audioRate })
                    }
                  >
                    <Volume2 size={15} /> Nghe toàn bài
                  </button>
                </div>
              </div>

              <p style={{ fontSize: '0.83rem', color: 'var(--text-muted)', marginBottom: 12 }}>
                Mẹo: Chạm vào bất kỳ từ tiếng Trung nào trong bài để tra nhanh Pinyin và nghĩa tiếng Việt.
              </p>

              {selectedToken && (
                <div
                  style={{
                    padding: '10px 14px',
                    borderRadius: 10,
                    background: 'var(--brand-red-soft)',
                    marginBottom: 14,
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <div>
                    <strong className="hanzi" style={{ fontSize: '1.15rem' }}>{selectedToken.text}</strong>{' '}
                    <span className="pinyin" style={{ marginLeft: 8 }}>{selectedToken.pinyin}</span> —{' '}
                    <span>{selectedToken.meaningVi}</span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-outline"
                    style={{ padding: '4px 10px' }}
                    onClick={() => playChineseAudio(selectedToken.text, { rate: audioRate })}
                  >
                    <Volume2 size={14} />
                  </button>
                </div>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {rp.sentences.map((sent, si) => (
                  <div key={si} style={{ padding: 12, borderRadius: 12, background: 'var(--bg-elevated)' }}>
                    {showPinyin && (
                      <div className="pinyin" style={{ fontSize: '0.9rem', marginBottom: 4 }}>
                        {sent.pinyin}
                      </div>
                    )}
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 3, alignItems: 'center' }}>
                      {sent.tokens.map((tok, ti) =>
                        tok.meaningVi ? (
                          <button
                            key={ti}
                            type="button"
                            className="hanzi"
                            onClick={() => setSelectedToken(tok)}
                            style={{
                              background:
                                selectedToken?.text === tok.text ? 'var(--brand-red-soft)' : 'transparent',
                              border: 'none',
                              borderBottom: '1px dashed var(--brand-red)',
                              fontSize: '1.3rem',
                              cursor: 'pointer',
                              color: 'var(--text-primary)',
                              padding: '1px 3px',
                              borderRadius: 4,
                            }}
                          >
                            {tok.text}
                          </button>
                        ) : (
                          <span key={ti} className="hanzi" style={{ fontSize: '1.3rem' }}>
                            {tok.text}
                          </span>
                        )
                      )}
                      <button
                        type="button"
                        onClick={() => playChineseAudio(sent.chinese, { rate: audioRate })}
                        style={{ marginLeft: 8, background: 'none', border: 'none', cursor: 'pointer', color: 'var(--brand-red)' }}
                        title="Nghe câu này"
                      >
                        <Volume2 size={17} />
                      </button>
                    </div>
                    {showTranslation && (
                      <div style={{ color: 'var(--text-secondary)', fontSize: '0.92rem', marginTop: 6 }}>
                        {sent.meaningVi}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {rp.exercise && (
              <ExerciseBlock
                exercise={rp.exercise}
                answers={answers}
                setAnswers={setAnswers}
                onSubmit={() => handleSubmitExercise(rp.exercise!)}
                gradedResult={gradedResult}
                audioRate={audioRate}
                showTranscript={true}
              />
            )}
          </div>
        ))}

      {/* 5. WRITING SECTION */}
      {lesson.category === 'writing' && content.characters.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {content.characters.map((ch, idx) => (
              <button
                key={ch.id}
                type="button"
                className={`btn hanzi ${idx === activeCharIdx ? 'btn-primary' : 'btn-outline'}`}
                style={{ fontSize: '1.15rem', minWidth: 52 }}
                onClick={() => setActiveCharIdx(idx)}
              >
                {ch.character}
              </button>
            ))}
          </div>

          <StrokePracticePad
            item={content.characters[activeCharIdx]}
            onComplete={(res) => {
              if (token) {
                apiRequest('/writing/attempts', { method: 'POST', body: JSON.stringify(res) }, token).catch(
                  () => {}
                );
              }
            }}
          />
        </div>
      )}

      {/* 6. DIALOGUE SECTION */}
      {lesson.category === 'dialogue' &&
        content.dialogues.map((dlg) => {
          const speakers = Array.from(new Set(dlg.turns.map((t) => t.speaker)));
          return (
            <div key={dlg.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <h2 className="hanzi">{dlg.titleZh}</h2>
                <p style={{ color: 'var(--text-secondary)' }}>{dlg.situationVi}</p>
              </div>

              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                <label style={{ fontSize: '0.85rem', fontWeight: 600 }}>Chế độ phân vai:</label>
                <select
                  className="input-field"
                  style={{ width: 'auto', padding: '6px 12px' }}
                  value={roleHiddenSpeaker}
                  onChange={(e) => setRoleHiddenSpeaker(e.target.value)}
                >
                  <option value="ALL_VISIBLE">Hiện toàn bộ lời thoại</option>
                  {speakers.map((sp) => (
                    <option key={sp} value={sp}>
                      Tôi đóng vai: {sp} (Ẩn lời thoại để tự nói)
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setShowPinyin((p) => !p)}
                >
                  {showPinyin ? 'Ẩn Pinyin' : 'Hiện Pinyin'}
                </button>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() =>
                    playChineseAudio(dlg.turns.map((t) => t.chinese).join(' '), { rate: audioRate })
                  }
                >
                  <Volume2 size={15} /> Nghe toàn hội thoại
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {dlg.turns.map((turn, ti) => {
                  const hiddenForRole = roleHiddenSpeaker === turn.speaker;
                  return (
                    <div
                      key={ti}
                      style={{
                        padding: 14,
                        borderRadius: 14,
                        background: 'var(--bg-elevated)',
                        borderLeft: '4px solid var(--brand-red)',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                        <strong>
                          {turn.speaker}{' '}
                          <span style={{ fontWeight: 400, fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                            ({turn.roleVi})
                          </span>
                        </strong>
                        <button
                          type="button"
                          className="btn btn-outline"
                          style={{ padding: '4px 10px' }}
                          onClick={() => playChineseAudio(turn.chinese, { rate: audioRate })}
                        >
                          <Volume2 size={14} /> Nghe câu
                        </button>
                      </div>

                      {hiddenForRole ? (
                        <div style={{ fontStyle: 'italic', color: 'var(--brand-red)', margin: '6px 0' }}>
                          [Lượt thoại của bạn — Gợi ý nghĩa: “{turn.meaningVi}”]
                        </div>
                      ) : (
                        <>
                          <div className="hanzi" style={{ fontSize: '1.25rem' }}>{turn.chinese}</div>
                          {showPinyin && <div className="pinyin">{turn.pinyin}</div>}
                          <div style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
                            {turn.meaningVi}
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}

      {/* 7 & 8. LISTENING AND TEST / MOCK EXAM SECTIONS */}
      {(lesson.category === 'listening' || lesson.category === 'test') &&
        content.exercises.map((ex) => (
          <div key={ex.id} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {lesson.category === 'listening' && (
              <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <div>
                  <strong>Điều khiển Luyện nghe:</strong> Nghe từng câu hoặc toàn đoạn, bật transcript khi cần kiểm tra.
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-outline"
                    onClick={() =>
                      playChineseAudio(
                        ex.questions.map((q) => q.audioText || '').join(' '),
                        { rate: audioRate }
                      )
                    }
                  >
                    <Volume2 size={16} /> Nghe toàn đoạn
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline"
                    onClick={() => setShowTranscript((s) => !s)}
                  >
                    {showTranscript ? 'Ẩn Transcript' : 'Hiện Transcript'}
                  </button>
                </div>
              </div>
            )}

            <ExerciseBlock
              exercise={ex}
              answers={answers}
              setAnswers={setAnswers}
              onSubmit={() => handleSubmitExercise(ex)}
              gradedResult={gradedResult}
              audioRate={audioRate}
              showTranscript={showTranscript}
            />
          </div>
        ))}

      {/* Lesson Completion Footer */}
      {lesson.category !== 'test' && (
        <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <div>
            {completedBanner ? (
              <span style={{ color: 'var(--success)', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <CheckCircle2 size={18} /> Bạn đã hoàn thành bài học này! Tiến độ đã được lưu.
              </span>
            ) : (
              <span>Hoàn tất ôn luyện các mục trên để ghi nhận tiến độ học tập.</span>
            )}
          </div>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => markLessonCompleted(100)}
          >
            <CheckCircle2 size={17} /> {completedBanner ? 'Đã lưu hoàn thành' : 'Đánh dấu hoàn thành bài học'}
          </button>
        </div>
      )}
    </div>
  );
}

function ExerciseBlock({
  exercise,
  answers,
  setAnswers,
  onSubmit,
  gradedResult,
  audioRate,
  showTranscript,
}: {
  exercise: ExerciseSet;
  answers: Record<string, string>;
  setAnswers: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  onSubmit: () => void;
  gradedResult: GradedAttemptResult | null;
  audioRate: number;
  showTranscript: boolean;
}) {
  return (
    <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div>
        <h2>{exercise.titleVi}</h2>
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
          {exercise.descriptionVi} · Điểm đạt: {exercise.passingScore}%
        </p>
      </div>

      {exercise.questions.map((q, qi) => {
        const fb = gradedResult?.questionFeedback.find((f) => f.questionId === q.id);
        return (
          <div
            key={q.id}
            style={{
              padding: 16,
              borderRadius: 14,
              background: 'var(--bg-elevated)',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div style={{ fontWeight: 700 }}>
              Câu {qi + 1}: {q.promptVi}
            </div>

            {q.audioText && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => playChineseAudio(q.audioText!, { rate: audioRate })}
                >
                  <Volume2 size={16} /> Phát Audio Câu {qi + 1}
                </button>
                {(showTranscript || gradedResult) && q.transcriptZh && (
                  <span style={{ fontSize: '0.92rem' }}>
                    <strong className="hanzi">{q.transcriptZh}</strong>{' '}
                    <span className="pinyin">({q.transcriptPinyin})</span>
                  </span>
                )}
              </div>
            )}

            {q.promptZh && (
              <div>
                <div className="hanzi" style={{ fontSize: '1.2rem' }}>{q.promptZh}</div>
                {q.promptPinyin && <div className="pinyin">{q.promptPinyin}</div>}
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {q.options.map((opt) => {
                const checked = answers[q.id] === opt.id;
                return (
                  <label
                    key={opt.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: '10px 14px',
                      borderRadius: 10,
                      background: checked ? 'var(--brand-red-soft)' : 'var(--bg-surface)',
                      border: `1px solid ${checked ? 'var(--brand-red)' : 'var(--border-subtle)'}`,
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="radio"
                      name={q.id}
                      checked={checked}
                      onChange={() => setAnswers((prev) => ({ ...prev, [q.id]: opt.id }))}
                    />
                    <span>
                      <strong>{opt.label}.</strong> {opt.text}
                    </span>
                  </label>
                );
              })}
            </div>

            {fb && (
              <div
                style={{
                  padding: 10,
                  borderRadius: 8,
                  fontSize: '0.88rem',
                  background: fb.isCorrect ? 'var(--success-bg)' : 'var(--danger-bg)',
                  color: fb.isCorrect ? 'var(--success)' : 'var(--danger)',
                }}
              >
                <strong>{fb.isCorrect ? 'Chính xác!' : 'Chưa đúng.'}</strong> {fb.explanationVi}
              </div>
            )}
          </div>
        );
      })}

      <button type="button" className="btn btn-primary" onClick={onSubmit}>
        Nộp bài & Chấm điểm tự động
      </button>

      {gradedResult && (
        <div
          style={{
            padding: 18,
            borderRadius: 14,
            background: gradedResult.passed ? 'var(--success-bg)' : 'var(--warning-bg)',
          }}
        >
          <h3>
            Kết quả: {gradedResult.scorePercent}% ({gradedResult.correctAnswers}/{gradedResult.totalQuestions} câu đúng) —{' '}
            {gradedResult.passed ? 'ĐẠT YÊU CẦU' : 'CẦN ÔN TẬP THÊM'}
          </h3>
          <div style={{ marginTop: 10, fontSize: '0.9rem' }}>
            <div>
              <strong>Điểm mạnh:</strong>{' '}
              {gradedResult.strongSkills.length > 0 ? gradedResult.strongSkills.join(', ') : 'Đang tích lũy'}
            </div>
            <div>
              <strong>Cần củng cố:</strong>{' '}
              {gradedResult.weakSkills.length > 0 ? gradedResult.weakSkills.join(', ') : 'Không có kỹ năng yếu!'}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
