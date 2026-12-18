import {
  Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query, UploadedFile, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermission } from '../../common/decorators';
import { Errors } from '../../common/errors';
import type { AuthUser } from '../../common/types';
import { AssignRolesDto, CreateUserDto, UpdateUserDto, UserDirectoryQuery } from './users.dto';
import { UsersService } from './users.service';

@ApiTags('users') @ApiBearerAuth() @Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get() @RequirePermission('USER_VIEW')
  list(@CurrentUser() u: AuthUser, @Query() q: UserDirectoryQuery) { return this.users.directory(u, q); }

  @Post() @RequirePermission('USER_CREATE')
  create(@CurrentUser() u: AuthUser, @Body() dto: CreateUserDto) { return this.users.create(u, dto); }

  @Post('import') @RequirePermission('USER_CREATE') @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }))
  import(@CurrentUser() u: AuthUser, @UploadedFile() file?: Express.Multer.File) {
    if (!file) throw Errors.validation('Thiếu tệp CSV');
    return this.users.importCsv(u, file.buffer);
  }

  @Get('new') @RequirePermission('USER_VIEW')
  newcomers(@CurrentUser() u: AuthUser) { return this.users.newcomers(u); }

  @Get(':id') @RequirePermission('USER_VIEW')
  get(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.users.getProfile(u, id); }

  @Patch(':id') @RequirePermission('USER_UPDATE')
  update(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateUserDto) { return this.users.update(u, id, dto); }

  @Delete(':id') @RequirePermission('USER_DELETE') @HttpCode(200)
  async remove(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { await this.users.remove(u, id); return null; }

  @Post(':id/lock') @RequirePermission('USER_UPDATE') @HttpCode(200)
  lock(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.users.lock(u, id); }

  @Post(':id/unlock') @RequirePermission('USER_UPDATE') @HttpCode(200)
  unlock(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.users.unlock(u, id); }

  @Post(':id/disable') @RequirePermission('USER_UPDATE') @HttpCode(200)
  disable(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.users.disable(u, id); }

  @Post(':id/reset-password') @RequirePermission('USER_UPDATE') @HttpCode(200)
  async reset(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { await this.users.adminResetPassword(u, id); return null; }

  @Put(':id/roles') @RequirePermission('USER_UPDATE')
  roles(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AssignRolesDto) { return this.users.assignRoles(u, id, dto); }

  @Post(':id/follow') @HttpCode(200)
  follow(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.users.follow(u, id); }

  @Delete(':id/follow')
  unfollow(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.users.unfollow(u, id); }

  @Get(':id/followers') @RequirePermission('USER_VIEW')
  followers(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.users.follows(u, id, 'followers'); }

  @Get(':id/following') @RequirePermission('USER_VIEW')
  following(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.users.follows(u, id, 'following'); }
}
