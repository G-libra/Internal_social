# PHASE 2: Thiết kế cơ sở dữ liệu

Phạm vi: PostgreSQL 15+, Prisma 6.x. Nguồn sự thật gồm hai phần: `apps/api/prisma/schema.prisma` và `apps/api/prisma/manual/001_constraints_search_audit.sql` (những thứ Prisma không biểu diễn được).

## 1. Kiến trúc dữ liệu (tóm tắt)

- 36 bảng, 23 enum. Khóa chính UUID do **database** sinh (`gen_random_uuid()`), mọi mốc thời gian là `timestamptz(3)`.
- Dữ liệu được chia thành 7 cụm: Định danh và tổ chức, Nhóm, Bài viết và tương tác, Chat, Thông báo và kiểm duyệt, Tin tức/Sự kiện/Tài liệu, Hệ thống.
- Quy tắc xóa: bảng nội dung do người dùng tạo dùng **soft delete** (`deleted_at`) và khóa ngoại `RESTRICT` về người tạo. Bảng nối (follow, member, viewer...) dùng `CASCADE`.

```mermaid
erDiagram
    departments ||--o{ departments : "parent"
    departments ||--o{ users : "members"
    users ||--o{ departments : "manager"
    users ||--o{ user_roles : has
    roles ||--o{ user_roles : has
    roles ||--o{ role_permissions : has
    permissions ||--o{ role_permissions : has
    users ||--o{ refresh_tokens : has
    users ||--o{ password_reset_tokens : has
    users ||--o{ follows : "follower/followee"

    users ||--o{ groups : owns
    groups ||--o{ group_members : has
    users ||--o{ group_members : joins

    users ||--o{ posts : authors
    groups ||--o{ posts : contains
    departments ||--o{ posts : scopes
    posts ||--o{ post_media : has
    posts ||--o{ post_viewers : "CUSTOM audience"
    posts ||--o{ post_mentions : has
    posts ||--o{ post_hashtags : tagged
    hashtags ||--o{ post_hashtags : tagged
    posts ||--o{ comments : has
    comments ||--o{ comments : replies
    comments ||--o{ comment_mentions : has
    posts ||--o{ shares : has
    users ||--o{ reactions : gives
    users ||--o{ bookmarks : saves

    users ||--o{ conversations : creates
    conversations ||--o{ conversation_members : has
    conversations ||--o{ messages : has
    messages ||--o{ message_attachments : has
    messages ||--o{ messages : "reply to"

    users ||--o{ notifications : "recipient/actor"
    users ||--o{ reports : "reporter/assignee/resolver"

    users ||--o{ news : writes
    users ||--o{ events : organizes
    events ||--o{ event_participants : has
    users ||--o{ documents : uploads
    documents ||--o{ document_versions : has
    documents ||--o{ document_viewers : "CUSTOM audience"

    audit_logs }o--|| users : "no FK (by design)"
    system_settings }o--o| users : updated_by
```

`reactions`, `bookmarks`, `reports` là bảng đa hình (`target_type` + `target_id`) nên không vẽ quan hệ cứng.

## 2. Quyết định thiết kế quan trọng

