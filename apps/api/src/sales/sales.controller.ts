import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import * as XLSX from 'xlsx';

import { Role } from '@prisma/client';
import { Roles } from '../auth/roles.decorator';

import { SalesService } from './sales.service';
import {
  CustomersService,
  type CustomerSegment,
  type CustomerSort,
} from './customers.service';
import { CustomerCategoriesService } from './customer-categories.service';
import { ReceiptsService } from './receipts.service';
import { PayoutsService } from './payouts.service';
import { QuotationsService } from './quotations.service';
import { BlankQuotationsService } from './blank-quotations.service';
import { ReturnsService } from './returns.service';
import { CorrectionsService } from './corrections.service';
import { AdjustmentsService } from './adjustments.service';
import { PaymentReversalsService } from './payment-reversals.service';
import { PaymentsRecomposeService } from './payments-recompose.service';
import { LedgerService } from './ledger.service';
import { OpenAccountsService } from './open-accounts.service';
import { StatementsService } from './statements.service';
import { ChequesService } from './cheques.service';

import { CreateInvoiceDto } from './dto/create-invoice.dto';
import { CreateNetSaleDto } from './dto/create-net-sale.dto';
import { CreateReturnDto } from './dto/create-return.dto';
import { CreateCorrectionDto } from './dto/create-correction.dto';
import { CreateAdjustDto } from './dto/create-adjust.dto';
import { ReversePaymentDto } from './dto/reverse-payment.dto';
import { RecomposePaymentsDto } from './dto/recompose-payments.dto';
import { UpdateLineNotesDto } from './dto/update-line-notes.dto';
import { CreateReceiptDto } from './dto/create-receipt.dto';
import { CreatePayoutDto } from './dto/create-payout.dto';
import {
  ConvertQuotationDto,
  CreateQuotationDto,
  ExtendQuotationDto,
  UpdateQuotationDto,
} from './dto/quotation.dto';
import {
  ConvertBlankQuotationDto,
  CreateBlankQuotationDto,
  SaveBlankPricesDto,
} from './dto/blank-quotation.dto';
import {
  CreateCustomerDto,
  CustomerPhoneDto,
  UpdateCustomerDto,
} from './dto/customer.dto';
import {
  CreateCustomerCategoryDto,
  UpdateCustomerCategoryDto,
} from './dto/customer-category.dto';
import { QueryInvoicesDto, CancelInvoiceDto } from './dto/query-invoices.dto';
import { OpeningBalanceDto, AdjustBalanceDto } from './dto/ledger.dto';

/** برچسب فارسیِ نوعِ حرکت — برای ستونِ «شرح» در خروجی اکسلِ صورتحساب. */
const STATEMENT_LABELS: Record<string, string> = {
  OPENING: 'مانده‌ی اول دوره',
  INVOICE: 'فاکتور',
  RECEIPT: 'دریافت',
  PAYOUT: 'پرداخت به مشتری',
  INVOICE_CANCELLED: 'ابطال فاکتور',
  RETURN: 'برگشت کالا',
  CHEQUE_BOUNCED: 'چک برگشتی',
  CHEQUE_CASHED: 'وصول چک برگشتی',
  FINANCE_CHARGE: 'تفاوت فروش مدت‌دار',
  ADJUSTMENT: 'اصلاح حساب',
  CORRECTION: 'اصلاحیه‌ی فاکتور',
  PAYMENT_REVERSED: 'برگشت پرداخت',
  RECOMPOSE: 'اصلاح نحوهٔ پرداخت',
};

interface StatementOutRow {
  createdAt: Date;
  type: string;
  note: string | null;
  invoice: { id: string; number: number | null } | null;
  receipt: { id: string; number: number | null } | null;
  debit: number;
  credit: number;
  balance: number;
}

