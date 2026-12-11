import { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../lib/api';
import { StrokePracticePad, type CharacterPracticeItem } from '../components/StrokePracticePad';

export function WritingStudioPage() {
  const { token } = useApp();
  const [characters, setCharacters] = useState<CharacterPracticeItem[]>([]);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [lastScore, setLastScore] = useState<number | null>(null);

  useEffect(() => {
    apiRequest<{ characters: CharacterPracticeItem[] }>('/characters', {}, token)
      .then((res) => setCharacters(res.characters))
      .catch(() => {});
  }, [token]);

  const active = characters[selectedIdx];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div>
        <h1>Phòng Luyện viết Chữ Hán (汉字书写)</h1>
        <p style={{ color: 'var(--text-secondary)' }}>
          Xem hoạt ảnh thứ tự nét chuẩn quốc tế và trực tiếp luyện viết từng nét trên khung ô chữ Mễ (米字格).
        </p>
      </div>

      {lastScore !== null && (
        <div className="card" style={{ background: 'var(--success-bg)', color: 'var(--success)', fontWeight: 700 }}>
          Đã lưu kết quả luyện viết! Độ chính xác lượt vừa rồi: {lastScore}%.
        </div>
      )}

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {characters.map((ch, idx) => (
          <button
            key={ch.id}
            type="button"
            className={`btn hanzi ${idx === selectedIdx ? 'btn-primary' : 'btn-outline'}`}
            style={{ fontSize: '1.2rem', minWidth: 54 }}
            onClick={() => {
              setSelectedIdx(idx);
              setLastScore(null);
            }}
          >
            {ch.character}
          </button>
        ))}
      </div>

      {active && (
        <StrokePracticePad
          item={active}
          onComplete={(res) => {
            const acc = Math.round((res.totalStrokes / (res.totalStrokes + res.mistakes)) * 100);
            setLastScore(acc);
            if (token) {
              apiRequest('/writing/attempts', { method: 'POST', body: JSON.stringify(res) }, token).catch(
                () => {}
              );
            }
          }}
        />
      )}
    </div>
  );
}
