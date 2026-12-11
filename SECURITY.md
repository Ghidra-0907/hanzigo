# Chính Sách Bảo Mật (SECURITY)

## 1. Nguyên tắc bảo mật trong HanziGo

- **Bảo vệ mật khẩu**: Mật khẩu người dùng được băm bằng thuật toán `scrypt` (`node:crypto`) với salt ngẫu nhiên 16-byte cho từng tài khoản và so sánh bằng `timingSafeEqual` chống tấn công đo thời gian.
- **Quản lý phiên đăng nhập**: Sử dụng token ký số HMAC-SHA256 có thời hạn rõ ràng, kiểm tra chữ ký nghiêm ngặt trên mọi endpoint cần xác thực.
- **Chống SQL Injection**: Toàn bộ truy vấn cơ sở dữ liệu (cả trên PostgreSQL và SQLite) đều sử dụng **Parameterized Queries** (`?` / `$1`), tuyệt đối không nối chuỗi SQL từ dữ liệu đầu vào của người dùng.
- **Bảo vệ bí mật cấu hình**:
  - Không bao giờ lưu `JWT_SECRET`, mật khẩu database hay API token trong mã nguồn hoặc lịch sử Git.
  - Chỉ cung cấp `.env.example` làm mẫu cấu hình.
- **An toàn dữ liệu phía Client**: React tự động escape dữ liệu hiển thị chống XSS; dữ liệu lưu offline trên trình duyệt/thiết bị không lưu mật khẩu dạng rõ.

## 2. Báo cáo lỗ hổng bảo mật

Nếu bạn phát hiện lỗ hổng bảo mật trong HanziGo:
1. Vui lòng **không công khai chi tiết khai thác** trên Public Issue trước khi bản vá được phát hành.
2. Sử dụng tính năng **GitHub Private Vulnerability Reporting** trên kho lưu trữ `hanzigo` để thông báo cho nhóm phát triển kèm các bước tái hiện.
