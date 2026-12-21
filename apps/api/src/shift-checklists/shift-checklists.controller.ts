import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import {
  Role,
  ShiftChecklistRunStatus,
  ShiftChecklistTrigger,
} from '@prisma/client';
import { Roles } from '../auth/roles.decorator';
import {
  CreateShiftChecklistTemplateDto,
  SubmitShiftChecklistDto,
  UpdateShiftChecklistTemplateDto,
} from './dto/shift-checklist.dto';
import { ShiftChecklistsService } from './shift-checklists.service';

@Controller('shift-checklists')
export class ShiftChecklistsController {
  constructor(private readonly service: ShiftChecklistsService) {}

  @Roles(Role.ADMIN, Role.MANAGER)
  @Get('targets')
  getTargets() {
    return this.service.getTargetOptions();
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @Get('templates')
  listTemplates(
    @Query('trigger') trigger?: string,
    @Query('isActive') isActive?: string,
    @Query('search') search?: string,
    @Query('workDate') workDate?: string,
  ) {
    return this.service.listTemplates({
      trigger: this.parseTrigger(trigger),
      isActive:
        isActive === 'true' ? true : isActive === 'false' ? false : undefined,
      search,
      workDate,
    });
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @Post('templates')
  createTemplate(
    @Body() dto: CreateShiftChecklistTemplateDto,
    @Req() req: any,
  ) {
    return this.service.createTemplate(dto, req.user?.userId ?? req.user?.id);
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @Patch('templates/:id')
  updateTemplate(
    @Param('id') id: string,
    @Body() dto: UpdateShiftChecklistTemplateDto,
  ) {
    return this.service.updateTemplate(id, dto);
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @Post('templates/:id/duplicate')
  duplicateTemplate(@Param('id') id: string, @Req() req: any) {
    return this.service.duplicateTemplate(id, req.user?.userId ?? req.user?.id);
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @Delete('templates/:id')
  deleteTemplate(@Param('id') id: string) {
    return this.service.softDeleteTemplate(id);
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @Get('runs')
  listRuns(
    @Query('workDate') workDate?: string,
    @Query('trigger') trigger?: string,
    @Query('status') status?: string,
    @Query('stationCode') stationCode?: string,
    @Query('templateId') templateId?: string,
  ) {
    return this.service.listRuns({
      workDate,
      trigger: this.parseTrigger(trigger),
      status: this.parseStatus(status),
      stationCode,
      templateId,
    });
  }

  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES, Role.STAFF)
  @Get('my-active')
  myActive(
    @Req() req: any,
    @Query('stationCode') stationCode?: string,
    @Query('deviceType') deviceType?: string,
    @Query('trigger') trigger?: string,
    @Query('workDate') workDate?: string,
  ) {
    return this.service.getMyActiveChecklists(req, {
      stationCode,
      deviceType,
      trigger: this.parseTrigger(trigger),
      workDate,
    });
  }

  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES, Role.STAFF)
  @Post('templates/:templateId/submit')
  submit(
    @Param('templateId') templateId: string,
    @Body() dto: SubmitShiftChecklistDto,
    @Req() req: any,
  ) {
    return this.service.submitChecklist(templateId, dto, req);
  }

  private parseTrigger(v?: string): ShiftChecklistTrigger | undefined {
    if (!v) return undefined;
    const upper = v.trim().toUpperCase();
    return (Object.values(ShiftChecklistTrigger) as string[]).includes(upper)
      ? (upper as ShiftChecklistTrigger)
      : undefined;
  }

  private parseStatus(v?: string): ShiftChecklistRunStatus | undefined {
    if (!v) return undefined;
    const upper = v.trim().toUpperCase();
    return (Object.values(ShiftChecklistRunStatus) as string[]).includes(upper)
      ? (upper as ShiftChecklistRunStatus)
      : undefined;
  }
}
