import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Role } from '@prisma/client';

import { Roles } from '../auth/roles.decorator';
import {
  BounceChequeDto,
  ClearChequeDto,
  CreateTreasuryAccountDto,
  DepositChequeDto,
  EndorseChequeDto,
  RegisterChequeDto,
  TransferFundsDto,
  UpdateSayadStatusDto,
  UpdateTreasuryAccountDto,
  UpdateTreasuryPaymentRulesDto,
} from './dto/treasury.dto';
import { TreasuryPermission } from './treasury-permission.decorator';
import { TreasuryPermissionGuard } from './treasury-permission.guard';
import { TreasuryService } from './treasury.service';

/**
 * خزانه‌داری و چک صیادی.
 *
 * دو لایهٔ دسترسی:
 *   ۱. `@Roles` — ورود به ماژول برای ADMIN/MANAGER.
 *   ۲. `@TreasuryPermission` — خواندن با `treasury:view`، هر حرکت مالی با
 *      `treasury:manage`. پیش‌فرض کلاس `view` است تا مسیر جدید بی‌مجوز نماند.
 */
@Controller('treasury')
@Roles(Role.ADMIN, Role.MANAGER)
@TreasuryPermission('view')
@UseGuards(TreasuryPermissionGuard)
export class TreasuryController {
  constructor(private readonly treasuryService: TreasuryService) {}

  // ───────────────────────── حساب‌های خزانه‌داری ─────────────────────────
  @Get('accounts')
  async getAccounts() {
    return this.treasuryService.getAccounts();
  }

  @Get('accounts/:id')
  async getAccountById(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.treasuryService.getAccountById(id);
  }

  @Post('accounts')
  @TreasuryPermission('manage')
  async createAccount(@Body() dto: CreateTreasuryAccountDto) {
    return this.treasuryService.createAccount(dto);
  }

  @Patch('accounts/:id')
  @TreasuryPermission('manage')
  async updateAccount(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateTreasuryAccountDto,
  ) {
    return this.treasuryService.updateAccount(id, dto);
  }

  /** نگاشت روش پرداخت (نقد/کارت/…) به حساب خزانهٔ پیش‌فرض. */
  @Get('payment-rules')
  async getPaymentRules() {
    return this.treasuryService.getPaymentRules();
  }

  @Put('payment-rules')
  @TreasuryPermission('manage')
  async updatePaymentRules(@Body() dto: UpdateTreasuryPaymentRulesDto) {
    return this.treasuryService.updatePaymentRules(dto);
  }

  // ───────────────────────── کارتابل چک‌های صیادی ─────────────────────────
  @Get('cheques')
  async getCheques(
    @Query('status') status?: string,
    @Query('sayadStatus') sayadStatus?: string,
    @Query('chequeType') chequeType?: string,
    @Query('q') q?: string,
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
    @Query('isOverdue') isOverdue?: string,
  ) {
    return this.treasuryService.getCheques({
      status,
      sayadStatus,
      chequeType,
      q,
      fromDate,
      toDate,
      isOverdue: isOverdue === 'true',
    });
  }

  @Get('cheques/analytics')
  async getChequeAnalytics() {
    return this.treasuryService.getChequeAnalytics();
  }

  @Post('cheques')
  @TreasuryPermission('manage')
  async registerCheque(@Body() dto: RegisterChequeDto) {
    return this.treasuryService.registerCheque(dto);
  }

  @Patch('cheques/:id/sayad-status')
  @TreasuryPermission('manage')
  async updateChequeSayadStatus(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateSayadStatusDto,
  ) {
    return this.treasuryService.updateSayadStatus(id, dto.sayadStatus, dto.sayadId);
  }

  @Post('cheques/:id/deposit')
  @TreasuryPermission('manage')
  async depositCheque(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: DepositChequeDto,
  ) {
    return this.treasuryService.depositCheque(id, dto);
  }

  @Post('cheques/:id/clear')
  @TreasuryPermission('manage')
  async clearCheque(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ClearChequeDto,
  ) {
    return this.treasuryService.clearCheque(id, dto);
  }

  @Post('cheques/:id/bounce')
  @TreasuryPermission('manage')
  async bounceCheque(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: BounceChequeDto,
  ) {
    return this.treasuryService.bounceCheque(id, dto);
  }

  @Post('cheques/:id/endorse')
  @TreasuryPermission('manage')
  async endorseCheque(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: EndorseChequeDto,
  ) {
    return this.treasuryService.endorseCheque(id, dto);
  }

  @Post('cheques/:id/return')
  @TreasuryPermission('manage')
  async returnCheque(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.treasuryService.returnCheque(id);
  }

  // ───────────────────────── انتقال وجوه و تراکنش‌ها ─────────────────────────
  @Post('transfers')
  @TreasuryPermission('manage')
  async transferFunds(@Body() dto: TransferFundsDto) {
    return this.treasuryService.transferFunds(dto);
  }

  @Get('transactions')
  async getTransactions(@Query('limit') limit?: string) {
    const parsed = Number(limit);
    const safeLimit =
      Number.isFinite(parsed) && parsed > 0 ? Math.min(parsed, 200) : 30;
    return this.treasuryService.getTransactions(safeLimit);
  }
}
