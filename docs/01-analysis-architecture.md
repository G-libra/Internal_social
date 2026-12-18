# PHASE 1: Phân tích và kiến trúc

## 1. Mục tiêu và phạm vi

Nền tảng truyền thông nội bộ cho doanh nghiệp: bảng tin, bình luận/cảm xúc, nhóm, phòng ban, chat realtime, thông báo, tin tức, sự kiện, tài liệu, tìm kiếm, kiểm duyệt, quản trị và nhật ký kiểm toán. Ba nhóm người dùng chính (Super Admin, Admin/Moderator, Nhân viên) cùng hai vai trò theo ngữ cảnh (Trưởng phòng, Quản trị nhóm).

**Ngoài phạm vi bản này:** gọi video/thoại, mã hóa đầu cuối, app native (dùng responsive web), kiểm duyệt bằng AI. Xem thêm [STATUS.md](STATUS.md) cho các hạng mục chưa làm.

## 2. Yêu cầu phi chức năng (mục tiêu thiết kế)

| Nhóm | Mục tiêu |
|---|---|
| Quy mô | ~5.000 người dùng, ~1.000 đồng thời, scale ngang được (nhiều instance API) |
| Hiệu năng | p95 đọc < 300 ms; feed dùng keyset pagination + index phù hợp; không N+1 |
| Sẵn sàng | 99,5%; backup DB hằng ngày; health/readiness endpoint |
| Bảo mật | OWASP Top 10, TLS, Argon2id, rate limit, audit append-only (xem [05-security.md](05-security.md)) |
| Dữ liệu | Triển khai on-premise được; không phụ thuộc dịch vụ ngoài bắt buộc |
| Khả dụng | Responsive, dark mode, thao tác bàn phím, ARIA cho thành phần tương tác chính |

> Các con số trên là **mục tiêu thiết kế**, chưa được đo bằng tải thực tế (chưa có load test).

## 3. Kiến trúc

Modular Monolith (NestJS) + Next.js, PostgreSQL, Redis, S3-compatible storage.

```mermaid
flowchart TB
  Browser["Browser (Next.js, PWA-ready)"] --> NGINX["Nginx / Ingress (TLS)"]
  NGINX -->|"/"| WEB["web: Next.js standalone"]
  NGINX -->|"/api, /socket.io"| API
  subgraph API["api: NestJS modular monolith"]
    direction TB
    CORE["Core: Prisma, Access (RBAC+scope), Audit, Storage, Mail, Realtime, Notifications"]
    FEAT["Auth · Users · Departments · Posts · Comments · Groups · Chat · Moderation · News · Events · Documents · Bookmarks · Search · Admin · Jobs"]
  end
  API --> PG[("PostgreSQL 16: FTS + trigram")]
  API --> REDIS[("Redis: Socket.IO adapter, presence")]
  API --> S3[("MinIO / S3: files via presigned URLs")]
  API -.-> SMTP["SMTP"]
```

## 4. Quyết định kiến trúc (ADR)

