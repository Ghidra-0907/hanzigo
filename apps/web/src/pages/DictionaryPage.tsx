import React, { useEffect, useState } from 'react';
import { Bookmark, History, PlusCircle, Search, Trash2, Volume2 } from 'lucide-react';
import type { VocabularyItem } from '@hanzigo/shared';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../lib/api';
import { playChineseAudio } from '../lib/audio';

export function DictionaryPage() {
  const { hskVersion, token } = useApp();
  const [query, setQuery] = useState('');
  const [filterVersion, setFilterVersion] = useState<'ALL' | '2.0' | '3.0'>('ALL');
  const [results, setResults] = useState<VocabularyItem[]>([]);
  const [selectedWord, setSelectedWord] = useState<VocabularyItem | null>(null);
  const [relatedWords, setRelatedWords] = useState<VocabularyItem[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(() => {
    const local = localStorage.getItem('hanzigo_favorites');
    return new Set(local ? JSON.parse(local) : []);
  });
  const [history, setHistory] = useState<string[]>(() => {
    const local = localStorage.getItem('hanzigo_search_history');
    return local ? JSON.parse(local) : [];
  });
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const runSearch = async (q: string, verFilter = filterVersion) => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (verFilter !== 'ALL') params.set('version', verFilter);
      const res = await apiRequest<{ results: VocabularyItem[] }>(
        `/dictionary/search?${params.toString()}`,
        {},
        token
      );
      setResults(res.results);

      if (q.trim()) {
        setHistory((prev) => {
          const next = [q.trim(), ...prev.filter((x) => x !== q.trim())].slice(0, 12);
          localStorage.setItem('hanzigo_search_history', JSON.stringify(next));
          return next;
        });
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    runSearch('', filterVersion);
  }, [filterVersion]);

  useEffect(() => {
    if (!token) return;
    apiRequest<{ favorites: Array<{ target_id: string }> }>('/favorites', {}, token)
      .then((res) => {
        const ids = new Set(res.favorites.map((f) => f.target_id));
        setFavoriteIds(ids);
        localStorage.setItem('hanzigo_favorites', JSON.stringify(Array.from(ids)));
      })
      .catch(() => {});

    apiRequest<{ history: Array<{ query: string }> }>('/dictionary/history', {}, token)
      .then((res) => {
        if (res.history.length > 0) {
          setHistory(res.history.map((h) => h.query));
        }
      })
      .catch(() => {});
  }, [token]);

  const openWordDetail = async (word: VocabularyItem) => {
    setSelectedWord(word);
    setRelatedWords([]);
    try {
      const res = await apiRequest<{ word: VocabularyItem; related: VocabularyItem[] }>(
        `/dictionary/words/${word.id}`,
        {},
        token
      );
      setSelectedWord(res.word);
      setRelatedWords(res.related);
    } catch {
      // keep local word summary if offline
    }
  };

  const toggleFavorite = async (vocabId: string) => {
    const exists = favoriteIds.has(vocabId);
    const next = new Set(favoriteIds);
    if (exists) next.delete(vocabId);
    else next.add(vocabId);
    setFavoriteIds(next);
    localStorage.setItem('hanzigo_favorites', JSON.stringify(Array.from(next)));

    if (token) {
      if (exists) {
        await apiRequest(`/favorites/vocabulary/${vocabId}`, { method: 'DELETE' }, token).catch(() => {});
      } else {
        await apiRequest(
          '/favorites',
          { method: 'POST', body: JSON.stringify({ targetType: 'vocabulary', targetId: vocabId }) },
          token
        ).catch(() => {});
      }
    }
  };

  const enrollInSrs = async (vocabId: string, simplified: string) => {
    if (!token) {
      setToast(`Đã lưu “${simplified}” vào bộ nhớ ôn tập trên thiết bị! (Đăng nhập để đồng bộ SRS đa thiết bị)`);
      setTimeout(() => setToast(null), 3200);
      return;
    }
    await apiRequest(
      '/srs/enroll',
      { method: 'POST', body: JSON.stringify({ vocabularyId: vocabId, hskVersion }) },
      token
    );
    setToast(`Đã thêm “${simplified}” vào lịch Ôn tập thông minh SRS!`);
    setTimeout(() => setToast(null), 3000);
  };

  const clearHistory = async () => {
    setHistory([]);
    localStorage.removeItem('hanzigo_search_history');
    if (token) {
      await apiRequest('/dictionary/history', { method: 'DELETE' }, token).catch(() => {});
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runSearch(query);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div>
        <h1>Từ điển Trung – Việt – Pinyin</h1>
        <p style={{ color: 'var(--text-secondary)' }}>
          Tìm kiếm tức thời bằng chữ Hán giản thể/phồn thể (<span className="hanzi">你好, 準備</span>), Pinyin có dấu/số/không dấu (<code>nǐ hǎo</code>, <code>ni3 hao3</code>, <code>nihao</code>) hoặc nghĩa tiếng Việt (<code>xin chào</code>).
        </p>
      </div>

      {toast && (
        <div className="card" style={{ background: 'var(--success-bg)', color: 'var(--success)', fontWeight: 600 }}>
          {toast}
        </div>
      )}

      <form onSubmit={handleSubmit} className="card" style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 230, position: 'relative' }}>
          <input
            className="input-field"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Nhập chữ Hán, Pinyin hoặc nghĩa tiếng Việt..."
          />
        </div>

        <select
          className="input-field"
          style={{ width: 'auto' }}
          value={filterVersion}
          onChange={(e) => setFilterVersion(e.target.value as 'ALL' | '2.0' | '3.0')}
        >
          <option value="ALL">Tất cả hệ HSK (2.0 & 3.0)</option>
          <option value="3.0">Chỉ lọc hệ HSK 3.0</option>
          <option value="2.0">Chỉ lọc hệ HSK 2.0</option>
        </select>

        <button type="submit" className="btn btn-primary">
          <Search size={17} /> Tra cứu
        </button>
      </form>

      {history.length > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <History size={14} /> Lịch sử tra cứu:
          </span>
          {history.map((h) => (
            <button
              key={h}
              type="button"
              className="badge badge-gold"
              style={{ border: 'none', cursor: 'pointer' }}
              onClick={() => {
                setQuery(h);
                runSearch(h);
              }}
            >
              {h}
            </button>
          ))}
          <button
            type="button"
            onClick={clearHistory}
            style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: 4 }}
          >
            <Trash2 size={13} /> Xóa
          </button>
        </div>
      )}

      {selectedWord && (
        <div className="card" style={{ border: '2px solid var(--brand-red)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
                <span className="hanzi" style={{ fontSize: '2.4rem' }}>{selectedWord.simplified}</span>
                {selectedWord.traditional && selectedWord.traditional !== selectedWord.simplified && (
                  <span className="hanzi" style={{ fontSize: '1.3rem', color: 'var(--text-muted)' }}>
                    Phồn thể: {selectedWord.traditional}
                  </span>
                )}
                <span className="pinyin" style={{ fontSize: '1.25rem' }}>{selectedWord.pinyin}</span>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                {selectedWord.hskMappings.map((m, mi) => (
                  <span key={mi} className="badge badge-red">
                    HSK {m.hskLevel} (Hệ {m.hskVersion}) · {m.topic}
                  </span>
                ))}
              </div>
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => playChineseAudio(selectedWord.simplified, { fallbackTones: selectedWord.tones })}
              >
                <Volume2 size={16} /> Phát âm
              </button>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => toggleFavorite(selectedWord.id)}
              >
                <Bookmark size={16} fill={favoriteIds.has(selectedWord.id) ? 'currentColor' : 'none'} />
                {favoriteIds.has(selectedWord.id) ? 'Đã yêu thích' : 'Yêu thích'}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => enrollInSrs(selectedWord.id, selectedWord.simplified)}
              >
                <PlusCircle size={16} /> Thêm vào SRS
              </button>
            </div>
          </div>

          <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
            {selectedWord.meanings.map((m) => (
              <div key={m.id}>
                <span className="badge badge-gold">{m.partOfSpeech}</span>{' '}
                <strong style={{ fontSize: '1.05rem' }}>{m.meaningVi}</strong>
                {m.meaningEn && <span style={{ color: 'var(--text-muted)', marginLeft: 8 }}>({m.meaningEn})</span>}
                {m.usageNoteVi && (
                  <p style={{ fontSize: '0.86rem', color: 'var(--warning)', marginTop: 4 }}>{m.usageNoteVi}</p>
                )}
              </div>
            ))}
          </div>

          {selectedWord.examples.length > 0 && (
            <div style={{ marginTop: 14 }}>
              <strong>Ví dụ sử dụng:</strong>
              {selectedWord.examples.map((ex) => (
                <div key={ex.id} style={{ padding: 10, borderRadius: 10, background: 'var(--bg-elevated)', marginTop: 6 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span className="hanzi" style={{ fontSize: '1.1rem' }}>{ex.chinese}</span>
                    <button
                      type="button"
                      onClick={() => playChineseAudio(ex.chinese)}
                      style={{ background: 'none', border: 'none', color: 'var(--brand-red)', cursor: 'pointer' }}
                    >
                      <Volume2 size={16} />
                    </button>
                  </div>
                  <div className="pinyin">{ex.pinyin}</div>
                  <div style={{ color: 'var(--text-secondary)' }}>{ex.meaningVi}</div>
                </div>
              ))}
            </div>
          )}

          {relatedWords.length > 0 && (
            <div style={{ marginTop: 16 }}>
              <strong>Từ vựng liên quan:</strong>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                {relatedWords.map((rw) => (
                  <button
                    key={rw.id}
                    type="button"
                    className="btn btn-outline"
                    onClick={() => openWordDetail(rw)}
                  >
                    <span className="hanzi">{rw.simplified}</span>
                    <span className="pinyin" style={{ fontSize: '0.84rem' }}>{rw.pinyin}</span>
                    <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                      {rw.meanings[0]?.meaningVi}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {loading ? (
        <div className="card">Đang tìm kiếm...</div>
      ) : results.length === 0 ? (
        <div className="card">Không tìm thấy từ vựng phù hợp với từ khóa “{query}”.</div>
      ) : (
        <div className="card-grid">
          {results.map((item) => (
            <div
              key={item.id}
              className="card interactive"
              onClick={() => openWordDetail(item)}
              style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <span className="hanzi" style={{ fontSize: '1.65rem' }}>{item.simplified}</span>
                  <span className="pinyin" style={{ marginLeft: 10 }}>{item.pinyin}</span>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleFavorite(item.id);
                  }}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--brand-red)' }}
                  aria-label="Yêu thích"
                >
                  <Bookmark size={18} fill={favoriteIds.has(item.id) ? 'currentColor' : 'none'} />
                </button>
              </div>
              <div>
                <span className="badge badge-gold" style={{ marginRight: 6 }}>
                  {item.meanings[0]?.partOfSpeech}
                </span>
                <strong>{item.meanings[0]?.meaningVi}</strong>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 'auto' }}>
                {item.hskMappings.map((m, idx) => (
                  <span key={idx} className="badge badge-red">
                    HSK {m.hskLevel} ({m.hskVersion})
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
