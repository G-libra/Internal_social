import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermission } from '../../common/decorators';
import type { AuthUser } from '../../common/types';
import { CreateGroupDto, DecideRequestDto, GroupListQuery, InviteDto, MemberListQuery, SetRoleDto, UpdateGroupDto } from './groups.dto';
import { GroupsService } from './groups.service';

@ApiTags('groups') @ApiBearerAuth() @Controller('groups')
export class GroupsController {
  constructor(private readonly groups: GroupsService) {}

  @Get() list(@CurrentUser() u: AuthUser, @Query() q: GroupListQuery) { return this.groups.list(u, q); }

  @Post() @RequirePermission('GROUP_CREATE')
  create(@CurrentUser() u: AuthUser, @Body() dto: CreateGroupDto) { return this.groups.create(u, dto); }

  @Get(':id') get(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.groups.get(u, id); }

  @Patch(':id') @RequirePermission('GROUP_UPDATE')
  update(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateGroupDto) { return this.groups.update(u, id, dto); }

  @Delete(':id') @RequirePermission('GROUP_DELETE') @HttpCode(200)
  async remove(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { await this.groups.remove(u, id); return null; }

  @Get(':id/members')
  members(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query() q: MemberListQuery) { return this.groups.members(u, id, q); }

  @Post(':id/join') @HttpCode(200)
  join(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.groups.join(u, id); }

  @Delete(':id/members/me') @HttpCode(200)
  async leave(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { await this.groups.leave(u, id); return null; }

  @Patch(':id/join-requests/:userId') @RequirePermission('GROUP_MANAGE_MEMBER')
  decide(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('userId', ParseUUIDPipe) userId: string, @Body() dto: DecideRequestDto) {
    return this.groups.decideRequest(u, id, userId, dto.action);
  }

  @Post(':id/invitations') @RequirePermission('GROUP_MANAGE_MEMBER') @HttpCode(200)
  invite(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: InviteDto) { return this.groups.invite(u, id, dto.userIds); }

  @Post(':id/invitations/accept') @HttpCode(200)
  accept(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.groups.join(u, id); }

  @Delete(':id/invitations') @HttpCode(200)
  async decline(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { await this.groups.declineInvite(u, id); return null; }

  @Delete(':id/members/:userId') @RequirePermission('GROUP_MANAGE_MEMBER') @HttpCode(200)
  async removeMember(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('userId', ParseUUIDPipe) userId: string) {
    await this.groups.removeMember(u, id, userId);
    return null;
  }

  @Put(':id/members/:userId/role') @RequirePermission('GROUP_UPDATE')
  setRole(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('userId', ParseUUIDPipe) userId: string, @Body() dto: SetRoleDto) {
    return this.groups.setRole(u, id, userId, dto.role);
  }
}
