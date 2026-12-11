# Hướng Dẫn Đóng Góp (CONTRIBUTING)

Cảm ơn bạn đã quan tâm đóng góp cho **HanziGo (汉字 Go)**! Để giữ chất lượng sản phẩm và tính minh bạch về bản quyền, vui lòng tuân thủ các quy định sau:

## 1. Quy chuẩn về Nội dung Ngôn ngữ & Bản quyền
- **Không sao chép dữ liệu không rõ nguồn gốc**: Mọi dữ liệu từ vựng, câu ví dụ, bài đọc hoặc âm thanh đóng góp thêm phải tự biên soạn hoặc đến từ nguồn mở tương thích (ví dụ `CC0`, `CC BY`, `CC BY-SA 4.0`, `MIT`) và khai báo rõ trong bảng `data_sources`.
- **Phân định rõ HSK 2.0 và HSK 3.0**: Khi thêm từ vựng mới, kiểm tra xem từ đó đã có trong bảng `vocabulary` chưa; nếu đã có, chỉ thêm bản ghi ánh xạ vào `vocabulary_hsk_mappings` thay vì tạo từ trùng lặp.
- **Chất lượng tiếng Việt**: Nghĩa từ vựng và giải thích ngữ pháp tiếng Việt phải tự nhiên, chính xác về từ loại, không nộp bản dịch máy chưa qua biên tập.

## 2. Quy chuẩn Kỹ thuật
- Viết mã bằng **TypeScript strict mode**, không dùng chức năng giả hoặc nút bấm không có xử lý thực tế.
- Trước khi tạo Pull Request, hãy chạy đầy đủ các lệnh kiểm tra:
  ```bash
  pnpm typecheck
  pnpm test
  pnpm build
  ```
- Tuyệt đối không đưa file `.env`, khóa bí mật, token cá nhân hoặc dữ liệu người dùng thật vào commit.
