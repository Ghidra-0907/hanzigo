import React, { useEffect, useState } from 'react';
import { BrowserRouter, Link, NavLink, Route, Routes, useNavigate, useParams } from 'react-router-dom';
import {
  BookOpen,
  Brain,
  Compass,
  GraduationCap,
  Home,
  LogIn,
  LogOut,
  Moon,
  PenTool,
  Search,
  Settings,
  Sun,
  User,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { HSK_SECTION_CATEGORIES } from '@hanzigo/shared';
import { AppProvider, useApp } from './context/AppContext';
import { apiRequest, type AuthResponse, type HskLevelCardData } from './lib/api';
import { LevelDetailPage } from './pages/LevelDetailPage';
import { LessonPlayerPage } from './pages/LessonPlayerPage';
import { DictionaryPage } from './pages/DictionaryPage';
import { FlashcardsSrsPage } from './pages/FlashcardsSrsPage';
import { WritingStudioPage } from './pages/WritingStudioPage';
import {
  buildSyncBatch,
  clearSyncedOutbox,
  getOutboxCount,
  listOfflinePacks,
  removeOfflinePack,
  saveOfflinePack,
  type StoredOfflinePack,
} from './lib/offlineDb';
import { StatsDashboardPage } from './pages/StatsDashboardPage';

function Layout({ children }: { children: React.ReactNode }) {
  const { theme, toggleTheme, hskVersion, setHskVersion, user, logout, isOnline } = useApp();
  const logoSrc =
    theme === 'dark'
      ? '/branding/hanzigo-logo-horizontal-dark.svg'
      : '/branding/hanzigo-logo-horizontal-light.svg';

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Link to="/" style={{ textDecoration: 'none' }}>
          <img src={logoSrc} alt="HanziGo" style={{ width: '100%', maxWidth: 215, height: 'auto' }} />
        </Link>

        <nav className="nav-list">
          <NavLink to="/" end className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
            <Home size={19} /> Trang chủ
          </NavLink>
          <NavLink to="/hsk" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
            <GraduationCap size={19} /> Hệ thống HSK
          </NavLink>
          <NavLink to="/dictionary" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
            <Search size={19} /> Từ điển Trung–Việt
          </NavLink>
          <NavLink to="/flashcards" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
            <Brain size={19} /> Flashcard & SRS
          </NavLink>
          <NavLink to="/writing" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
            <PenTool size={19} /> Luyện viết chữ Hán
          </NavLink>
          <NavLink to="/profile" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
            <User size={19} /> Hồ sơ & Thống kê
          </NavLink>
          <NavLink to="/settings" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
            <Settings size={19} /> Cài đặt & Bản quyền
          </NavLink>
        </nav>

        <div style={{ marginTop: 'auto', paddingTop: 14, borderTop: '1px solid var(--border-subtle)' }}>
          {user ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontSize: '0.88rem', fontWeight: 700 }}>{user.displayName}</div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{user.email}</div>
              <button type="button" className="btn btn-outline" onClick={logout}>
                <LogOut size={16} /> Đăng xuất
              </button>
            </div>
          ) : (
            <Link to="/auth" className="btn btn-primary" style={{ width: '100%' }}>
              <LogIn size={16} /> Đăng nhập / Đăng ký
            </Link>
          )}
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div className="version-pill-group" role="group" aria-label="Chọn hệ HSK">
              <button
                type="button"
                className={`version-pill ${hskVersion === '2.0' ? 'active' : ''}`}
                onClick={() => setHskVersion('2.0')}
              >
                HSK 2.0
              </button>
              <button
                type="button"
                className={`version-pill ${hskVersion === '3.0' ? 'active' : ''}`}
                onClick={() => setHskVersion('3.0')}
              >
                HSK 3.0
              </button>
            </div>
            <span className={`badge ${isOnline ? 'badge-success' : 'badge-gold'}`}>
              {isOnline ? <Wifi size={13} /> : <WifiOff size={13} />}
              {isOnline ? 'Trực tuyến' : 'Chế độ Offline'}
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button
              type="button"
              className="btn btn-outline"
              onClick={toggleTheme}
              aria-label="Đổi giao diện sáng tối"
            >
              {theme === 'light' ? <Moon size={17} /> : <Sun size={17} />}
              <span>{theme === 'light' ? 'Tối' : 'Sáng'}</span>
            </button>
          </div>
        </header>

        <main className="page-content">{children}</main>
      </div>

      <nav className="mobile-bottom-nav">
        <NavLink to="/" end className={({ isActive }) => `mobile-nav-btn ${isActive ? 'active' : ''}`}>
          <Home size={20} /> Trang chủ
        </NavLink>
        <NavLink to="/hsk" className={({ isActive }) => `mobile-nav-btn ${isActive ? 'active' : ''}`}>
          <Compass size={20} /> HSK
        </NavLink>
        <NavLink to="/dictionary" className={({ isActive }) => `mobile-nav-btn ${isActive ? 'active' : ''}`}>
          <Search size={20} /> Từ điển
        </NavLink>
        <NavLink to="/flashcards" className={({ isActive }) => `mobile-nav-btn ${isActive ? 'active' : ''}`}>
          <Brain size={20} /> SRS
        </NavLink>
        <NavLink to="/profile" className={({ isActive }) => `mobile-nav-btn ${isActive ? 'active' : ''}`}>
          <User size={20} /> Tiến độ
        </NavLink>
      </nav>
    </div>
  );
}

