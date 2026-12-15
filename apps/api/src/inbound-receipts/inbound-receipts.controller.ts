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
import { Role } from '@prisma/client';
import { Roles } from '../auth/roles.decorator';
import {
  AdjustInboundReceiptQuantityDto,
  CreateInboundReceiptDto,
  UpdateInboundReceiptDto,
  VerifyInboundReceiptDto,
} from './dto/inbound-receipt.dto';
import { InboundReceiptsService } from './inbound-receipts.service';

@Controller('wood-industry/inbound-receipts')
@Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
export class InboundReceiptsController {
  constructor(private readonly inboundReceipts: InboundReceiptsService) {}

  @Get()
  async getInboundReceipts(@Query('warehouseId') warehouseId?: string) {
    return this.inboundReceipts.getInboundReceipts(warehouseId);
  }

  @Post()
  async createInboundReceipt(@Body() dto: CreateInboundReceiptDto) {
    return this.inboundReceipts.createInboundReceipt(dto);
  }

  @Post(':id/verify')
  async verifyInboundReceipt(
    @Param('id') id: string,
    @Body() dto: VerifyInboundReceiptDto,
    @Req() req?: any,
  ) {
    return this.inboundReceipts.verifyInboundReceipt(
      id,
      dto,
      req?.user?.userId ?? req?.user?.id,
    );
  }

  @Patch(':id')
  @Roles(Role.ADMIN, Role.MANAGER)
  async updateInboundReceipt(
    @Param('id') id: string,
    @Body() dto: UpdateInboundReceiptDto,
    @Req() req: any,
  ) {
    return this.inboundReceipts.updateInboundReceipt(
      id,
      dto,
      req.user?.fullName || req.user?.username,
      req.user?.userId ?? req.user?.id,
    );
  }

  @Delete(':id')
  @Roles(Role.ADMIN, Role.MANAGER)
  async deleteInboundReceipt(@Param('id') id: string, @Req() req?: any) {
    return this.inboundReceipts.deleteInboundReceipt(
      id,
      req?.user?.userId ?? req?.user?.id,
    );
  }

  @Post(':id/adjust')
  @Roles(Role.ADMIN, Role.MANAGER)
  async adjustInboundReceipt(
    @Param('id') id: string,
    @Body() dto: AdjustInboundReceiptQuantityDto,
    @Req() req: any,
  ) {
    return this.inboundReceipts.adjustInboundReceipt(
      id,
      dto,
      req.user?.fullName || req.user?.username,
      req.user?.userId ?? req.user?.id,
    );
  }
}