| # | Vấn đề | Giải pháp | Lý do | Trade-off |
|---|---|---|---|---|
| 1 | Mức độ phân tách dịch vụ | Modular monolith, mỗi module có controller/service/dto riêng, giao tiếp qua service công khai | Triển khai/gỡ lỗi đơn giản, transaction nhất quán, vẫn tách được (Chat là ứng viên đầu) | Scale theo cả khối; giảm nhẹ bằng nhiều instance |
| 2 | Realtime nhiều instance | Socket.IO + Redis adapter; presence là khóa Redis có TTL | Có sẵn room/reconnect; đồng bộ giữa instance | Nặng hơn WebSocket thuần |
| 3 | Tìm kiếm tiếng Việt | PostgreSQL FTS (`simple` + `unaccent`) + trigram; mọi kết quả được lọc lại bằng điều kiện quyền xem | Bớt một hệ thống phải vận hành; gõ không dấu vẫn tìm được | Xếp hạng kém OpenSearch; đổi khi dữ liệu rất lớn |
| 4 | ORM | Prisma + SQL thô cho phần Prisma không biểu diễn được (CHECK, GIN, trigger, hàm) | Type-safety, migration | Cần quản lý hai nguồn migration (xem [02-database.md](02-database.md)) |
| 5 | Xác thực | Access token JWT 15 phút trong bộ nhớ (header Bearer) + refresh token ngẫu nhiên, băm HMAC trong DB, xoay vòng, cookie HttpOnly/SameSite=Strict giới hạn path `/api/v1/auth`; phát hiện tái sử dụng thì thu hồi cả chuỗi | Không có token trong localStorage (chống XSS đánh cắp); API dùng Bearer nên miễn nhiễm CSRF | Cần cùng origin (Nginx/rewrites); hai tab refresh cùng lúc có thể bị đăng xuất |
| 6 | Feed | Fan-out on read, keyset pagination `(published_at, id)`, bộ đếm phi chuẩn hóa + đối soát hằng đêm | Đơn giản, đủ cho quy mô doanh nghiệp | Tốn tính toán khi đọc |
| 7 | Mô hình quyền | RBAC lưu DB, mỗi quyền có **phạm vi** (ALL/DEPARTMENT/GROUP/OWN); quyền hiệu lực = hợp các phạm vi của mọi vai trò; DEPARTMENT/GROUP bao gồm OWN; vai trò theo ngữ cảnh (GROUP_ADMIN, DEPARTMENT_MANAGER) được cấp tự động theo dữ liệu | Khớp ma trận quyền Admin cấu hình được; chủ nhóm không cần được gán vai trò thủ công | Cache danh tính 30 giây (có `invalidate` khi đổi vai trò/trạng thái) |
| 8 | Quyền xem nội dung | Một hàm duy nhất dựng điều kiện INTERNAL / DEPARTMENT (gồm phòng con) / GROUP / CUSTOM, dùng chung cho bài viết, tin, sự kiện, tài liệu, tìm kiếm | Tránh sai lệch giữa các module; 404 thay vì 403 để không lộ sự tồn tại | Điều kiện OR phức tạp hơn; có index hỗ trợ |
| 9 | Tác vụ nền | `@nestjs/schedule` trong tiến trình + khóa advisory của PostgreSQL (chỉ một instance chạy) | Bớt hạ tầng so với BullMQ; đủ cho 3 job nhẹ | Không có retry/queue bền vững; chuyển BullMQ nếu cần |
| 10 | File | S3 API (MinIO/S3/…); tải qua API (kiểm tra đuôi + magic bytes, lưu dưới `uploads/<userId>/`), đọc qua presigned URL ngắn hạn | Không public bucket; không tin MIME của client | URL presigned dùng được bởi bất kỳ ai có link trong thời hạn |

## 5. Ma trận quyền mặc định (nguồn: `apps/api/prisma/seed/permissions.ts`)

Cấu hình được trong giao diện **Quản trị → Vai trò & Quyền** (mọi thay đổi vào Audit Log). SUPER_ADMIN cố định.