function HomePage() {
  const { hskVersion, token } = useApp();
  const [levels, setLevels] = useState<HskLevelCardData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    setLoading(true);
    setError(null);
    apiRequest<{ levels: HskLevelCardData[] }>(`/hsk/levels?version=${hskVersion}`, {}, token)
      .then((res) => setLevels(res.levels))
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false));
  }, [hskVersion, token]);

  return (
    <div>
      <section className="hero-banner">
        <div>
          <div className="hero-slogan">Learn Chinese. One Step at a Time.</div>
          <h1>Chào mừng đến với HanziGo (汉字 Go)</h1>
          <p style={{ opacity: 0.92, maxWidth: 620, marginBottom: 18 }}>
            Học tiếng Trung bài bản theo chuẩn <strong>HSK {hskVersion}</strong> với đầy đủ 4 kỹ năng
            Nghe – Nói – Đọc – Viết, Luyện viết nét chữ, Từ điển Pinyin và Ôn tập thông minh SRS.
          </p>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <Link to="/hsk/1" className="btn btn-gold">
              <BookOpen size={17} /> Bắt đầu HSK 1 ngay
            </Link>
            <Link to="/hsk" className="btn btn-outline" style={{ background: 'rgba(255,255,255,0.12)', color: '#fff', borderColor: 'rgba(255,255,255,0.3)' }}>
              Xem lộ trình HSK 1–6
            </Link>
          </div>
        </div>
        <img
          src="/branding/hanzigo-logo-full-512.png"
          alt="HanziGo Full Logo"
          style={{ width: 132, height: 132, borderRadius: 28, flexShrink: 0 }}
        />
      </section>

      <h2 style={{ marginBottom: 14 }}>Chọn cấp độ HSK ({hskVersion})</h2>

      {loading && <div className="card">Đang tải danh mục HSK {hskVersion}...</div>}
      {error && <div className="card" style={{ borderColor: 'var(--danger)' }}>Lỗi: {error}</div>}

      {!loading && !error && (
        <div className="card-grid">
          {levels.map((lvl) => (
            <div
              key={lvl.level}
              className="card interactive"
              onClick={() => navigate(`/hsk/${lvl.level}`)}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
                <span className="badge badge-red">HSK {lvl.level} · Hệ {lvl.hskVersion}</span>
                <span className="hanzi" style={{ color: 'var(--brand-gold-deep)' }}>{lvl.badgeZh}</span>
              </div>
              <h3 style={{ fontSize: '1.08rem', marginBottom: 8 }}>{lvl.titleVi}</h3>
              <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', marginBottom: 14 }}>
                {lvl.summaryVi}
              </p>
              <div className="progress-track" style={{ marginBottom: 8 }}>
                <div className="progress-fill" style={{ width: `${lvl.progressPercent}%` }} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                <span>{lvl.vocabularyCount} từ · {lvl.lessonCount} bài</span>
                <span>{lvl.progressPercent}% hoàn thành</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function HskOverviewPage() {
  const { level } = useParams();
  const { hskVersion } = useApp();
  const numericLevel = Number(level || 1);

  return (
    <div>
      <div style={{ marginBottom: 18 }}>
        <span className="badge badge-red">Hệ HSK {hskVersion}</span>
        <h1 style={{ marginTop: 8 }}>Tổng quan Cấp độ HSK {numericLevel}</h1>
        <p style={{ color: 'var(--text-secondary)' }}>
          8 phân mục kỹ năng độc lập cho HSK {numericLevel} (Hệ {hskVersion}).
        </p>
      </div>
      <div className="card-grid">
        {HSK_SECTION_CATEGORIES.map((sec) => (
          <div key={sec.id} className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
              <strong>{sec.labelVi}</strong>
              <span className="hanzi badge badge-gold">{sec.labelZh}</span>
            </div>
            <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)' }}>{sec.descriptionVi}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

function AuthPage() {
  const { setSession } = useApp();
  const navigate = useNavigate();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [preferredHskVersion, setPreferredHskVersion] = useState<'2.0' | '3.0'>('3.0');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const endpoint = mode === 'login' ? '/auth/login' : '/auth/register';
      const body =
        mode === 'login'
          ? { email, password }
          : { email, password, displayName, preferredHskVersion };
      const res = await apiRequest<AuthResponse>(endpoint, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      setSession(res.token, res.user);
      navigate('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Đăng nhập thất bại');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ maxWidth: 440, margin: '24px auto' }}>
      <div className="card" style={{ padding: 28 }}>
        <div style={{ textAlign: 'center', marginBottom: 20 }}>
          <img
            src="/branding/hanzigo-logo-full-512.png"
            alt="HanziGo"
            style={{ width: 88, height: 88, borderRadius: 20, marginBottom: 10 }}
          />
          <h2>{mode === 'login' ? 'Đăng nhập HanziGo' : 'Tạo tài khoản HanziGo'}</h2>
          <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
            Đồng bộ tiến độ học, SRS và danh sách từ yêu thích trên mọi thiết bị.
          </p>
        </div>

        {error && (
          <div style={{ background: 'var(--danger-bg)', color: 'var(--danger)', padding: 12, borderRadius: 10, marginBottom: 14, fontSize: '0.88rem' }}>
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {mode === 'register' && (
            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: 4 }}>
                Tên hiển thị
              </label>
              <input
                className="input-field"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Ví dụ: Nguyễn Minh"
                required
              />
            </div>
          )}

          <div>
            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: 4 }}>
              Email
            </label>
            <input
              type="email"
              className="input-field"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="ban@example.com"
              required
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: 4 }}>
              Mật khẩu
            </label>
            <input
              type="password"
              className="input-field"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Tối thiểu 6 ký tự"
              required
            />
          </div>

          {mode === 'register' && (
            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: 4 }}>
                Hệ thống HSK ưu tiên
              </label>
              <select
                className="input-field"
                value={preferredHskVersion}
                onChange={(e) => setPreferredHskVersion(e.target.value as '2.0' | '3.0')}
              >
                <option value="3.0">HSK 3.0 (Khung chuẩn mới 9 cấp)</option>
                <option value="2.0">HSK 2.0 (Khung truyền thống 6 cấp)</option>
              </select>
            </div>
          )}

          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? 'Đang xử lý...' : mode === 'login' ? 'Đăng nhập' : 'Đăng ký tài khoản'}
          </button>
        </form>

        <div style={{ textAlign: 'center', marginTop: 16, fontSize: '0.88rem' }}>
          {mode === 'login' ? 'Chưa có tài khoản? ' : 'Đã có tài khoản? '}
          <button
            type="button"
            onClick={() => {
              setMode(mode === 'login' ? 'register' : 'login');
              setError(null);
            }}
            style={{ background: 'none', border: 'none', color: 'var(--brand-red)', fontWeight: 700, cursor: 'pointer' }}
          >
            {mode === 'login' ? 'Đăng ký miễn phí' : 'Đăng nhập ngay'}
          </button>
        </div>
      </div>
    </div>
  );
}

function ProfilePage() {
  const { user, hskVersion } = useApp();
  if (!user) {
    return (
      <div className="card">
        <h2>Chế độ Khách (Guest Mode)</h2>
        <p style={{ color: 'var(--text-secondary)', margin: '8px 0 16px' }}>
          Bạn đang sử dụng HanziGo không cần tài khoản. Đăng ký miễn phí để đồng bộ tiến độ giữa Web và điện thoại!
        </p>
        <Link to="/auth" className="btn btn-primary">Đăng nhập / Đăng ký</Link>
      </div>
    );
  }
  return (
    <div className="card">
      <h2>Hồ sơ học viên: {user.displayName}</h2>
      <p style={{ color: 'var(--text-secondary)', marginTop: 6 }}>Email: {user.email}</p>
      <p style={{ marginTop: 6 }}>Hệ HSK đang học: <strong>HSK {hskVersion}</strong> · Mục tiêu: <strong>HSK {user.targetHskLevel}</strong></p>
      <p style={{ marginTop: 6 }}>Chuỗi ngày học liên tiếp: <strong>{user.streakDays} ngày</strong></p>
    </div>
  );
}

function SettingsPage() {
  const { hskVersion, token, isOnline } = useApp();
  const [sources, setSources] = useState<Array<Record<string, unknown>>>([]);
  const [packs, setPacks] = useState<StoredOfflinePack[]>([]);
  const [downloadingLvl, setDownloadingLvl] = useState<number | null>(null);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [pendingCount, setPendingCount] = useState<number>(() => getOutboxCount());

  const refreshPacks = () => {
    listOfflinePacks().then(setPacks);
    setPendingCount(getOutboxCount());
  };

  useEffect(() => {
    refreshPacks();
    apiRequest<{ sources: Array<Record<string, unknown>> }>('/metadata/sources')
      .then((r) => setSources(r.sources))
      .catch(() => {});
  }, []);

  const handleDownloadPack = async (lvl: number) => {
    setDownloadingLvl(lvl);
    setSyncMessage(null);
    try {
      const pack = await apiRequest<StoredOfflinePack>(
        `/offline/packs/${hskVersion}/${lvl}`,
        {},
        token
      );
      await saveOfflinePack(pack);
      refreshPacks();
      setSyncMessage(`Đã tải thành công gói học Offline HSK ${lvl} (Hệ ${hskVersion}) về thiết bị!`);
    } catch (err) {
      setSyncMessage(err instanceof Error ? err.message : 'Không thể tải gói Offline.');
    } finally {
      setDownloadingLvl(null);
    }
  };

  const handleSyncNow = async () => {
    if (!token) {
      setSyncMessage('Vui lòng đăng nhập tài khoản để đồng bộ dữ liệu lên đám mây.');
      return;
    }
    try {
      const batch = buildSyncBatch();
      const res = await apiRequest<{ syncedAt: string; appliedProgress: number; appliedSrs: number }>(
        '/sync',
        { method: 'POST', body: JSON.stringify(batch) },
        token
      );
      clearSyncedOutbox();
      refreshPacks();
      setSyncMessage(
        `Đồng bộ thành công lúc ${new Date(res.syncedAt).toLocaleTimeString('vi-VN')} (${res.appliedProgress} tiến độ, ${res.appliedSrs} thẻ SRS)!`
      );
    } catch {
      setSyncMessage('Đồng bộ tạm hoãn do mất kết nối mạng — tiến độ vẫn được giữ an toàn trong bộ nhớ thiết bị!');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <h2>Học Offline & Đồng bộ đa thiết bị</h2>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginTop: 4 }}>
              Tải trọn bộ bài học HSK ({hskVersion}) về thiết bị để học không cần Internet. Hàng đợi chưa đồng bộ: <strong>{pendingCount}</strong> mục.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleSyncNow}
            disabled={!isOnline}
          >
            Đồng bộ dữ liệu ngay
          </button>
        </div>

        {syncMessage && (
          <div style={{ marginTop: 12, padding: 12, borderRadius: 10, background: 'var(--brand-red-soft)', fontWeight: 600 }}>
            {syncMessage}
          </div>
        )}

        <div className="card-grid" style={{ marginTop: 16 }}>
          {[1, 2, 3, 4, 5, 6].map((lvl) => {
            const packId = `pack_hsk${lvl}_v${hskVersion.replace('.', '')}`;
            const saved = packs.find((p) => p.packId === packId);
            return (
              <div key={lvl} className="card" style={{ background: 'var(--bg-elevated)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                  <strong>Gói Offline HSK {lvl} ({hskVersion})</strong>
                  {saved && <span className="badge badge-success">Đã lưu trên máy</span>}
                </div>
                <p style={{ fontSize: '0.83rem', color: 'var(--text-secondary)', marginBottom: 12 }}>
                  {saved
                    ? `Phiên bản ${saved.datasetVersion} · ${Object.keys(saved.lessonsById).length} bài học đủ 8 kỹ năng`
                    : 'Bao gồm từ vựng, ngữ pháp, bài đọc, hội thoại, nét chữ và đề kiểm tra.'}
                </p>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-outline"
                    disabled={downloadingLvl === lvl || !isOnline}
                    onClick={() => handleDownloadPack(lvl)}
                  >
                    {downloadingLvl === lvl ? 'Đang tải...' : saved ? 'Cập nhật lại' : 'Tải học Offline'}
                  </button>
                  {saved && (
                    <button
                      type="button"
                      className="btn btn-outline"
                      onClick={async () => {
                        await removeOfflinePack(packId);
                        refreshPacks();
                      }}
                    >
                      Xóa gói
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="card">
        <h2>Nguồn dữ liệu & Giấy phép Mở</h2>
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginTop: 6 }}>
          HanziGo minh bạch hoàn toàn nguồn gốc dữ liệu và tuân thủ điều khoản Attribution / ShareAlike:
        </p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 14 }}>
          {sources.map((s) => (
            <div key={String(s.id)} style={{ padding: 12, borderRadius: 10, background: 'var(--bg-elevated)' }}>
              <strong>{String(s.name)}</strong> <span className="badge badge-gold">{String(s.license_code)}</span>
              <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginTop: 4 }}>
                {String(s.attribution_text)}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function App() {
  return (
    <AppProvider>
      <BrowserRouter>
        <Layout>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/hsk" element={<HomePage />} />
            <Route path="/hsk/:level" element={<LevelDetailPage />} />
            <Route path="/lessons/:lessonId" element={<LessonPlayerPage />} />
            <Route path="/dictionary" element={<DictionaryPage />} />
            <Route path="/flashcards" element={<FlashcardsSrsPage />} />
            <Route path="/writing" element={<WritingStudioPage />} />
            <Route path="/auth" element={<AuthPage />} />
            <Route path="/profile" element={<StatsDashboardPage />} />
            <Route path="/settings" element={<SettingsPage />} />
          </Routes>
        </Layout>
      </BrowserRouter>
    </AppProvider>
  );
}