/** خروجی اکسلِ صورتحساب — سرستون فارسی، RTL، تاریخ شمسی. */
function statementToExcel(res: Response, rows: StatementOutRow[]) {
  const faDate = (d: Date) =>
    new Intl.DateTimeFormat('fa-IR-u-nu-latn', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(d));

  const sheetRows = rows.map((r) => ({
    تاریخ: faDate(r.createdAt),
    شرح: [
      STATEMENT_LABELS[r.type] ?? r.type,
      r.invoice && r.invoice.number != null ? `#${r.invoice.number}` : null,
      r.receipt && r.receipt.number != null ? `#${r.receipt.number}` : null,
      r.note ?? null,
    ]
      .filter(Boolean)
      .join(' '),
    بدهکار: r.debit || '',
    بستانکار: r.credit || '',
    مانده: r.balance,
  }));

  const ws = XLSX.utils.json_to_sheet(sheetRows);
  ws['!views'] = [{ RTL: true }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'statement');
  const buf: Buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  );
  res.setHeader('Content-Disposition', 'attachment; filename="statement.xlsx"');
  return res.send(buf);
}

@Controller('sales')
export class SalesController {
  constructor(
    private readonly sales: SalesService,
    private readonly customers: CustomersService,
    private readonly categories: CustomerCategoriesService,
    private readonly receipts: ReceiptsService,
    private readonly payouts: PayoutsService,
    private readonly quotations: QuotationsService,
    private readonly blankQuotations: BlankQuotationsService,
    private readonly returns: ReturnsService,
    private readonly corrections: CorrectionsService,
    private readonly adjustments: AdjustmentsService,
    private readonly reversals: PaymentReversalsService,
    private readonly recompose: PaymentsRecomposeService,
    private readonly ledger: LedgerService,
    private readonly openAccounts: OpenAccountsService,
    private readonly statements: StatementsService,
    private readonly cheques: ChequesService,
  ) {}

  // ---------- دریافت وجه از بدهکار ----------

  // پول به قدیمی‌ترین فاکتور بدهکار اول تخصیص داده می‌شود.
  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  @Post('receipts')
  createReceipt(@Body() dto: CreateReceiptDto, @Req() req: any) {
    return this.receipts.create(dto, req.user?.userId);
  }

  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  @Get('receipts')
  listReceipts(
    @Query('customerId') customerId?: string,
    @Query('employeeId') employeeId?: string,
    @Query('receiptKind') receiptKind?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.receipts.findAll({
      customerId,
      employeeId,
      receiptKind,
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 20,
    });
  }

  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  @Get('receipts/:id')
  getReceipt(@Param('id') id: string) {
    return this.receipts.findOne(id);
  }

  // ---------- پرداخت به مشتری بستانکار ----------