| # | Vấn đề | Giải pháp | Lý do | Trade-off |
|---|---|---|---|---|
| D1 | Xác định ai xem được bài | Cột `visibility` (INTERNAL/DEPARTMENT/GROUP/CUSTOM) + `department_id`, `group_id`, bảng `post_viewers`; CHECK bắt buộc có `group_id`/`department_id` đúng mức | Ràng buộc ở DB, không chỉ ở service | Truy vấn feed phải ghép 4 điều kiện (xem mục 4) |
| D2 | Reaction/Bookmark/Report áp dụng cho nhiều loại đối tượng | Bảng đa hình + unique `(user, target_type, target_id)` | Một bảng, một index, thêm loại mới không cần bảng mới | Không có FK thật tới đối tượng; service phải kiểm tra tồn tại. Chỉ dùng soft delete nên không phát sinh dòng mồ côi |
| D3 | Đếm like/comment/share nhanh | Cột đếm phi chuẩn hóa + hàm `reconcile_counters()` chạy hằng đêm | Tránh `COUNT(*)` mỗi lần dựng feed | Phải cập nhật trong cùng transaction với thao tác gốc. Hàm đối soát là lưới an toàn, và seed dùng nó để tự kiểm tra |
| D4 | Thread bình luận | `parent_id` + `depth`, CHECK `0..2` (tối đa 3 cấp) | Truy vấn đơn giản, UI không quá sâu | Muốn sâu hơn phải đổi CHECK bằng migration (setting `comments.maxDepth` chỉ để UI đọc) |
| D5 | Tìm kiếm tiếng Việt không dấu | `tsvector` generated column (config `simple` + `immutable_unaccent`) + GIN; thêm trigram cho autocomplete | Gõ "nguyen van an" tìm được "Nguyễn Văn An"; không cần hệ thống tìm kiếm riêng | Xếp hạng kém OpenSearch (ADR-3). Cần kiểm tra `unaccent` xử lý đúng `đ` (đã có test) |
| D6 | Audit log không sửa được | Trigger chặn UPDATE/DELETE/TRUNCATE + role `app_runtime` bị thu hồi quyền + không có FK | Hai lớp bảo vệ; log còn nguyên khi user bị xóa | Chủ bảng vẫn gỡ được trigger, nên migration chạy bằng role khác role runtime. Xóa theo thời hạn lưu trữ cần quy trình riêng (xem 2.1) |
| D7 | Chat 1-1 không tạo trùng hội thoại | `conversations.direct_key = "<id nhỏ>:<id lớn>"` UNIQUE | Chặn trùng ở mức DB, kể cả khi hai bên cùng bấm gửi | Chỉ áp dụng cho DIRECT (CHECK buộc `direct_key` có đúng khi type=DIRECT) |
| D8 | Đã xem tin nhắn (seen) | `conversation_members.last_read_at` thay vì bảng đọc theo từng tin | Ghi ít, đếm chưa đọc bằng so sánh thời gian | Độ chính xác theo mili giây: hai tin cùng mili giây có thể cùng được coi là đã đọc |
| D9 | Phân quyền theo phạm vi | `role_permissions.scope` (ALL/DEPARTMENT/GROUP/OWN) | Khớp ký hiệu 🔸 trong Permission Matrix, Admin cấu hình được | Quyền hiệu lực = phạm vi rộng nhất trong các role của user; policy ở API phải cài đúng |
| D10 | Refresh token xoay vòng | `refresh_tokens` lưu **hash**, có `family_id` | Phát hiện tái sử dụng thì thu hồi cả chuỗi (ADR-5) | Thêm một bảng và job dọn token hết hạn |

### 2.1 Điều chỉnh so với Phase 1 và yêu cầu gốc

Cần nêu rõ để bạn duyệt:

1. **Không partition `audit_logs` theo tháng** (Phase 1 có nói sẽ làm). Prisma không quản lý bảng partition, và chuyển một bảng đang có dữ liệu sang partition rất tốn công. Thay vào đó dùng index BRIN theo `created_at`. Nếu cần xóa theo hạn lưu trữ, sẽ chuyển sang partition bằng migration thủ công ở giai đoạn sau, trước khi bảng lớn.
2. **Gộp `group_posts` vào `posts.group_id`**: bài trong nhóm là một bài có `group_id`, tránh hai bảng bài viết và hai luồng feed.
3. **Bổ sung 11 bảng** ngoài danh sách 25 bảng ban đầu vì chức năng bắt buộc cần: `user_roles`, `refresh_tokens`, `password_reset_tokens`, `follows`, `post_viewers`, `post_mentions`, `comment_mentions`, `message_attachments`, `news`, `document_viewers`, `system_settings`.
4. **Thêm permission** `ROLE_MANAGE` (cấu hình ma trận quyền) cùng 5 permission đã đề xuất ở Phase 1.
5. **Chia sẻ (share)** hiện chỉ là một dòng `shares` và tăng `share_count`, chưa tạo bài đăng lại. Nếu muốn "chia sẻ thành bài mới trên dòng thời gian của tôi" thì cần thêm cột `shared_post_id` ở `posts`; xin xác nhận.
6. **`system_settings`** chỉ chứa cấu hình không bí mật. Bí mật vẫn nằm trong biến môi trường.

