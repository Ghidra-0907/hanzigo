# Kiến Trúc Kỹ Thuật HanziGo (ARCHITECTURE)

## 1. Tổng quan kiến trúc

HanziGo được thiết kế theo mô hình **Monorepo đa nền tảng (Web, Android, iOS, REST API)** kết hợp kiến trúc **Hybrid Online/Offline-First**, ưu tiên chi phí vận hành bằng 0 (miễn phí, tự chủ hoàn toàn, không phụ thuộc vào các API thương mại đắt đỏ).

```mermaid
flowchart TD
    subgraph Clients["Ứng dụng Người dùng"]
        Web["Web App (React + TS + Vite)\nIndexedDB + Service Worker Offline"]
        Mobile["Mobile App (React Native + Expo)\nSQLite Offline + Expo Audio/Speech"]
    end

    subgraph Shared["Gói Dùng Chung (@hanzigo/shared)"]
        Domain["HSK 2.0 & 3.0 Domain Models\nSRS Algorithm (SM-2+)\nPinyin Normalizer\nConflict-Free Sync Engine"]
    end

    subgraph Backend["Backend Server (@hanzigo/api)"]
        API["Node.js + Express REST API\nAuth (Scrypt + HMAC Token)\nValidation & Rate Safety"]
        DBAdapter["Dual Database Adapter"]
        PG[("PostgreSQL 15+\n(Production Multi-Node)")]
        SQLite[("Node Built-in SQLite\n(Local / Self-Hosted Free Tier)")]
    end

    Web --> Domain
    Mobile --> Domain
     API --> Domain
    Web <-->|"REST JSON + Offline Sync Batch"| API
    Mobile <-->|"REST JSON + Offline Sync Batch"| API
    API --> DBAdapter
    DBAdapter --> PG
    DBAdapter --> SQLite
```

## 2. Lựa chọn công nghệ & Lý giải kỹ thuật

| Thành phần | Công nghệ sử dụng | Lý do lựa chọn |
|---|---|---|
| **Monorepo** | `pnpm workspaces` | Chia sẻ trực tiếp thuật toán SRS, bộ chuẩn hóa Pinyin, logic chấm bài và kiểu dữ liệu TypeScript giữa Web, Mobile và Backend. |
| **Web Frontend** | `React 19 + TypeScript + Vite` | Tốc độ tải nhanh, bundle nhỏ gọn, mượt trên thiết bị cấu hình trung bình, hỗ trợ PWA & offline caching. |
| **Mobile App** | `React Native + Expo (TypeScript)` | Hỗ trợ đồng thời **Android** và **iOS** từ một codebase duy nhất, tích hợp `expo-sqlite`, `expo-speech`, `expo-av` và `react-native-svg`. |
| **Backend API** | `Node.js + Express + TypeScript` | REST API tường minh, dễ mở rộng, tốc độ phản hồi cao, tiêu tốn ít RAM. |
| **Database Server** | `PostgreSQL` + `SQLite` (`node:sqlite`) | Hỗ trợ song song: PostgreSQL cho môi trường máy chủ lớn và SQLite tích hợp sẵn trong Node.js cho phép chạy hoàn toàn miễn phí mà không cần thuê cloud DB trả phí. |
| **Luyện viết chữ Hán** | `Hanzi Writer` (MIT) + dữ liệu nét Make Me a Hanzi | Hiển thị hoạt ảnh thứ tự nét mượt mà và chấm kiểm tra từng nét viết thực tế của người học ngay trên màn hình cảm ứng/chuột, hoạt động được cả khi offline. |
| **Âm thanh & Phát âm** | Audio OGG/WAV nội bộ + Web Speech / Expo Speech TTS + MediaRecorder | Phát âm thanh chuẩn theo tốc độ tùy chỉnh (`0.7x` – `1.2x`), cho phép người dùng ghi âm giọng đọc và phát đối chiếu trực tiếp với mẫu (không tuyên bố chấm điểm AI ảo thiếu kiểm chứng). |

## 3. Tách biệt HSK 2.0 và HSK 3.0

- Mọi truy vấn chương trình học, bài học, đề thi và thống kê tiến độ đều nhận tham số `hskVersion` (`'2.0'` hoặc `'3.0'`).
- Từ vựng gốc (`vocabulary`) chỉ lưu **1 bản ghi duy nhất** cho mỗi từ (`simplified` + `pinyin`), sau đó ánh xạ qua bảng `vocabulary_hsk_mappings (vocabulary_id, hsk_version, hsk_level)`.
- Cấu trúc cấp độ hỗ trợ `level` từ `1` đến `9`, sẵn sàng mở rộng HSK 7–9 của HSK 3.0 mà không cần sửa đổi schema.

## 4. Cơ chế Offline & Đồng bộ hóa (Hybrid Sync)

1. **Tải gói học Offline (`GET /api/offline/packs/:version/:level`)**:
   - Đóng gói toàn bộ từ vựng, chữ Hán (kèm tọa độ nét viết), ngữ pháp, bài nghe, hội thoại, bài đọc và đề kiểm tra của cấp HSK được chọn kèm `dataset_version`.
   - Lưu vào `IndexedDB` (trên Web) hoặc `expo-sqlite` (trên Android/iOS).
2. **Hàng đợi thay đổi khi mất mạng (`Outbox Mutation Queue`)**:
   - Mỗi lần hoàn thành bài học, trả lời thẻ SRS, lưu từ yêu thích hoặc làm bài kiểm tra khi offline sẽ sinh một bản ghi mutation có `client_mutation_id` (UUID) và `occurred_at` (ISO timestamp).
3. **Giải quyết xung đột (`POST /api/sync`)**:
   - **Tiến độ bài học (`learning_progress`)**: Ưu tiên trạng thái hoàn thành cao nhất (`completed > in_progress > not_started`), điểm số cao nhất (`MAX(score)`), cộng dồn thời gian học không trùng lặp qua `client_mutation_id`.
   - **Lịch ôn tập SRS (`review_schedule`)**: Hợp nhất theo `last_reviewed_at` mới nhất (Last-Review-Wins) và giữ tổng số lần ôn tập chính xác, đảm bảo **không bao giờ mất tiến độ học** ngay cả khi mạng chập chờn.
