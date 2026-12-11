import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Award, Flame, Clock, Brain, PenTool } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../lib/api';

interface DashboardStats {
  hskVersion: string;
  streakDays: number;
  completedLessons: number;
  totalLessons: number;
  totalStudyMinutes: number;
  dailyStudy: Array<{ date: string; minutes: number }>;
  srs: {
    totalCards: number;
    dueToday: number;
    masteredCards: number;
    avgRetention: number;
  };
  writing: {
    totalPractices: number;
    averageAccuracy: number;
  };
  recentExams: Array<{
    id: string;
    titleVi: string;
    hskLevel: number;
    hskVersion: string;
    scorePercent: number;
    passed: boolean;
    createdAt: string;
  }>;
}

export function StatsDashboardPage() {
  const { user, token, hskVersion } = useApp();
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!token) return;
    setLoading(true);
    apiRequest<DashboardStats>(`/stats/dashboard?version=${hskVersion}`, {}, token)
      .then((res) => setStats(res))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [token, hskVersion]);

  if (!user || !token) {
    const localRaw = localStorage.getItem('hanzigo_local_progress');
    const localCount = localRaw ? Object.keys(JSON.parse(localRaw)).length : 0;
    return (
      <div className="card">
        <h2>Thống kê Tiến độ Học tập (Chế độ Khách)</h2>
        <p style={{ color: 'var(--text-secondary)', margin: '8px 0 14px' }}>
          Bạn đã hoàn thành <strong>{localCount}</strong> bài học trên trình duyệt này. Đăng nhập tài khoản để theo dõi chuỗi ngày học (streak), biểu đồ thời gian học và thống kê SRS đa thiết bị!
        </p>
        <Link to="/auth" className="btn btn-primary">Đăng nhập / Đăng ký miễn phí</Link>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div>
        <h1>Hồ sơ & Thống kê Tiến độ — {user.displayName}</h1>
        <p style={{ color: 'var(--text-secondary)' }}>
          Email: {user.email} · Đang theo học hệ <strong>HSK {hskVersion}</strong> · Mục tiêu: <strong>HSK {user.targetHskLevel}</strong>
        </p>
      </div>

      {loading && <div className="card">Đang tổng hợp dữ liệu học tập...</div>}

      {stats && (
        <>
          <div className="card-grid">
            <div className="card">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--brand-red)', fontWeight: 700 }}>
                <Flame size={20} /> Chuỗi ngày học liên tiếp
              </div>
              <div style={{ fontSize: '2.2rem', fontWeight: 800, marginTop: 6 }}>
                {stats.streakDays} ngày
              </div>
            </div>

            <div className="card">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--brand-gold-deep)', fontWeight: 700 }}>
                <Clock size={20} /> Tổng thời gian tích lũy
              </div>
              <div style={{ fontSize: '2.2rem', fontWeight: 800, marginTop: 6 }}>
                {stats.totalStudyMinutes} phút
              </div>
            </div>

            <div className="card">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--success)', fontWeight: 700 }}>
                <Brain size={20} /> Ghi nhớ SRS ({stats.srs.masteredCards}/{stats.srs.totalCards} từ)
              </div>
              <div style={{ fontSize: '2.2rem', fontWeight: 800, marginTop: 6 }}>
                {stats.srs.avgRetention}%
              </div>
            </div>

            <div className="card">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
                <PenTool size={20} /> Độ chính xác Luyện viết
              </div>
              <div style={{ fontSize: '2.2rem', fontWeight: 800, marginTop: 6 }}>
                {stats.writing.averageAccuracy}% ({stats.writing.totalPractices} lượt)
              </div>
            </div>
          </div>

          <div className="card">
            <h3>Tiến độ hoàn thành bài học hệ HSK {hskVersion}</h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', margin: '4px 0 12px' }}>
              Đã hoàn thành {stats.completedLessons} / {stats.totalLessons} bài học
            </p>
            <div className="progress-track">
              <div
                className="progress-fill"
                style={{
                  width: `${
                    stats.totalLessons > 0
                      ? Math.round((stats.completedLessons / stats.totalLessons) * 100)
                      : 0
                  }%`,
                }}
              />
            </div>
          </div>

          <div className="card">
            <h3>
              <Award size={19} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
              Lịch sử Kiểm tra & Thi thử HSK
            </h3>
            {stats.recentExams.length === 0 ? (
              <p style={{ color: 'var(--text-muted)', marginTop: 8 }}>
                Chưa có bài thi thử nào được nộp. Hãy thử sức ở mục Kiểm tra của từng cấp HSK!
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 12 }}>
                {stats.recentExams.map((ex) => (
                  <div
                    key={ex.id}
                    style={{
                      padding: 12,
                      borderRadius: 10,
                      background: 'var(--bg-elevated)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: 8,
                    }}
                  >
                    <div>
                      <strong>{ex.titleVi}</strong>
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                        HSK {ex.hskLevel} (Hệ {ex.hskVersion}) · {new Date(ex.createdAt).toLocaleDateString('vi-VN')}
                      </div>
                    </div>
                    <span className={`badge ${ex.passed ? 'badge-success' : 'badge-red'}`}>
                      {ex.scorePercent}% · {ex.passed ? 'ĐẠT' : 'CHƯA ĐẠT'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
