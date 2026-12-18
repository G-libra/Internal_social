# PHASE 7: Kiểm thử

| Loại | Vị trí | Cần | Chạy |
|---|---|---|---|
| Unit backend | `apps/api/test/unit` (làm sạch XSS, magic bytes, đánh giá phạm vi quyền, phân trang) | không | `npm --prefix apps/api test` |
| Unit frontend | `apps/web/test` (api client + refresh single-flight, format, perm) | không | `npm --prefix apps/web test` |
| Integration DB | `apps/api/test/database` (CHECK, unique một phần, audit chỉ ghi thêm, tìm tiếng Việt, `reconcile_counters`) | PostgreSQL đã migrate | `npm --prefix apps/api run test:db` |
| E2E API + bảo mật | `apps/api/test/e2e` | PostgreSQL đã migrate (storage được thay bằng bản giả trong bộ nhớ) | `npm --prefix apps/api run test:e2e` |
| E2E giao diện | `apps/web/e2e` (Playwright) | toàn bộ stack + dữ liệu seed | `E2E_PASSWORD=… npm --prefix apps/web run test:e2e` |

**Các luồng chính được phủ**
Login → Tạo bài → Like → Comment → Thông báo (API và UI) · Login → Tạo nhóm → Tham gia → Đăng bài · Admin → Tạo user → Gán vai trò → Khóa · Báo cáo → Duyệt → Ẩn/Cảnh cáo/Đình chỉ.
**Bảo mật:** truy cập không xác thực, token giả/sửa/`alg:none`, phá vỡ kiểm soát truy cập (employee vào admin, IDOR chat/thông báo, tự thăng quyền), SQLi/XSS, giả mạo file, CSRF refresh, CORS, rate limit (login 10/phút, quên mật khẩu 5/phút).

Chạy e2e trên **database dùng riêng** (các test tạo dữ liệu với email `e2e-*@test.local`, không dọn lại). Test e2e API đặt `RATE_LIMIT_PER_MIN` lớn nhưng giữ giới hạn theo route.

**Chưa có:** load/performance test, kiểm thử WebSocket đa instance, kiểm thử trình đọc màn hình, kiểm thử trên thiết bị thật.
