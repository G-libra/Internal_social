import { extractHashtags, extractMentionIds, normalizeHashtag, sanitizePlain, sanitizeRichText, slugify, toPlainText } from '../../src/common/utils/text';

describe('sanitizeRichText (XSS)', () => {
  it('removes script tags, event handlers and javascript: links', () => {
    const out = sanitizeRichText('<p onclick="x()">Hi</p><script>alert(1)</script><a href="javascript:alert(1)">l</a><img src=x onerror=alert(1)>');
    expect(out).not.toMatch(/script|onclick|onerror|javascript:|<img/i);
    expect(out).toContain('Hi');
  });
  it('keeps formatting and forces safe link attributes', () => {
    const out = sanitizeRichText('<p><strong>b</strong> <a href="https://example.com">x</a></p>');
    expect(out).toContain('<strong>b</strong>');
    expect(out).toMatch(/rel="noopener noreferrer nofollow"/);
    expect(out).toMatch(/target="_blank"/);
  });
  it('drops mention spans whose id is not a UUID', () => {
    const ok = sanitizeRichText('<span data-mention="123e4567-e89b-12d3-a456-426614174000">@A</span>');
    const bad = sanitizeRichText('<span data-mention="x&quot; onmouseover=&quot;1">@A</span>');
    expect(ok).toContain('data-mention');
    expect(bad).not.toContain('data-mention');
  });
});

describe('plain text helpers', () => {
  it('toPlainText strips tags and decodes entities', () => {
    expect(toPlainText('<p>A &amp; B</p><p>C &lt; D</p>')).toBe('A & B\nC < D');
  });
  it('sanitizePlain neutralises markup', () => {
    expect(sanitizePlain('<img src=x onerror=alert(1)>hello')).toBe('hello');
  });
  it('normalises Vietnamese hashtags and slugs', () => {
    expect(normalizeHashtag('VănHóa')).toBe('vanhoa');
    expect(slugify('Văn hóa doanh nghiệp')).toBe('van-hoa-doanh-nghiep');
  });
  it('extracts unique hashtags and mentions', () => {
    const tags = extractHashtags('Xin chào #CongNghe và #congnghe, #văn_hóa. Email a#b không tính');
    expect(tags.map((t) => t.name)).toEqual(['congnghe', 'van_hoa']);
    const id = '123e4567-e89b-12d3-a456-426614174000';
    expect(extractMentionIds(`<span data-mention="${id}">@A</span><span data-mention="${id.toUpperCase()}">@A</span>`)).toEqual([id]);
  });
});
