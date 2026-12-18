# PHASE 3 và 5: Backend (NestJS) và Realtime

## Cấu trúc

```
apps/api/src
├── main.ts · app.factory.ts · app.module.ts     # bootstrap dùng chung với e2e test
├── config/env.ts                                # kiểm tra biến môi trường, fail-fast
├── common/                                      # errors, filters, interceptors, pagination, utils (text, sniff), logger, context
├── guards/                                      # jwt-auth.guard → permissions.guard (sau throttler)
├── middleware/request-id.middleware.ts
└── modules/
    ├── core/            # Global: Prisma, Redis, Settings, Access, Audit, Storage, Uploads, Mail, Presence, Realtime(+Gateway), Notifications
    ├── auth · users · departments · posts · comments · groups · chat
    ├── notifications · moderation · news · events · documents · bookmarks · search · uploads
    └── admin · jobs · health
```

Mỗi module nghiệp vụ: `*.controller.ts` (HTTP + khai báo quyền), `*.service.ts` (logic, kiểm tra phạm vi, transaction), `*.dto.ts` (class-validator), `*.module.ts`.

## Luồng một request

`Request-Id` → Helmet/CORS → **ThrottlerGuard** → **JwtAuthGuard** (xác thực, nạp danh tính + quyền từ cache 30 s, từ chối nếu tài khoản không ACTIVE) → **PermissionsGuard** (cần ít nhất một quyền khai báo bằng `@RequirePermission`) → **ValidationPipe** (whitelist, cấm trường lạ) → controller → service (kiểm tra **phạm vi** trên từng tài nguyên bằng `AccessService`) → `ResponseInterceptor` / `AllExceptionsFilter` (định dạng chuẩn, kèm `requestId`).

## Quy tắc quan trọng

* **Quyền theo phạm vi:** guard chỉ kiểm tra "có quyền ở bất kỳ phạm vi nào"; service gọi `access.can(user, code, { ownerId, departmentId, groupId })` hoặc `access.allows(...)` cho từng tài nguyên.
* **Quyền xem:** `AccessService.visibleClauses` dựng điều kiện Prisma cho INTERNAL/DEPARTMENT/GROUP/CUSTOM; tài nguyên không xem được trả **404**.
* **Bộ đếm** (reaction/comment/share/member/follower/hashtag/going) cập nhật trong cùng transaction; `reconcile_counters()` chạy 03:00 hằng ngày.
* **Không N+1:** danh sách bài viết = 1 truy vấn + 3 truy vấn gộp (`enrich`); bình luận dùng `include` có `take`; báo cáo/hội thoại dùng truy vấn gộp theo danh sách id.
* **Soft delete** cho nội dung; xóa người dùng ẩn danh hóa email/mã/điện thoại.
* **Audit:** `AuditService.log` ghi login/logout/thất bại/khóa, tạo-sửa-xóa, đổi quyền, khóa/mở khóa, kiểm duyệt, đổi cấu hình, kèm IP, user-agent, requestId. Lỗi ghi audit được log (không làm hỏng request); đổi sang fail-closed nếu chính sách yêu cầu.

## Xác thực

`POST /auth/login` → `{ accessToken, user }` + cookie `rt` (HttpOnly, SameSite=Strict, path `/api/v1/auth`). Khóa tài khoản sau 5 lần sai (15 phút; cấu hình trong `system_settings`), CAPTCHA (Cloudflare Turnstile) từ lần sai thứ 3 **nếu** đặt `CAPTCHA_SECRET`. Phản hồi sai thông tin không phân biệt email tồn tại hay không và cân bằng thời gian xử lý. Quên mật khẩu: token ngẫu nhiên băm HMAC, hạn 30 phút, một lần dùng, thu hồi mọi phiên khi đặt lại.

## Realtime

Xem bảng sự kiện cuối [api-reference.md](api-reference.md). Người dùng vào room `user:<id>` khi kết nối bằng access token; server đẩy `message:new`, `notification:new`… tới room của từng người nhận. Presence là khóa Redis `presence:u:<id>` (TTL 90 s, client ping 30 s); không có Redis thì chạy bộ nhớ (một instance). Token hết hạn khi socket đang mở: socket được giữ đến khi ngắt; client kết nối lại bằng token mới.

## Tác vụ nền

`publishScheduledNews` (mỗi phút), `reconcileCounters` (03:00), `cleanupTokens` (hằng giờ); khóa `pg_try_advisory_xact_lock` để chỉ một instance chạy. Tắt bằng `DISABLE_JOBS=1`.