| Quyền | SUPER_ADMIN | ADMIN | MODERATOR | DEPARTMENT_MANAGER | GROUP_ADMIN | EMPLOYEE |
|---|:-:|:-:|:-:|:-:|:-:|:-:|
| `USER_VIEW` | ✅ tất cả | ✅ tất cả | 🏢 phòng ban | 🏢 phòng ban | 👥 nhóm | ✅ tất cả |
| `USER_CREATE` | ✅ tất cả | ✅ tất cả | — | — | — | — |
| `USER_UPDATE` | ✅ tất cả | ✅ tất cả | — | 🏢 phòng ban | — | 👤 của mình |
| `USER_DELETE` | ✅ tất cả | — | — | — | — | — |
| `POST_VIEW` | ✅ tất cả | ✅ tất cả | ✅ tất cả | ✅ tất cả | ✅ tất cả | ✅ tất cả |
| `POST_CREATE` | ✅ tất cả | ✅ tất cả | ✅ tất cả | ✅ tất cả | ✅ tất cả | ✅ tất cả |
| `POST_UPDATE` | ✅ tất cả | ✅ tất cả | — | 🏢 phòng ban | 👥 nhóm | 👤 của mình |
| `POST_DELETE` | ✅ tất cả | ✅ tất cả | ✅ tất cả | 🏢 phòng ban | 👥 nhóm | 👤 của mình |
| `POST_MODERATE` | ✅ tất cả | ✅ tất cả | ✅ tất cả | — | 👥 nhóm | — |
| `GROUP_CREATE` | ✅ tất cả | ✅ tất cả | ✅ tất cả | ✅ tất cả | ✅ tất cả | ✅ tất cả |
| `GROUP_UPDATE` | ✅ tất cả | ✅ tất cả | — | — | 👥 nhóm | — |
| `GROUP_DELETE` | ✅ tất cả | ✅ tất cả | — | — | 👥 nhóm | — |
| `GROUP_MANAGE_MEMBER` | ✅ tất cả | ✅ tất cả | 👥 nhóm | — | 👥 nhóm | — |
| `REPORT_VIEW` | ✅ tất cả | ✅ tất cả | ✅ tất cả | — | 👥 nhóm | — |
| `REPORT_RESOLVE` | ✅ tất cả | ✅ tất cả | ✅ tất cả | — | — | — |
| `SYSTEM_SETTING` | ✅ tất cả | — | — | — | — | — |
| `AUDIT_VIEW` | ✅ tất cả | ✅ tất cả | — | — | — | — |
| `ROLE_MANAGE` | ✅ tất cả | — | — | — | — | — |
| `DEPARTMENT_MANAGE` | ✅ tất cả | ✅ tất cả | — | 🏢 phòng ban | — | — |
| `NEWS_PUBLISH` | ✅ tất cả | ✅ tất cả | — | 🏢 phòng ban | — | — |
| `EVENT_MANAGE` | ✅ tất cả | ✅ tất cả | — | 🏢 phòng ban | 👥 nhóm | — |
| `DOCUMENT_MANAGE` | ✅ tất cả | ✅ tất cả | — | 🏢 phòng ban | 👥 nhóm | — |

Tài khoản demo: `admin@company.local` (SUPER_ADMIN), `manager@company.local` (ADMIN), `employee@company.local` (EMPLOYEE). Mật khẩu lấy từ biến `SEED_DEFAULT_PASSWORD`, không hard-code.

## 6. Màn hình đã xây dựng

Đăng nhập · Quên/Đặt lại mật khẩu · Trang chủ (bảng tin, ghim, nổi bật, widget bên phải) · Bảng tin/bản nháp · Chi tiết bài viết · Nhóm (danh sách, chi tiết, thành viên, yêu cầu, bài chờ duyệt) · Phòng ban (cây, thành viên, bài viết) · Nhân sự · Hồ sơ (bài viết, giới thiệu, theo dõi) · Tin nhắn · Thông báo · Tìm kiếm · Tin tức · Sự kiện · Tài liệu (phiên bản) · Bookmark · Cài đặt · Admin: Dashboard, Người dùng (+import CSV), Vai trò & Quyền, Kiểm duyệt, Audit Log, System Settings.

## 7. Lộ trình

| Phase | Nội dung | Trạng thái |
|---|---|---|
| 1 Analysis | Tài liệu này | Hoàn tất |
| 2 Database | Schema, migration, seed, test DB | Hoàn tất (chưa chạy thử, xem STATUS) |
| 3 Backend | 19 module, 118 endpoint | Hoàn tất (chưa biên dịch/chạy thử) |
| 4 Frontend | Các màn hình ở mục 6 | Hoàn tất (chưa biên dịch/chạy thử) |
| 5 Realtime | Chat, thông báo, presence, typing, seen | Hoàn tất (chưa chạy thử) |
| 6 Security | Rà soát + test bảo mật | Hoàn tất mức mã/test; chưa pentest |
| 7 Testing | Unit, integration, e2e API, Playwright | Đã viết; chưa chạy |
| 8 Deployment | Docker, Compose, Nginx, K8s, CI/CD | Đã viết; chưa chạy |
