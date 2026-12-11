import React, { useEffect, useRef, useState } from 'react';
import {
  Image,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as Speech from 'expo-speech';
import { Audio } from 'expo-av';
import {
  BRAND_COLORS,
  HSK_SECTION_CATEGORIES,
  gradeExerciseSubmission,
  summarizeSrsPortfolio,
  type ExerciseSet,
  type HskVersion,
  type SectionCategory,
  type VocabularyItem,
} from '@hanzigo/shared';
import { mobileOfflineStore, type MobileOfflinePack } from './src/storage/mobileOfflineDb';
import { MobileStrokePad, type MobileCharacterItem } from './src/components/MobileStrokePad';

const API_BASE = process.env.EXPO_PUBLIC_API_BASE_URL || 'http://localhost:4000/api';

type MobileTab = 'home' | 'dict' | 'srs' | 'offline' | 'account';

export default function App() {
  const [dark, setDark] = useState(false);
  const [tab, setTab] = useState<MobileTab>('home');
  const [hskVersion, setHskVersion] = useState<HskVersion>('3.0');
  const [selectedLevel, setSelectedLevel] = useState<number | null>(null);
  const [activeCategory, setActiveCategory] = useState<SectionCategory>('vocabulary');
  const [levelSections, setLevelSections] = useState<MobileOfflinePack['sections']>([]);
  const [activeLessonPayload, setActiveLessonPayload] = useState<Record<string, unknown> | null>(null);

  // Dictionary
  const [dictQuery, setDictQuery] = useState('');
  const [dictResults, setDictResults] = useState<VocabularyItem[]>([]);

  // Flashcards & SRS
  const [flashcards, setFlashcards] = useState<VocabularyItem[]>([]);
  const [cardIdx, setCardIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);

  // Speaking Recording (expo-av)
  const recordingRef = useRef<Audio.Recording | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordedUri, setRecordedUri] = useState<string | null>(null);

  // Quiz state
  const [quizAnswers, setQuizAnswers] = useState<Record<string, string>>({});
  const [quizFeedback, setQuizFeedback] = useState<string | null>(null);

  // Account & Sync
  const [token, setToken] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState('');
  const [userPassword, setUserPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [loggedName, setLoggedName] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  useEffect(() => {
    mobileOfflineStore.initNativeSqliteIfAvailable();
  }, []);

  const speakMandarin = (text: string, rate = 1.0) => {
    Speech.stop();
    Speech.speak(text, { language: 'zh-CN', rate });
  };

  const fetchWithOfflineFallback = async (endpoint: string) => {
    const res = await fetch(`${API_BASE}${endpoint}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  };

  const openLevel = async (lvl: number) => {
    setSelectedLevel(lvl);
    setActiveLessonPayload(null);
    try {
      const data = await fetchWithOfflineFallback(`/hsk/levels/${lvl}?version=${hskVersion}`);
      setLevelSections(data.sections);
    } catch {
      const cached = mobileOfflineStore.getPack(hskVersion, lvl);
      if (cached) {
        setLevelSections(cached.sections);
        setStatusNotice(`Đang mở gói học Offline HSK ${lvl} (${hskVersion}).`);
      } else {
        setStatusNotice('Chưa có kết nối mạng và cấp HSK này chưa được tải Offline.');
      }
    }
  };

  const openLesson = async (lessonId: string) => {
    setQuizAnswers({});
    setQuizFeedback(null);
    try {
      const data = await fetchWithOfflineFallback(`/lessons/${lessonId}`);
      setActiveLessonPayload(data);
    } catch {
      if (selectedLevel) {
        const pack = mobileOfflineStore.getPack(hskVersion, selectedLevel);
        const offlineLes = pack?.lessonsById[lessonId] as Record<string, unknown> | undefined;
        if (offlineLes) {
          setActiveLessonPayload(offlineLes);
          return;
        }
      }
      setStatusNotice('Không thể tải bài học khi mất mạng.');
    }
  };

  const handleStartRec = async () => {
    try {
      const perm = await Audio.requestPermissionsAsync();
      if (!perm.granted) {
        setStatusNotice('Vui lòng cấp quyền Microphone để luyện nói.');
        return;
      }
      await Audio.setAudioModeAsync({ allowsRecordingIOS: true, playsInSilentModeIOS: true });
      const { recording } = await Audio.Recording.createAsync(
        Audio.RecordingOptionsPresets.HIGH_QUALITY
      );
      recordingRef.current = recording;
      setIsRecording(true);
    } catch {
      setStatusNotice('Không thể khởi tạo ghi âm trên thiết bị.');
    }
  };

  const handleStopRec = async () => {
    if (!recordingRef.current) return;
    await recordingRef.current.stopAndUnloadAsync();
    const uri = recordingRef.current.getURI();
    setRecordedUri(uri);
    recordingRef.current = null;
    setIsRecording(false);
  };

  const handleReplayRec = async () => {
    if (!recordedUri) return;
    const { sound } = await Audio.Sound.createAsync({ uri: recordedUri });
    await sound.playAsync();
  };

  const runDictSearch = async () => {
    try {
      const data = await fetchWithOfflineFallback(
        `/dictionary/search?q=${encodeURIComponent(dictQuery)}&version=${hskVersion}`
      );
      setDictResults(data.results || []);
    } catch {
      // Search inside downloaded offline packs!
      const localWords: VocabularyItem[] = [];
      for (const p of mobileOfflineStore.listPacks()) {
        for (const les of Object.values(p.lessonsById) as Array<{ content?: { vocabulary?: VocabularyItem[] } }>) {
          for (const v of les.content?.vocabulary || []) {
            if (
              v.simplified.includes(dictQuery) ||
              v.pinyinPlain.includes(dictQuery.toLowerCase()) ||
              v.meanings.some((m) => m.meaningVi.toLowerCase().includes(dictQuery.toLowerCase()))
            ) {
              if (!localWords.some((x) => x.id === v.id)) localWords.push(v);
            }
          }
        }
      }
      setDictResults(localWords);
    }
  };

  const loadFlashcards = async () => {
    try {
      const data = await fetchWithOfflineFallback(`/flashcards/hsk?version=${hskVersion}&level=1`);
      setFlashcards(data.cards || []);
      setCardIdx(0);
      setFlipped(false);
    } catch {
      const pack = mobileOfflineStore.getPack(hskVersion, 1);
      const list: VocabularyItem[] = [];
      if (pack) {
        for (const les of Object.values(pack.lessonsById) as Array<{ content?: { vocabulary?: VocabularyItem[] } }>) {
          for (const v of les.content?.vocabulary || []) {
            if (!list.some((x) => x.id === v.id)) list.push(v);
          }
        }
      }
      setFlashcards(list);
    }
  };

  useEffect(() => {
    if (tab === 'dict') runDictSearch();
    if (tab === 'srs') loadFlashcards();
  }, [tab, hskVersion]);

  const handleDownloadOfflineLevel = async (lvl: number) => {
    try {
      const pack = (await fetchWithOfflineFallback(
        `/offline/packs/${hskVersion}/${lvl}`
      )) as MobileOfflinePack;
      await mobileOfflineStore.savePack(pack);
      setStatusNotice(`Đã lưu Offline HSK ${lvl} (Hệ ${hskVersion}) vào SQLite trên điện thoại!`);
    } catch {
      setStatusNotice('Tải gói Offline thất bại — vui lòng kiểm tra kết nối mạng.');
    }
  };

  const handleCloudSync = async () => {
    if (!token) {
      setStatusNotice('Hãy đăng nhập ở mục Tài khoản để đồng bộ dữ liệu lên máy chủ.');
      return;
    }
    try {
      const batch = mobileOfflineStore.buildSyncBatch();
      const res = await fetch(`${API_BASE}/sync`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(batch),
      });
      if (!res.ok) throw new Error('Sync failed');
      const serverData = await res.json();
      await mobileOfflineStore.applyServerSyncResponse(serverData);
      setStatusNotice('Đồng bộ tiến độ & lịch SRS thành công!');
    } catch {
      setStatusNotice('Mạng gián đoạn: Tiến độ học vẫn được bảo toàn trong SQLite nội bộ.');
    }
  };

  const handleAuth = async () => {
    try {
      const endpoint = authMode === 'login' ? '/auth/login' : '/auth/register';
      const payload =
        authMode === 'login'
          ? { email: userEmail, password: userPassword }
          : {
              email: userEmail,
              password: userPassword,
              displayName,
              preferredHskVersion: hskVersion,
            };
      const res = await fetch(`${API_BASE}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const body = await res.json();
      if (!res.ok) {
        setStatusNotice(body.error || 'Lỗi xác thực');
        return;
      }
      setToken(body.token);
      setLoggedName(body.user.displayName);
      setStatusNotice(`Xin chào ${body.user.displayName}!`);
    } catch {
      setStatusNotice('Không kết nối được máy chủ xác thực.');
    }
  };

  const bgPage = dark ? BRAND_COLORS.inkDark : BRAND_COLORS.paperLight;
  const bgCard = dark ? BRAND_COLORS.surfaceDark : BRAND_COLORS.white;
  const textMain = dark ? '#FAF3F0' : '#1D1516';
  const textSub = dark ? '#CBBABC' : '#5C4B4D';

  const srsPortfolio = summarizeSrsPortfolio(mobileOfflineStore.getAllSrsCards());

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: bgPage }]}>
      <StatusBar style={dark ? 'light' : 'dark'} />

      {/* Top Brand Header */}
      <View style={[styles.header, { backgroundColor: bgCard }]}>
        <View style={styles.brandLockup}>
          <Image
            source={require('./assets/branding/logo-full.png')}
            style={styles.brandLogo}
            resizeMode="contain"
          />
          <View>
            <Text style={[styles.appName, { color: textMain }]}>HanziGo (汉字 Go)</Text>
            <Text style={styles.slogan}>Learn Chinese. One Step at a Time.</Text>
          </View>
        </View>

        <View style={styles.headerControls}>
          <TouchableOpacity
            style={styles.versionToggle}
            onPress={() => setHskVersion((v) => (v === '3.0' ? '2.0' : '3.0'))}
          >
            <Text style={styles.versionToggleText}>HSK {hskVersion}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.themeBtn} onPress={() => setDark((d) => !d)}>
            <Text style={{ color: textMain, fontWeight: '700', fontSize: 12 }}>
              {dark ? 'Sáng' : 'Tối'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {statusNotice && (
        <TouchableOpacity style={styles.noticeBanner} onPress={() => setStatusNotice(null)}>
          <Text style={styles.noticeText}>{statusNotice} (Chạm để đóng)</Text>
        </TouchableOpacity>
      )}

      <ScrollView contentContainerStyle={styles.scrollBody}>
        {/* TAB 1: HOME & HSK 1-6 + ALL 8 SKILL SECTIONS */}
        {tab === 'home' && !selectedLevel && (
          <View style={{ gap: 14 }}>
            <View style={styles.heroCard}>
              <Text style={styles.heroTitle}>Hệ thống HSK {hskVersion} Toàn Diện</Text>
              <Text style={styles.heroSub}>
                Nghe · Nói · Đọc · Viết · Từ vựng · Ngữ pháp · Hội thoại · Thi thử HSK
              </Text>
            </View>

            {[1, 2, 3, 4, 5, 6].map((lvl) => (
              <TouchableOpacity
                key={lvl}
                style={[styles.card, { backgroundColor: bgCard }]}
                onPress={() => openLevel(lvl)}
              >
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text style={[styles.cardTitle, { color: textMain }]}>
                    Cấp độ HSK {lvl} (Hệ {hskVersion})
                  </Text>
                  <Text style={styles.redBadge}>8 kỹ năng</Text>
                </View>
                <Text style={{ color: textSub, marginTop: 4, fontSize: 13 }}>
                  Chạm để học Từ vựng, Ngữ pháp, Nghe, Nói, Đọc, Viết, Hội thoại và Đề kiểm tra.
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        )}

        {tab === 'home' && selectedLevel && !activeLessonPayload && (
          <View style={{ gap: 12 }}>
            <TouchableOpacity onPress={() => setSelectedLevel(null)}>
              <Text style={{ color: BRAND_COLORS.chineseRed, fontWeight: '700' }}>
                ← Quay lại danh sách cấp HSK
              </Text>
            </TouchableOpacity>
            <Text style={[styles.sectionHeading, { color: textMain }]}>
              HSK {selectedLevel} (Hệ {hskVersion})
            </Text>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginVertical: 4 }}>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {HSK_SECTION_CATEGORIES.map((cat) => (
                  <TouchableOpacity
                    key={cat.id}
                    style={[
                      styles.pillTab,
                      activeCategory === cat.id && { backgroundColor: BRAND_COLORS.chineseRed },
                    ]}
                    onPress={() => setActiveCategory(cat.id)}
                  >
                    <Text
                      style={{
                        color: activeCategory === cat.id ? '#FFF' : BRAND_COLORS.chineseRed,
                        fontWeight: '700',
                        fontSize: 13,
                      }}
                    >
                      {cat.labelVi} ({cat.labelZh})
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </ScrollView>

            {(levelSections.find((s) => s.id === activeCategory)?.lessons || []).map((les) => {
              const localProg = mobileOfflineStore.getLessonProgress(les.id);
              return (
                <TouchableOpacity
                  key={les.id}
                  style={[styles.card, { backgroundColor: bgCard }]}
                  onPress={() => openLesson(les.id)}
                >
                  <Text style={[styles.cardTitle, { color: textMain }]}>{les.titleVi}</Text>
                  <Text style={{ color: textSub, fontSize: 13, marginTop: 4 }}>{les.summaryVi}</Text>
                  <Text style={{ color: BRAND_COLORS.chineseRed, fontWeight: '700', marginTop: 8, fontSize: 12 }}>
                    {localProg?.status === 'completed' ? '✓ Đã hoàn thành' : `Vào học (${les.estimatedMinutes} phút) →`}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        {tab === 'home' && activeLessonPayload && (
          <View style={{ gap: 14 }}>
            <TouchableOpacity onPress={() => setActiveLessonPayload(null)}>
              <Text style={{ color: BRAND_COLORS.chineseRed, fontWeight: '700' }}>
                ← Quay lại HSK {selectedLevel}
              </Text>
            </TouchableOpacity>

            {(() => {
              const les = activeLessonPayload.lesson as {
                id: string;
                titleVi: string;
                category: string;
              };
              const content = activeLessonPayload.content as {
                vocabulary: VocabularyItem[];
                grammar: Array<{
                  id: string;
                  titleVi: string;
                  structure: string;
                  explanationVi: string;
                  examples: Array<{ id: string; chinese: string; pinyin: string; meaningVi: string }>;
                }>;
                characters: MobileCharacterItem[];
                dialogues: Array<{
                  id: string;
                  titleVi: string;
                  turns: Array<{ speaker: string; chinese: string; pinyin: string; meaningVi: string }>;
                }>;
                readingPassages: Array<{
                  id: string;
                  titleZh: string;
                  titleVi: string;
                  sentences: Array<{ chinese: string; pinyin: string; meaningVi: string }>;
                }>;
                exercises: ExerciseSet[];
              };

              return (
                <View style={{ gap: 12 }}>
                  <Text style={[styles.sectionHeading, { color: textMain }]}>{les.titleVi}</Text>

                  {/* Vocabulary & Speaking */}
                  {(les.category === 'vocabulary' || les.category === 'speaking') &&
                    content.vocabulary.map((v) => (
                      <View key={v.id} style={[styles.card, { backgroundColor: bgCard }]}>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                          <Text style={[styles.hanziLarge, { color: textMain }]}>{v.simplified}</Text>
                          <TouchableOpacity
                            style={styles.pillTab}
                            onPress={() => speakMandarin(v.simplified)}
                          >
                            <Text style={{ color: BRAND_COLORS.chineseRed, fontWeight: '700' }}>Nghe mẫu</Text>
                          </TouchableOpacity>
                        </View>
                        <Text style={styles.pinyinText}>{v.pinyin}</Text>
                        <Text style={{ color: textMain, fontWeight: '700', marginTop: 4 }}>
                          {v.meanings[0]?.meaningVi}
                        </Text>

                        {les.category === 'speaking' && (
                          <View style={{ flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                            {!isRecording ? (
                              <TouchableOpacity style={styles.primaryBtn} onPress={handleStartRec}>
                                <Text style={styles.primaryBtnText}>Ghi âm giọng đọc</Text>
                              </TouchableOpacity>
                            ) : (
                              <TouchableOpacity style={styles.goldBtn} onPress={handleStopRec}>
                                <Text style={{ fontWeight: '700', color: '#421A04' }}>Dừng ghi âm</Text>
                              </TouchableOpacity>
                            )}
                            {recordedUri && (
                              <TouchableOpacity style={styles.pillTab} onPress={handleReplayRec}>
                                <Text style={{ color: BRAND_COLORS.chineseRed, fontWeight: '700' }}>
                                  Nghe lại đối chiếu
                                </Text>
                              </TouchableOpacity>
                            )}
                          </View>
                        )}
                      </View>
                    ))}

                  {/* Grammar */}
                  {les.category === 'grammar' &&
                    content.grammar.map((g) => (
                      <View key={g.id} style={[styles.card, { backgroundColor: bgCard }]}>
                        <Text style={[styles.cardTitle, { color: textMain }]}>{g.titleVi}</Text>
                        <Text style={{ color: BRAND_COLORS.chineseRed, fontWeight: '700', marginVertical: 6 }}>
                          {g.structure}
                        </Text>
                        <Text style={{ color: textSub }}>{g.explanationVi}</Text>
                      </View>
                    ))}

                  {/* Writing */}
                  {les.category === 'writing' &&
                    content.characters.slice(0, 5).map((ch) => (
                      <MobileStrokePad key={ch.id} item={ch} dark={dark} onSpeak={speakMandarin} />
                    ))}

                  {/* Reading */}
                  {les.category === 'reading' &&
                    content.readingPassages.map((rp) => (
                      <View key={rp.id} style={[styles.card, { backgroundColor: bgCard, gap: 10 }]}>
                        <Text style={[styles.cardTitle, { color: textMain }]}>
                          {rp.titleZh} — {rp.titleVi}
                        </Text>
                        {rp.sentences.map((s, idx) => (
                          <TouchableOpacity key={idx} onPress={() => speakMandarin(s.chinese)}>
                            <Text style={[styles.cardTitle, { color: textMain }]}>{s.chinese}</Text>
                            <Text style={styles.pinyinText}>{s.pinyin}</Text>
                            <Text style={{ color: textSub }}>{s.meaningVi}</Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    ))}

                  {/* Dialogue */}
                  {les.category === 'dialogue' &&
                    content.dialogues.map((d) => (
                      <View key={d.id} style={[styles.card, { backgroundColor: bgCard, gap: 10 }]}>
                        <Text style={[styles.cardTitle, { color: textMain }]}>{d.titleVi}</Text>
                        {d.turns.map((t, idx) => (
                          <TouchableOpacity key={idx} onPress={() => speakMandarin(t.chinese)}>
                            <Text style={{ fontWeight: '700', color: BRAND_COLORS.chineseRed }}>
                              {t.speaker}:
                            </Text>
                            <Text style={{ color: textMain, fontSize: 17 }}>{t.chinese}</Text>
                            <Text style={styles.pinyinText}>{t.pinyin}</Text>
                            <Text style={{ color: textSub }}>{t.meaningVi}</Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    ))}

                  {/* Listening & Testing */}
                  {(les.category === 'listening' || les.category === 'test') &&
                    content.exercises.map((ex) => (
                      <View key={ex.id} style={[styles.card, { backgroundColor: bgCard, gap: 12 }]}>
                        <Text style={[styles.cardTitle, { color: textMain }]}>{ex.titleVi}</Text>
                        {ex.questions.map((q, qi) => (
                          <View key={q.id} style={{ gap: 6 }}>
                            <Text style={{ color: textMain, fontWeight: '700' }}>
                              Câu {qi + 1}: {q.promptVi}
                            </Text>
                            {q.audioText && (
                              <TouchableOpacity
                                style={styles.pillTab}
                                onPress={() => speakMandarin(q.audioText!, 0.9)}
                              >
                                <Text style={{ color: BRAND_COLORS.chineseRed, fontWeight: '700' }}>
                                  ▶ Phát Audio câu {qi + 1}
                                </Text>
                              </TouchableOpacity>
                            )}
                            {q.options.map((opt) => {
                              const picked = quizAnswers[q.id] === opt.id;
                              return (
                                <TouchableOpacity
                                  key={opt.id}
                                  style={[
                                    styles.optionRow,
                                    picked && { borderColor: BRAND_COLORS.chineseRed },
                                  ]}
                                  onPress={() =>
                                    setQuizAnswers((prev) => ({ ...prev, [q.id]: opt.id }))
                                  }
                                >
                                  <Text style={{ color: textMain }}>
                                    {opt.label}. {opt.text}
                                  </Text>
                                </TouchableOpacity>
                              );
                            })}
                          </View>
                        ))}
                        <TouchableOpacity
                          style={styles.primaryBtn}
                          onPress={async () => {
                            const graded = gradeExerciseSubmission(ex, quizAnswers);
                            setQuizFeedback(
                              `Kết quả: ${graded.scorePercent}% (${graded.correctAnswers}/${graded.totalQuestions}) — ${
                                graded.passed ? 'ĐẠT' : 'CẦN ÔN THÊM'
                              }`
                            );
                            if (graded.passed) {
                              await mobileOfflineStore.recordLessonCompletion(
                                les.id,
                                graded.scorePercent
                              );
                            }
                          }}
                        >
                          <Text style={styles.primaryBtnText}>Chấm điểm tự động</Text>
                        </TouchableOpacity>
                        {quizFeedback && (
                          <Text style={{ color: BRAND_COLORS.chineseRed, fontWeight: '700' }}>
                            {quizFeedback}
                          </Text>
                        )}
                      </View>
                    ))}

                  <TouchableOpacity
                    style={styles.primaryBtn}
                    onPress={async () => {
                      await mobileOfflineStore.recordLessonCompletion(les.id, 100);
                      setStatusNotice('Đã lưu tiến độ hoàn thành bài học!');
                    }}
                  >
                    <Text style={styles.primaryBtnText}>✓ Hoàn thành bài học</Text>
                  </TouchableOpacity>
                </View>
              );
            })()}
          </View>
        )}

        {/* TAB 2: DICTIONARY */}
        {tab === 'dict' && (
          <View style={{ gap: 12 }}>
            <Text style={[styles.sectionHeading, { color: textMain }]}>Từ điển Trung – Việt – Pinyin</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TextInput
                style={[styles.input, { flex: 1, color: textMain, backgroundColor: bgCard }]}
                value={dictQuery}
                onChangeText={setDictQuery}
                placeholder="Nhập chữ Hán, Pinyin hoặc tiếng Việt..."
                placeholderTextColor={textSub}
              />
              <TouchableOpacity style={styles.primaryBtn} onPress={runDictSearch}>
                <Text style={styles.primaryBtnText}>Tìm</Text>
              </TouchableOpacity>
            </View>
            {dictResults.map((w) => (
              <TouchableOpacity
                key={w.id}
                style={[styles.card, { backgroundColor: bgCard }]}
                onPress={() => speakMandarin(w.simplified)}
              >
                <Text style={[styles.hanziLarge, { color: textMain }]}>
                  {w.simplified} <Text style={styles.pinyinText}>{w.pinyin}</Text>
                </Text>
                <Text style={{ color: textMain, fontWeight: '600', marginTop: 4 }}>
                  {w.meanings[0]?.meaningVi}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        )}

        {/* TAB 3: FLASHCARD & SRS */}
        {tab === 'srs' && (
          <View style={{ gap: 14 }}>
            <Text style={[styles.sectionHeading, { color: textMain }]}>Flashcard & Ôn tập SRS</Text>
            <View style={[styles.card, { backgroundColor: bgCard }]}>
              <Text style={{ color: textSub }}>
                Thẻ SRS trên thiết bị: {srsPortfolio.totalCards} · Cần ôn hôm nay: {srsPortfolio.dueToday} · Tỷ lệ nhớ: {srsPortfolio.avgRetention}%
              </Text>
            </View>

            {flashcards[cardIdx] && (
              <TouchableOpacity
                style={[styles.card, { backgroundColor: bgCard, alignItems: 'center', paddingVertical: 28 }]}
                onPress={() => setFlipped((f) => !f)}
              >
                <Text style={{ color: textSub, fontSize: 12 }}>
                  Thẻ {cardIdx + 1}/{flashcards.length} (Chạm để lật)
                </Text>
                <Text style={[styles.hanziHero, { color: textMain }]}>
                  {flashcards[cardIdx].simplified}
                </Text>
                {flipped && (
                  <View style={{ alignItems: 'center', gap: 6 }}>
                    <Text style={styles.pinyinText}>{flashcards[cardIdx].pinyin}</Text>
                    <Text style={{ color: textMain, fontWeight: '700', fontSize: 18 }}>
                      {flashcards[cardIdx].meanings[0]?.meaningVi}
                    </Text>
                  </View>
                )}
                <View style={{ flexDirection: 'row', gap: 10, marginTop: 18 }}>
                  <TouchableOpacity
                    style={styles.pillTab}
                    onPress={async () => {
                      await mobileOfflineStore.recordSrsReview(flashcards[cardIdx].id, 1);
                      setFlipped(false);
                      setCardIdx((i) => (i + 1 < flashcards.length ? i + 1 : 0));
                    }}
                  >
                    <Text style={{ color: BRAND_COLORS.chineseRed, fontWeight: '700' }}>Chưa thuộc</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.primaryBtn}
                    onPress={async () => {
                      await mobileOfflineStore.recordSrsReview(flashcards[cardIdx].id, 4);
                      setFlipped(false);
                      setCardIdx((i) => (i + 1 < flashcards.length ? i + 1 : 0));
                    }}
                  >
                    <Text style={styles.primaryBtnText}>Đã thuộc (SRS)</Text>
                  </TouchableOpacity>
                </View>
              </TouchableOpacity>
            )}
          </View>
        )}

        {/* TAB 4: OFFLINE PACKS & SYNC */}
        {tab === 'offline' && (
          <View style={{ gap: 12 }}>
            <Text style={[styles.sectionHeading, { color: textMain }]}>
              Học Offline SQLite & Đồng bộ
            </Text>
            <View style={[styles.card, { backgroundColor: bgCard, gap: 10 }]}>
              <Text style={{ color: textSub }}>
                Thay đổi chờ đồng bộ: {mobileOfflineStore.getPendingMutationCount()} mục
              </Text>
              <TouchableOpacity style={styles.primaryBtn} onPress={handleCloudSync}>
                <Text style={styles.primaryBtnText}>Đồng bộ hai chiều ngay</Text>
              </TouchableOpacity>
            </View>

            {[1, 2, 3, 4, 5, 6].map((lvl) => {
              const saved = mobileOfflineStore.getPack(hskVersion, lvl);
              return (
                <View key={lvl} style={[styles.card, { backgroundColor: bgCard }]}>
                  <Text style={[styles.cardTitle, { color: textMain }]}>
                    Gói Offline HSK {lvl} (Hệ {hskVersion})
                  </Text>
                  <Text style={{ color: textSub, fontSize: 12, marginVertical: 4 }}>
                    {saved
                      ? `✓ Đã tải vào SQLite (${Object.keys(saved.lessonsById).length} bài học)`
                      : 'Chưa tải về thiết bị'}
                  </Text>
                  <TouchableOpacity
                    style={styles.pillTab}
                    onPress={() => handleDownloadOfflineLevel(lvl)}
                  >
                    <Text style={{ color: BRAND_COLORS.chineseRed, fontWeight: '700' }}>
                      {saved ? 'Cập nhật gói Offline' : 'Tải gói học Offline'}
                    </Text>
                  </TouchableOpacity>
                </View>
              );
            })}
          </View>
        )}

        {/* TAB 5: ACCOUNT */}
        {tab === 'account' && (
          <View style={[styles.card, { backgroundColor: bgCard, gap: 12 }]}>
            {loggedName ? (
              <>
                <Text style={[styles.cardTitle, { color: textMain }]}>Học viên: {loggedName}</Text>
                <TouchableOpacity
                  style={styles.pillTab}
                  onPress={() => {
                    setToken(null);
                    setLoggedName(null);
                  }}
                >
                  <Text style={{ color: BRAND_COLORS.chineseRed, fontWeight: '700' }}>Đăng xuất</Text>
                </TouchableOpacity>
              </>
            ) : (
              <>
                <Text style={[styles.cardTitle, { color: textMain }]}>
                  {authMode === 'login' ? 'Đăng nhập HanziGo' : 'Đăng ký tài khoản'}
                </Text>
                {authMode === 'register' && (
                  <TextInput
                    style={[styles.input, { color: textMain }]}
                    value={displayName}
                    onChangeText={setDisplayName}
                    placeholder="Tên hiển thị"
                    placeholderTextColor={textSub}
                  />
                )}
                <TextInput
                  style={[styles.input, { color: textMain }]}
                  value={userEmail}
                  onChangeText={setUserEmail}
                  placeholder="Email"
                  autoCapitalize="none"
                  placeholderTextColor={textSub}
                />
                <TextInput
                  style={[styles.input, { color: textMain }]}
                  value={userPassword}
                  onChangeText={setUserPassword}
                  placeholder="Mật khẩu"
                  secureTextEntry
                  placeholderTextColor={textSub}
                />
                <TouchableOpacity style={styles.primaryBtn} onPress={handleAuth}>
                  <Text style={styles.primaryBtnText}>
                    {authMode === 'login' ? 'Đăng nhập' : 'Đăng ký'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setAuthMode((m) => (m === 'login' ? 'register' : 'login'))}
                >
                  <Text style={{ color: BRAND_COLORS.chineseRed, textAlign: 'center', fontWeight: '700' }}>
                    {authMode === 'login' ? 'Chưa có tài khoản? Đăng ký' : 'Đã có tài khoản? Đăng nhập'}
                  </Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        )}
      </ScrollView>

      {/* Bottom Tab Navigation */}
      <View style={[styles.bottomBar, { backgroundColor: bgCard }]}>
        {(
          [
            ['home', 'HSK'],
            ['dict', 'Từ điển'],
            ['srs', 'SRS'],
            ['offline', 'Offline'],
            ['account', 'Hồ sơ'],
          ] as Array<[MobileTab, string]>
        ).map(([id, label]) => (
          <TouchableOpacity key={id} style={styles.tabItem} onPress={() => setTab(id)}>
            <Text
              style={{
                color: tab === id ? BRAND_COLORS.chineseRed : textSub,
                fontWeight: tab === id ? '800' : '600',
                fontSize: 13,
              }}
            >
              {label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#EDE1DC',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  brandLockup: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  brandLogo: { width: 40, height: 40, borderRadius: 10 },
  appName: { fontSize: 16, fontWeight: '800' },
  slogan: { fontSize: 10, color: '#D91E1D', fontWeight: '700' },
  headerControls: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  versionToggle: {
    backgroundColor: '#D91E1D',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 99,
  },
  versionToggleText: { color: '#FFFFFF', fontWeight: '800', fontSize: 12 },
  themeBtn: {
    borderWidth: 1,
    borderColor: '#EDE1DC',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  noticeBanner: {
    backgroundColor: '#FEEAEA',
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  noticeText: { color: '#A80E0E', fontSize: 12, fontWeight: '700', textAlign: 'center' },
  scrollBody: { padding: 16, paddingBottom: 88, gap: 14 },
  heroCard: {
    backgroundColor: '#D91E1D',
    borderRadius: 18,
    padding: 18,
  },
  heroTitle: { color: '#FFFFFF', fontSize: 19, fontWeight: '800' },
  heroSub: { color: '#FCD89C', fontSize: 12, marginTop: 4, fontWeight: '600' },
  card: {
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#EDE1DC',
  },
  cardTitle: { fontSize: 16, fontWeight: '700' },
  sectionHeading: { fontSize: 20, fontWeight: '800' },
  redBadge: {
    backgroundColor: '#FEEAEA',
    color: '#D91E1D',
    fontSize: 11,
    fontWeight: '700',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 99,
  },
  pillTab: {
    borderWidth: 1,
    borderColor: '#D91E1D',
    borderRadius: 99,
    paddingHorizontal: 12,
    paddingVertical: 7,
    alignSelf: 'flex-start',
  },
  primaryBtn: {
    backgroundColor: '#D91E1D',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 11,
    alignItems: 'center',
  },
  primaryBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },
  goldBtn: {
    backgroundColor: '#FCD89C',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 11,
    alignItems: 'center',
  },
  hanziLarge: { fontSize: 28, fontWeight: '700' },
  hanziHero: { fontSize: 54, fontWeight: '700', marginVertical: 14 },
  pinyinText: { color: '#D91E1D', fontSize: 15, fontWeight: '600' },
  optionRow: {
    borderWidth: 1,
    borderColor: '#EDE1DC',
    borderRadius: 10,
    padding: 10,
  },
  input: {
    borderWidth: 1,
    borderColor: '#EDE1DC',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  bottomBar: {
    height: 60,
    borderTopWidth: 1,
    borderTopColor: '#EDE1DC',
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
  },
  tabItem: { padding: 8 },
});
