import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Injectable } from '@nestjs/common';
import { getEnv } from '../../config/env';

export interface UserBrief { id: string; fullName: string; position: string | null; avatarKey: string | null }
export const USER_BRIEF_SELECT = { id: true, fullName: true, position: true, avatarKey: true } as const;

/** Object storage abstraction. The S3 API covers MinIO, AWS S3 and (via gateway) Azure Blob. */
@Injectable()
export class StorageService {
  private readonly cfg = getEnv().storage;
  private readonly internal = new S3Client({
    endpoint: this.cfg.endpoint, region: this.cfg.region, forcePathStyle: true,
    credentials: { accessKeyId: this.cfg.accessKey, secretAccessKey: this.cfg.secretKey },
  });
  /** Presigned URLs must be reachable from the BROWSER, hence the separate public endpoint. */
  private readonly signer = new S3Client({
    endpoint: this.cfg.publicEndpoint, region: this.cfg.region, forcePathStyle: true,
    credentials: { accessKeyId: this.cfg.accessKey, secretAccessKey: this.cfg.secretKey },
  });
  private cache = new Map<string, { url: string; exp: number }>();

  async put(key: string, body: Buffer, contentType: string, metadata: Record<string, string> = {}): Promise<void> {
    await this.internal.send(new PutObjectCommand({
      Bucket: this.cfg.bucket, Key: key, Body: body, ContentType: contentType, Metadata: metadata,
      ContentDisposition: 'attachment', CacheControl: 'private, max-age=0',
    }));
  }

  async head(key: string): Promise<{ size: number; contentType: string; metadata: Record<string, string> } | null> {
    try {
      const r = await this.internal.send(new HeadObjectCommand({ Bucket: this.cfg.bucket, Key: key }));
      return { size: Number(r.ContentLength ?? 0), contentType: r.ContentType ?? 'application/octet-stream', metadata: r.Metadata ?? {} };
    } catch { return null; }
  }

  async remove(key: string): Promise<void> {
    await this.internal.send(new DeleteObjectCommand({ Bucket: this.cfg.bucket, Key: key }));
  }

  /** Short-lived signed GET URL. `download` forces attachment; otherwise inline with the stored content type. */
  async sign(key: string | null | undefined, opts: { download?: string; inline?: boolean; ttl?: number } = {}): Promise<string | null> {
    if (!key) return null;
    const cacheKey = `${key}|${opts.download ?? ''}|${opts.inline ? 'i' : ''}`;
    const hit = this.cache.get(cacheKey);
    if (hit && hit.exp > Date.now()) return hit.url;
    const ttl = opts.ttl ?? 7200;
    const cmd = new GetObjectCommand({
      Bucket: this.cfg.bucket, Key: key,
      ...(opts.download ? { ResponseContentDisposition: `attachment; filename*=UTF-8''${encodeURIComponent(opts.download)}` } : {}),
      ...(opts.inline ? { ResponseContentDisposition: 'inline' } : {}),
    });
    const url = await getSignedUrl(this.signer, cmd, { expiresIn: ttl });
    this.cache.set(cacheKey, { url, exp: Date.now() + (ttl * 1000) / 2 });
    if (this.cache.size > 5000) this.cache.clear();
    return url;
  }

  async brief(u: UserBrief) {
    return { id: u.id, fullName: u.fullName, position: u.position, avatarUrl: await this.sign(u.avatarKey) };
  }
}
