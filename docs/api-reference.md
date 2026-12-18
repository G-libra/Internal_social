# API Reference

Generated from the controllers (`apps/api/src/modules/**/*.controller.ts`). Interactive docs: Swagger UI at `/api/docs` (enable with `ENABLE_SWAGGER=1` in production).

**Conventions** — base path `/api/v1`; `Authorization: Bearer <accessToken>`; success `{ "success": true, "data": …, "message": "Success", "requestId": "…" }`; error `{ "success": false, "error": { "code", "message", "details": [], "requestId" } }`.
Lists use **keyset pagination**: `?limit=20&cursor=<id>` → `{ items, pageInfo: { nextCursor, hasMore } }` (admin tables use `?page=&pageSize=` and return `total`).

Auth column: `public` = no token; `login` = any signed-in user (resource-level checks still apply); otherwise the route needs **at least one** of the listed permissions (the service then enforces the permission *scope* on the specific resource).

| Error code | HTTP |
|---|---|
| VALIDATION_ERROR | 400 |
| UNAUTHENTICATED / INVALID_CREDENTIALS | 401 |
| FORBIDDEN / CSRF_REJECTED / ACCOUNT_LOCKED / ACCOUNT_DISABLED / COMMENTS_DISABLED | 403 |
| NOT_FOUND | 404 |
| CONFLICT / EVENT_FULL | 409 |
| PAYLOAD_TOO_LARGE | 413 |
| RATE_LIMITED | 429 |
| INTERNAL_ERROR | 500 |


## admin

| Method | Path | Auth |
|---|---|---|
| GET | `/api/v1/admin/stats` | USER_CREATE, USER_UPDATE, REPORT_RESOLVE, AUDIT_VIEW |
| GET | `/api/v1/admin/users` | USER_CREATE, USER_UPDATE |
| GET | `/api/v1/admin/audit-logs` | AUDIT_VIEW |
| GET | `/api/v1/admin/roles` | ROLE_MANAGE |
| PUT | `/api/v1/admin/roles/:id/permissions` | ROLE_MANAGE |
| GET | `/api/v1/admin/settings` | SYSTEM_SETTING |
| PATCH | `/api/v1/admin/settings` | SYSTEM_SETTING |

## auth

| Method | Path | Auth |
|---|---|---|
| POST | `/api/v1/auth/login` | public |
| POST | `/api/v1/auth/refresh` | public |
| POST | `/api/v1/auth/logout` | public |
| POST | `/api/v1/auth/forgot-password` | public |
| POST | `/api/v1/auth/reset-password` | public |
| GET | `/api/v1/auth/me` | login |
| POST | `/api/v1/auth/change-password` | login |

## bookmarks

| Method | Path | Auth |
|---|---|---|
| GET | `/api/v1/bookmarks` | login |
| POST | `/api/v1/bookmarks` | login |
| DELETE | `/api/v1/bookmarks` | login |

## chat

| Method | Path | Auth |
|---|---|---|
| GET | `/api/v1/conversations` | login |
| POST | `/api/v1/conversations` | login |
| GET | `/api/v1/conversations/:id` | login |
| PATCH | `/api/v1/conversations/:id` | login |
| POST | `/api/v1/conversations/:id/members` | login |
| DELETE | `/api/v1/conversations/:id/members/:userId` | login |
| GET | `/api/v1/conversations/:id/messages` | login |
| POST | `/api/v1/conversations/:id/messages` | login |
| POST | `/api/v1/conversations/:id/read` | login |
| DELETE | `/api/v1/messages/:id` | login |
| GET | `/api/v1/presence/online` | login |

## comments

| Method | Path | Auth |
|---|---|---|
| GET | `/api/v1/posts/:postId/comments` | POST_VIEW |
| POST | `/api/v1/posts/:postId/comments` | POST_VIEW |
| GET | `/api/v1/comments/:id/replies` | POST_VIEW |
| PATCH | `/api/v1/comments/:id` | POST_VIEW |
| DELETE | `/api/v1/comments/:id` | POST_VIEW |
| PUT | `/api/v1/comments/:id/reaction` | POST_VIEW |
| DELETE | `/api/v1/comments/:id/reaction` | POST_VIEW |

## departments

| Method | Path | Auth |
|---|---|---|
| GET | `/api/v1/departments/tree` | login |
| GET | `/api/v1/departments/:id` | login |
| POST | `/api/v1/departments` | DEPARTMENT_MANAGE |
| PATCH | `/api/v1/departments/:id` | DEPARTMENT_MANAGE |
| DELETE | `/api/v1/departments/:id` | DEPARTMENT_MANAGE |

## documents

| Method | Path | Auth |
|---|---|---|
| GET | `/api/v1/documents` | login |
| POST | `/api/v1/documents` | DOCUMENT_MANAGE |
| GET | `/api/v1/documents/:id` | login |
| POST | `/api/v1/documents/:id/versions` | DOCUMENT_MANAGE |
| GET | `/api/v1/documents/:id/download` | login |
| GET | `/api/v1/documents/:id/preview` | login |
| DELETE | `/api/v1/documents/:id` | DOCUMENT_MANAGE |

## events

| Method | Path | Auth |
|---|---|---|
| GET | `/api/v1/events` | login |
| POST | `/api/v1/events` | EVENT_MANAGE |
| GET | `/api/v1/events/:id` | login |
| PATCH | `/api/v1/events/:id` | EVENT_MANAGE |
| DELETE | `/api/v1/events/:id` | EVENT_MANAGE |
| GET | `/api/v1/events/:id/participants` | login |
| PUT | `/api/v1/events/:id/rsvp` | login |

## groups

