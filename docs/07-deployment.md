# PHASE 8: Triển khai

## Docker Compose (on-premise / máy đơn)

```bash
cp .env.example .env        # điền mọi giá trị; tạo bí mật: openssl rand -hex 32
docker compose up -d --build
docker compose --profile tools run --rm seed     # dữ liệu demo (chỉ dev/staging)
# UI: http://localhost:8888   Swagger (nếu ENABLE_SWAGGER=1): /api/docs
```

Thứ tự khởi động: `postgres` → `migrate` (sinh migration nếu thiếu, `prisma migrate deploy`, tạo role `app_runtime` bằng `deploy/db/roles.sql`) → `api` (kết nối bằng `app_runtime`, không có quyền sửa/xóa `audit_logs`) → `web` → `nginx`. MinIO cổng 9000 phải truy cập được từ trình duyệt (URL presigned); console 9001 chỉ localhost.

**TLS:** dùng `deploy/nginx/nginx.tls.conf.example` (443 + HSTS) hoặc terminate TLS ở load balancer; đặt `TRUST_PROXY=1` và `APP_URL=https://…`.

## Kubernetes

`deploy/k8s/app.yaml` (api + web + Ingress + HPA) là bộ manifest **tham chiếu** cho môi trường có Postgres/Redis/S3 quản lý sẵn. Chạy migration như một Job/bước CI: `docker run --rm -e MIGRATOR_DATABASE_URL=… <image-api> migrate`. Cần Redis khi chạy nhiều replica (Socket.IO adapter, presence).

## CI/CD (`.github/workflows/ci.yml`)

Push/PR → build + typecheck + lint + unit (api, web) → integration (Postgres service: migrate, `test:db`, `test:e2e`, seed self-test) → Playwright full-stack (nhánh main) · song song: `npm audit`, gitleaks, Trivy → build image (đẩy GHCR ở nhánh main) → deploy qua SSH + `docker compose up -d --build` (chỉ khi biến `DEPLOY_ENABLED=true` và có secrets `DEPLOY_HOST/USER/SSH_KEY`). GitLab CI: chuyển các bước tương ứng (cùng lệnh).

## Vận hành

* Health: `GET /api/v1/health` (DB + Redis). Log JSON ra stdout (thu bằng Loki/ELK). **Chưa có** endpoint metrics Prometheus và tích hợp Sentry.
* Backup: `pg_dump` hằng ngày + sao lưu bucket; thử khôi phục định kỳ. Audit log cần chính sách lưu giữ riêng (hiện không có cơ chế xóa theo hạn).
* Nâng cấp: build image mới → service `migrate` chạy migration → rolling update `api`. Migration tương thích ngược nếu muốn zero-downtime.
