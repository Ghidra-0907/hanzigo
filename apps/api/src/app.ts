import crypto from 'node:crypto';
import express, { type Express, type Request, type Response, type NextFunction } from 'express';
import cors from 'cors';
import { HSK_SECTION_CATEGORIES, type HskLevel, type HskVersion, type UserProfile } from '@hanzigo/shared';
import type { AppDatabase } from './db/database.js';
import { hashPassword, signAuthToken, verifyAuthToken, verifyPassword } from './auth/crypto.js';
import { registerCurriculumRoutes } from './routes/curriculumRoutes.js';
import { registerLearningSystemRoutes } from './routes/learningSystemRoutes.js';
import { registerOfflineSyncRoutes } from './routes/offlineSyncRoutes.js';

export interface AuthedRequest extends Request {
  userId?: string;
}

export function attachOptionalAuth(req: AuthedRequest, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    const payload = verifyAuthToken(header.slice(7).trim());
    if (payload) {
      req.userId = payload.sub;
    }
  }
  next();
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.userId) {
    res.status(401).json({ error: 'Vui lòng đăng nhập để thực hiện thao tác này.' });
    return;
  }
  next();
}

function mapUserRow(row: Record<string, unknown>): UserProfile {
  return {
    id: String(row.id),
    email: String(row.email),
    displayName: String(row.display_name),
    preferredHskVersion: (row.preferred_hsk_version as HskVersion) || '3.0',
    targetHskLevel: Number(row.target_hsk_level || 1) as HskLevel,
    streakDays: Number(row.streak_days || 0),
    lastStudyDate: row.last_study_date ? String(row.last_study_date) : null,
    createdAt: String(row.created_at),
  };
}

