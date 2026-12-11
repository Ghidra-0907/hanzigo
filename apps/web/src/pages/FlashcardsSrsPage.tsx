import React, { useEffect, useState } from 'react';
import { Brain, Check, Layers, Plus, RotateCw, Sparkles, Volume2, X } from 'lucide-react';
import type { SrsCardState, SrsGrade, VocabularyItem } from '@hanzigo/shared';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../lib/api';
import { playChineseAudio } from '../lib/audio';

interface CustomDeck {
  id: string;
  name: string;
  description: string;
  cards: Array<{
    id: string;
    frontZh: string;
    backPinyin: string;
    backMeaningVi: string;
  }>;
}

export function FlashcardsSrsPage() {
  const { hskVersion, token } = useApp();
  const [tab, setTab] = useState<'hsk' | 'srs' | 'custom'>('hsk');

  // HSK Flashcards state
  const [selectedLevel, setSelectedLevel] = useState<number>(1);
  const [cards, setCards] = useState<VocabularyItem[]>([]);
  const [cardIndex, setCardIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [knownIds, setKnownIds] = useState<Set<string>>(new Set());

  // SRS state
  const [srsSummary, setSrsSummary] = useState<{
    totalCards: number;
    dueToday: number;
    masteredCards: number;
    avgRetention: number;
  } | null>(null);
  const [dueQueue, setDueQueue] = useState<Array<{ state: SrsCardState; vocabulary: VocabularyItem }>>([]);
  const [srsFlipped, setSrsFlipped] = useState(false);

  // Custom decks state
  const [decks, setDecks] = useState<CustomDeck[]>(() => {
    const raw = localStorage.getItem('hanzigo_custom_decks');
    return raw ? JSON.parse(raw) : [];
  });
  const [newDeckName, setNewDeckName] = useState('');
  const [activeDeckId, setActiveDeckId] = useState<string | null>(null);
  const [frontZh, setFrontZh] = useState('');
  const [backPinyin, setBackPinyin] = useState('');
  const [backMeaningVi, setBackMeaningVi] = useState('');
  const [customStudyIdx, setCustomStudyIdx] = useState(0);
  const [customFlipped, setCustomFlipped] = useState(false);

  useEffect(() => {
    apiRequest<{ cards: VocabularyItem[] }>(
      `/flashcards/hsk?version=${hskVersion}&level=${selectedLevel}`,
      {},
      token
    )
      .then((res) => {
        setCards(res.cards);
        setCardIndex(0);
        setFlipped(false);
      })
      .catch(() => {});
  }, [hskVersion, selectedLevel, token]);

  const loadSrs = () => {
    if (!token) return;
    apiRequest<{
      summary: { totalCards: number; dueToday: number; masteredCards: number; avgRetention: number };
      dueCards: Array<{ state: SrsCardState; vocabulary: VocabularyItem }>;
    }>('/srs/overview', {}, token)
      .then((res) => {
        setSrsSummary(res.summary);
        setDueQueue(res.dueCards);
        setSrsFlipped(false);
      })
      .catch(() => {});
  };

  useEffect(() => {
    if (tab === 'srs') loadSrs();
    if (tab === 'custom' && token) {
      apiRequest<{ decks: CustomDeck[] }>('/decks', {}, token)
        .then((res) => {
          setDecks(res.decks);
          localStorage.setItem('hanzigo_custom_decks', JSON.stringify(res.decks));
        })
        .catch(() => {});
    }
  }, [tab, token]);

  const handleFlashcardDecision = async (known: boolean) => {
    const current = cards[cardIndex];
    if (!current) return;

    if (known) {
      setKnownIds((prev) => new Set(prev).add(current.id));
    }

    if (token) {
      await apiRequest(
        '/srs/review',
        {
          method: 'POST',
          body: JSON.stringify({
            targetType: 'vocabulary',
            targetId: current.id,
            grade: known ? 4 : 1,
          }),
        },
        token
      ).catch(() => {});
    }

    setFlipped(false);
    setCardIndex((idx) => (idx + 1 < cards.length ? idx + 1 : 0));
  };

  const handleEnrollCurrentLevel = async () => {
    if (!token) return;
    await apiRequest(
      '/srs/enroll',
      {
        method: 'POST',
        body: JSON.stringify({ hskVersion, hskLevel: selectedLevel }),
      },
      token
    );
    loadSrs();
  };

  const handleGradeSrs = async (grade: SrsGrade) => {
    const top = dueQueue[0];
    if (!top || !token) return;
    await apiRequest(
      '/srs/review',
      {
        method: 'POST',
        body: JSON.stringify({
          targetType: 'vocabulary',
          targetId: top.vocabulary.id,
          grade,
        }),
      },
      token
    );
    loadSrs();
  };

  const handleCreateDeck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDeckName.trim()) return;
    if (token) {
      const res = await apiRequest<{ deck: CustomDeck }>(
        '/decks',
        { method: 'POST', body: JSON.stringify({ name: newDeckName.trim() }) },
        token
      );
      const updated = [res.deck, ...decks];
      setDecks(updated);
      setActiveDeckId(res.deck.id);
    } else {
      const localDeck: CustomDeck = {
        id: `local_${Date.now()}`,
        name: newDeckName.trim(),
        description: 'Bộ thẻ lưu trên thiết bị',
        cards: [],
      };
      const updated = [localDeck, ...decks];
      setDecks(updated);
      localStorage.setItem('hanzigo_custom_decks', JSON.stringify(updated));
      setActiveDeckId(localDeck.id);
    }
    setNewDeckName('');
  };

  const handleAddCustomCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDeckId || !frontZh.trim() || !backMeaningVi.trim()) return;

    if (token && !activeDeckId.startsWith('local_')) {
      await apiRequest(
        `/decks/${activeDeckId}/cards`,
        {
          method: 'POST',
          body: JSON.stringify({ frontZh, backPinyin, backMeaningVi }),
        },
        token
      );
      const refreshed = await apiRequest<{ decks: CustomDeck[] }>('/decks', {}, token);
      setDecks(refreshed.decks);
    } else {
      const updated = decks.map((d) =>
        d.id === activeDeckId
          ? {
              ...d,
              cards: [
                ...d.cards,
                {
                  id: `lc_${Date.now()}`,
                  frontZh: frontZh.trim(),
                  backPinyin: backPinyin.trim(),
                  backMeaningVi: backMeaningVi.trim(),
                },
              ],
            }
          : d
      );
      setDecks(updated);
      localStorage.setItem('hanzigo_custom_decks', JSON.stringify(updated));
    }

    setFrontZh('');
    setBackPinyin('');
    setBackMeaningVi('');
  };

  const currentCard = cards[cardIndex];
  const activeDeck = decks.find((d) => d.id === activeDeckId) ?? decks[0];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1>Flashcard & Ôn tập thông minh SRS</h1>
          <p style={{ color: 'var(--text-secondary)' }}>
            Lật thẻ ghi nhớ nhanh và tự động lên lịch lặp lại ngắt quãng tối ưu trí nhớ dài hạn.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            className={`btn ${tab === 'hsk' ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => setTab('hsk')}
          >
            <Layers size={16} /> Flashcard HSK
          </button>
          <button
            type="button"
            className={`btn ${tab === 'srs' ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => setTab('srs')}
          >
            <Brain size={16} /> Ôn tập SRS hôm nay
          </button>
          <button
            type="button"
            className={`btn ${tab === 'custom' ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => setTab('custom')}
          >
            <Plus size={16} /> Bộ thẻ tự tạo
          </button>
        </div>
      </div>

      {/* TAB 1: HSK FLASHCARDS */}
      {tab === 'hsk' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ fontWeight: 600 }}>Chọn cấp HSK ({hskVersion}):</span>
            {[1, 2, 3, 4, 5, 6].map((lvl) => (
              <button
                key={lvl}
                type="button"
                className={`btn ${selectedLevel === lvl ? 'btn-primary' : 'btn-outline'}`}
                onClick={() => setSelectedLevel(lvl)}
              >
                HSK {lvl}
              </button>
            ))}
            <span style={{ marginLeft: 'auto', fontSize: '0.88rem', color: 'var(--text-muted)' }}>
              Đã đánh dấu thuộc: <strong>{knownIds.size}</strong> / {cards.length} thẻ
            </span>
          </div>

          {!currentCard ? (
            <div className="card">Chưa có thẻ từ vựng cho cấp HSK {selectedLevel} ({hskVersion}).</div>
          ) : (
            <div
              className="card"
              onClick={() => setFlipped((f) => !f)}
              style={{
                minHeight: 310,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                alignItems: 'center',
                textAlign: 'center',
                cursor: 'pointer',
                padding: 32,
                gap: 14,
              }}
            >
              <span className="badge badge-gold">
                Thẻ {cardIndex + 1} / {cards.length} · Chạm để lật thẻ
              </span>

              <div className="hanzi" style={{ fontSize: '4rem', lineHeight: 1.15 }}>
                {currentCard.simplified}
              </div>

              {flipped ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxWidth: 500 }}>
                  <div className="pinyin" style={{ fontSize: '1.5rem' }}>{currentCard.pinyin}</div>
                  <div style={{ fontSize: '1.25rem', fontWeight: 700 }}>
                    {currentCard.meanings[0]?.meaningVi}
                  </div>
                  {currentCard.examples[0] && (
                    <div style={{ marginTop: 8, padding: 10, borderRadius: 10, background: 'var(--bg-elevated)', fontSize: '0.92rem' }}>
                      <div className="hanzi">{currentCard.examples[0].chinese}</div>
                      <div className="pinyin">{currentCard.examples[0].pinyin}</div>
                      <div style={{ color: 'var(--text-secondary)' }}>{currentCard.examples[0].meaningVi}</div>
                    </div>
                  )}
                </div>
              ) : (
                <div style={{ color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <RotateCw size={16} /> Nhấn vào thẻ để xem Pinyin, nghĩa tiếng Việt và ví dụ
                </div>
              )}

              <div
                style={{ display: 'flex', gap: 12, marginTop: 14, flexWrap: 'wrap' }}
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() =>
                    playChineseAudio(currentCard.simplified, { fallbackTones: currentCard.tones })
                  }
                >
                  <Volume2 size={17} /> Phát âm
                </button>
                <button
                  type="button"
                  className="btn btn-outline"
                  style={{ borderColor: 'var(--danger)', color: 'var(--danger)' }}
                  onClick={() => handleFlashcardDecision(false)}
                >
                  <X size={17} /> Chưa thuộc (Ôn lại sớm)
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => handleFlashcardDecision(true)}
                >
                  <Check size={17} /> Đã thuộc
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: SMART SRS */}
      {tab === 'srs' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {!token ? (
            <div className="card">
              <h3>Đăng nhập để kích hoạt đồng bộ lịch Ôn tập thông minh SRS</h3>
              <p style={{ color: 'var(--text-secondary)', marginTop: 6 }}>
                Hệ thống SRS lưu khoảng cách ôn tập riêng cho từng từ vựng dựa trên mức độ ghi nhớ của bạn.
              </p>
            </div>
          ) : (
            <>
              <div className="card-grid">
                <div className="card">
                  <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>Từ cần ôn hôm nay</div>
                  <div style={{ fontSize: '2rem', fontWeight: 800, color: 'var(--brand-red)' }}>
                    {srsSummary?.dueToday ?? 0}
                  </div>
                </div>
                <div className="card">
                  <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>Tỷ lệ ghi nhớ trung bình</div>
                  <div style={{ fontSize: '2rem', fontWeight: 800, color: 'var(--success)' }}>
                    {srsSummary?.avgRetention ?? 0}%
                  </div>
                </div>
                <div className="card">
                  <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>Từ đã ghi nhớ bền vững</div>
                  <div style={{ fontSize: '2rem', fontWeight: 800 }}>
                    {srsSummary?.masteredCards ?? 0} / {srsSummary?.totalCards ?? 0}
                  </div>
                </div>
              </div>

              {dueQueue.length === 0 ? (
                <div className="card" style={{ textAlign: 'center', padding: 30 }}>
                  <Sparkles size={32} color="var(--brand-red)" style={{ marginBottom: 8 }} />
                  <h3>Bạn đã hoàn thành hết thẻ cần ôn hôm nay!</h3>
                  <p style={{ color: 'var(--text-secondary)', margin: '8px 0 16px' }}>
                    Bạn có thể nạp thêm bộ từ vựng HSK {selectedLevel} ({hskVersion}) vào lịch ôn tập thông minh.
                  </p>
                  <button type="button" className="btn btn-primary" onClick={handleEnrollCurrentLevel}>
                    Nạp từ vựng HSK {selectedLevel} ({hskVersion}) vào SRS
                  </button>
                </div>
              ) : (
                <div className="card" style={{ textAlign: 'center', padding: 30 }}>
                  <span className="badge badge-red">
                    Còn {dueQueue.length} thẻ cần ôn · Chu kỳ hiện tại: {dueQueue[0].state.intervalDays} ngày
                  </span>
                  <div className="hanzi" style={{ fontSize: '3.8rem', margin: '18px 0' }}>
                    {dueQueue[0].vocabulary.simplified}
                  </div>

                  {!srsFlipped ? (
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => {
                        setSrsFlipped(true);
                        playChineseAudio(dueQueue[0].vocabulary.simplified, {
                          fallbackTones: dueQueue[0].vocabulary.tones,
                        });
                      }}
                    >
                      Hiện đáp án & Nghe phát âm
                    </button>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, alignItems: 'center' }}>
                      <div className="pinyin" style={{ fontSize: '1.45rem' }}>
                        {dueQueue[0].vocabulary.pinyin}
                      </div>
                      <div style={{ fontSize: '1.2rem', fontWeight: 700 }}>
                        {dueQueue[0].vocabulary.meanings[0]?.meaningVi}
                      </div>
                      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center', marginTop: 8 }}>
                        <button
                          type="button"
                          className="btn btn-outline"
                          style={{ borderColor: 'var(--danger)', color: 'var(--danger)' }}
                          onClick={() => handleGradeSrs(1)}
                        >
                          Quên / Sai (Ôn lại sau 10 phút)
                        </button>
                        <button type="button" className="btn btn-outline" onClick={() => handleGradeSrs(3)}>
                          Nhớ mang máng (Tăng nhẹ)
                        </button>
                        <button type="button" className="btn btn-primary" onClick={() => handleGradeSrs(4)}>
                          Nhớ tốt (Chuẩn SRS)
                        </button>
                        <button type="button" className="btn btn-gold" onClick={() => handleGradeSrs(5)}>
                          Rất dễ (Giãn cách dài)
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* TAB 3: CUSTOM DECKS */}
      {tab === 'custom' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <form onSubmit={handleCreateDeck} className="card" style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <input
              className="input-field"
              style={{ flex: 1, minWidth: 220 }}
              value={newDeckName}
              onChange={(e) => setNewDeckName(e.target.value)}
              placeholder="Tên bộ thẻ mới (Ví dụ: Từ vựng du lịch Thượng Hải)"
            />
            <button type="submit" className="btn btn-primary">
              <Plus size={16} /> Tạo bộ thẻ riêng
            </button>
          </form>

          {decks.length > 0 && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {decks.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  className={`btn ${activeDeck?.id === d.id ? 'btn-primary' : 'btn-outline'}`}
                  onClick={() => {
                    setActiveDeckId(d.id);
                    setCustomStudyIdx(0);
                    setCustomFlipped(false);
                  }}
                >
                  {d.name} ({d.cards.length})
                </button>
              ))}
            </div>
          )}

          {activeDeck && (
            <div className="card-grid">
              <form onSubmit={handleAddCustomCard} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <h3>Thêm thẻ vào “{activeDeck.name}”</h3>
                <input
                  className="input-field"
                  value={frontZh}
                  onChange={(e) => setFrontZh(e.target.value)}
                  placeholder="Chữ Hán (Ví dụ: 加油)"
                  required
                />
                <input
                  className="input-field"
                  value={backPinyin}
                  onChange={(e) => setBackPinyin(e.target.value)}
                  placeholder="Pinyin (Ví dụ: jiā yóu)"
                />
                <input
                  className="input-field"
                  value={backMeaningVi}
                  onChange={(e) => setBackMeaningVi(e.target.value)}
                  placeholder="Nghĩa tiếng Việt (Ví dụ: Cố lên!)"
                  required
                />
                <button type="submit" className="btn btn-primary">Lưu thẻ mới</button>
              </form>

              <div className="card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', textAlign: 'center', minHeight: 240 }}>
                {activeDeck.cards.length === 0 ? (
                  <p style={{ color: 'var(--text-muted)' }}>Bộ thẻ chưa có từ nào. Hãy thêm thẻ đầu tiên ở khung bên cạnh!</p>
                ) : (
                  <div
                    style={{ width: '100%', cursor: 'pointer' }}
                    onClick={() => setCustomFlipped((f) => !f)}
                  >
                    <span className="badge badge-gold">
                      Thẻ {customStudyIdx + 1}/{activeDeck.cards.length} (Chạm để lật)
                    </span>
                    <div className="hanzi" style={{ fontSize: '3rem', margin: '14px 0' }}>
                      {activeDeck.cards[customStudyIdx]?.frontZh}
                    </div>
                    {customFlipped && (
                      <>
                        <div className="pinyin">{activeDeck.cards[customStudyIdx]?.backPinyin}</div>
                        <div style={{ fontWeight: 700, marginTop: 4 }}>
                          {activeDeck.cards[customStudyIdx]?.backMeaningVi}
                        </div>
                      </>
                    )}
                    <div style={{ marginTop: 14, display: 'flex', gap: 8, justifyContent: 'center' }} onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        className="btn btn-outline"
                        onClick={() => playChineseAudio(activeDeck.cards[customStudyIdx].frontZh)}
                      >
                        <Volume2 size={15} /> Nghe
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() => {
                          setCustomFlipped(false);
                          setCustomStudyIdx((i) => (i + 1 < activeDeck.cards.length ? i + 1 : 0));
                        }}
                      >
                        Thẻ tiếp theo
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
