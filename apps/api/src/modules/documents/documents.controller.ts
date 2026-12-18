import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { memoryStorage } from 'multer';
import { CurrentUser, RequirePermission } from '../../common/decorators';
import { Errors } from '../../common/errors';
import type { AuthUser } from '../../common/types';
import { getEnv } from '../../config/env';
import { CreateDocumentDto, DocumentListQuery, DownloadQuery, NewVersionDto } from './documents.dto';
import { DocumentsService } from './documents.service';

const upload = () => FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: getEnv().maxUploadMb * 1024 * 1024, files: 1 } });

@ApiTags('documents') @ApiBearerAuth() @Controller('documents')
export class DocumentsController {
  constructor(private readonly docs: DocumentsService) {}

  @Get() list(@CurrentUser() u: AuthUser, @Query() q: DocumentListQuery) { return this.docs.list(u, q); }

  @Post() @RequirePermission('DOCUMENT_MANAGE') @ApiConsumes('multipart/form-data') @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @UseInterceptors(upload())
  create(@CurrentUser() u: AuthUser, @Body() dto: CreateDocumentDto, @UploadedFile() file?: Express.Multer.File) {
    if (!file) throw Errors.validation('Thiếu tệp tài liệu');
    return this.docs.create(u, dto, file);
  }

  @Get(':id') get(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.docs.get(u, id); }

  @Post(':id/versions') @RequirePermission('DOCUMENT_MANAGE') @ApiConsumes('multipart/form-data') @UseInterceptors(upload())
  addVersion(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: NewVersionDto, @UploadedFile() file?: Express.Multer.File) {
    if (!file) throw Errors.validation('Thiếu tệp tài liệu');
    return this.docs.addVersion(u, id, file, dto.changeNote);
  }

  @Get(':id/download') download(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query() q: DownloadQuery) { return this.docs.download(u, id, q.version); }
  @Get(':id/preview') preview(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query() q: DownloadQuery) { return this.docs.preview(u, id, q.version); }

  @Delete(':id') @RequirePermission('DOCUMENT_MANAGE') @HttpCode(200)
  async remove(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { await this.docs.remove(u, id); return null; }
}
