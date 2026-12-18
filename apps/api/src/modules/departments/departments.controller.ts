import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermission } from '../../common/decorators';
import type { AuthUser } from '../../common/types';
import { CreateDepartmentDto, UpdateDepartmentDto } from './departments.dto';
import { DepartmentsService } from './departments.service';

@ApiTags('departments') @ApiBearerAuth() @Controller('departments')
export class DepartmentsController {
  constructor(private readonly departments: DepartmentsService) {}

  @Get('tree') tree() { return this.departments.tree(); }
  @Get(':id') get(@Param('id', ParseUUIDPipe) id: string) { return this.departments.get(id); }

  @Post() @RequirePermission('DEPARTMENT_MANAGE')
  create(@CurrentUser() u: AuthUser, @Body() dto: CreateDepartmentDto) { return this.departments.create(u, dto); }

  @Patch(':id') @RequirePermission('DEPARTMENT_MANAGE')
  update(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateDepartmentDto) { return this.departments.update(u, id, dto); }

  @Delete(':id') @RequirePermission('DEPARTMENT_MANAGE') @HttpCode(200)
  async remove(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { await this.departments.remove(u, id); return null; }
}
