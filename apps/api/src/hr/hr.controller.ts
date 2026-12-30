import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Optional,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { createReadStream } from 'fs';
import { Role } from '@prisma/client';

import { Roles } from '../auth/roles.decorator';
import { HrPermission } from './hr-permission.decorator';
import { HrPermissionGuard } from './hr-permission.guard';
import {
  HrDocumentsService,
  HR_DOCUMENT_MAX_BYTES,
} from './hr-documents.service';
import {
  CreateEmployeeDocumentDto,
  CreateHrOnboardingDto,
  ManageEmployeeAccountDto,
} from './dto/hr-onboarding.dto';
import {
  BatchCalculateSlipsDto,
  CalculateSlipDto,
  CreateContractDto,
  CreateDepartmentDto,
  CreateEmployeeDto,
  CreateHrRulingTypeDto,
  CreatePayrollPeriodDto,
  UpdateContractDto,
  UpdateDepartmentDto,
  UpdateEmployeeDto,
  UpdateHrRulingTypeDto,
  CreateLeaveDto,
  UpdateLeaveStatusDto,
  CreateSalaryAdvanceDto,
  UpdateSalaryAdvanceStatusDto,
  UpdatePayrollSettingDto,
  UpdatePayrollSlipDto,
  ReverseSalaryDto,
} from './dto/hr.dto';
import { HrService } from './hr.service';
import { HrSummaryService } from './hr-summary.service';
import {
  CreateProfileRecordDto,
  DecideHrWorkflowDto,
  EmployeeSummaryQueryDto,
  MarkAdvancePaidDto,
  SubmitAdvanceWithWorkflowDto,
  SubmitLeaveWithWorkflowDto,
  UpsertAttendanceDto,
} from './dto/hr-phase6.dto';
import { UploadsService } from '../uploads/uploads.service';
import { SetKioskPinDto } from '../auth/dto/kiosk-pin.dto';

/** کاربرِ احراز‌شده در درخواست (خروجی JwtStrategy). */
interface HrRequestUser {
  userId?: string;
  username?: string;
  role?: string;
  canManageSite?: boolean;
  permissions?: string[];
}

interface HrRequest {
  user: HrRequestUser;
}

/**
 * کنترلر کارگزینی.
 *
 * دو لایهٔ دسترسی:
 *   ۱. `@Roles` — چه نقش‌هایی اجازهٔ ورود به ماژول را دارند (ADMIN/MANAGER و
 *      کارشناس کارگزینی با نقش STAFF).
 *   ۲. `@HrPermission` — چه سطحی از داده (`view` / `manage`) مجاز است. پیش‌فرض
 *      کلاس `view` است تا هیچ مسیر خواندنی‌ای بدون بررسی مجوز نماند؛ مسیرهای
 *      نوشتن صریحاً `manage` و مسیرهای سلف‌سرویس `self` گرفته‌اند.
 *
 * گارد در سطح کلاس نصب شده تا مسیر جدید هم به‌صورت پیش‌فرض محافظت شود.
 */
@Controller('hr')
@Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
@HrPermission('view')
@UseGuards(HrPermissionGuard)
export class HrController {
  constructor(
    private readonly hrService: HrService,
    private readonly hrDocuments: HrDocumentsService,
    private readonly uploads: UploadsService,
    @Optional() private readonly hrSummary?: HrSummaryService,
  ) {}

  // ───────────────────────── استخدام و مدارک پرونده ─────────────────────────

  /** آنچه این کاربر می‌تواند در پنجرهٔ استخدام انجام دهد (ساخت حساب فقط ADMIN). */
  @Get('onboarding/capabilities')
  @HrPermission('view')
  onboardingCapabilities(@Req() req: HrRequest) {
    return this.hrDocuments.capabilities(req.user);
  }

