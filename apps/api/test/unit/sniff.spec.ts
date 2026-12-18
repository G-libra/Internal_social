import { sniffMime, validateUpload } from '../../src/common/utils/sniff';

const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);
const pdf = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(32)]);
const zip = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(32)]);
const exe = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(64)]);

describe('upload validation', () => {
  it('detects common types by magic bytes', () => {
    expect(sniffMime(png)).toBe('image/png');
    expect(sniffMime(pdf)).toBe('application/pdf');
    expect(sniffMime(zip)).toBe('application/zip');
    expect(sniffMime(exe)).toBeNull();
  });
  it('accepts matching extension and content', () => {
    expect(validateUpload('a.png', png)).toMatchObject({ ok: true, mime: 'image/png', ext: 'png' });
    expect(validateUpload('r.docx', zip)).toMatchObject({ ok: true, ext: 'docx' });
  });
  it('rejects spoofed content (PDF named .png, EXE named .pdf)', () => {
    expect(validateUpload('a.png', pdf)).toMatchObject({ ok: false });
    expect(validateUpload('a.pdf', exe)).toMatchObject({ ok: false });
  });
  it('rejects unsupported and double extensions that end dangerously', () => {
    expect(validateUpload('a.exe', exe)).toMatchObject({ ok: false });
    expect(validateUpload('a.png.html', png)).toMatchObject({ ok: false });
    expect(validateUpload('noext', png)).toMatchObject({ ok: false });
  });
});
