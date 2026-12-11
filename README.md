<p align="center">
  <img src="./assets/branding/logo/hanzigo-logo-full-512.png" alt="HanziGo Logo" width="160" />
</p>

<h1 align="center">HanziGo (汉字 Go)</h1>
<p align="center"><strong>Learn Chinese. One Step at a Time.</strong></p>
<p align="center">Nền tảng học tiếng Trung miễn phí, toàn diện trên <strong>Web, Android và iOS</strong> với giao diện tiếng Việt, hỗ trợ song song <strong>HSK 2.0 & HSK 3.0</strong>, đủ 4 kỹ năng Nghe – Nói – Đọc – Viết, ôn tập thông minh SRS và học Offline đồng bộ đa thiết bị.</p>

---

## Tính năng cốt lõi

- **Hệ thống HSK kép (HSK 2.0 & HSK 3.0)**: Tách biệt rõ ràng danh sách từ vựng, bài học và cấp độ giữa HSK 2.0 (Cấp 1–6) và HSK 3.0 (Cấp 1–6, kiến trúc mở rộng Cấp 7–9), không trùng lặp bản ghi từ vựng gốc.
- **8 phân mục chuẩn hóa cho mỗi cấp HSK**:
  1. Từ vựng (Vocabulary)
  2. Ngữ pháp (Grammar)
  3. Luyện nghe (Listening)
  4. Luyện nói (Speaking — ghi âm & đối chiếu audio mẫu trung thực)
  5. Luyện đọc (Reading — bật/tắt Pinyin, dịch nghĩa, tra từ trực tiếp trong đoạn văn)
  6. Luyện viết (Writing — hoạt ảnh thứ tự nét chữ & tự viết kiểm tra nét theo thời gian thực)
  7. Hội thoại (Dialogue — phân vai theo tình huống thực tế)
  8. Kiểm tra & Thi thử HSK (Testing — chấm điểm tự động, phân tích điểm mạnh/yếu)
- **Từ điển Việt – Trung – Pinyin**: Tìm theo chữ Hán giản thể/phồn thể, Pinyin có dấu (`nǐ hǎo`), Pinyin số (`ni3 hao3`), Pinyin không dấu (`ni hao`) hoặc nghĩa tiếng Việt; lưu lịch sử tra cứu và danh sách yêu thích.
- **Flashcard & Ôn tập thông minh SRS**: Lập lịch lặp lại ngắt quãng tự động, tự tạo bộ thẻ cá nhân, theo dõi tỷ lệ ghi nhớ và chuỗi ngày học liên tiếp (streak).
- **Chế độ Học Offline & Đồng bộ Hybrid**: Tải gói nội dung theo cấp HSK/bài học về thiết bị (IndexedDB trên Web, SQLite trên Mobile), lưu tiến độ khi mất mạng và tự động đồng bộ không mất dữ liệu khi kết nối lại.
- **Miễn phí & Minh bạch bản quyền**: Ưu tiên giải pháp mã nguồn mở miễn phí, lưu trữ đầy đủ metadata nguồn dữ liệu và giấy phép trong CSDL cũng như tài liệu [DATA_SOURCES.md](./DATA_SOURCES.md) và [LICENSES.md](./LICENSES.md).

## Cấu trúc dự án (Monorepo)

```text
hanzigo/
├── apps/
│   ├── api/          # Backend REST API (Node.js + TypeScript + Express + PostgreSQL / SQLite)
│   ├── web/          # Ứng dụng Web PWA (React + TypeScript + Vite)
│   └── mobile/       # Ứng dụng Android & iOS (React Native + Expo + expo-sqlite)
├── packages/
│   └── shared/       # Domain types, SRS engine, Pinyin parser, Sync resolver, HSK datasets
├── assets/
│   └── branding/     # Hệ thống nhận diện thương hiệu (Full Logo, App Icons Android/iOS/Web, Splash)
└── scripts/          # Công cụ tạo tài nguyên thương hiệu & kiểm tra chất lượng
```

## Hướng dẫn cài đặt & chạy dự án

