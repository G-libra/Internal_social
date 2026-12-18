import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermission } from '../../common/decorators';
import type { AuthUser } from '../../common/types';
import { AdminUserQuery } from '../users/users.dto';
import { UsersService } from '../users/users.service';
import { AuditQuery, SetRolePermissionsDto, StatsQuery, UpdateSettingDto } from './admin.dto';
import { AdminService } from './admin.service';

@ApiTags('admin') @ApiBearerAuth() @Controller('admin')
export class AdminController {
  constructor(private readonly admin: AdminService, private readonly users: UsersService) {}

  @Get('stats') @RequirePermission('USER_CREATE', 'REPORT_RESOLVE', 'AUDIT_VIEW')
  stats(@Query() q: StatsQuery) { return this.admin.stats(q); }

  @Get('users') @RequirePermission('USER_CREATE')
  userList(@CurrentUser() u: AuthUser, @Query() q: AdminUserQuery) { return this.users.adminList(u, q); }

  @Get('audit-logs') @RequirePermission('AUDIT_VIEW')
  audit(@Query() q: AuditQuery) { return this.admin.auditLogs(q); }

  @Get('roles') @RequirePermission('ROLE_MANAGE')
  roles() { return this.admin.roles(); }

  @Put('roles/:id/permissions') @RequirePermission('ROLE_MANAGE')
  setPermissions(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SetRolePermissionsDto) {
    return this.admin.setRolePermissions(u, id, dto);
  }

  @Get('settings') @RequirePermission('SYSTEM_SETTING')
  settings() { return this.admin.allSettings(); }

  @Patch('settings') @RequirePermission('SYSTEM_SETTING')
  updateSetting(@CurrentUser() u: AuthUser, @Body() dto: UpdateSettingDto) { return this.admin.updateSetting(u, dto.key, dto.value); }
}
