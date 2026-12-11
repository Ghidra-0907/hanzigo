# Lộ Trình Phát Triển HanziGo (ROADMAP)

Dự án HanziGo được triển khai tuần tự, kiểm thử và đẩy mã nguồn qua **6 Giai đoạn (Phases)**:

## Phase 1 — Foundation (Nền tảng)
- [x] Khởi tạo cấu trúc Monorepo (`packages/shared`, `apps/api`, `apps/web`, `apps/mobile`) và kho mã nguồn GitHub Public `hanzigo`.
- [x] Xử lý và xuất trọn bộ nhận diện thương hiệu `assets/branding/` (Full Logo, App Icon không chữ nhỏ, Favicon đa kích thước, Android mipmaps & adaptive icon, iOS AppIcon set, Splash screen sáng/tối).
- [x] Thiết kế và viết migration CSDL hỗ trợ kép PostgreSQL & SQLite (23+ bảng chuẩn hóa, tách biệt HSK 2.0 và HSK 3.0, lưu nguồn & bản quyền).
- [x] Xây dựng hệ thống xác thực tài khoản (Đăng ký, Đăng nhập, Hồ sơ, Chế độ Khách) và khung giao diện nền tảng hỗ trợ Sáng/Tối.

## Phase 2 — HSK 1 Toàn diện
- [x] Biên soạn và kiểm duyệt bộ dữ liệu thực tế cho **HSK 1** (cả chế độ **HSK 2.0** và **HSK 3.0**) với đầy đủ **8 phân mục**:
  1. Từ vựng (Vocabulary)
  2. Ngữ pháp (Grammar)
  3. Luyện nghe (Listening — tốc độ phát, ẩn/hiện transcript, điền từ, nghe hiểu)
  4. Luyện nói (Speaking — phát mẫu, ghi âm người học, phát đối chiếu)
  5. Luyện đọc (Reading — bật/tắt Pinyin, dịch nghĩa, chạm tra từ trực tiếp, câu hỏi đọc hiểu)
  6. Luyện viết (Writing — hoạt ảnh nét chữ, tự viết kiểm tra thứ tự nét)
  7. Hội thoại (Dialogue — phân vai theo chủ đề giao tiếp thực tế)
  8. Kiểm tra & Thi thử HSK 1 (Testing — chấm điểm tự động, thống kê điểm mạnh/yếu)

## Phase 3 — Hệ thống Học tập Thông minh (Learning System)
- [x] Hoàn thiện hệ thống **Flashcard** (lật thẻ, âm thanh, đánh dấu thuộc/chưa thuộc, tự tạo bộ thẻ cá nhân).
- [x] Hoàn thiện thuật toán **Ôn tập thông minh SRS** (tự động lên lịch, điều chỉnh khoảng cách ôn, theo dõi tỷ lệ ghi nhớ, danh sách ôn hôm nay).
- [x] Hoàn thiện **Từ điển thông minh** (tìm chữ Hán, Pinyin có dấu/số/không dấu, nghĩa tiếng Việt, từ liên quan, lịch sử tra cứu & yêu thích).
- [x] Hệ thống tạo/phát **Audio** nội bộ kết hợp TTS đa tốc độ và bảng thống kê thời gian học, chuỗi ngày học (streak).

## Phase 4 — Mở rộng HSK 2–6 (HSK 2.0 & HSK 3.0)
- [x] Mở rộng dữ liệu chuẩn hóa, đã kiểm duyệt cho **HSK 2, HSK 3, HSK 4, HSK 5 và HSK 6** (cùng kiến trúc sẵn sàng cho HSK 7–9).
- [x] Đảm bảo mỗi cấp từ HSK 2 đến HSK 6 đều có đủ **8 phân mục học tập** hoạt động thực tế, không dùng dữ liệu rác hay lorem ipsum.

## Phase 5 — Mobile (Android & iOS) và Học Offline
- [x] Hoàn thiện ứng dụng di động **React Native + Expo** (`apps/mobile`) dùng chung bộ nhận diện thương hiệu và tài nguyên icon/splash.
- [x] Triển khai cơ chế tải bài học Offline (`expo-sqlite` trên Mobile, `IndexedDB` + Service Worker trên Web) và đồng bộ 2 chiều xử lý xung đột an toàn.
- [x] Xác minh khả năng đóng gói/export bundle cho cả **Android** và **iOS**.

## Phase 6 — Đảm bảo Chất lượng & Phát hành (Quality & Release)
- [x] Kiểm thử tích hợp toàn diện (Unit, API Integration, UI Component, Offline Sync, Build Web/Android/iOS).
- [x] Rà soát bảo mật (chống SQL Injection, XSS, kiểm tra rò rỉ bí mật `.env`, bảo vệ mật khẩu `scrypt`, HTTP security headers & rate limiting).
- [x] Hoàn thiện toàn bộ tài liệu kỹ thuật, thiết lập GitHub Actions CI và phát hành lên GitHub Public repository `hanzigo`.