## 3. Chiến lược index và chống N+1

| Truy vấn | Index |
|---|---|
| Feed toàn cục / nhóm / phòng ban, phân trang keyset | `posts (status, published_at DESC, id DESC)`, `(group_id, ...)`, `(department_id, ...)` |
| Bài của một người | `posts (author_id, created_at DESC, id DESC)` |
| Bình luận theo bài, theo cha | `comments (post_id, parent_id, created_at, id)`, `(parent_id, created_at, id)` |
| Reaction của một đối tượng | `reactions (target_type, target_id, type)` + unique `(user, target_type, target_id)` |
| Chat: tin mới nhất | `messages (conversation_id, created_at DESC, id DESC)` |
| Badge chưa đọc | Partial `notifications (recipient_id, created_at DESC) WHERE read_at IS NULL` |
| Hàng đợi kiểm duyệt | `reports (status, created_at DESC)` + unique một-báo-cáo-mở-mỗi-người-mỗi-đối-tượng |
| Trending hashtag | `post_hashtags (hashtag_id, created_at DESC)` |
| Tìm kiếm | GIN trên `search_vector`, GIN trigram cho tên |
| Audit | `(user_id, created_at DESC)`, `(action, created_at DESC)`, `(target_type, target_id)`, BRIN `created_at` |

**Quy tắc chống N+1 cho Phase 3** (bắt buộc khi review code):
- Danh sách bài viết lấy **một** truy vấn trang + **một** truy vấn gộp theo `post_id IN (...)` cho media, phản ứng của người xem hiện tại, bookmark. Không lặp từng bài.
- Số like/comment/share đọc từ cột đếm, không `COUNT(*)`.
- Hồ sơ tác giả nhúng bằng `include`/join có chọn cột, không gọi lẻ từng người.
- Test tích hợp đếm số truy vấn cho endpoint feed (bổ sung ở Phase 3).

## 4. Cách kiểm tra quyền xem bài (mẫu cho Phase 3)

```sql
SELECT p.*
  FROM posts p
 WHERE p.status = 'PUBLISHED' AND p.deleted_at IS NULL
   AND (p.published_at, p.id) < ($1, $2)                      -- keyset cursor
   AND ( p.visibility = 'INTERNAL'
      OR p.author_id = $3
      OR (p.visibility = 'DEPARTMENT' AND p.department_id = $4)
      OR (p.visibility = 'GROUP' AND EXISTS (
            SELECT 1 FROM group_members gm
             WHERE gm.group_id = p.group_id AND gm.user_id = $3 AND gm.status = 'ACTIVE'))
      OR (p.visibility = 'CUSTOM' AND EXISTS (
            SELECT 1 FROM post_viewers pv WHERE pv.post_id = p.id AND pv.user_id = $3)) )
 ORDER BY p.published_at DESC, p.id DESC
 LIMIT 21;                                                    -- 20 + 1 để biết còn trang sau
```

Bản này mới xử lý đúng một phòng ban; việc bao gồm phòng ban con (đệ quy) sẽ làm ở Phase 3 bằng CTE hoặc cột đường dẫn.

## 5. Dữ liệu mẫu

`npm run seed` tạo: 100 users, 10 phòng ban, 20 nhóm, 500 bài, 1.000 bình luận, 500 thông báo, 100 tài liệu, 20 sự kiện, kèm phản ứng, chia sẻ, bookmark, 12 hội thoại, 10 tin tức, 15 báo cáo, cấu hình hệ thống.

- Mật khẩu lấy từ `SEED_DEFAULT_PASSWORD` (tối thiểu 12 ký tự), **không** hard-code. Seed từ chối chạy khi `NODE_ENV=production`.
- Chạy trong **một transaction**: lỗi thì không để lại dữ liệu dở.
- Dữ liệu nhất quán: các cột đếm được tính trong bộ nhớ, rồi `reconcile_counters()` phải trả về 0, nếu không seed hủy.
- `--reset` xóa mọi bảng **trừ** `audit_logs`.
- Tài liệu mẫu có `storage_key` xác định (`seed/documents/<id>/v<n>.<ext>`) nhưng **chưa có tệp thật** trong storage. Bước đưa tệp mẫu lên MinIO sẽ làm cùng module Storage ở Phase 3; trước đó xem/tải tài liệu mẫu sẽ báo không tìm thấy. Seed chưa tạo `post_media` vì lý do tương tự.

