/** Content-based file type detection (magic bytes). Never trust the client-supplied MIME type or extension alone. */
export function sniffMime(buf: Buffer): string | null {
  if (buf.length < 12) return null;
  const head4 = buf.subarray(0, 4).toString('latin1');
  if (buf[0] === 0x89 && head4.slice(1) === 'PNG') return 'image/png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (head4 === 'GIF8') return 'image/gif';
  if (head4 === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  if (buf.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  if (buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04) return 'application/zip';
  if (buf.subarray(4, 8).toString('latin1') === 'ftyp') return 'video/mp4';
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) return 'video/webm';
  if (head4 === 'OggS') return 'audio/ogg';
  if (buf.subarray(0, 3).toString('latin1') === 'ID3' || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)) return 'audio/mpeg';
  return null;
}

/** extension -> { stored mime, what sniffMime must report }. OOXML files are ZIP containers. */
export const ALLOWED_FILES: Record<string, { mime: string; sniff: string[] }> = {
  jpg: { mime: 'image/jpeg', sniff: ['image/jpeg'] },
  jpeg: { mime: 'image/jpeg', sniff: ['image/jpeg'] },
  png: { mime: 'image/png', sniff: ['image/png'] },
  webp: { mime: 'image/webp', sniff: ['image/webp'] },
  gif: { mime: 'image/gif', sniff: ['image/gif'] },
  pdf: { mime: 'application/pdf', sniff: ['application/pdf'] },
  docx: { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', sniff: ['application/zip'] },
  xlsx: { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', sniff: ['application/zip'] },
  pptx: { mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', sniff: ['application/zip'] },
  zip: { mime: 'application/zip', sniff: ['application/zip'] },
  mp4: { mime: 'video/mp4', sniff: ['video/mp4'] },
  webm: { mime: 'video/webm', sniff: ['video/webm'] },
  ogg: { mime: 'audio/ogg', sniff: ['audio/ogg'] },
  mp3: { mime: 'audio/mpeg', sniff: ['audio/mpeg'] },
  m4a: { mime: 'audio/mp4', sniff: ['video/mp4'] },
};

export function validateUpload(fileName: string, buf: Buffer): { ok: true; mime: string; ext: string } | { ok: false; reason: string } {
  const ext = (fileName.split('.').pop() ?? '').toLowerCase();
  const rule = ALLOWED_FILES[ext];
  if (!rule) return { ok: false, reason: `Định dạng .${ext || '?'} không được hỗ trợ` };
  const sniffed = sniffMime(buf);
  if (!sniffed || !rule.sniff.includes(sniffed)) return { ok: false, reason: 'Nội dung tệp không khớp với phần mở rộng' };
  return { ok: true, mime: rule.mime, ext };
}
