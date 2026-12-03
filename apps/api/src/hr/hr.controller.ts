import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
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
import { HrDocumentsService, HR_DOCUMENT_MAX_BYTES } from './hr-documents.service';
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
  UpdatePayrollSlipDto,
} from './dto/hr.dto';
import { HrService } from './hr.service';

@Controller('hr')
@Roles(Role.ADMIN, Role.MANAGER)
export class HrController {
  constructor(
    private readonly hrService: HrService,
    private readonly hrDocuments: HrDocumentsService,
  ) {}

  // ───────────────────────── استخدام و مدارک پرونده ─────────────────────────

  /** آنچه این کاربر می‌تواند در پنجرهٔ استخدام انجام دهد (ساخت حساب فقط ADMIN). */
  @Get('onboarding/capabilities')
  @HrPermission('view')
  @UseGuards(HrPermissionGuard)
  onboardingCapabilities(@Req() req: any) {
    return this.hrDocuments.capabilities(req.user);
  }

  /**
   * ثبت اتمیک استخدام: پرونده + حکم اولیه + حساب اپ + فهرست مدارک.
   * `clientRequestId` یکتاست، پس قطع شبکه و ارسال دوباره پروندهٔ تکراری نمی‌سازد.
   */
  @Post('onboarding')
  @HrPermission('manage')
  @UseGuards(HrPermissionGuard)
  onboard(@Body() dto: CreateHrOnboardingDto, @Req() req: any) {
    return this.hrDocuments.onboard(dto, req.user);
  }

  @Get('employees/:id/documents')
  @HrPermission('view')
  @UseGuards(HrPermissionGuard)
  listEmployeeDocuments(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.hrDocuments.listDocuments(id);
  }

  @Post('employees/:id/documents')
  @HrPermission('manage')
  @UseGuards(HrPermissionGuard)
  createEmployeeDocument(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CreateEmployeeDocumentDto,
  ) {
    return this.hrDocuments.createDocument(id, dto);
  }

