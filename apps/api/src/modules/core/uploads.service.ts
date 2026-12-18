import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Errors } from '../../common/errors';
import { validateUpload } from '../../common/utils/sniff';
import { StorageService } from './storage.service';

export interface UploadedFile {
  storageKey: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}

@Injectable()
export class UploadsService {
  constructor(private readonly storage: StorageService) {}

  private cleanName(name: string): string {
    // eslint-disable-next-line no-control-regex
    const base = (name.split(/[\\/]/).pop() ?? 'file').replace(/[\u0000-\u001f\u007f]/g, '').trim();
    return base.slice(0, 200) || 'file';
  }

  /** Validate by extension AND magic bytes, store under the uploader's own prefix with an unguessable name. */
  async store(userId: string, file: { originalname: string; buffer: Buffer }): Promise<UploadedFile> {
    const fileName = this.cleanName(Buffer.from(file.originalname, 'latin1').toString('utf8'));
    const check = validateUpload(fileName, file.buffer);
    if (!check.ok) throw Errors.custom(400, 'INVALID_FILE', check.reason);
    const storageKey = `uploads/${userId}/${randomUUID()}.${check.ext}`;
    await this.storage.put(storageKey, file.buffer, check.mime, { filename: encodeURIComponent(fileName) });
    return { storageKey, fileName, mimeType: check.mime, sizeBytes: file.buffer.length };
  }

  /** Attachments are referenced by key; they must be the caller's own uploads and really exist. Metadata comes from storage, not the client. */
  async resolveOwned(userId: string, keys: string[]): Promise<UploadedFile[]> {
    const out: UploadedFile[] = [];
    for (const key of [...new Set(keys)]) {
      if (!key.startsWith(`uploads/${userId}/`) || key.includes('..')) throw Errors.validation('Tệp đính kèm không hợp lệ');
      const head = await this.storage.head(key);
      if (!head) throw Errors.validation('Tệp đính kèm không tồn tại');
      out.push({
        storageKey: key,
        fileName: decodeURIComponent(head.metadata.filename ?? key.split('/').pop() ?? 'file'),
        mimeType: head.contentType,
        sizeBytes: head.size,
      });
    }
    return out;
  }
}