## 6. Chạy và kiểm tra

```bash
# 1. PostgreSQL 16 (đã gồm pg_trgm và unaccent)
docker run -d --name is-pg -e POSTGRES_PASSWORD=<mat-khau> -e POSTGRES_DB=internal_social -p 5432:5432 postgres:16

# 2. Cài đặt và kiểm tra schema
cd apps/api && cp .env.example .env     # điền DATABASE_URL, SEED_DEFAULT_PASSWORD, JWT_*, STORAGE_*
npm install && npx prisma validate

# 3. Sinh hai migration ban đầu (không cần DB): 20260101000000_init + 20260101000100_constraints_search_audit
npm run db:bootstrap                    # idempotent; hãy commit thư mục prisma/migrations
npx prisma migrate deploy

# 4. Seed + test DB
npm run seed
npm run test:db

# 5. Role tối thiểu cho ứng dụng (docker compose tự chạy bước này trong service `migrate`)
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -v runtime_password=<mat-khau-runtime> -f ../../deploy/db/roles.sql
```

`db:bootstrap` dùng `prisma migrate diff --from-empty --to-schema-datamodel` để sinh SQL từ `schema.prisma`, rồi sao chép file SQL thủ công thành migration thứ hai. Nhờ đặt tên cố định nên thứ tự áp dụng luôn đúng (init trước, ràng buộc sau).

### 6.1 Rủi ro drift của Prisma (cần chú ý)

Các đối tượng trong file thủ công (CHECK, partial index, GIN, trigram, trigger, hàm) Prisma không biết tới. Khi chạy `prisma migrate dev` về sau, Prisma có thể đề nghị `DROP INDEX` một số index trong số đó. **Không chấp nhận** các lệnh DROP đó: sửa SQL migration được sinh ra trước khi áp dụng. Danh sách đối tượng thủ công: các index `*_search_idx`, `*_trgm_idx`, `notifications_unread_idx`, `reports_open_unique_idx`; các cột `search_vector` (generated). Trên production chỉ dùng `prisma migrate deploy`, vốn chỉ chạy các migration đã có. Tôi sẽ thêm bước CI kiểm tra điều này ở PHASE 8.

## 7. Trạng thái xác minh (trung thực)

Môi trường làm việc của tôi không có mạng và không có PostgreSQL, nên:

| Đã làm | Chưa làm (cần bạn chạy) |
|---|---|
| Script tự viết kiểm tra: mọi quan hệ trong `schema.prisma` có đủ hai phía, khóa ngoại trỏ tới trường tồn tại, không có kiểu lạ (36 model, 23 enum: đạt) | `prisma validate` và `prisma migrate dev` |
| Kiểm tra cú pháp TypeScript của `seed.ts`, `permissions.ts`, `corpus.ts`, test (bằng bóc kiểu của Node) | Biên dịch `tsc` đầy đủ với Prisma Client đã sinh |
| Soát tay SQL thủ công: tên bảng/cột khớp schema, tên constraint khớp test | Chạy SQL thủ công trên PostgreSQL thật |
| | `npm run seed` và `npm run test:db` |

Vì vậy hãy coi phần này là **chưa được kiểm chứng bằng thực thi**. Nếu bước nào ở mục 6 báo lỗi, gửi tôi nguyên văn lỗi, tôi sẽ sửa trước khi sang PHASE 3, đúng nguyên tắc "sửa lỗi thay vì xây tiếp trên nền sai".
Phiên bản package trong `package.json` dùng khoảng caret; hãy khóa bằng lockfile sau lần `npm install` đầu tiên. `argon2` đang ở `devDependencies` vì mới chỉ seed dùng; Phase 3 sẽ chuyển sang `dependencies`.
