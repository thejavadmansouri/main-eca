import {
  Body,
  Controller,
  Delete,
  Get,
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
  CreatePayrollPeriodDto,
  UpdateContractDto,
  UpdateDepartmentDto,
  UpdateEmployeeDto,
  CreateLeaveDto,
  UpdateLeaveStatusDto,
  CreateSalaryAdvanceDto,
  UpdateSalaryAdvanceStatusDto,
  UpdatePayrollSettingDto,
  UpdatePayrollSlipDto,
} from './dto/hr.dto';
import { HrService } from './hr.service';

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
  async getPayrollPeriods() {
    return this.hrService.getPayrollPeriods();
  }

  @Post('payroll-periods')
  @HrPermission('manage')
  async createPayrollPeriod(@Body() body: CreatePayrollPeriodDto) {
    return this.hrService.createPayrollPeriod(
      body.year,
      body.month,
      body.title,
    );
  }

  /** نرخ‌های قانونی سال (حداقل دستمزد، معافیت و پله‌های مالیات). */
  @Get('payroll-settings')
  @HrPermission('view')
  async getPayrollSetting(@Query('year') year?: string) {
    return this.hrService.getPayrollSetting(year);
  }

  @Put('payroll-settings/:year')
  @HrPermission('manage')
  async updatePayrollSetting(
    @Param('year', new ParseIntPipe()) year: number,
    @Body() dto: UpdatePayrollSettingDto,
  ) {
    return this.hrService.upsertPayrollSetting(year, dto);
  }

  @Get('payroll-periods/:id/slips')
  async getPayrollSlips(@Param('id') periodId: string) {
    return this.hrService.getPayrollSlips(periodId);
  }

  @Post('payroll-slips/calculate')
  @HrPermission('manage')
  async calculatePayrollSlip(@Body() dto: CalculateSlipDto) {
    return this.hrService.calculatePayrollSlip(dto);
  }

  @Post('payroll-slips/batch')
  @HrPermission('manage')
  async batchCalculatePayrollSlip(@Body() dto: BatchCalculateSlipsDto) {
    return this.hrService.batchCalculatePayroll(
      dto.periodId,
      dto.defaultWorkingDays,
    );
  }

  @Get('payroll-slips/:id')
  async getPayrollSlipById(@Param('id') id: string) {
    return this.hrService.getPayrollSlipById(id);
  }

  @Patch('payroll-slips/:id')
  @HrPermission('manage')
  async updatePayrollSlip(
    @Param('id') id: string,
    @Body() dto: UpdatePayrollSlipDto,
  ) {
    return this.hrService.updatePayrollSlip(id, dto);
  }

  @Get('payroll-periods/:id/tamin-diskette')
  async getTaminDiskette(@Param('id') periodId: string) {
    return this.hrService.generateTaminDiskette(periodId);
  }

  @Get('payroll-periods/:id/paya-file')
  async getPayaPaymentFile(@Param('id') periodId: string) {
    return this.hrService.generatePayaPaymentFile(periodId);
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
    return this.hrService.updateLeaveStatus(id, dto, req.user?.userId);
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
    @Req() req: HrRequest,
  ) {
    return this.hrService.getSalaryAdvances(
      {
        employeeId,
        periodYear: periodYear ? Number(periodYear) : undefined,
        periodMonth: periodMonth ? Number(periodMonth) : undefined,
        status,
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
  ) {
    return this.hrService.updateSalaryAdvanceStatus(id, dto);
  }
}