  /**
   * ثبت اتمیک استخدام: پرونده + حکم اولیه + حساب اپ + فهرست مدارک.
   * `clientRequestId` یکتاست، پس قطع شبکه و ارسال دوباره پروندهٔ تکراری نمی‌سازد.
   */
  @Post('onboarding')
  @HrPermission('manage')
  onboard(@Body() dto: CreateHrOnboardingDto, @Req() req: HrRequest) {
    return this.hrDocuments.onboard(dto, req.user);
  }

  @Get('employees/:id/documents')
  @HrPermission('view')
  listEmployeeDocuments(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.hrDocuments.listDocuments(id);
  }

  @Post('employees/:id/documents')
  @HrPermission('manage')
  createEmployeeDocument(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CreateEmployeeDocumentDto,
  ) {
    return this.hrDocuments.createDocument(id, dto);
  }

  @Post('documents/:documentId/pages')
  @HrPermission('manage')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: HR_DOCUMENT_MAX_BYTES } }),
  )
  uploadDocumentPage(
    @Param('documentId', new ParseUUIDPipe()) documentId: string,
    @UploadedFile() file: Express.Multer.File,
    @Body('pageNumber') pageNumber?: string,
    @Body('side') side?: string,
  ) {
    return this.hrDocuments.uploadPage(documentId, file, { pageNumber, side });
  }

  @Put('documents/pages/:pageId')
  @HrPermission('manage')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: HR_DOCUMENT_MAX_BYTES } }),
  )
  replaceDocumentPage(
    @Param('pageId', new ParseUUIDPipe()) pageId: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.hrDocuments.replacePage(pageId, file);
  }

  @Delete('documents/pages/:pageId')
  @HrPermission('manage')
  deleteDocumentPage(@Param('pageId', new ParseUUIDPipe()) pageId: string) {
    return this.hrDocuments.deletePage(pageId);
  }

  @Delete('documents/:documentId')
  @HrPermission('manage')
  deleteEmployeeDocument(
    @Param('documentId', new ParseUUIDPipe()) documentId: string,
  ) {
    return this.hrDocuments.deleteDocument(documentId);
  }

  /** تنها راه خواندن فایل مدرک — نه /storage و نه /uploads. */
  @Get('documents/pages/:pageId/file')
  @HrPermission('view')
  async getDocumentPageFile(
    @Param('pageId', new ParseUUIDPipe()) pageId: string,
    @Query('variant') variant: string | undefined,
    @Query('download') download: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const v = variant === 'thumb' ? 'thumb' : 'full';
    const { absolute, mimeType, fileName } = await this.hrDocuments.getPageFile(
      pageId,
      v,
    );

    const asciiName = fileName.replace(/[^\w.\-]+/g, '_') || 'document';
    res.setHeader('Content-Type', mimeType);
    res.setHeader(
      'Content-Disposition',
      `${download === '1' ? 'attachment' : 'inline'}; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
    );
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return new StreamableFile(createReadStream(absolute));
  }

  /** اتصال حساب آزاد یا ساخت حساب تازه برای پروندهٔ موجود. */
  @Post('employees/:id/account')
  @HrPermission('manage')
  manageEmployeeAccount(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ManageEmployeeAccountDto,
    @Req() req: HrRequest,
  ) {
    return this.hrDocuments.manageAccount(id, dto, req.user);
  }

  /** تنظیم یا حذف پین تبلت مشترک کارگاه برای اپراتور (DEC-02). */
  @Patch('employees/:id/kiosk-pin')
  @HrPermission('manage')
  setEmployeeKioskPin(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: SetKioskPinDto,
    @Req() req: HrRequest,
  ) {
    return this.hrService.setEmployeeKioskPin(id, dto, req.user?.userId);
  }

  // ───────────────────────── آمار و شاخص‌های کلیدی ─────────────────────────
  @Get('stats')
  async getHrStats() {
    return this.hrService.getHrSummaryStats();
  }

  // ───────────────────────── واحدهای سازمانی ─────────────────────────
  @Get('departments')
  async getDepartments() {
    return this.hrService.getDepartments();
  }

  @Post('departments')
  @HrPermission('manage')
  async createDepartment(@Body() dto: CreateDepartmentDto) {
    return this.hrService.createDepartment(dto);
  }

  @Patch('departments/:id')
  @HrPermission('manage')
  async updateDepartment(
    @Param('id') id: string,
    @Body() dto: UpdateDepartmentDto,
  ) {
    return this.hrService.updateDepartment(id, dto);
  }

  // ───────────────────────── پرسنل و پرونده کارگزینی ─────────────────────────
  @Get('available-accounts')
  availableAccounts() {
    return this.hrService.availableAccounts();
  }

  @Get('employees/:id/workshop')
  workshop(@Param('id') id: string) {
    return this.hrService.workshop(id);
  }

  @Get('employees')
  async getEmployees(
    @Query('departmentId') departmentId?: string,
    @Query('search') search?: string,
    @Query('isActive') isActive?: string,
  ) {
    const activeBool =
      isActive === 'true' ? true : isActive === 'false' ? false : undefined;
    return this.hrService.getEmployees(departmentId, search, activeBool);
  }

  @Get('employees/:id')
  async getEmployeeById(@Param('id') id: string) {
    return this.hrService.getEmployeeById(id);
  }

  @Post('employees')
  @HrPermission('manage')
  async createEmployee(@Body() dto: CreateEmployeeDto) {
    return this.hrService.createEmployee(dto);
  }

  @Patch('employees/:id')
  @HrPermission('manage')
  async updateEmployee(
    @Param('id') id: string,
    @Body() dto: UpdateEmployeeDto,
  ) {
    return this.hrService.updateEmployee(id, dto);
  }

  @Delete('employees/:id')
  @HrPermission('manage')
  async deleteEmployee(@Param('id') id: string) {
    return this.hrService.deleteEmployee(id);
  }

  @Post('employees/:id/avatar')
  @HrPermission('manage')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }),
  )
  uploadEmployeeAvatar(
    @Param('id', new ParseUUIDPipe()) id: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.uploads.uploadEmployeeAvatar(id, file);
  }

  @Delete('employees/:id/avatar')
  @HrPermission('manage')
  deleteEmployeeAvatar(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.uploads.deleteEmployeeAvatar(id);
  }

  // ───────────────────────── انواع احکام و قراردادها (تنظیمات کارگزینی) ─────────────────────────
  @Get('ruling-types')
  async getRulingTypes(@Query('category') category?: string) {
    return this.hrService.getRulingTypes(category);
  }

  @Post('ruling-types')
  @HrPermission('manage')
  async createRulingType(@Body() dto: CreateHrRulingTypeDto) {
    return this.hrService.createRulingType(dto);
  }

  @Patch('ruling-types/:id')
  @HrPermission('manage')
  async updateRulingType(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateHrRulingTypeDto,
  ) {
    return this.hrService.updateRulingType(id, dto);
  }

  @Delete('ruling-types/:id')
  @HrPermission('manage')
  async deleteRulingType(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.hrService.deleteRulingType(id);
  }

  // ───────────────────────── احکام کارگزینی (Staff Decrees) ─────────────────────────
  @Get('contracts')
  async getContracts(
    @Query('employeeId') employeeId?: string,
    @Query('isActive') isActive?: string,
  ) {
    const activeBool =
      isActive === 'true' ? true : isActive === 'false' ? false : undefined;
    return this.hrService.getContracts(employeeId, activeBool);
  }

  @Get('contracts/:id')
  async getContractById(@Param('id') id: string) {
    return this.hrService.getContractById(id);
  }

  @Post('contracts')
  @HrPermission('manage')
  async createContract(@Body() dto: CreateContractDto) {
    return this.hrService.createContract(dto);
  }

  @Patch('contracts/:id')
  @HrPermission('manage')
  async updateContract(
    @Param('id') id: string,
    @Body() dto: UpdateContractDto,
  ) {
    return this.hrService.updateContract(id, dto);
  }

  @Delete('contracts/:id')
  @HrPermission('manage')
  async deleteContract(@Param('id') id: string) {
    return this.hrService.deleteContract(id);
  }

  // ───────────────────────── دوره‌ها و فیش‌های حقوقی ─────────────────────────
  @Get('payroll-periods')
  @HrPermission('payroll')
  async getPayrollPeriods() {
    return this.hrService.getPayrollPeriods();
  }

  @Post('payroll-periods')
  @HrPermission('payroll')
  async createPayrollPeriod(@Body() body: CreatePayrollPeriodDto) {
    return this.hrService.createPayrollPeriod(
      body.year,
      body.month,
      body.title,
    );
  }

  /** نرخ‌ها و قوانین حقوق سال (حداقل دستمزد، بیمه، ضرایب، مرخصی، معافیت و پله‌های مالیات). */
  @Get('payroll-settings')
  @HrPermission('rates_read')
  async getPayrollSetting(@Query('year') year?: string) {
    return this.hrService.getPayrollSetting(year);
  }

  @Put('payroll-settings/:year')
  @HrPermission('payroll')
  async updatePayrollSetting(
    @Param('year', new ParseIntPipe()) year: number,
    @Body() dto: UpdatePayrollSettingDto,
  ) {
    return this.hrService.upsertPayrollSetting(year, dto);
  }

  @Get('payroll-periods/:id/export.xlsx')
  @HrPermission('payroll')
  @Roles(Role.ADMIN)
  async payrollWorkbook(@Param('id') id:string,@Res({passthrough:true}) res:Response) {
    res.setHeader('Cache-Control','private, no-store');
    return new StreamableFile(await this.hrService.payrollWorkbook(id), {
      type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      disposition:'attachment; filename="hr.xlsx"',
    });
  }

  @Post('payroll-periods/:id/finalize')
  @HrPermission('payroll')
  finalizePayrollPeriod(@Param('id') id: string) {
    return this.hrService.finalizePayrollPeriod(id);
  }

  @Get('payroll-periods/:id/slips')
  @HrPermission('payroll')
  async getPayrollSlips(@Param('id') periodId: string) {
    return this.hrService.getPayrollSlips(periodId);
  }

  @Post('payroll-slips/calculate')
  @HrPermission('payroll')
  async calculatePayrollSlip(@Body() dto: CalculateSlipDto) {
    return this.hrService.calculatePayrollSlip(dto);
  }

  @Post('payroll-slips/batch')
  @HrPermission('payroll')
  async batchCalculatePayrollSlip(@Body() dto: BatchCalculateSlipsDto) {
    return this.hrService.batchCalculatePayroll(
      dto.periodId,
      dto.defaultWorkingDays,
    );
  }

  @Get('payroll-slips/:id')
  @HrPermission('payroll')
  async getPayrollSlipById(@Param('id') id: string) {
    return this.hrService.getPayrollSlipById(id);
  }

  @Post('payroll-slips/:id/reverse-payment')
  @HrPermission('payroll')
  async reverseSalaryPayment(
    @Param('id') id: string,
    @Body() dto: ReverseSalaryDto,
    @Req() req: HrRequest,
  ) {
    return this.hrSummary!.reverseSalaryPayment(this.summaryActor(req), id, dto.voucherId, dto.reason);
  }

  @Patch('payroll-slips/:id')
  @HrPermission('payroll')
  async updatePayrollSlip(
    @Param('id') id: string,
    @Body() dto: UpdatePayrollSlipDto,
    @Req() req: HrRequest,
  ) {
    if (dto.status === 'PAID') {
      return this.hrSummary!.paySalary(this.summaryActor(req), id, dto.treasuryAccountId, dto.paymentReference, dto.expectedUpdatedAt);
    }
    return this.hrService.updatePayrollSlip(id, dto);
  }

  @Get('payroll-periods/:id/tamin-diskette')
  @HrPermission('payroll')
  async getTaminDiskette(@Param('id') periodId: string) {
    return this.hrService.generateTaminDiskette(periodId);
  }

  @Get('payroll-periods/:id/paya-file')
  @HrPermission('payroll')
  @Header('Cache-Control', 'private, no-store')
  async getPayaPaymentFile(
    @Param('id') periodId: string,
    @Req() req: HrRequest,
    @Query('repeatAfter') repeatAfter?: string,
  ) {
    return this.hrService.generatePayaPaymentFile(periodId, this.summaryActor(req).userId, repeatAfter);
  }

  // ───────────────────────── مدیریت مرخصی پرسنل ─────────────────────────
  // سلف‌سرویس: STAFF/SALES فقط رکورد خودشان را می‌بینند/می‌سازند (در سرویس).
  @Get('leaves')
  @HrPermission('self')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  async getLeaves(
    @Query('employeeId') employeeId: string | undefined,
    @Query('status') status: string | undefined,
    @Query('leaveType') leaveType: string | undefined,
    @Req() req: HrRequest,
  ) {
    return this.hrService.getLeaves(
      { employeeId, status, leaveType },
      req.user,
    );
  }

  @Get('leaves/balance/:employeeId')
  @HrPermission('self')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  async getLeaveBalance(
    @Param('employeeId') employeeId: string,
    @Query('year') year: string | undefined,
    @Req() req: HrRequest,
  ) {
    return this.hrService.getLeaveBalance(employeeId, req.user, year);
  }

  @Post('leaves')
  @HrPermission('self')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  async createLeave(@Body() dto: CreateLeaveDto, @Req() req: HrRequest) {
    return this.hrService.createLeave(dto, req.user);
  }

  @Patch('leaves/:id/status')
  @HrPermission('manage')
  async updateLeaveStatus(
    @Param('id') id: string,
    @Body() dto: UpdateLeaveStatusDto,
    @Req() req: HrRequest,
  ) {
    return this.hrService.updateLeaveStatus(id, dto, req.user);
  }

  @Delete('leaves/:id')
  @HrPermission('self')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  async deleteLeave(@Param('id') id: string, @Req() req: HrRequest) {
    return this.hrService.deleteLeave(id, req.user);
  }

  // ───────────────────────── مدیریت مساعده و وام پرسنلی ─────────────────────────
  @Get('advances')
  @HrPermission('self')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  async getSalaryAdvances(
    @Query('employeeId') employeeId: string | undefined,
    @Query('periodYear') periodYear: string | undefined,
    @Query('periodMonth') periodMonth: string | undefined,
    @Query('status') status: string | undefined,
    @Query('page') page: string | undefined,
    @Query('limit') limit: string | undefined,
    @Req() req: HrRequest,
  ) {
    return this.hrService.getSalaryAdvances(
      {
        employeeId,
        periodYear: periodYear ? Number(periodYear) : undefined,
        periodMonth: periodMonth ? Number(periodMonth) : undefined,
        status,
        page: page !== undefined ? Number(page) : undefined,
        limit: limit !== undefined ? Number(limit) : undefined,
      },
      req.user,
    );
  }

  @Post('advances')
  @HrPermission('self')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  async createSalaryAdvance(
    @Body() dto: CreateSalaryAdvanceDto,
    @Req() req: HrRequest,
  ) {
    return this.hrService.createSalaryAdvance(dto, req.user);
  }

  @Patch('advances/:id/status')
  @HrPermission('manage')
  async updateSalaryAdvanceStatus(
    @Param('id') id: string,
    @Body() dto: UpdateSalaryAdvanceStatusDto,
    @Req() req: HrRequest,
  ) {
    if (dto.status === 'PAID') return this.hrSummary!.markAdvancePaid(this.summaryActor(req), id, { paidDate:dto.paidDate, treasuryAccountId:dto.treasuryAccountId });
    return this.hrService.updateSalaryAdvanceStatus(id, dto, req.user);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // فاز ۶: پروندهٔ خلاصهٔ بازه‌دار، حضور و غیاب، سوابق پرسنلی و پُل گردش کار
  // ══════════════════════════════════════════════════════════════════════════

  private summaryActor(req: HrRequest) {
    return {
      userId: String(req.user?.userId ?? ''),
      role: req.user?.role,
      permissions: req.user?.permissions,
      canManageSite: req.user?.canManageSite,
    };
  }

  @Get('employees/:id/summary')
  @HrPermission('self')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  async getEmployeeSummary(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: EmployeeSummaryQueryDto,
    @Req() req: HrRequest,
  ) {
    return this.hrSummary!.getEmployeeSummary(this.summaryActor(req), id, query);
  }

  @Get('employees/:id/attendance')
  @HrPermission('self')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  async listEmployeeAttendance(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('from') from: string | undefined,
    @Query('to') to: string | undefined,
    @Req() req: HrRequest,
  ) {
    return this.hrSummary!.listAttendance(this.summaryActor(req), id, from, to);
  }

  @Get('attendance')
  @HrPermission('view')
  async listDailyAttendance(
    @Query('date') date: string | undefined,
    @Query('from') from: string | undefined,
    @Query('to') to: string | undefined,
    @Query('departmentId') departmentId: string | undefined,
  ) {
    return this.hrSummary!.listAllAttendance({ date, from, to, departmentId });
  }

  @Put('attendance')
  @HrPermission('approve')
  async upsertAttendance(@Body() dto: UpsertAttendanceDto, @Req() req: HrRequest) {
    return this.hrSummary!.upsertAttendance(this.summaryActor(req), dto);
  }

  @Post('employees/:id/records')
  @HrPermission('approve')
  async createEmployeeRecord(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateProfileRecordDto,
    @Req() req: HrRequest,
  ) {
    return this.hrSummary!.createProfileRecord(this.summaryActor(req), id, dto);
  }

  @Delete('records/:recordId')
  @HrPermission('approve')
  async deleteEmployeeRecord(
    @Param('recordId', ParseUUIDPipe) recordId: string,
    @Req() req: HrRequest,
  ) {
    return this.hrSummary!.deleteProfileRecord(this.summaryActor(req), recordId);
  }

  @Post('leaves/workflow')
  @HrPermission('self')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  async submitLeaveWithWorkflow(
    @Body() dto: SubmitLeaveWithWorkflowDto,
    @Req() req: HrRequest,
  ) {
    return this.hrSummary!.submitLeaveWithWorkflow(this.summaryActor(req), dto);
  }

  @Post('leaves/:id/decide')
  @HrPermission('self')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  async decideLeaveWorkflow(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DecideHrWorkflowDto,
    @Req() req: HrRequest,
  ) {
    return this.hrSummary!.decideLeaveWorkflow(this.summaryActor(req), id, dto);
  }

  @Post('advances/workflow')
  @HrPermission('self')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  async submitAdvanceWithWorkflow(
    @Body() dto: SubmitAdvanceWithWorkflowDto,
    @Req() req: HrRequest,
  ) {
    return this.hrSummary!.submitAdvanceWithWorkflow(this.summaryActor(req), dto);
  }

  @Post('advances/:id/decide')
  @HrPermission('self')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  async decideAdvanceWorkflow(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DecideHrWorkflowDto,
    @Req() req: HrRequest,
  ) {
    return this.hrSummary!.decideAdvanceWorkflow(this.summaryActor(req), id, dto);
  }

  @Get('payroll-accounts')
  @HrPermission('self')
  @Roles(Role.ADMIN,Role.MANAGER,Role.STAFF,Role.SALES)
  payrollAccounts(@Req() req: HrRequest) {
    return this.hrSummary!.payrollAccounts(this.summaryActor(req));
  }

  @Post('advances/:id/pay')
  @HrPermission('self')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  async markAdvancePaid(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MarkAdvancePaidDto,
    @Req() req: HrRequest,
  ) {
    return this.hrSummary!.markAdvancePaid(this.summaryActor(req), id, dto);
  }
}
