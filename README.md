# Mạng xã hội nội bộ (Internal Social Network)

Nền tảng truyền thông nội bộ cho doanh nghiệp: bảng tin, nhóm, phòng ban, chat realtime, thông báo, tin tức, sự kiện, tài liệu, tìm kiếm, kiểm duyệt, quản trị và audit.

> ⚠️ **Mã chưa được biên dịch hay chạy thử** (môi trường tạo ra nó không có mạng/PostgreSQL). Đọc [docs/STATUS.md](docs/STATUS.md) trước, rồi làm theo checklist "lần chạy đầu tiên".

| Thành phần | Công nghệ |
|---|---|
| `apps/web` | Next.js 14, TypeScript, Tailwind, TanStack Query, Zustand, Tiptap, socket.io-client, Recharts |
| `apps/api` | NestJS 10, TypeScript, Prisma 6, PostgreSQL 16, Socket.IO (+Redis adapter), S3 API (MinIO) |
| Hạ tầng | Docker Compose, Nginx, Kubernetes (tham chiếu), GitHub Actions |

## Chạy nhanh bằng Docker

```bash
cp .env.example .env                 # điền MỌI giá trị (openssl rand -hex 32 cho bí mật)
docker compose up -d --build         # postgres → migrate → api → web → nginx
docker compose --profile tools run --rm seed    # dữ liệu demo (không dùng cho production)
open http://localhost:8888
```

Tài khoản demo (mật khẩu = `SEED_DEFAULT_PASSWORD` bạn đặt): `admin@company.local` (Super Admin), `manager@company.local` (Admin), `employee@company.local` (Nhân viên).

## Chạy phát triển (không Docker cho app)

```bash
docker compose up -d postgres redis minio minio-init     # hạ tầng
cd apps/api && cp .env.example .env && npm install && npm run db:bootstrap && npx prisma migrate deploy && npm run seed && npm run start:dev
cd apps/web && cp .env.example .env && npm install && npm run dev      # http://localhost:3000 (proxy /api → :4000)
```

## Cấu trúc

```
apps/api      NestJS API (prisma/ schema + migration thủ công + seed; src/ modules; test/ unit, db, e2e)
apps/web      Next.js UI (src/app, features, components, lib; test/ vitest; e2e/ Playwright)
deploy/       db/roles.sql (role tối thiểu), nginx/, k8s/
docs/         tài liệu (xem dưới)
.github/      CI/CD
```

## Tài liệu

| File | Nội dung |
|---|---|
| [docs/STATUS.md](docs/STATUS.md) | **Trạng thái thực tế**, những gì chưa làm, checklist chạy lần đầu |
| [docs/01-analysis-architecture.md](docs/01-analysis-architecture.md) | Phân tích, kiến trúc, ADR, ma trận quyền, lộ trình |
| [docs/02-database.md](docs/02-database.md) | ERD, quyết định schema, index, migration, seed |
| [docs/03-backend.md](docs/03-backend.md) | Backend, luồng request, xác thực, realtime, job |
| [docs/api-reference.md](docs/api-reference.md) | 118 endpoint (sinh từ mã) + sự kiện Socket.IO + mã lỗi |
| [docs/04-frontend.md](docs/04-frontend.md) | Frontend, phiên đăng nhập, UX, truy cập |
| [docs/05-security.md](docs/05-security.md) | Đối chiếu OWASP, CSRF, upload, việc cần làm trước production |
| [docs/06-testing.md](docs/06-testing.md) | Chiến lược và cách chạy test |
| [docs/07-deployment.md](docs/07-deployment.md) | Docker, TLS, Kubernetes, CI/CD, vận hành |

Swagger UI: `/api/docs` (bật bằng `ENABLE_SWAGGER=1` ở production).

## Biến môi trường chính

Xem `.env.example` (gốc, cho Compose) và `apps/api/.env.example`, `apps/web/.env.example`. Bí mật thật không được commit; seed từ chối chạy khi `NODE_ENV=production` và không có mật khẩu mặc định cố định trong mã.
