import sanitizeHtml from 'sanitize-html';

export const ascii = (s: string): string =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');

export const slugify = (s: string): string =>
  ascii(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

/** Hashtag key: lower-case, no diacritics (matches hashtags.name CHECK). */
export const normalizeHashtag = (tag: string): string => ascii(tag).toLowerCase();

export function extractHashtags(text: string): { name: string; displayName: string }[] {
  const seen = new Map<string, string>();
  for (const m of text.matchAll(/(?:^|[\s(])#([\p{L}\p{N}_]{2,50})/gu)) {
    const display = m[1];
    const name = normalizeHashtag(display);
    if (name.length > 0 && !seen.has(name)) seen.set(name, display);
    if (seen.size >= 10) break;
  }
  return [...seen].map(([name, displayName]) => ({ name, displayName }));
}

const HTML_ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ' };

/** Rich-text sanitizer (XSS defence). Allowed tags mirror the Tiptap editor toolbar. */
export function sanitizeRichText(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: ['p', 'br', 'strong', 'em', 'b', 'i', 'u', 's', 'h1', 'h2', 'h3', 'ul', 'ol', 'li', 'blockquote', 'code', 'pre', 'a', 'span'],
    allowedAttributes: {
      a: ['href', 'target', 'rel'],
      span: ['data-mention', 'data-hashtag'],
    },
    allowedSchemes: ['http', 'https', 'mailto'],
    allowProtocolRelative: false,
    transformTags: {
      a: (_tag, attribs) => ({ tagName: 'a', attribs: { href: attribs.href ?? '', target: '_blank', rel: 'noopener noreferrer nofollow' } }),
    },
    exclusiveFilter: (frame) =>
      frame.tag === 'span' && frame.attribs['data-mention'] !== undefined && !/^[0-9a-f-]{36}$/i.test(frame.attribs['data-mention']),
  }).trim();
}

export function toPlainText(html: string): string {
  const withBreaks = html.replace(/<\/(p|li|h[1-3]|blockquote|pre)>/gi, '\n').replace(/<br\s*\/?>/gi, '\n');
  const stripped = sanitizeHtml(withBreaks, { allowedTags: [], allowedAttributes: {} });
  return stripped.replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (m) => HTML_ENTITIES[m] ?? m).replace(/\n{3,}/g, '\n\n').trim();
}

export function extractMentionIds(html: string): string[] {
  const ids = new Set<string>();
  for (const m of html.matchAll(/data-mention="([0-9a-f-]{36})"/gi)) ids.add(m[1].toLowerCase());
  return [...ids].slice(0, 20);
}

/** Plain-text-only sanitizer (comments, chat). */
export const sanitizePlain = (s: string): string => toPlainText(s);
