# PHASE 4: Frontend (Next.js)

Next.js 14 (App Router), TypeScript, Tailwind (biến CSS cho light/dark), TanStack Query, Zustand, Tiptap, socket.io-client, Recharts (tải động chỉ ở trang dashboard). Các thành phần UI (Button, Modal, Tabs, Toast…) tự viết trong `src/components/ui` theo phong cách shadcn, không dùng CLI shadcn.

```
src/
├── app/            # login, forgot/reset-password; (app)/… trang đăng nhập rồi mới vào; (app)/admin/…
├── components/     # ui/ (primitives), layout/ (header, sidebars, bottom nav), user-picker
├── features/posts  # composer (Tiptap), post-card, comments, report-dialog, feed, cache (cập nhật lạc quan)
├── hooks/use-paged # useInfiniteQuery + InfiniteList (skeleton / empty / error / IntersectionObserver)
├── lib/            # api (fetch + tự refresh single-flight), socket, perm, format, types
└── stores/         # auth (người dùng + trạng thái phiên), ui (toast, online, typing, composer)
```

## Điểm chính

* **Phiên:** access token chỉ nằm trong bộ nhớ; khi tải trang, layout gọi `/auth/refresh` (cookie HttpOnly) để khôi phục. 401 → refresh một lần dùng chung rồi thử lại; thất bại → về `/login?next=…` (chỉ nhận đường dẫn nội bộ).
* **Bố cục:** desktop 3 cột (menu / nội dung / widget), tablet 2 cột, mobile 1 cột + thanh điều hướng dưới + nút tạo bài nổi.
* **Trạng thái UX:** skeleton, empty, error + thử lại, toast, banner offline, `error.tsx`/`not-found`, cập nhật lạc quan cho reaction/bookmark/like bình luận.
* **Bảo mật UI:** nội dung HTML đi qua `SafeHtml` (DOMPurify) dù server đã làm sạch; CSP + header bảo mật trong `next.config.mjs`; liên kết ngoài `rel="noopener noreferrer"`. Ẩn/hiện nút theo quyền chỉ là gợi ý UI, API luôn kiểm tra lại.
* **Truy cập:** thẻ ngữ nghĩa (`article`, `nav`, `main`), `aria-label/aria-pressed/aria-expanded`, liên kết bỏ qua điều hướng, modal đóng bằng Esc và trả focus. Chưa kiểm thử với trình đọc màn hình hay audit WCAG chính thức.
* **Hiệu năng:** tách mã theo route, Recharts tải động, ảnh `loading="lazy"`; phân trang vô hạn. **Chưa có** virtualized list, tối ưu WebP/AVIF hay CDN (xem STATUS).
