# PHASE 6: Bảo mật

## Đối chiếu OWASP Top 10 (2021)

| Hạng mục | Biện pháp trong mã | Kiểm chứng bằng |
|---|---|---|
| A01 Broken Access Control | Guard 2 lớp + kiểm tra phạm vi từng tài nguyên; 404 cho nội dung không xem được; tự thăng quyền bị chặn (`assignRoles` yêu cầu USER_UPDATE phạm vi ALL); chỉ SUPER_ADMIN cấp/thu SUPER_ADMIN; luôn còn ≥ 1 Super Admin | `security.e2e`, `posts-flow.e2e`, `groups-flow.e2e`, `admin-flow.e2e` |
| A02 Cryptographic Failures | Argon2id; refresh token băm HMAC (khóa riêng); không lưu mật khẩu/token thô; secret ≥ 32 ký tự, từ chối giá trị mẫu ở production | `auth.e2e` |
| A03 Injection | Prisma tham số hóa; SQL thô chỉ dùng tagged template; định danh động chỉ từ hằng số; DTO whitelist + cấm trường lạ; làm sạch HTML bằng allow-list (`sanitize-html`) | `security.e2e` (payload SQLi/XSS), `text.spec` |
| A04 Insecure Design | Khóa tài khoản, CAPTCHA tùy chọn, rate limit theo route, giới hạn kích thước/số lượng, kiểm tra ràng buộc ở DB (CHECK/unique) | `ratelimit.e2e`, `schema.integration` |
| A05 Security Misconfiguration | Helmet, ẩn `x-powered-by`, CORS allow-list, CSP cho web, container non-root, `no-new-privileges`, Swagger tắt ở production | `security.e2e` |
| A06 Vulnerable Components | `npm audit` (fail ở high/critical), Trivy, Dependabot-ready; lockfile cần commit | CI job `security` |
| A07 Auth Failures | Khóa tài khoản, phản hồi không lộ tài khoản, xoay vòng + phát hiện tái sử dụng refresh token, thu hồi phiên khi đổi/đặt lại mật khẩu | `auth.e2e` |
| A08 Integrity Failures | Audit log append-only (trigger + thu hồi quyền); CI pin phiên bản action chính | `schema.integration` |
| A09 Logging Failures | JSON log có `requestId`; audit đầy đủ; cảnh báo ghi audit lỗi | `admin-flow.e2e` |
| A10 SSRF | API không tải URL do người dùng cung cấp (liên kết chỉ lưu và hiển thị với `rel=noopener`) | rà soát mã |

## CSRF

API dùng Bearer (trình duyệt không tự đính kèm). Hai endpoint dùng cookie (`/auth/refresh`, `/auth/logout`) yêu cầu: cookie SameSite=Strict + header `X-Requested-With: XMLHttpRequest` + `Origin` thuộc allow-list.

## Upload

Phần mở rộng thuộc allow-list **và** magic bytes khớp; tên lưu là UUID dưới `uploads/<userId>/`; chỉ đính kèm được tệp của chính mình (kiểm tra tiền tố, chống `..`); metadata lấy từ storage chứ không từ client; tải xuống bắt buộc `attachment` hoặc inline có kiểm soát (PDF/ảnh); giới hạn `MAX_UPLOAD_MB`.
Tệp OOXML chỉ được xác nhận là ZIP, **không** quét nội dung/macro. **Chưa có quét virus** (ClamAV): nên tích hợp trước khi triển khai rộng.

## Việc cần làm trước production

1. Chạy toàn bộ test và `npm audit` thật; commit lockfile.
2. Pentest độc lập (đặc biệt Socket.IO và presigned URL).
3. TLS bắt buộc (`deploy/nginx/nginx.tls.conf.example`), đổi toàn bộ secret, giới hạn mạng tới Postgres/Redis/MinIO.
4. Quét virus cho upload; backup + diễn tập khôi phục; chính sách lưu giữ audit.
5. Cân nhắc SSO/OIDC (chưa cài đặt).
