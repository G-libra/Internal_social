# Trạng thái thực tế của dự án

> **Đọc trước khi dùng.** Toàn bộ mã được viết trong môi trường **không có mạng, không có PostgreSQL, không cài được npm**. Vì vậy **chưa có dòng mã nào được biên dịch, chạy hay kiểm thử bằng thực thi**. Mọi thứ dưới đây là "viết cẩn thận và soát tĩnh", không phải "đã chạy được".

## 1. Đã xác minh gì (và bằng cách nào)

| Kiểm tra | Kết quả |
|---|---|
| `schema.prisma`: 36 model/23 enum, quan hệ đủ hai phía, khóa ngoại trỏ đúng trường (script tự viết) | Đạt |
| Backend: 347 import tương đối đều trỏ tới file tồn tại; mọi tên import có export; mọi lời gọi `this.<service>.<method>()` có định nghĩa | Đạt |
| Backend/test: delegate Prisma và tên kiểu `Prisma.*` khớp tên model | Đạt |
| Frontend: mọi import `@/…` và tên import khớp export; không còn import thừa | Đạt |
| Cú pháp TypeScript của seed, quyền, corpus, test DB (bóc kiểu bằng Node 22) | Đạt |
| YAML hợp lệ: `docker-compose.yml`, `ci.yml`, `deploy/k8s/app.yaml` | Đạt |
| Hai lỗ hổng logic phát hiện khi tự rà soát và đã sửa: chủ nhóm bị guard chặn (nay có vai trò theo ngữ cảnh); `assignRoles` cho phép tự thăng quyền (nay yêu cầu USER_UPDATE phạm vi ALL, có test hồi quy) | Đã sửa |
| `tsc`, `eslint`, `next build`, `nest build`, `prisma validate/migrate`, Jest, Vitest, Playwright, `docker build`, `docker compose up` | **Chưa chạy** |

## 2. Lần chạy đầu tiên (checklist)

```bash
# Backend
cd apps/api && cp .env.example .env            # điền DATABASE_URL, JWT_*, STORAGE_*, SEED_DEFAULT_PASSWORD
npm install                                    # tạo package-lock.json (hãy commit)
npx prisma validate && npm run db:bootstrap    # sinh migration (hãy commit)
npm run typecheck && npm test                  # unit test, không cần dịch vụ
# cần PostgreSQL đã migrate (npx prisma migrate deploy):
npm run test:db && npm run test:e2e && npm run seed

# Frontend
cd ../web && npm install && npm run typecheck && npm test && npm run build

# Toàn stack
cd ../.. && cp .env.example .env && docker compose up -d --build
```

**Khả năng cao sẽ có lỗi cần chỉnh ở lần biên dịch đầu** (đây là chỗ tôi kém chắc chắn nhất): kiểu của Prisma Client với các trường JSON/BigInt và `createMany` lồng nhau; API Tiptap/Next 14 ở vài chữ ký hàm; chi tiết `ts-jest` với `diagnostics`; việc `prisma migrate diff --from-empty` có cần `DATABASE_URL` hợp lệ hay không; phiên bản package dùng khoảng `^` chưa khóa. Hãy gửi nguyên văn lỗi, mỗi lỗi thường là sửa một vài dòng.

## 3. Đã làm so với yêu cầu gốc

Đầy đủ: đăng nhập/khóa tài khoản/quên mật khẩu · bảng tin, tạo bài (editor, ảnh/video/tệp/liên kết, mention, hashtag, nháp, ghim, tắt bình luận, 4 mức quyền xem) · reaction 6 loại, bình luận dạng thread (3 cấp), chia sẻ, bookmark, báo cáo · hồ sơ · phòng ban (cây) · nhóm (công khai/riêng tư, vai trò, yêu cầu tham gia, mời, duyệt bài) · chat 1-1 và nhóm (realtime, seen, typing, online, tệp/ảnh) · thông báo realtime · tìm kiếm toàn hệ thống có gợi ý/lọc/sắp xếp · kiểm duyệt (ẩn/xóa/cảnh cáo/đình chỉ) · tin tức (hẹn giờ/ghim/hết hạn) · sự kiện + RSVP · tài liệu + phiên bản + xem trước · hashtag trending · Admin dashboard + biểu đồ · quản lý người dùng + import CSV · RBAC có ma trận cấu hình · audit append-only · cài đặt hệ thống · seed (100/10/20/500/1.000/500/100/20) · Docker, Compose, Nginx, K8s tham chiếu, CI/CD · tài liệu và Swagger.

## 4. Chưa làm hoặc làm một phần (trung thực)

| Hạng mục (mục trong yêu cầu) | Hiện trạng |
|---|---|
| SSO, OAuth2/OIDC, LDAP/AD (§3, §4) | **Chưa cài đặt.** DB có `auth_provider`/`external_subject`; nút SSO chỉ hiện khi đặt `NEXT_PUBLIC_SSO_URL` |
| Import Excel (§16) | Chỉ CSV |
| Sinh nhật (§5) | Không làm: mô hình dữ liệu không lưu ngày sinh (quyết định về quyền riêng tư) |
| Hồ sơ: tab Photos/Documents/Activity (§9) | Chưa; có Bài viết, Giới thiệu, Người theo dõi/Đang theo dõi |
| Nhóm: tab Sự kiện/Tệp (§11); phòng ban: tài liệu/sự kiện (§10) | Chưa |
| Chat: ghi âm thoại (§12) | API nhận audio; **chưa có UI ghi âm**. Chưa có UI đổi tên/thêm/xóa thành viên nhóm chat (API có). "Đã xem" chỉ cho tin cuối của mình |
| Admin: màn hình riêng cho Bài viết/Nhóm/Báo cáo (§38) | Gộp vào Kiểm duyệt và các trang thường |
| Sửa/xóa người dùng, sửa tin/sự kiện trong UI | API có; UI mới có tạo, khóa/mở, reset MK, gán vai trò (tin/sự kiện: tạo, hủy) |
| Quyền xem CUSTOM/GROUP cho tài liệu, tin trong UI | API hỗ trợ; UI tài liệu chỉ cho Toàn công ty/Phòng ban |
| Chia sẻ thành bài đăng mới (§7) | Chỉ ghi nhận lượt chia sẻ + sao chép liên kết |
| Chọn nhóm khi tạo bài từ trang chủ (§6) | Chỉ đăng vào nhóm từ trang nhóm |
| Virtualized list, WebP/AVIF, CDN (§31) | Chưa: có lazy loading, tách mã, phân trang vô hạn, cache Redis cho presence |
| OpenSearch/Elasticsearch | Không dùng; PostgreSQL FTS (có chủ đích, ADR-3) |
| Azure Blob / adapter storage khác (§3) | Chỉ S3 API (MinIO, AWS S3, S3-gateway) |
| BullMQ (Phase 1) | Thay bằng `@nestjs/schedule` + khóa advisory (ADR-9) |
| Prometheus/Grafana/Loki/Sentry (§33) | Chỉ log JSON + health endpoint |
| Quét virus tệp tải lên | Chưa (magic bytes + allow-list) |
| Partition `audit_logs` | Hoãn (xem 02-database.md mục 2.1) |
| Thu hồi access token tức thời | Khóa/vô hiệu hóa có hiệu lực sau tối đa 30 s (cache) và token sống tối đa 15 phút; socket đang mở không bị ngắt khi khóa |
| Hiệu năng/tải thực tế (§31, NFR) | Chưa đo |
| i18n | Giao diện chỉ tiếng Việt (chuỗi viết trực tiếp, chưa tách) |
