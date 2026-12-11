import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Clock, PlayCircle } from 'lucide-react';
import type { SectionCategory } from '@hanzigo/shared';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../lib/api';

interface SectionLessonItem {
  id: string;
  category: SectionCategory;
  orderIndex: number;
  titleVi: string;
  titleZh: string;
  summaryVi: string;
  estimatedMinutes: number;
  itemCount: number;
  status: string;
  score: number | null;
}

interface LevelSectionGroup {
  id: SectionCategory;
  labelVi: string;
  labelZh: string;
  descriptionVi: string;
  lessons: SectionLessonItem[];
  totalLessons: number;
  completedLessons: number;
}

export function LevelDetailPage() {
  const { level } = useParams();
  const { hskVersion, token } = useApp();
  const navigate = useNavigate();
  const numericLevel = Number(level || 1);

  const [sections, setSections] = useState<LevelSectionGroup[]>([]);
  const [activeTab, setActiveTab] = useState<SectionCategory>('vocabulary');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    apiRequest<{ sections: LevelSectionGroup[] }>(
      `/hsk/levels/${numericLevel}?version=${hskVersion}`,
      {},
      token
    )
      .then((res) => setSections(res.sections))
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false));
  }, [numericLevel, hskVersion, token]);

  const currentSection = sections.find((s) => s.id === activeTab) ?? sections[0];

  return (
    <div>
      <div style={{ marginBottom: 18 }}>
        <Link
          to="/hsk"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            color: 'var(--text-secondary)',
            textDecoration: 'none',
            fontWeight: 600,
            fontSize: '0.9rem',
            marginBottom: 10,
          }}
        >
          <ArrowLeft size={16} /> Danh sách cấp độ HSK
        </Link>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span className="badge badge-red">Hệ HSK {hskVersion}</span>
          <h1>Cấp độ HSK {numericLevel} — 8 Phân Mục Toàn Diện</h1>
        </div>
      </div>

      {/* 8 Skill Section Tabs */}
      <div
        style={{
          display: 'flex',
          gap: 8,
          overflowX: 'auto',
          paddingBottom: 10,
          marginBottom: 18,
        }}
      >
        {sections.map((sec) => {
          const active = sec.id === activeTab;
          return (
            <button
              key={sec.id}
              type="button"
              onClick={() => setActiveTab(sec.id)}
              className={`btn ${active ? 'btn-primary' : 'btn-outline'}`}
              style={{ flexShrink: 0 }}
            >
              <span>{sec.labelVi}</span>
              <span className="hanzi" style={{ opacity: 0.85, fontSize: '0.82rem' }}>
                ({sec.labelZh})
              </span>
              <span className="badge" style={{ background: 'rgba(0,0,0,0.12)', color: 'inherit' }}>
                {sec.completedLessons}/{sec.totalLessons}
              </span>
            </button>
          );
        })}
      </div>

      {loading && <div className="card">Đang tải bài học HSK {numericLevel} (Hệ {hskVersion})...</div>}
      {error && <div className="card" style={{ borderColor: 'var(--danger)' }}>Lỗi: {error}</div>}

      {!loading && !error && currentSection && (
        <div>
          <div className="card" style={{ marginBottom: 18, background: 'var(--bg-elevated)' }}>
            <h3>
              {currentSection.labelVi} <span className="hanzi">({currentSection.labelZh})</span>
            </h3>
            <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', marginTop: 4 }}>
              {currentSection.descriptionVi}
            </p>
          </div>

          {currentSection.lessons.length === 0 ? (
            <div className="card">
              Chưa có bài học trong phân mục này cho HSK {numericLevel} ({hskVersion}).
            </div>
          ) : (
            <div className="card-grid">
              {currentSection.lessons.map((les) => (
                <div
                  key={les.id}
                  className="card interactive"
                  onClick={() => navigate(`/lessons/${les.id}`)}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                    <span className="badge badge-gold">Bài {les.orderIndex}</span>
                    {les.status === 'completed' ? (
                      <span className="badge badge-success">
                        <CheckCircle2 size={13} /> Đã hoàn thành {les.score !== null ? `(${les.score}%)` : ''}
                      </span>
                    ) : (
                      <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <Clock size={13} /> {les.estimatedMinutes} phút
                      </span>
                    )}
                  </div>
                  <h3 style={{ fontSize: '1.05rem', marginBottom: 8 }}>{les.titleVi}</h3>
                  <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', marginBottom: 14 }}>
                    {les.summaryVi}
                  </p>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                      {les.itemCount} mục nội dung
                    </span>
                    <span style={{ color: 'var(--brand-red)', fontWeight: 700, fontSize: '0.88rem', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <PlayCircle size={16} /> Vào học
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
