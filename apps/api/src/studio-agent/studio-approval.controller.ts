import { Body, Controller, Get, Param, Post, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Role } from '@prisma/client';
import { Public } from '../auth/decorators/public.decorator';
import { Roles } from '../auth/roles.decorator';
import {
  CreateApprovalLinkDto,
  ManagerApproveDraftDto,
  RespondDraftApprovalDto,
} from './dto/studio-agent.dto';
import {
  type AuthenticatedRequest,
  extractActorFromRequest,
} from './studio-agent.utils';
import { StudioToolsService } from './studio-tools.service';

@Controller('wood-industry')
export class StudioApprovalController {
  constructor(private readonly toolsService: StudioToolsService) {}

  @Post('order-drafts/:id/approval-link')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  createApprovalLink(
    @Param('id') id: string,
    @Body() dto: CreateApprovalLinkDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.toolsService.createApprovalLink(
      id,
      extractActorFromRequest(req),
      dto,
    );
  }

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Get('public/draft-approval/:token')
  getPublicApproval(@Param('token') token: string) {
    return this.toolsService.getPublicApprovalByToken(token);
  }

  @Public()
  @Throttle({ default: { limit: 15, ttl: 60_000 } })
  @Post('public/draft-approval/:token/respond')
  respondPublicApproval(
    @Param('token') token: string,
    @Body() dto: RespondDraftApprovalDto,
  ) {
    return this.toolsService.respondPublicApproval(token, dto);
  }

  @Post('order-drafts/:id/manager-approve')
  @Roles(Role.ADMIN, Role.MANAGER)
  managerApprove(
    @Param('id') id: string,
    @Body() dto: ManagerApproveDraftDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.toolsService.managerApproveDraft(
      id,
      extractActorFromRequest(req),
      dto.note,
      dto.expectedRevision,
    );
  }

  @Post('order-drafts/:id/reopen-approval')
  @Roles(Role.ADMIN, Role.MANAGER)
  reopenApproval(
    @Param('id') id: string,
    @Body() dto: ManagerApproveDraftDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.toolsService.reopenDraftApproval(
      id,
      extractActorFromRequest(req),
      dto.note,
      dto.expectedRevision,
    );
  }
}
