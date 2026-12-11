# Nguồn Dữ Liệu & Quy Trình Kiểm Duyệt (DATA_SOURCES)

HanziGo tuân thủ nghiêm ngặt nguyên tắc **chỉ sử dụng dữ liệu có nguồn gốc rõ ràng, giấy phép hợp lệ cho phép sử dụng và phân phối lại**, đồng thời biên soạn và kiểm duyệt kỹ lưỡng phần giải nghĩa tiếng Việt.

## 1. Danh mục nguồn dữ liệu được tích hợp & tham chiếu

| Mã nguồn (`code`) | Tên nguồn | URL chính thức | Giấy phép | Phạm vi sử dụng trong HanziGo | Yêu cầu Attribution / ShareAlike |
|---|---|---|---|---|---|
| `HANZIGO_EDITORIAL` | HanziGo Vietnamese Pedagogical Team | `https://github.com/Ghidra-0907/hanzigo` | `CC-BY-SA-4.0` | Nghĩa tiếng Việt chuẩn hóa, giải thích ngữ pháp tiếng Việt, lỗi thường gặp, hội thoại tình huống, đoạn văn đọc hiểu và câu hỏi kiểm tra HSK 1–6. | Có — Ghi công HanziGo & giữ giấy phép CC BY-SA 4.0 cho bản phái sinh. |
| `CC_CEDICT` | CC-CEDICT Chinese-English Dictionary | `https://cc-cedict.org/` | `CC-BY-SA-4.0` | Đối chiếu chữ Hán giản thể, phồn thể, chuẩn hóa Pinyin thanh điệu và nghĩa tiếng Anh bổ trợ. | Có — Ghi công MDBG / CC-CEDICT và phát hành dữ liệu từ điển phái sinh theo CC BY-SA 4.0. |
| `MAKEMEAHANZI` | Make Me a Hanzi | `https://github.com/skishore/makemeahanzi` | `LGPL-2.1 / Arphic-PL` | Dữ liệu tọa độ đường nét SVG (`strokes`), trục nét (`medians`), bộ thủ và số nét phục vụ tính năng Luyện viết offline/online. | Có — Giữ thông báo bản quyền Arphic Public License (1999 Arphic Technology Co., Ltd.) và Make Me a Hanzi. |
| `HANZI_WRITER_DATA` | Hanzi Writer / hanzi-writer-data | `https://hanziwriter.org/` | `MIT` (thư viện) / `Arphic-PL` (dữ liệu nét) | Thư viện hiển thị hoạt ảnh viết chữ Hán và kiểm tra thứ tự nét tương tác trên màn hình. | Có — Giữ MIT License notice & Arphic attribution. |
| `OPEN_HSK_SYLLABUS` | Danh mục khung năng lực HSK 2.0 & HSK 3.0 | Danh mục từ vựng tiêu chuẩn công bố công khai | Phân loại danh mục công cộng | Phân tách chính xác cấp độ từ vựng giữa hệ HSK 2.0 (6 cấp) và hệ HSK 3.0 (Cấp 1–6, mở rộng 7–9). | Lưu phiên bản danh mục trong bảng `dataset_versions`. |

## 2. Các nguồn tham khảo KHÔNG sao chép hàng loạt khi chưa có phép

Đối với các nguồn tham khảo học thuật như:
- **Chinese Grammar Wiki (AllSet Learning)**: Mang giấy phép *CC BY-NC-SA* (Phi thương mại). Để đảm bảo HanziGo hoàn toàn sạch bản quyền và không vướng hạn chế Non-Commercial, HanziGo **không sao chép nội dung** từ Chinese Grammar Wiki mà tự biên soạn mới hoàn toàn phần giải thích ngữ pháp, cấu trúc, ví dụ và bài tập bằng tiếng Việt (`HANZIGO_EDITORIAL`).
- **Tatoeba**: Chỉ tham khảo cấu trúc câu giao tiếp cơ bản hoặc các câu thuộc phạm vi CC0 / tự biên soạn mới để tránh lẫn các câu có điều khoản hạn chế.

## 3. Quy trình 6 bước kiểm duyệt trước khi nhập dữ liệu

Mọi bản ghi trong cơ sở dữ liệu đều đi qua quy trình kiểm tra tự động trong pipeline seed & test:
1. **Kiểm tra giấy phép (`data_licenses`)**: Xác nhận giấy phép cho phép phân phối lại (`allow_redistribution = true`).
2. **Kiểm tra quyền thương mại (`allow_commercial`)**: Đảm bảo không trộn lẫn nguồn `NC` (Non-Commercial) vào gói phân phối mặc định.
3. **Chuẩn hóa Pinyin & Thanh điệu**: Đối chiếu khớp số lượng âm tiết giữa chữ Hán và Pinyin.
4. **Kiểm duyệt ngữ nghĩa tiếng Việt (`review_status = 'verified'`)**: Không dùng bản dịch máy thô; mọi từ loại, nghĩa tiếng Việt và câu ví dụ đều được biên tập tự nhiên, sát ngữ cảnh giao tiếp và thi HSK.
5. **Gắn phiên bản Dataset (`dataset_versions`)**: Phục vụ đồng bộ cập nhật gói học offline cho người dùng.
6. **Lưu Metadata Attribution**: Truy xuất được qua endpoint `GET /api/metadata/sources` và màn hình Cài đặt / Bản quyền dữ liệu.
