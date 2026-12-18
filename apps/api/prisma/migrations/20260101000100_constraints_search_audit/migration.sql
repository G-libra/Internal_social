-- =============================================================================
-- Manual migration 001: objects Prisma cannot express.
-- Apply AFTER the Prisma-generated "init" migration, as its own migration:
--
--   npx prisma migrate dev --create-only --name constraints_search_audit
--   (paste this file's content into the generated migration.sql, then)
--   npx prisma migrate dev
--
-- Contents
--   1. Extensions + immutable_unaccent()
--   2. CHECK constraints (data integrity)
--   3. Partial / unique-partial indexes
--   4. Full-text search (generated tsvector + GIN) and trigram indexes
--   5. audit_logs append-only protection
--   6. reconcile_counters() for denormalized counters
-- Requires PostgreSQL 15+ (gen_random_uuid() built in, generated columns).
-- =============================================================================

-- 1. Extensions -------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;

-- unaccent() is only STABLE; index/generated-column expressions need IMMUTABLE.
-- Pinning the dictionary makes the wrapper safe to mark IMMUTABLE.
CREATE OR REPLACE FUNCTION immutable_unaccent(text)
RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
AS $$ SELECT public.unaccent('public.unaccent'::regdictionary, $1) $$;

-- 2. CHECK constraints ------------------------------------------------------
ALTER TABLE users
  ADD CONSTRAINT users_email_lower_chk   CHECK (email = lower(email)),
  ADD CONSTRAINT users_counters_chk      CHECK (follower_count >= 0 AND following_count >= 0 AND failed_login_count >= 0),
  ADD CONSTRAINT users_employee_id_chk   CHECK (char_length(btrim(employee_id)) > 0);

ALTER TABLE departments
  ADD CONSTRAINT departments_no_self_parent_chk CHECK (parent_id IS NULL OR parent_id <> id);

ALTER TABLE follows
  ADD CONSTRAINT follows_no_self_chk CHECK (follower_id <> followee_id);

ALTER TABLE groups
  ADD CONSTRAINT groups_member_count_chk CHECK (member_count >= 0);

ALTER TABLE posts
  ADD CONSTRAINT posts_visibility_group_chk      CHECK (visibility <> 'GROUP'      OR group_id      IS NOT NULL),
  ADD CONSTRAINT posts_visibility_department_chk CHECK (visibility <> 'DEPARTMENT' OR department_id IS NOT NULL),
  ADD CONSTRAINT posts_published_at_chk          CHECK (status <> 'PUBLISHED' OR published_at IS NOT NULL),
  ADD CONSTRAINT posts_counters_chk              CHECK (reaction_count >= 0 AND comment_count >= 0 AND share_count >= 0),
  ADD CONSTRAINT posts_pinned_chk                CHECK (is_pinned = (pinned_at IS NOT NULL));

ALTER TABLE post_media
  ADD CONSTRAINT post_media_source_chk CHECK (
    (type = 'LINK' AND url IS NOT NULL) OR (type <> 'LINK' AND storage_key IS NOT NULL)
  ),
  ADD CONSTRAINT post_media_size_chk CHECK (size_bytes IS NULL OR size_bytes >= 0);

ALTER TABLE comments
  ADD CONSTRAINT comments_depth_chk     CHECK (depth BETWEEN 0 AND 2),
  ADD CONSTRAINT comments_parent_chk    CHECK ((parent_id IS NULL) = (depth = 0)),
  ADD CONSTRAINT comments_content_chk   CHECK (char_length(btrim(content)) > 0),
  ADD CONSTRAINT comments_counters_chk  CHECK (reaction_count >= 0 AND reply_count >= 0);

ALTER TABLE conversations
  ADD CONSTRAINT conversations_direct_key_chk CHECK ((type = 'DIRECT') = (direct_key IS NOT NULL));

ALTER TABLE messages
  ADD CONSTRAINT messages_text_content_chk CHECK (
    type <> 'TEXT' OR (content IS NOT NULL AND char_length(btrim(content)) > 0)
  );

ALTER TABLE reports
  ADD CONSTRAINT reports_resolution_chk CHECK (
    status NOT IN ('RESOLVED', 'DISMISSED')
    OR (resolved_by_id IS NOT NULL AND resolved_at IS NOT NULL AND action_taken IS NOT NULL)
  );

ALTER TABLE news
  ADD CONSTRAINT news_expiry_chk CHECK (expires_at IS NULL OR publish_at IS NULL OR expires_at > publish_at),
  ADD CONSTRAINT news_view_count_chk CHECK (view_count >= 0);

ALTER TABLE events
  ADD CONSTRAINT events_time_chk     CHECK (end_at >= start_at),
  ADD CONSTRAINT events_capacity_chk CHECK (capacity IS NULL OR capacity > 0),
  ADD CONSTRAINT events_going_chk    CHECK (going_count >= 0);

ALTER TABLE documents
  ADD CONSTRAINT documents_version_chk  CHECK (current_version >= 1),
  ADD CONSTRAINT documents_download_chk CHECK (download_count >= 0);

ALTER TABLE document_versions
  ADD CONSTRAINT document_versions_version_chk CHECK (version >= 1),
  ADD CONSTRAINT document_versions_size_chk    CHECK (size_bytes >= 0);

ALTER TABLE hashtags
  ADD CONSTRAINT hashtags_name_chk CHECK (name = lower(name) AND char_length(name) > 0),
  ADD CONSTRAINT hashtags_count_chk CHECK (post_count >= 0);

-- 3. Partial indexes --------------------------------------------------------
-- Unread badge / "mark all as read" only touch unread rows: keep that index tiny.
CREATE INDEX notifications_unread_idx
  ON notifications (recipient_id, created_at DESC)
  WHERE read_at IS NULL;

-- A user may have only ONE open report per target; they can re-report after resolution.
CREATE UNIQUE INDEX reports_open_unique_idx
  ON reports (reporter_id, target_type, target_id)
  WHERE status IN ('OPEN', 'IN_REVIEW');

-- 4. Full-text search + trigram ---------------------------------------------
-- 'simple' config + unaccent => accent-insensitive Vietnamese search
-- ("nguyen van an" matches "Nguyễn Văn An"). Weight A = title/name, B = body.
-- The Unsupported tsvector columns Prisma created are replaced by generated ones.

ALTER TABLE users DROP COLUMN search_vector;
ALTER TABLE users ADD COLUMN search_vector tsvector GENERATED ALWAYS AS (
  setweight(to_tsvector('simple', immutable_unaccent(coalesce(full_name, ''))), 'A') ||
  setweight(to_tsvector('simple', immutable_unaccent(coalesce(employee_id, '') || ' ' || coalesce(position, ''))), 'B')
) STORED;
CREATE INDEX users_search_idx ON users USING GIN (search_vector);
CREATE INDEX users_full_name_trgm_idx ON users USING GIN (immutable_unaccent(lower(full_name)) gin_trgm_ops);

ALTER TABLE departments DROP COLUMN search_vector;
ALTER TABLE departments ADD COLUMN search_vector tsvector GENERATED ALWAYS AS (
  setweight(to_tsvector('simple', immutable_unaccent(coalesce(name, ''))), 'A') ||
  setweight(to_tsvector('simple', immutable_unaccent(coalesce(code, '') || ' ' || coalesce(description, ''))), 'B')
) STORED;
CREATE INDEX departments_search_idx ON departments USING GIN (search_vector);
CREATE INDEX departments_name_trgm_idx ON departments USING GIN (immutable_unaccent(lower(name)) gin_trgm_ops);

ALTER TABLE groups DROP COLUMN search_vector;
ALTER TABLE groups ADD COLUMN search_vector tsvector GENERATED ALWAYS AS (
  setweight(to_tsvector('simple', immutable_unaccent(coalesce(name, ''))), 'A') ||
  setweight(to_tsvector('simple', immutable_unaccent(coalesce(description, ''))), 'B')
) STORED;
CREATE INDEX groups_search_idx ON groups USING GIN (search_vector);
CREATE INDEX groups_name_trgm_idx ON groups USING GIN (immutable_unaccent(lower(name)) gin_trgm_ops);

ALTER TABLE posts DROP COLUMN search_vector;
ALTER TABLE posts ADD COLUMN search_vector tsvector GENERATED ALWAYS AS (
  setweight(to_tsvector('simple', immutable_unaccent(coalesce(title, ''))), 'A') ||
  setweight(to_tsvector('simple', immutable_unaccent(coalesce(content_text, ''))), 'B')
) STORED;
CREATE INDEX posts_search_idx ON posts USING GIN (search_vector);

ALTER TABLE news DROP COLUMN search_vector;
ALTER TABLE news ADD COLUMN search_vector tsvector GENERATED ALWAYS AS (
  setweight(to_tsvector('simple', immutable_unaccent(coalesce(title, ''))), 'A') ||
  setweight(to_tsvector('simple', immutable_unaccent(coalesce(summary, ''))), 'B')
) STORED;
CREATE INDEX news_search_idx ON news USING GIN (search_vector);

ALTER TABLE documents DROP COLUMN search_vector;
ALTER TABLE documents ADD COLUMN search_vector tsvector GENERATED ALWAYS AS (
  setweight(to_tsvector('simple', immutable_unaccent(coalesce(title, ''))), 'A') ||
  setweight(to_tsvector('simple', immutable_unaccent(coalesce(description, ''))), 'B')
) STORED;
CREATE INDEX documents_search_idx ON documents USING GIN (search_vector);
CREATE INDEX documents_title_trgm_idx ON documents USING GIN (immutable_unaccent(lower(title)) gin_trgm_ops);

-- Hashtag autocomplete (prefix / fuzzy)
CREATE INDEX hashtags_name_trgm_idx ON hashtags USING GIN (name gin_trgm_ops);

-- 5. audit_logs: append-only ------------------------------------------------
-- Defence in depth: this trigger + REVOKE UPDATE/DELETE/TRUNCATE from the runtime
-- role (deploy/db/roles.sql). A table owner could still drop the trigger, which is
-- why migrations run under a different, non-runtime role.
CREATE OR REPLACE FUNCTION audit_logs_block_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only (% blocked)', TG_OP
    USING ERRCODE = 'insufficient_privilege';
END;
$$;

CREATE TRIGGER audit_logs_no_update_delete
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION audit_logs_block_mutation();

CREATE TRIGGER audit_logs_no_truncate
  BEFORE TRUNCATE ON audit_logs
  FOR EACH STATEMENT EXECUTE FUNCTION audit_logs_block_mutation();

-- 6. Denormalized counter reconciliation -------------------------------------
-- Services update counters transactionally; this function is the safety net run
-- by a nightly worker (and by the seed script as a self-test). It fixes drift and
-- returns the number of rows corrected (0 = everything consistent).
-- Definitions:
--   posts.reaction_count   = reactions on the post
--   posts.comment_count    = non-deleted comments (all depths)
--   posts.share_count      = shares
--   comments.reaction_count= reactions on the comment
--   comments.reply_count   = non-deleted direct replies
--   groups.member_count    = members with status ACTIVE
--   users.follower_count / following_count = rows in follows
--   hashtags.post_count    = live posts (PUBLISHED, not deleted) using the tag
--   events.going_count     = participants with rsvp GOING
CREATE OR REPLACE FUNCTION reconcile_counters()
RETURNS bigint
LANGUAGE plpgsql
AS $$
DECLARE
  fixed bigint := 0;
  n bigint;
BEGIN
  WITH calc AS (
    SELECT p.id,
      (SELECT count(*) FROM reactions r WHERE r.target_type = 'POST' AND r.target_id = p.id)::int AS rc,
      (SELECT count(*) FROM comments c WHERE c.post_id = p.id AND c.deleted_at IS NULL)::int AS cc,
      (SELECT count(*) FROM shares s WHERE s.post_id = p.id)::int AS sc
    FROM posts p
  )
  UPDATE posts p
     SET reaction_count = calc.rc, comment_count = calc.cc, share_count = calc.sc
    FROM calc
   WHERE calc.id = p.id
     AND (p.reaction_count <> calc.rc OR p.comment_count <> calc.cc OR p.share_count <> calc.sc);
  GET DIAGNOSTICS n = ROW_COUNT; fixed := fixed + n;

  WITH calc AS (
    SELECT c.id,
      (SELECT count(*) FROM reactions r WHERE r.target_type = 'COMMENT' AND r.target_id = c.id)::int AS rc,
      (SELECT count(*) FROM comments x WHERE x.parent_id = c.id AND x.deleted_at IS NULL)::int AS rp
    FROM comments c
  )
  UPDATE comments c
     SET reaction_count = calc.rc, reply_count = calc.rp
    FROM calc
   WHERE calc.id = c.id
     AND (c.reaction_count <> calc.rc OR c.reply_count <> calc.rp);
  GET DIAGNOSTICS n = ROW_COUNT; fixed := fixed + n;

  WITH calc AS (
    SELECT g.id, (SELECT count(*) FROM group_members m WHERE m.group_id = g.id AND m.status = 'ACTIVE')::int AS mc
    FROM groups g
  )
  UPDATE groups g SET member_count = calc.mc
    FROM calc WHERE calc.id = g.id AND g.member_count <> calc.mc;
  GET DIAGNOSTICS n = ROW_COUNT; fixed := fixed + n;

  WITH calc AS (
    SELECT u.id,
      (SELECT count(*) FROM follows f WHERE f.followee_id = u.id)::int AS fr,
      (SELECT count(*) FROM follows f WHERE f.follower_id = u.id)::int AS fg
    FROM users u
  )
  UPDATE users u SET follower_count = calc.fr, following_count = calc.fg
    FROM calc WHERE calc.id = u.id AND (u.follower_count <> calc.fr OR u.following_count <> calc.fg);
  GET DIAGNOSTICS n = ROW_COUNT; fixed := fixed + n;

  WITH calc AS (
    SELECT h.id,
      (SELECT count(*) FROM post_hashtags ph
         JOIN posts p ON p.id = ph.post_id
        WHERE ph.hashtag_id = h.id AND p.status = 'PUBLISHED' AND p.deleted_at IS NULL)::int AS pc
    FROM hashtags h
  )
  UPDATE hashtags h SET post_count = calc.pc
    FROM calc WHERE calc.id = h.id AND h.post_count <> calc.pc;
  GET DIAGNOSTICS n = ROW_COUNT; fixed := fixed + n;

  WITH calc AS (
    SELECT e.id, (SELECT count(*) FROM event_participants ep WHERE ep.event_id = e.id AND ep.rsvp = 'GOING')::int AS gc
    FROM events e
  )
  UPDATE events e SET going_count = calc.gc
    FROM calc WHERE calc.id = e.id AND e.going_count <> calc.gc;
  GET DIAGNOSTICS n = ROW_COUNT; fixed := fixed + n;

  RETURN fixed;
END;
$$;
