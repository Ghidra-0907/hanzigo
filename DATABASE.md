# Thiết Kế Cơ Sở Dữ Liệu HanziGo (DATABASE)

## 1. Nguyên tắc thiết kế

1. **Chống trùng lặp từ vựng tuyệt đối**: Một từ tiếng Trung (ví dụ `你好` - `nǐ hǎo`) chỉ tồn tại một lần trong bảng `vocabulary`. Việc phân loại từ đó vào HSK 2.0 Cấp 1 hay HSK 3.0 Cấp 1 (hoặc một từ thuộc HSK 2.0 Cấp 3 nhưng chuyển sang HSK 3.0 Cấp 2) được quản lý bởi bảng liên kết `vocabulary_hsk_mappings`.
2. **Hỗ trợ mở rộng HSK 1–9**: Cột `hsk_level` cho phép giá trị nguyên `1..9` (`CHECK (hsk_level BETWEEN 1 AND 9)`).
3. **Truy xuất nguồn gốc & Bản quyền**: Mọi từ vựng, câu ví dụ, dữ liệu nét chữ Hán và tệp âm thanh đều tham chiếu tới `data_sources`, `data_licenses` và `dataset_versions`.
4. **Tương thích kép PostgreSQL & SQLite**: Thư mục `apps/api/migrations/postgres/` và `apps/api/migrations/sqlite/` cung cấp DDL chuẩn hóa tương ứng cho cả hai hệ quản trị CSDL.

## 2. Sơ đồ quan hệ thực thể (ERD)

```mermaid
erDiagram
    users ||--o{ learning_progress : tracks
    users ||--o{ review_schedule : schedules
    users ||--o{ user_favorites : saves
    users ||--o{ custom_decks : creates
    users ||--o{ exam_attempts : submits

    data_licenses ||--o{ data_sources : governs
    data_sources ||--o{ dataset_versions : versions
    data_sources ||--o{ vocabulary : attributes
    data_sources ||--o{ characters : attributes

    vocabulary ||--|{ vocabulary_hsk_mappings : maps_to_hsk
    vocabulary ||--|{ vocabulary_meanings : defines
    vocabulary ||--o{ examples : illustrates
    audio ||--o{ vocabulary : pronounces
    audio ||--o{ examples : pronounces

    lessons ||--|{ lesson_items : contains
    exercises ||--|{ questions : includes
    questions ||--|{ answers : offers
```

## 3. Danh mục các bảng chính

| Nhóm | Tên bảng | Mô tả chức năng |
|---|---|---|
| **Bản quyền & Nguồn** | `data_licenses` | Lưu mã giấy phép (`CC-BY-SA-4.0`, `MIT`, `LGPL-2.1`, `Arphic-PL`), điều khoản attribution & ShareAlike. |
| | `data_sources` | Lưu nguồn dữ liệu gốc (CC-CEDICT, Make Me a Hanzi, HanziGo Editorial Team, v.v.), URL và quyền thương mại/phân phối. |
| | `dataset_versions` | Lưu lịch sử phiên bản gói dữ liệu phục vụ kiểm duyệt và đồng bộ offline. |
| **Người dùng** | `users` | Thông tin tài khoản, email, mật khẩu băm `scrypt`, tên hiển thị, mục tiêu HSK, phiên bản HSK ưu tiên (`2.0` / `3.0`), chuỗi ngày học (`streak_days`). |
| **Ngôn ngữ & Từ điển** | `vocabulary` | Từ vựng gốc không trùng lặp: `simplified`, `traditional`, `pinyin`, `pinyin_plain`, `pinyin_numbered`, `tones`, `audio_id`, `source_id`, `review_status`. |
| | `vocabulary_hsk_mappings` | Ánh xạ nhiều-nhiều giữa `vocabulary` với `(hsk_version, hsk_level)` và chủ đề cấp độ. |
| | `vocabulary_meanings` | Nghĩa tiếng Việt (đã biên tập), nghĩa tiếng Anh bổ trợ, từ loại (`part_of_speech`), ghi chú ngữ cảnh. |
| | `characters` | Dữ liệu chữ Hán đơn: bộ thủ (`radical`), số nét (`stroke_count`), thứ tự nét & đường dẫn SVG (`strokes_json`, `medians_json`) cho tính năng Luyện viết. |
| | `grammar` | Điểm ngữ pháp theo cấp & phiên bản HSK: giải thích tiếng Việt, cấu trúc, cách dùng, lỗi thường gặp. |
| | `examples` | Câu ví dụ tiếng Trung kèm Pinyin, bản dịch tiếng Việt, liên kết với từ vựng hoặc ngữ pháp. |
| | `audio` | Metadata tệp phát âm (đường dẫn OGG/MP3/WAV, giọng đọc, thời lượng, transcript, nguồn). |
| **Nội dung kỹ năng** | `reading_passages` | Đoạn văn đọc hiểu theo cấp HSK, cấu trúc từng câu kèm Pinyin và bản dịch tiếng Việt. |
| | `dialogues` & `dialogue_turns` | Hội thoại thực tế phân vai theo chủ đề, từng lượt lời có Pinyin, nghĩa tiếng Việt và audio. |
| | `lessons` | Bài học thuộc 1 trong 8 phân mục (`vocabulary`, `grammar`, `listening`, `speaking`, `reading`, `writing`, `dialogue`, `test`) của từng `(hsk_version, hsk_level)`. |
| | `lesson_items` | Liên kết có thứ tự giữa bài học và các đơn vị kiến thức. |
| | `exercises`, `questions`, `answers` | Hệ thống bài tập điền từ, nghe hiểu, đọc hiểu, kiểm tra bài/cấp và đề thi thử HSK. |
| **Học tập & Đồng bộ** | `learning_progress` | Tiến độ hoàn thành bài học, điểm số, thời gian học, `client_mutation_id` chống ghi đè khi đồng bộ. |
| | `review_schedule` | Trạng thái SRS của từng từ/thẻ: `ease_factor`, `interval_days`, `repetitions`, `lapses`, `next_review_at`, `memory_retention`. |
| | `user_favorites` | Danh sách từ vựng, ngữ pháp, bài học yêu thích của người học. |
| | `custom_decks`, `custom_deck_cards` | Bộ thẻ Flashcard tự tạo của người dùng. |
| | `study_sessions`, `exam_attempts`, `writing_attempts`, `search_history` | Lịch sử thời gian học mỗi ngày, lịch sử thi thử, kết quả luyện viết chữ Hán và lịch sử tra từ điển. |

## 4. Chỉ mục (Indexes) tối ưu hiệu năng

- `idx_vocab_simplified`, `idx_vocab_pinyin_plain`, `idx_vocab_pinyin_numbered`: Tăng tốc tìm kiếm từ điển tức thời (`< 5ms`).
- `idx_vocab_meanings_vi`: Tối ưu tra cứu theo nghĩa tiếng Việt.
- `idx_vocab_hsk_ver_lvl (hsk_version, hsk_level)`: Lọc nhanh danh sách từ theo đúng hệ HSK 2.0 hoặc HSK 3.0.
- `idx_lessons_hsk_cat (hsk_version, hsk_level, category)`: Truy xuất nhanh 8 phân mục học tập của từng cấp.
- `idx_review_due (user_id, next_review_at)`: Truy xuất danh sách thẻ SRS cần ôn trong ngày.