export function createApp(db: AppDatabase): Express {
  const app = express();
  app.disable('x-powered-by');

  // Security Headers Middleware
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-XSS-Protection', '0');
    next();
  });

  app.use(cors({ origin: process.env.CORS_ORIGIN || '*' }));
  app.use(express.json({ limit: '1mb' }));
  app.use(attachOptionalAuth);

  // Lightweight in-memory rate limiter for auth endpoints against brute-force attacks
  const authRateMap = new Map<string, { count: number; resetAt: number }>();
  const authRateGuard = (req: Request, res: Response, next: NextFunction) => {
    const key = req.ip || 'local';
    const now = Date.now();
    const bucket = authRateMap.get(key);
    if (!bucket || now > bucket.resetAt) {
      authRateMap.set(key, { count: 1, resetAt: now + 60_000 });
      next();
      return;
    }
    bucket.count += 1;
    if (bucket.count > 40) {
      res.status(429).json({ error: 'Quá nhiều yêu cầu xác thực, vui lòng thử lại sau 1 phút.' });
      return;
    }
    next();
  };

  // Health & Metadata
  app.get('/api/health', async (_req, res) => {
    const licenseCount = await db.get<{ cnt: number }>('SELECT COUNT(*) as cnt FROM data_licenses');
    res.json({
      status: 'ok',
      app: 'HanziGo (汉字 Go)',
      slogan: 'Learn Chinese. One Step at a Time.',
      dialect: db.dialect,
      licensesRegistered: Number(licenseCount?.cnt ?? 0),
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/metadata/sources', async (_req, res) => {
    const sources = await db.all(
      `SELECT s.id, s.code, s.name, s.url, s.attribution_text, s.notes,
              l.code as license_code, l.name as license_name, l.url as license_url,
              l.requires_attribution, l.requires_share_alike
       FROM data_sources s
       JOIN data_licenses l ON s.license_id = l.id
       ORDER BY s.code ASC`
    );
    const versions = await db.all(
      `SELECT id, source_id, version_tag, hsk_version, record_count, imported_at
       FROM dataset_versions ORDER BY imported_at DESC`
    );
    res.json({ sources, versions });
  });

  // Authentication & Profile
  app.post('/api/auth/register', authRateGuard, async (req, res) => {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '');
    const displayName = String(req.body?.displayName ?? '').trim();
    const preferredHskVersion: HskVersion = req.body?.preferredHskVersion === '2.0' ? '2.0' : '3.0';

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Địa chỉ email không hợp lệ.' });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: 'Mật khẩu cần có ít nhất 6 ký tự.' });
      return;
    }
    if (!displayName) {
      res.status(400).json({ error: 'Vui lòng nhập tên hiển thị.' });
      return;
    }

    const existing = await db.get('SELECT id FROM users WHERE email = ?', [email]);
    if (existing) {
      res.status(409).json({ error: 'Email này đã được đăng ký tài khoản.' });
      return;
    }

    const userId = `usr_${crypto.randomUUID()}`;
    const passwordHash = hashPassword(password);
    const now = new Date().toISOString();

    await db.run(
      `INSERT INTO users (id, email, password_hash, display_name, preferred_hsk_version, target_hsk_level, streak_days, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 1, 0, ?, ?)`,
      [userId, email, passwordHash, displayName, preferredHskVersion, now, now]
    );

    const created = await db.get('SELECT * FROM users WHERE id = ?', [userId]);
    const token = signAuthToken(userId, email);
    res.status(201).json({
      token,
      user: mapUserRow(created!),
    });
  });

  app.post('/api/auth/login', authRateGuard, async (req, res) => {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '');

    const userRow = await db.get('SELECT * FROM users WHERE email = ?', [email]);
    if (!userRow || !verifyPassword(password, String(userRow.password_hash))) {
      res.status(401).json({ error: 'Email hoặc mật khẩu không chính xác.' });
      return;
    }

    const token = signAuthToken(String(userRow.id), String(userRow.email));
    res.json({
      token,
      user: mapUserRow(userRow),
    });
  });

  app.post('/api/auth/logout', (_req, res) => {
    res.json({ success: true, message: 'Đã đăng xuất thành công.' });
  });

  app.get('/api/auth/me', requireAuth, async (req: AuthedRequest, res) => {
    const userRow = await db.get('SELECT * FROM users WHERE id = ?', [req.userId!]);
    if (!userRow) {
      res.status(404).json({ error: 'Không tìm thấy tài khoản.' });
      return;
    }
    res.json({ user: mapUserRow(userRow) });
  });

  app.patch('/api/auth/profile', requireAuth, async (req: AuthedRequest, res) => {
    const userRow = await db.get('SELECT * FROM users WHERE id = ?', [req.userId!]);
    if (!userRow) {
      res.status(404).json({ error: 'Không tìm thấy tài khoản.' });
      return;
    }

    const displayName = req.body?.displayName
      ? String(req.body.displayName).trim()
      : String(userRow.display_name);
    const preferredHskVersion: HskVersion =
      req.body?.preferredHskVersion === '2.0' || req.body?.preferredHskVersion === '3.0'
        ? req.body.preferredHskVersion
        : (userRow.preferred_hsk_version as HskVersion);
    const targetLevelNum = Number(req.body?.targetHskLevel ?? userRow.target_hsk_level);
    const targetHskLevel =
      targetLevelNum >= 1 && targetLevelNum <= 9 ? targetLevelNum : Number(userRow.target_hsk_level);

    await db.run(
      `UPDATE users
       SET display_name = ?, preferred_hsk_version = ?, target_hsk_level = ?, updated_at = ?
       WHERE id = ?`,
      [displayName, preferredHskVersion, targetHskLevel, new Date().toISOString(), req.userId!]
    );

    const updated = await db.get('SELECT * FROM users WHERE id = ?', [req.userId!]);
    res.json({ user: mapUserRow(updated!) });
  });

  // HSK Structure Overview (Separates HSK 2.0 vs HSK 3.0 cleanly, extensible to HSK 7-9)
  app.get('/api/hsk/levels', async (req: AuthedRequest, res) => {
    const version: HskVersion = req.query.version === '2.0' ? '2.0' : '3.0';

    const vocabCounts = await db.all<{ hsk_level: number; cnt: number }>(
      `SELECT hsk_level, COUNT(*) as cnt
       FROM vocabulary_hsk_mappings
       WHERE hsk_version = ?
       GROUP BY hsk_level`,
      [version]
    );
    const lessonCounts = await db.all<{ hsk_level: number; cnt: number }>(
      `SELECT hsk_level, COUNT(*) as cnt
       FROM lessons
       WHERE hsk_version = ?
       GROUP BY hsk_level`,
      [version]
    );
    const grammarCounts = await db.all<{ hsk_level: number; cnt: number }>(
      `SELECT hsk_level, COUNT(*) as cnt
       FROM grammar
       WHERE hsk_version = ?
       GROUP BY hsk_level`,
      [version]
    );

    const completedMap = new Map<number, number>();
    if (req.userId) {
      const completedRows = await db.all<{ hsk_level: number; cnt: number }>(
        `SELECT l.hsk_level, COUNT(*) as cnt
         FROM learning_progress p
         JOIN lessons l ON p.lesson_id = l.id
         WHERE p.user_id = ? AND l.hsk_version = ? AND p.status = 'completed'
         GROUP BY l.hsk_level`,
        [req.userId, version]
      );
      for (const r of completedRows) {
        completedMap.set(Number(r.hsk_level), Number(r.cnt));
      }
    }

    const vocabMap = new Map(vocabCounts.map((r) => [Number(r.hsk_level), Number(r.cnt)]));
    const lessonMap = new Map(lessonCounts.map((r) => [Number(r.hsk_level), Number(r.cnt)]));
    const grammarMap = new Map(grammarCounts.map((r) => [Number(r.hsk_level), Number(r.cnt)]));

    const activeLevels = [1, 2, 3, 4, 5, 6];
    const levelDescriptions: Record<number, { titleVi: string; badgeZh: string; summaryVi: string }> = {
      1: {
        titleVi: 'HSK 1 — Nhập môn & Giao tiếp nền tảng',
        badgeZh: '一级',
        summaryVi: 'Làm quen Pinyin, chào hỏi, số đếm, gia đình, thời gian và nhu cầu thiết yếu hằng ngày.',
      },
      2: {
        titleVi: 'HSK 2 — Giao tiếp sinh hoạt hằng ngày',
        badgeZh: '二级',
        summaryVi: 'Trao đổi trực tiếp về mua sắm, thời tiết, phương tiện đi lại, sức khỏe và sở thích.',
      },
      3: {
        titleVi: 'HSK 3 — Tiếng Trung độc lập trong học tập & công việc',
        badgeZh: '三级',
        summaryVi: 'Xử lý trọn vẹn các tình huống du lịch, học tập, công sở và diễn đạt kế hoạch cá nhân.',
      },
      4: {
        titleVi: 'HSK 4 — Thảo luận đa chủ đề & Đọc hiểu trôi chảy',
        badgeZh: '四级',
        summaryVi: 'Tranh luận lưu loát về văn hóa, xã hội, kinh tế với hệ thống liên từ và cấu trúc nâng cao.',
      },
      5: {
        titleVi: 'HSK 5 — Đọc báo chí, xem phim & Thuyết trình học thuật',
        badgeZh: '五级',
        summaryVi: 'Đọc hiểu văn bản báo chí, tiểu thuyết ngắn, thành ngữ và trình bày lập luận chặt chẽ.',
      },
      6: {
        titleVi: 'HSK 6 — Thông thạo ngôn ngữ & Tư duy bản xứ',
        badgeZh: '六级',
        summaryVi: 'Hiểu sâu sắc thái biểu đạt tinh tế trong văn chương, nghiên cứu và giao tiếp chuyên môn.',
      },
    };

    const levels = activeLevels.map((lvl) => {
      const totalLessons = lessonMap.get(lvl) ?? 0;
      const completedLessons = completedMap.get(lvl) ?? 0;
      return {
        level: lvl,
        hskVersion: version,
        ...levelDescriptions[lvl],
        vocabularyCount: vocabMap.get(lvl) ?? 0,
        grammarCount: grammarMap.get(lvl) ?? 0,
        lessonCount: totalLessons,
        completedLessons,
        progressPercent: totalLessons > 0 ? Math.round((completedLessons / totalLessons) * 100) : 0,
        sections: HSK_SECTION_CATEGORIES,
      };
    });

    res.json({
      hskVersion: version,
      levels,
      extensibleLevels:
        version === '3.0'
          ? [
              {
                range: 'HSK 7–9',
                status: 'architecture_ready',
                noteVi: 'Kiến trúc dữ liệu đã hỗ trợ cấp 7–9 cho khung HSK 3.0 cao cấp.',
              },
            ]
          : [],
    });
  });

  app.get('/api/hsk/levels/:level', async (req: AuthedRequest, res) => {
    const version: HskVersion = req.query.version === '2.0' ? '2.0' : '3.0';
    const level = Number(req.params.level);
    if (!Number.isInteger(level) || level < 1 || level > 9) {
      res.status(400).json({ error: 'Cấp độ HSK phải nằm trong khoảng từ 1 đến 9.' });
      return;
    }

    const lessons = await db.all<Record<string, unknown>>(
      `SELECT l.*,
              (SELECT COUNT(*) FROM lesson_items li WHERE li.lesson_id = l.id) as item_count
       FROM lessons l
       WHERE l.hsk_version = ? AND l.hsk_level = ?
       ORDER BY l.category ASC, l.order_index ASC`,
      [version, level]
    );

    const progressMap = new Map<string, Record<string, unknown>>();
    if (req.userId) {
      const pRows = await db.all<Record<string, unknown>>(
        `SELECT p.* FROM learning_progress p
         JOIN lessons l ON p.lesson_id = l.id
         WHERE p.user_id = ? AND l.hsk_version = ? AND l.hsk_level = ?`,
        [req.userId, version, level]
      );
      for (const r of pRows) {
        progressMap.set(String(r.lesson_id), r);
      }
    }

    const sections = HSK_SECTION_CATEGORIES.map((sec) => {
      const secLessons = lessons
        .filter((l) => l.category === sec.id)
        .map((l) => {
          const prog = progressMap.get(String(l.id));
          return {
            id: String(l.id),
            hskVersion: version,
            hskLevel: level,
            category: sec.id,
            orderIndex: Number(l.order_index),
            titleVi: String(l.title_vi),
            titleZh: String(l.title_zh),
            summaryVi: String(l.summary_vi),
            estimatedMinutes: Number(l.estimated_minutes),
            itemCount: Number(l.item_count ?? 0),
            status: prog ? String(prog.status) : 'not_started',
            score: prog && prog.score !== null ? Number(prog.score) : null,
          };
        });

      const completedCount = secLessons.filter((l) => l.status === 'completed').length;
      return {
        ...sec,
        lessons: secLessons,
        totalLessons: secLessons.length,
        completedLessons: completedCount,
      };
    });

    res.json({
      hskVersion: version,
      level,
      sections,
    });
  });

  registerCurriculumRoutes(app, db);
  registerLearningSystemRoutes(app, db);
  registerOfflineSyncRoutes(app, db);

  return app;
}