  @Post('documents/:documentId/pages')
  @HrPermission('manage')
  @UseGuards(HrPermissionGuard)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: HR_DOCUMENT_MAX_BYTES } }))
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
  @UseGuards(HrPermissionGuard)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: HR_DOCUMENT_MAX_BYTES } }))
  replaceDocumentPage(
    @Param('pageId', new ParseUUIDPipe()) pageId: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.hrDocuments.replacePage(pageId, file);
  }

  @Delete('documents/pages/:pageId')
  @HrPermission('manage')
  @UseGuards(HrPermissionGuard)
  deleteDocumentPage(@Param('pageId', new ParseUUIDPipe()) pageId: string) {
    return this.hrDocuments.deletePage(pageId);
  }

  @Delete('documents/:documentId')
  @HrPermission('manage')
  @UseGuards(HrPermissionGuard)
  deleteEmployeeDocument(@Param('documentId', new ParseUUIDPipe()) documentId: string) {
    return this.hrDocuments.deleteDocument(documentId);
  }

  /** تنها راه خواندن فایل مدرک — نه /storage و نه /uploads. */
  @Get('documents/pages/:pageId/file')
  @HrPermission('view')
  @UseGuards(HrPermissionGuard)
  async getDocumentPageFile(
    @Param('pageId', new ParseUUIDPipe()) pageId: string,
    @Query('variant') variant: string | undefined,
    @Query('download') download: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const v = variant === 'thumb' ? 'thumb' : 'full';
    const { absolute, mimeType, fileName } = await this.hrDocuments.getPageFile(pageId, v);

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
  @UseGuards(HrPermissionGuard)
  manageEmployeeAccount(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ManageEmployeeAccountDto,
    @Req() req: any,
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
  async createDepartment(@Body() dto: CreateDepartmentDto) {
    return this.hrService.createDepartment(dto);
  }

  @Patch('departments/:id')
  async updateDepartment(@Param('id') id: string, @Body() dto: UpdateDepartmentDto) {
    return this.hrService.updateDepartment(id, dto);
  }

  // ───────────────────────── پرسنل و پرونده کارگزینی ─────────────────────────
  @Get('available-accounts')
  availableAccounts() { return this.hrService.availableAccounts(); }

  @Get('employees/:id/workshop')
  workshop(@Param('id') id: string) { return this.hrService.workshop(id); }

  @Get('employees')
  async getEmployees(
    @Query('departmentId') departmentId?: string,
    @Query('search') search?: string,
    @Query('isActive') isActive?: string,
  ) {
    const activeBool = isActive === 'true' ? true : isActive === 'false' ? false : undefined;
    return this.hrService.getEmployees(departmentId, search, activeBool);
  }

  @Get('employees/:id')
  async getEmployeeById(@Param('id') id: string) {
    return this.hrService.getEmployeeById(id);
  }

  @Post('employees')
  async createEmployee(@Body() dto: CreateEmployeeDto) {
    return this.hrService.createEmployee(dto);
  }

  @Patch('employees/:id')
  async updateEmployee(@Param('id') id: string, @Body() dto: UpdateEmployeeDto) {
    return this.hrService.updateEmployee(id, dto);
  }

  @Delete('employees/:id')
  async deleteEmployee(@Param('id') id: string) {
    return this.hrService.deleteEmployee(id);
  }

  // ───────────────────────── احکام کارگزینی (Staff Decrees) ─────────────────────────
  @Get('contracts')
  async getContracts(
    @Query('employeeId') employeeId?: string,
    @Query('isActive') isActive?: string,
  ) {
    const activeBool = isActive === 'true' ? true : isActive === 'false' ? false : undefined;
    return this.hrService.getContracts(employeeId, activeBool);
  }

  @Get('contracts/:id')
  async getContractById(@Param('id') id: string) {
    return this.hrService.getContractById(id);
  }

  @Post('contracts')
  async createContract(@Body() dto: CreateContractDto) {
    return this.hrService.createContract(dto);
  }

  @Patch('contracts/:id')
  async updateContract(@Param('id') id: string, @Body() dto: UpdateContractDto) {
    return this.hrService.updateContract(id, dto);
  }

  @Delete('contracts/:id')
  async deleteContract(@Param('id') id: string) {
    return this.hrService.deleteContract(id);
  }

  // ───────────────────────── دوره‌ها و فیش‌های حقوقی ─────────────────────────
  @Get('payroll-periods')
  async getPayrollPeriods() {
    return this.hrService.getPayrollPeriods();
  }

  @Post('payroll-periods')
  async createPayrollPeriod(@Body() body: CreatePayrollPeriodDto) {
    return this.hrService.createPayrollPeriod(body.year, body.month, body.title);
  }

  @Get('payroll-periods/:id/slips')
  async getPayrollSlips(@Param('id') periodId: string) {
    return this.hrService.getPayrollSlips(periodId);
  }

  @Post('payroll-slips/calculate')
  async calculatePayrollSlip(@Body() dto: CalculateSlipDto) {
    return this.hrService.calculatePayrollSlip(dto);
  }

  @Post('payroll-slips/batch')
  async batchCalculatePayrollSlip(@Body() dto: BatchCalculateSlipsDto) {
    return this.hrService.batchCalculatePayroll(dto.periodId, dto.defaultWorkingDays);
  }

  @Get('payroll-slips/:id')
  async getPayrollSlipById(@Param('id') id: string) {
    return this.hrService.getPayrollSlipById(id);
  }

  @Patch('payroll-slips/:id')
  async updatePayrollSlip(@Param('id') id: string, @Body() dto: UpdatePayrollSlipDto) {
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
  @Get('leaves')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  async getLeaves(
    @Query('employeeId') employeeId?: string,
    @Query('status') status?: string,
    @Query('leaveType') leaveType?: string,
  ) {
    return this.hrService.getLeaves({ employeeId, status, leaveType });
  }

  @Get('leaves/balance/:employeeId')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  async getLeaveBalance(@Param('employeeId') employeeId: string) {
    return this.hrService.getLeaveBalance(employeeId);
  }

  @Post('leaves')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  async createLeave(@Body() dto: CreateLeaveDto) {
    return this.hrService.createLeave(dto);
  }

  @Patch('leaves/:id/status')
  async updateLeaveStatus(
    @Param('id') id: string,
    @Body() dto: UpdateLeaveStatusDto,
    @Req() req: any,
  ) {
    return this.hrService.updateLeaveStatus(id, dto, req.user?.id);
  }

  @Delete('leaves/:id')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  async deleteLeave(@Param('id') id: string) {
    return this.hrService.deleteLeave(id);
  }

  // ───────────────────────── مدیریت مساعده و وام پرسنلی ─────────────────────────
  @Get('advances')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  async getSalaryAdvances(
    @Query('employeeId') employeeId?: string,
    @Query('periodYear') periodYear?: string,
    @Query('periodMonth') periodMonth?: string,
    @Query('status') status?: string,
  ) {
    return this.hrService.getSalaryAdvances({
      employeeId,
      periodYear: periodYear ? Number(periodYear) : undefined,
      periodMonth: periodMonth ? Number(periodMonth) : undefined,
      status,
    });
  }

  @Post('advances')
  async createSalaryAdvance(@Body() dto: CreateSalaryAdvanceDto, @Req() req: any) {
    return this.hrService.createSalaryAdvance(dto, req.user?.id);
  }

  @Patch('advances/:id/status')
  async updateSalaryAdvanceStatus(
    @Param('id') id: string,
    @Body() dto: UpdateSalaryAdvanceStatusDto,
  ) {
    return this.hrService.updateSalaryAdvanceStatus(id, dto);
  }
}
