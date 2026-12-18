import { Controller, Post, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { memoryStorage } from 'multer';
import { CurrentUser } from '../../common/decorators';
import { Errors } from '../../common/errors';
import type { AuthUser } from '../../common/types';
import { getEnv } from '../../config/env';
import { StorageService } from '../core/storage.service';
import { UploadsService } from '../core/uploads.service';

@ApiTags('uploads') @ApiBearerAuth() @Controller('uploads')
export class UploadsController {
  constructor(private readonly uploads: UploadsService, private readonly storage: StorageService) {}

  @Post() @ApiConsumes('multipart/form-data') @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: getEnv().maxUploadMb * 1024 * 1024, files: 1 } }))
  async upload(@CurrentUser() user: AuthUser, @UploadedFile() file?: Express.Multer.File) {
    if (!file) throw Errors.validation('Thiếu tệp tải lên');
    const stored = await this.uploads.store(user.id, file);
    return { ...stored, url: await this.storage.sign(stored.storageKey) };
  }
}