### Yêu cầu môi trường
- **Node.js**: `>= 22.5.0` (khuyến nghị Node.js 24 LTS có sẵn `node:sqlite`)
- **pnpm**: `>= 9.0.0`
- *(Tùy chọn)* **PostgreSQL 15+** nếu chạy môi trường production với `DATABASE_URL`

### 1. Cài đặt phụ thuộc
```bash
pnpm install
cp .env.example .env
```

### 2. Chạy Backend API & Web App
```bash
# Khởi chạy REST API tại http://localhost:4000 (tự động migrate & seed dữ liệu đã kiểm duyệt)
pnpm dev:api

# Mở terminal mới, khởi chạy Web App tại http://localhost:5173
pnpm dev:web
```

### 3. Chạy Mobile App (Android & iOS với Expo)
```bash
pnpm dev:mobile
```

### 4. Kiểm thử & Build Production
```bash
# Kiểm tra kiểu dữ liệu TypeScript strict trên toàn bộ 4 gói
pnpm typecheck

# Chạy toàn bộ bộ kiểm thử tự động (Shared, Backend API, Web, Mobile)
pnpm test

# Build production cho Shared, Backend API và Web PWA
pnpm build

# Xuất gói ứng dụng gốc (Hermes bundle & assets) cho cả Android và iOS
pnpm build:mobile
```

## Tổng quan REST API chính

| Nhóm | Endpoint | Mô tả |
|---|---|---|
| **Hệ thống & Bản quyền** | `GET /api/health`, `GET /api/metadata/sources` | Kiểm tra trạng thái CSDL & danh mục giấy phép mở. |
| **Tài khoản** | `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`, `PATCH /api/auth/profile` | Đăng ký, đăng nhập, quản lý hồ sơ và hệ HSK ưu tiên (`2.0` / `3.0`). |
| **Chương trình HSK** | `GET /api/hsk/levels?version=2.0\|3.0`, `GET /api/hsk/levels/:level`, `GET /api/lessons/:lessonId` | Truy xuất cấp HSK 1–6 (mở rộng 7–9) và chi tiết 8 phân mục bài học. |
| **Từ điển & Yêu thích** | `GET /api/dictionary/search`, `GET /api/dictionary/words/:id`, `GET/POST/DELETE /api/favorites` | Tìm kiếm chữ Hán, Pinyin, tiếng Việt, từ liên quan & lịch sử tra cứu. |
| **Flashcard & SRS** | `GET /api/flashcards/hsk`, `GET/POST /api/decks`, `GET /api/srs/overview`, `POST /api/srs/review` | Lật thẻ, tự tạo bộ thẻ và thuật toán lặp lại ngắt quãng SM-2+. |
| **Kỹ năng & Kiểm tra** | `GET /api/audio/tone`, `GET /api/characters`, `POST /api/writing/attempts`, `POST /api/exercises/:id/submit` | Phát âm thanh thanh điệu, chấm nét viết chữ Hán & thi thử HSK tự động. |
| **Offline & Đồng bộ** | `GET /api/offline/packs/:version/:level`, `POST /api/sync`, `GET /api/stats/dashboard` | Tải gói học Offline toàn cấp và đồng bộ 2 chiều không mất tiến độ. |

## Tài liệu kỹ thuật

- [ARCHITECTURE.md](./ARCHITECTURE.md) — Kiến trúc hệ thống Web, Mobile, Backend & Offline Sync
- [DATABASE.md](./DATABASE.md) — Thiết kế cơ sở dữ liệu, ERD, bảng & chiến lược chống trùng lặp HSK 2.0/3.0
- [DATA_SOURCES.md](./DATA_SOURCES.md) — Danh mục nguồn dữ liệu, quy trình kiểm duyệt & metadata bản quyền
- [LICENSES.md](./LICENSES.md) — Giấy phép mã nguồn (MIT) và giấy phép nội dung/dữ liệu (CC BY-SA 4.0, LGPL/Arphic)
- [ROADMAP.md](./ROADMAP.md) — Lộ trình phát triển 6 giai đoạn và tiêu chí nghiệm thu
- [CONTRIBUTING.md](./CONTRIBUTING.md) — Quy chuẩn đóng góp mã nguồn và biên soạn nội dung tiếng Việt
- [SECURITY.md](./SECURITY.md) — Chính sách bảo mật và báo cáo lỗ hổng