| Method | Path | Auth |
|---|---|---|
| GET | `/api/v1/groups` | login |
| POST | `/api/v1/groups` | GROUP_CREATE |
| GET | `/api/v1/groups/:id` | login |
| PATCH | `/api/v1/groups/:id` | GROUP_UPDATE |
| DELETE | `/api/v1/groups/:id` | GROUP_DELETE |
| GET | `/api/v1/groups/:id/members` | login |
| POST | `/api/v1/groups/:id/join` | login |
| DELETE | `/api/v1/groups/:id/members/me` | login |
| PATCH | `/api/v1/groups/:id/join-requests/:userId` | GROUP_MANAGE_MEMBER |
| POST | `/api/v1/groups/:id/invitations` | GROUP_MANAGE_MEMBER |
| POST | `/api/v1/groups/:id/invitations/accept` | login |
| DELETE | `/api/v1/groups/:id/invitations` | login |
| DELETE | `/api/v1/groups/:id/members/:userId` | GROUP_MANAGE_MEMBER |
| PUT | `/api/v1/groups/:id/members/:userId/role` | GROUP_UPDATE |

## health

| Method | Path | Auth |
|---|---|---|
| GET | `/api/v1/health` | public |

## moderation

| Method | Path | Auth |
|---|---|---|
| POST | `/api/v1/reports` | login |
| GET | `/api/v1/reports` | REPORT_VIEW |
| GET | `/api/v1/reports/:id` | REPORT_VIEW |
| PATCH | `/api/v1/reports/:id/assign` | REPORT_VIEW |
| PATCH | `/api/v1/reports/:id/resolve` | REPORT_RESOLVE |

## news

| Method | Path | Auth |
|---|---|---|
| GET | `/api/v1/news` | login |
| GET | `/api/v1/news/manage` | NEWS_PUBLISH |
| GET | `/api/v1/news/:id` | login |
| POST | `/api/v1/news` | NEWS_PUBLISH |
| PATCH | `/api/v1/news/:id` | NEWS_PUBLISH |
| DELETE | `/api/v1/news/:id` | NEWS_PUBLISH |

## notifications

| Method | Path | Auth |
|---|---|---|
| GET | `/api/v1/notifications` | login |
| GET | `/api/v1/notifications/unread-count` | login |
| PATCH | `/api/v1/notifications/read-all` | login |
| PATCH | `/api/v1/notifications/:id/read` | login |

## posts

| Method | Path | Auth |
|---|---|---|
| GET | `/api/v1/posts` | POST_VIEW |
| GET | `/api/v1/posts/pinned` | POST_VIEW |
| GET | `/api/v1/posts/featured` | POST_VIEW |
| POST | `/api/v1/posts` | POST_CREATE |
| GET | `/api/v1/posts/:id` | POST_VIEW |
| PATCH | `/api/v1/posts/:id` | POST_UPDATE |
| DELETE | `/api/v1/posts/:id` | POST_DELETE |
| POST | `/api/v1/posts/:id/pin` | POST_MODERATE |
| DELETE | `/api/v1/posts/:id/pin` | POST_MODERATE |
| POST | `/api/v1/posts/:id/approve` | POST_MODERATE |
| PUT | `/api/v1/posts/:id/reaction` | POST_VIEW |
| DELETE | `/api/v1/posts/:id/reaction` | POST_VIEW |
| GET | `/api/v1/posts/:id/reactions` | POST_VIEW |
| POST | `/api/v1/posts/:id/share` | POST_VIEW |

## search

| Method | Path | Auth |
|---|---|---|
| GET | `/api/v1/search` | login |
| GET | `/api/v1/search/suggest` | login |
| GET | `/api/v1/hashtags/trending` | login |

## uploads

| Method | Path | Auth |
|---|---|---|
| POST | `/api/v1/uploads` | login |

## users

| Method | Path | Auth |
|---|---|---|
| GET | `/api/v1/users` | USER_VIEW |
| POST | `/api/v1/users` | USER_CREATE |
| POST | `/api/v1/users/import` | USER_CREATE |
| GET | `/api/v1/users/new` | USER_VIEW |
| GET | `/api/v1/users/:id` | USER_VIEW |
| PATCH | `/api/v1/users/:id` | USER_UPDATE |
| DELETE | `/api/v1/users/:id` | USER_DELETE |
| POST | `/api/v1/users/:id/lock` | USER_UPDATE |
| POST | `/api/v1/users/:id/unlock` | USER_UPDATE |
| POST | `/api/v1/users/:id/disable` | USER_UPDATE |
| POST | `/api/v1/users/:id/reset-password` | USER_UPDATE |
| PUT | `/api/v1/users/:id/roles` | USER_UPDATE |
| POST | `/api/v1/users/:id/follow` | login |
| DELETE | `/api/v1/users/:id/follow` | login |
| GET | `/api/v1/users/:id/followers` | USER_VIEW |
| GET | `/api/v1/users/:id/following` | USER_VIEW |

## Realtime (Socket.IO, path `/socket.io`)

Handshake: `io({ auth: { token: <accessToken> } })`. Each user joins room `user:<id>`.

| Direction | Event | Payload |
|---|---|---|
| client → server | `typing:start`, `typing:stop` | `{ conversationId }` |
| client → server | `presence:ping` | – (every 30 s keeps presence alive; TTL 90 s) |
| server → client | `message:new` | message view |
| server → client | `message:seen` | `{ conversationId, userId, at }` |
| server → client | `message:deleted` | `{ conversationId, messageId }` |
| server → client | `typing:update` | `{ conversationId, userId, typing }` |
| server → client | `presence:update` | `{ userId, online }` |
| server → client | `notification:new` | `{ notification, unreadCount }` |
| server → client | `notification:refresh`, `news:new` | hints to refetch |
| server → client | `conversation:removed` | `{ conversationId }` |