  /*
   * تسویه‌ی اعتبارِ مشتری — پول از صندوق به مشتری می‌رود.
   *
   * عمداً فقط دستِ مدیر است (نه فروشنده): پولِ بیرون‌رفتنی از صندوق، برخلاف
   * «برگشتِ وجهِ همان لحظه‌ی مرجوعی»، سندِ مستقلِ حسابِ مشتری است و باید با
   * دلیل و شماره ثبت شود. فروشنده برای بازپرداختِ سرِ پیشخوان همان مسیرِ
   * مرجوعی/عملیاتِ یکپارچه را دارد که خودش روش را می‌پرسد.
   */
  @Roles(Role.ADMIN, Role.MANAGER)
  @Post('payouts')
  createPayout(@Body() dto: CreatePayoutDto, @Req() req: any) {
    return this.payouts.create(dto, req.user?.userId);
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @Get('payouts')
  listPayouts(
    @Query('customerId') customerId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.payouts.findAll({
      customerId,
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 20,
    });
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @Get('payouts/:id')
  getPayout(@Param('id') id: string) {
    return this.payouts.findOne(id);
  }

  // ---------- پیش‌فاکتور ----------

  // هیچ موجودی‌ای کم نمی‌کند؛ فقط قیمت را برای مدت مشخصی نگه می‌دارد.
  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  @Post('quotations')
  createQuotation(@Body() dto: CreateQuotationDto, @Req() req: any) {
    return this.quotations.create(dto, req.user?.userId);
  }

  // ویرایش پیش‌فاکتور فعال — اقلام، قیمت‌ها و مشتری.
  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  @Patch('quotations/:id')
  updateQuotation(@Param('id') id: string, @Body() dto: UpdateQuotationDto) {
    return this.quotations.update(id, dto);
  }

  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  @Get('quotations')
  listQuotations(
    @Query('status') status?: string,
    @Query('customerId') customerId?: string,
    @Query('warehouseId') warehouseId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.quotations.findAll({
      status,
      customerId,
      warehouseId,
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 20,
    });
  }

  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  @Get('quotations/:id')
  getQuotation(@Param('id') id: string) {
    return this.quotations.findOne(id);
  }

  // تبدیل به فاکتور — اینجا برای اولین بار موجودی بررسی و کم می‌شود.
  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  @Post('quotations/:id/convert')
  convertQuotation(
    @Param('id') id: string,
    @Body() body: ConvertQuotationDto,
    @Req() req: any,
  ) {
    return this.quotations.convert(id, body ?? {}, req.user?.userId, req.user?.role);
  }

  // تمدید اعتبار — فقط مدیر.
  @Roles(Role.ADMIN, Role.MANAGER)
  @Post('quotations/:id/extend')
  extendQuotation(@Param('id') id: string, @Body() body: ExtendQuotationDto) {
    return this.quotations.extend(id, body.validForMinutes);
  }

  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  @Post('quotations/:id/cancel')
  cancelQuotation(@Param('id') id: string) {
    return this.quotations.cancel(id);
  }

  // ---------- پیش‌فاکتور سفید / فاکتور سفید ----------
  //
  // برگهٔ قیمتِ متنی — از گوشی (mobile) یا از پنل. قیمت نهایی و وصل به کالای
  // واقعی کار مدیر است؛ ساخت از پنل برای ADMIN/MANAGER/SALES باز است.

  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  @Post('blank-quotations')
  createBlankQuotation(
    @Body() dto: CreateBlankQuotationDto,
    @Req() req: any,
  ) {
    return this.blankQuotations.create(dto, req.user?.userId, 'desk');
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @Get('blank-quotations')
  listBlankQuotations(
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.blankQuotations.findAll({
      status,
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 20,
    });
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @Get('blank-quotations/:id')
  getBlankQuotation(@Param('id') id: string) {
    return this.blankQuotations.findOne(id);
  }

  // پیشنهاد کالا برای ردیف‌های متنی — نیمه‌خودکار: سیستم پیشنهاد می‌دهد،
  // تصمیم نهایی با مدیر است.
  @Roles(Role.ADMIN, Role.MANAGER)
  @Get('blank-quotations/:id/suggestions')
  blankQuotationSuggestions(@Param('id') id: string) {
    return this.blankQuotations.suggestions(id);
  }

  // قیمت نهایی و/یا وصل کردن قلم به کالای واقعی.
  @Roles(Role.ADMIN, Role.MANAGER)
  @Post('blank-quotations/:id/prices')
  saveBlankPrices(@Param('id') id: string, @Body() dto: SaveBlankPricesDto) {
    return this.blankQuotations.savePrices(id, dto);
  }

  // تبدیل به فاکتور واقعی — تنها جایی که موجودی کم می‌شود.
  @Roles(Role.ADMIN, Role.MANAGER)
  @Post('blank-quotations/:id/convert')
  convertBlankQuotation(
    @Param('id') id: string,
    @Body() dto: ConvertBlankQuotationDto,
    @Req() req: any,
  ) {
    return this.blankQuotations.convert(id, dto, req.user?.userId, req.user?.role);
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @Post('blank-quotations/:id/cancel')
  cancelBlankQuotation(@Param('id') id: string) {
    return this.blankQuotations.cancel(id);
  }

  // ---------- فاکتور ----------

  // ثبت فاکتور فروش (چندردیفی، اتمیک)
  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  @Post('invoices')
  createInvoice(@Body() dto: CreateInvoiceDto, @Req() req: any) {
    return this.sales.createInvoice(dto, req.user?.userId, undefined, req.user?.role);
  }

  // سبدِ خالص — فروشِ نو + برگشت از چند فاکتورِ قبلیِ همین مشتری، در یک درخواستِ اتمیک.
  // وجهِ برگشتی از صندوق خارج می‌شود، پس مثل مرجوعیِ فاکتورِ نهایی دستِ مدیر است.
  @Roles(Role.ADMIN, Role.MANAGER)
  @Post('net')
  createNetSale(@Body() dto: CreateNetSaleDto, @Req() req: any) {
    return this.sales.createNetSale(dto, req.user?.userId, req.user?.role);
  }

  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  @Get('invoices')
  listInvoices(@Query() q: QueryInvoicesDto) {
    return this.sales.findAll(q);
  }

  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  @Get('invoices/:id')
  getInvoice(@Param('id') id: string) {
    return this.sales.findOne(id);
  }

  /**
   * سرگذشتِ یک فاکتور: فاکتور، مرجوعی‌ها، اصلاحیه‌ها، دریافت‌ها و… با تاریخ —
   * خوراکِ نوارِ پایینِ فهرست تا معلوم باشد مانده چرا این عدد است.
   */
  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  @Get('invoices/:id/story')
  getInvoiceStory(@Param('id') id: string) {
    return this.sales.invoiceStory(id);
  }

  // ابطال فاکتور — فروشنده اجازه ندارد، فقط مدیر.
  @Roles(Role.ADMIN, Role.MANAGER)
  @Post('invoices/:id/cancel')
  cancelInvoice(
    @Param('id') id: string,
    @Body() dto: CancelInvoiceDto,
    @Req() req: any,
  ) {
    return this.sales.cancelInvoice(id, dto.reason, req.user?.userId);
  }

  // ردیف‌های قابل‌برگشتِ یک فاکتور — خوراکِ صفحه‌ی مرجوعی.
  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  @Get('invoices/:id/returnable')
  returnable(@Param('id') id: string) {
    return this.returns.returnableLines(id);
  }

  // ---------- عملیاتِ یکپارچه (adjust) ----------

  /**
   * ردیف‌های قابلِ ویرایش برای حالتِ یکپارچه — تلفیقِ returnable و correctable:
   * سقفِ برگشت، قیمت مؤثرِ برگشت، تعداد و قیمتِ فعلیِ هر قلم.
   */
  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  @Get('invoices/:id/adjustable')
  adjustable(@Param('id') id: string) {
    return this.adjustments.adjustableLines(id);
  }

  /**
   * ثبتِ عملیاتِ یکپارچه — مرجوعی + قلمِ تازه + تصحیح تعداد/قیمت + تسویه‌ی
   * اختلاف، همه در یک تراکنشِ اتمیک. سندهای حاصل همان SaleReturn و
   * SaleCorrection‌اند که با operationKey مشترک به هم وصل شده‌اند.
   */
  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  @Post('invoices/:id/adjust')
  adjustInvoice(
    @Param('id') id: string,
    @Body() dto: CreateAdjustDto,
    @Req() req: any,
  ) {
    return this.adjustments.adjust(id, dto, req.user?.userId, req.user?.role);
  }

  // ---------- برگشتِ پرداخت ----------

  /*
   * خنثی‌سازیِ پرداختِ ثبت‌شده: کارتخوان برگشت زد، بانک رد کرد. فاکتور سرِ
   * جای می‌ماند، مانده‌اش به بدهی برمی‌گردد و دفترِ مشتری بدهکار می‌شود.
   * مثل برگشتِ وجه، فقط مدیر/نماینده — فروشنده‌ی عادی پول را برنمی‌گرداند.
   */
  @Roles(Role.ADMIN, Role.MANAGER)
  @Post('invoices/:id/reverse-payment')
  reversePayment(
    @Param('id') id: string,
    @Body() dto: ReversePaymentDto,
    @Req() req: any,
  ) {
    return this.reversals.reverse(id, dto, req.user?.userId);
  }

  /** سندهای برگشتِ یک فاکتور — برای نمایش تاریخچه در صفحه‌ی فاکتور. */
  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  @Get('invoices/:id/payment-reversals')
  listPaymentReversals(@Param('id') id: string) {
    return this.reversals.listByInvoice(id);
  }

  /*
   * وضعیتِ تسویه‌ی فاکتور — خوراکِ پنلِ «اصلاح نحوهٔ پرداخت».
   *
   * برای فروشنده هم باز است: خودش باید ببیند چرا دکمه‌ی اصلاح خاموش است
   * (`blockedReason`) — پنهان‌کردنش فقط زنگِ «چرا کار نمی‌کند» می‌شود.
   */
  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  @Get('invoices/:id/settlement')
  invoiceSettlement(@Param('id') id: string, @Req() req: any) {
    return this.recompose.settlement(id, req.user?.role);
  }

  /*
   * بازنویسیِ تقسیمِ پرداخت‌های یک فاکتورِ ثبت‌شده.
   *
   * «کارت ۱۰۰م ← نقد ۳۰م + نسیه ۷۰م»: تقسیمِ قبلی خنثی و تقسیمِ تازه ثبت
   * می‌شود، با یک ردیفِ دفتر و یک سندِ خودکار — همه در یک تراکنش. فروشنده هم
   * می‌تواند، ولی فقط روی فاکتورهای همین روز (یا حسابِ باز)؛ گذشته دستِ مدیر است.
   */
  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  @Post('invoices/:id/recompose-payments')
  recomposePayments(
    @Param('id') id: string,
    @Body() dto: RecomposePaymentsDto,
    @Req() req: any,
  ) {
    return this.recompose.recompose(id, dto, req.user?.userId, req.user?.role);
  }

  // ---------- برگشت از فروش (مرجوعی) ----------

  /*
   * ثبت مرجوعی. روی فاکتورِ نهایی مثل ابطال فقط مدیر — چون وجه می‌تواند نقداً از
   * صندوق برگردد. روی فاکتورِ جاریِ حساب باز اما صندوق‌دار هم می‌تواند: آنجا
   * برگشت اجباراً «کسر از حساب» است و پولی از صندوق بیرون نمی‌رود. تفکیکِ دقیق
   * در خودِ سرویس انجام می‌شود، چون فقط آنجا وضعیتِ فاکتور معلوم است.
   */
  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  @Post('returns')
  createReturn(@Body() dto: CreateReturnDto, @Req() req: any) {
    return this.returns.createReturn(dto, req.user?.userId, req.user?.role);
  }

  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  @Get('returns')
  listReturns(
    @Query('warehouseId') warehouseId?: string,
    @Query('customerId') customerId?: string,
    @Query('invoiceId') invoiceId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.returns.findAll({
      warehouseId,
      customerId,
      invoiceId,
      from,
      to,
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 50,
    });
  }

  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  @Get('returns/:id')
  getReturn(@Param('id') id: string) {
    return this.returns.findOne(id);
  }

  // ---------- اصلاحیه‌ی فاکتور ----------

  /**
   * ردیف‌های قابل‌اصلاحِ یک فاکتور — «قبلی (وضعیتِ فعلی)» برای فرمِ اصلاحیه.
   * فاکتورهای نهایی و فاکتورِ جاریِ حساب باز؛ فقط باطل‌شده نه.
   */
  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  @Get('invoices/:id/correctable')
  correctable(@Param('id') id: string) {
    return this.corrections.correctableLines(id);
  }

  /**
   * ثبت اصلاحیه — سندِ جدا با شماره و دلیلِ اجباری؛ فاکتور اصلی دست نمی‌خورد.
   * قیمت/تعداد را تصحیح می‌کند و دفتر و موجودی را جبران می‌کند.
   */
  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  @Post('corrections')
  createCorrection(@Body() dto: CreateCorrectionDto, @Req() req: any) {
    return this.corrections.createCorrection(
      dto,
      req.user?.userId,
      req.user?.role,
    );
  }

  /**
   * تغییرِ توضیحِ ردیف‌های یک فاکتور — بدون ساختنِ سند.
   * چراییِ جدابودنش از اصلاحیه، بالای `updateLineNotes` نوشته شده.
   */
  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  @Post('invoices/:id/line-notes')
  updateLineNotes(
    @Param('id') id: string,
    @Body() dto: UpdateLineNotesDto,
    @Req() req: any,
  ) {
    return this.corrections.updateLineNotes(
      id,
      dto.notes.map((n) => ({
        saleLogId: n.saleLogId,
        lineNote: n.lineNote ?? null,
      })),
      req.user?.role,
    );
  }

  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  @Get('corrections')
  listCorrections(
    @Query('warehouseId') warehouseId?: string,
    @Query('customerId') customerId?: string,
    @Query('invoiceId') invoiceId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.corrections.findAll({
      warehouseId,
      customerId,
      invoiceId,
      from,
      to,
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 50,
    });
  }

  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  @Get('corrections/:id')
  getCorrection(@Param('id') id: string) {
    return this.corrections.findOne(id);
  }

  // ---------- مشتری ----------

  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  @Get('customers')
  searchCustomers(
    @Query('q') q?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('sortBy') sortBy?: string,
    @Query('categoryId') categoryId?: string,
    @Query('onlyDebtors') onlyDebtors?: string,
    @Query('segment') segment?: string,
  ) {
    const seg: CustomerSegment | undefined =
      segment === 'RETAIL' || segment === 'WHOLESALE' ? segment : undefined;
    return this.customers.search(
      q,
      page ? Number(page) : 1,
      pageSize ? Number(pageSize) : 50,
      sortBy as CustomerSort | undefined,
      categoryId,
      onlyDebtors === 'true',
      seg,
    );
  }

  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  @Get('customers/hub-stats')
  customerHubStats() {
    return this.customers.hubStats();
  }

  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  @Get('customers/lookup')
  lookupCustomer(
    @Query('phone') phone?: string,
    @Query('name') name?: string,
  ) {
    return this.customers.lookupIdentity(phone, name);
  }

  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  @Get('customers/:id')
  getCustomer(@Param('id') id: string) {
    return this.customers.findOne(id);
  }

  /**
   * آمار خرید دوره‌ای مشتری — این ماه، ماه قبل، کل و میانگین فاکتور.
   * برای کارت‌های خلاصه‌ی پرونده‌ی مشتری.
   */
  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  @Get('customers/:id/stats')
  customerStats(@Param('id') id: string) {
    return this.customers.purchaseStats(id);
  }

  /**
   * چک‌های یک مشتری — تبِ «چک‌ها» در پرونده‌ی مشتری؛ چرخه‌ی کامل هر چک با
   * وضعیتش (نزد ما / سپرده‌شده / وصول / برگشتی) و سندِ مبدا.
   */
  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  @Get('customers/:id/cheques')
  customerCheques(@Param('id') id: string) {
    return this.cheques.listForCustomer(id);
  }

  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  // فقط نام لازم است — ثبت مشتری بدون شماره باید ممکن باشد.
  @Post('customers')
  createCustomer(@Body() body: CreateCustomerDto) {
    return this.customers.create(body);
  }

  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  @Post('customers/:id/phones')
  addPhone(@Param('id') id: string, @Body() body: CustomerPhoneDto) {
    return this.customers.addPhone(id, body);
  }

  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  @Delete('customers/:id/phones/:phoneId')
  removePhone(@Param('id') id: string, @Param('phoneId') phoneId: string) {
    return this.customers.removePhone(id, phoneId);
  }

  /**
   * تعیین شماره‌ی اصلی مشتری — بقیه‌ی شماره‌های همین مشتری غیراصلی می‌شوند.
   * در تراکنش انجام می‌شود تا هیچ‌وقت دو شماره‌ی اصلی کنار هم ننشینند.
   */
  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  @Post('customers/:id/phones/:phoneId/primary')
  setPrimaryPhone(@Param('id') id: string, @Param('phoneId') phoneId: string) {
    return this.customers.setPrimaryPhone(id, phoneId);
  }

  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  @Patch('customers/:id')
  updateCustomer(@Param('id') id: string, @Body() body: UpdateCustomerDto) {
    return this.customers.update(id, body);
  }

  // غیرفعال‌سازی مشتری — فقط مدیر.
  @Roles(Role.ADMIN, Role.MANAGER)
  @Delete('customers/:id')
  deactivateCustomer(@Param('id') id: string) {
    return this.customers.deactivate(id);
  }

  // ---------- دسته‌های مشتری ----------

  /** همه‌ی دسته‌ها با شمارش مشتری — صفحه‌ی مدیریت. */
  @Roles(Role.ADMIN, Role.MANAGER)
  @Get('customer-categories')
  customerCategories() {
    return this.categories.list();
  }

  /** فقط دسته‌های فعال — برای dropdown فرم‌ها و فیلتر. فروشنده هم می‌بیند. */
  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  @Get('customer-categories/active')
  activeCustomerCategories() {
    return this.categories.active();
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @Post('customer-categories')
  createCustomerCategory(@Body() dto: CreateCustomerCategoryDto) {
    return this.categories.create(dto);
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @Patch('customer-categories/:id')
  updateCustomerCategory(
    @Param('id') id: string,
    @Body() dto: UpdateCustomerCategoryDto,
  ) {
    return this.categories.update(id, dto);
  }

  /** غیرفعال‌سازی — مشتری‌ها دست نمی‌خورند، فقط از انتخاب‌های جدید می‌افتد. */
  @Roles(Role.ADMIN, Role.MANAGER)
  @Delete('customer-categories/:id')
  deactivateCustomerCategory(@Param('id') id: string) {
    return this.categories.deactivate(id);
  }

  // ---------- چرخه‌ی چک ----------

  /*
   * وضعیتِ چک پول جابه‌جا می‌کند (برگشت بدهی را برمی‌گرداند)، پس مثل ابطال و
   * مرجوعیِ فاکتورِ نهایی دستِ مدیر است. صندوق‌دار چک‌ها را می‌بیند ولی
   * وضعیتشان را عوض نمی‌کند.
   */
  @Roles(Role.ADMIN, Role.MANAGER)
  @Post('cheques/:id/deposit')
  depositCheque(@Param('id') id: string) {
    return this.cheques.deposit(id);
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @Post('cheques/:id/cash')
  cashCheque(@Param('id') id: string, @Req() req: any) {
    return this.cheques.cash(id, req.user?.userId);
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @Post('cheques/:id/bounce')
  bounceCheque(
    @Param('id') id: string,
    @Body() body: { reason?: string },
    @Req() req: any,
  ) {
    return this.cheques.bounce(id, body?.reason, req.user?.userId);
  }

  // ---------- حساب باز (فاکتور کلیِ جاری) ----------

  /**
   * فهرست حساب‌های بازِ فعال — برای دکمه‌ی «حساب باز» در صندوق.
   * هر حساب: مشتری، جمع کل، تعداد نوبت‌ها، اولین/آخرین خرید.
   */
  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  @Get('open-accounts')
  listOpenAccounts() {
    return this.openAccounts.list();
  }

  /**
   * پرونده‌ی یک حساب باز — همه‌ی فاکتورهای بازِ مشتری با ردیف‌هایشان.
   * همین خوراکِ «با یک تیک همه‌ی آنچه برده» در صندوق است.
   */
  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  @Get('open-accounts/:id')
  getOpenAccount(@Param('id') id: string) {
    return this.openAccounts.get(id);
  }

  /**
   * برگه‌ی تجمیعیِ کلِ حساب — خوراکِ چاپِ «فاکتور کلی».
   *
   * برخلافِ پرونده، فاکتورهای تسویه‌شده را هم می‌آورد؛ وگرنه دقیقاً بعد از
   * تسویه — همان لحظه‌ای که مشتری برگه می‌خواهد — خالی برمی‌گشت.
   */
  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  @Get('open-accounts/:id/sheet')
  openAccountSheet(@Param('id') id: string) {
    return this.openAccounts.sheet(id);
  }

  /**
   * بازکردن حساب برای مشتری (یا ادامه‌ی حسابِ موجود).
   * idempotent: اگر حسابِ بازِ فعالی دارد همان را برمی‌گرداند.
   */
  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  @Post('customers/:id/open-account')
  ensureOpenAccount(@Param('id') id: string) {
    return this.openAccounts.ensureOpen(id);
  }

  /**
   * تسویه‌ی حساب باز — همه‌ی فاکتورهای بازِ حساب CONFIRMED می‌شوند و حساب
   * SETTLED. بدهی در لحظه‌ی هر نوبت در دفتر بود؛ پول از مسیرِ «دریافت» گرفته
   * می‌شود.
   */
  /*
   * تسویه پولی جابه‌جا نمی‌کند — فقط نوبت‌ها را نهایی می‌کند و بدهی از قبل در
   * دفتر بوده. مشتری پشتِ پیشخوان ایستاده، پس صندوق‌دار هم باید بتواند ببندد.
   */
  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  @Post('open-accounts/:id/settle')
  settleOpenAccount(@Param('id') id: string, @Req() req: any) {
    return this.openAccounts.settle(id, req.user?.userId);
  }

  // ---------- حساب باز و مطالبات ----------

  /**
   * همه‌ی مشتریانِ دارای حساب باز.
   *
   * هم دکمه‌ی «حساب باز» در صندوق از این می‌خورد، هم گزارش مطالبات — یک فرمول،
   * یک عدد.
   */
  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  @Get('debtors')
  debtors(
    @Query('q') q?: string,
    @Query('onlyOverdue') onlyOverdue?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.ledger.debtors({
      q,
      onlyOverdue: onlyOverdue === 'true',
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 50,
    });
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @Get('receivables/summary')
  receivablesSummary() {
    return this.ledger.receivablesSummary();
  }

  /**
   * همه‌ی مشتریانِ با مانده‌ی غیرصفر — بدهکار و طلبکار با هم.
   *
   * فهرستِ «حساب باز» صندوق از این می‌خورد: مشتریِ نسیه‌ای که فاکتورش از مسیر
   * معمول ثبت شده و به هیچ «حسابِ کلی» وصل نیست هم اینجا دیده می‌شود، و
   * طلبکارها (مانده‌ی منفی از مرجوعی/پرداخت) هم. مانده از خودِ دفتر می‌آید.
   */
  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  @Get('customer-balances')
  customerBalances(@Query('q') q?: string) {
    return this.ledger.accountBalances({ q });
  }

  /** اعلان‌ها — بدهی معوق و چکِ نزدیکِ سررسید. */
  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  @Get('alerts')
  alerts() {
    return this.ledger.alerts();
  }

  // ---------- حساب مشتری ----------

  /**
   * صورت‌حسابِ کاملِ مشتری — همه‌ی کالاهایی که برده و همه‌ی مبالغی که پرداخته،
   * با جزئیاتِ هر قلم و هر پرداخت (شاملِ چک).
   *
   * جدا از `statement` که گردشِ حسابِ دفتری است و قلمِ کالا ندارد.
   */
  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  @Get('customers/:id/full-statement')
  fullStatement(
    @Param('id') id: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
  ) {
    return this.statements.fullStatement(id, { startDate, endDate });
  }

  /**
   * صورتحساب مشتری — گردش با مانده‌ی متحرک + خلاصه‌ی بازه (اول/جمع‌ها/پایان دوره).
   * format=excel فایل xlsx با سرستون‌های فارسی می‌دهد.
   */
  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  @Get('customers/:id/statement')
  async statement(
    @Param('id') id: string,
    @Query()
    q: {
      startDate?: string;
      endDate?: string;
      page?: number;
      limit?: number;
      format?: string;
    },
    @Res({ passthrough: true }) res: Response,
  ) {
    const r = await this.ledger.statement(id, {
      startDate: q.startDate,
      endDate: q.endDate,
      page: q.page ? Number(q.page) : 1,
      limit: q.format === 'excel' ? 10_000 : q.limit ? Number(q.limit) : 50,
    });
    if (q.format === 'excel') return statementToExcel(res, r.rows.data);
    return r;
  }

  /**
   * بررسی اعتبار پیش از ثبت فروش نسیه/حساب باز.
   *
   * هم‌راستا با assertCreditLimit در SalesService: عبور از سقف در ثبت نسیه
   * مجاز نیست و UI از این پاسخ برای قفل و نمایش پیام پیش از ثبت استفاده می‌کند.
   */
  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  @Get('customers/:id/credit-check')
  creditCheck(@Param('id') id: string, @Query('amount') amount?: string) {
    return this.ledger.creditCheck(id, amount ? Number(amount) : 0);
  }

  /**
   * مانده‌ی اول دوره — بدهیِ مشتری از پیش از نرم‌افزار.
   * فقط مدیر، و فقط یک بار برای هر مشتری.
   */
  @Roles(Role.ADMIN, Role.MANAGER)
  @Post('customers/:id/opening-balance')
  openingBalance(
    @Param('id') id: string,
    @Body() dto: OpeningBalanceDto,
    @Req() req: any,
  ) {
    return this.ledger.setOpeningBalance(
      id,
      dto.amount,
      req.user?.userId,
      dto.note,
    );
  }

  /**
   * اصلاح دستی حساب — با دلیل اجباری.
   * ردیف قبلی هیچ‌وقت پاک نمی‌شود؛ این یک ردیف معکوس اضافه می‌کند.
   */
  @Roles(Role.ADMIN, Role.MANAGER)
  @Post('customers/:id/adjust')
  adjust(
    @Param('id') id: string,
    @Body() dto: AdjustBalanceDto,
    @Req() req: any,
  ) {
    return this.ledger.adjust(id, dto.amount, dto.reason, req.user?.userId);
  }
}
