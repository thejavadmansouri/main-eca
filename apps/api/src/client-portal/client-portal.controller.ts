import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Headers,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ClientPortalService } from './client-portal.service';
import {
  SendOtpDto,
  LoginOtpDto,
  LoginPasswordDto,
  EstimateCuttingOrderDto,
  CreateClientTicketDto,
  ReplyClientTicketDto,
} from './dto/client-portal.dto';
import { SubmitSatisfactionDto } from '../crm/dto/after-sales.dto';
import { Public } from '../auth/decorators/public.decorator';

@Public()
@Controller('client-portal')
export class ClientPortalController {
  constructor(
    private readonly portalService: ClientPortalService,
    private readonly jwtService: JwtService,
  ) {}

  /** استخراج امن شناسه مشتری از توکن پرتال */
  private extractCustomerId(authHeader?: string): string {
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('لطفاً ابتدا وارد پنل مشتریان شوید.');
    }
    const token = authHeader.split(' ')[1];
    try {
      const payload = this.jwtService.verify(token);
      if (payload.typ !== 'customer' || !payload.sub) {
        throw new UnauthorizedException('توکن نامعتبر است.');
      }
      return payload.sub;
    } catch {
      throw new UnauthorizedException('نشست کاربری شما منقضی شده است؛ لطفاً دوباره وارد شوید.');
    }
  }

  // ───────────────────────── ورود و احراز هویت ─────────────────────────
  @Post('auth/send-otp')
  async sendOtp(@Body() dto: SendOtpDto) {
    return this.portalService.sendOtp(dto);
  }

  @Post('auth/login-otp')
  async loginOtp(@Body() dto: LoginOtpDto) {
    return this.portalService.loginOtp(dto);
  }

  @Post('auth/login-password')
  async loginPassword(@Body() dto: LoginPasswordDto) {
    return this.portalService.loginPassword(dto);
  }

  // ───────────────────────── داده‌های پرتال مشتری ─────────────────────────
  @Get('dashboard')
  async getDashboard(@Headers('authorization') authHeader?: string) {
    const customerId = this.extractCustomerId(authHeader);
    return this.portalService.getDashboardData(customerId);
  }

  @Get('statement')
  async getStatement(@Headers('authorization') authHeader?: string) {
    const customerId = this.extractCustomerId(authHeader);
    return this.portalService.getStatement(customerId);
  }

  @Post('estimate-cutting')
  async estimateCutting(
    @Body() dto: EstimateCuttingOrderDto,
    @Headers('authorization') authHeader?: string,
  ) {
    let customerId: string | undefined;
    try {
      if (authHeader) customerId = this.extractCustomerId(authHeader);
    } catch {}
    return this.portalService.estimateCuttingOrder(dto, customerId);
  }

  @Get('tickets')
  async getTickets(@Headers('authorization') authHeader?: string) {
    const customerId = this.extractCustomerId(authHeader);
    return this.portalService.getClientTickets(customerId);
  }

  @Post('tickets')
  async createTicket(
    @Body() dto: CreateClientTicketDto,
    @Headers('authorization') authHeader?: string,
  ) {
    const customerId = this.extractCustomerId(authHeader);
    return this.portalService.createClientTicket(customerId, dto);
  }

  @Post('tickets/:id/reply')
  async replyTicket(
    @Param('id') id: string,
    @Body() dto: ReplyClientTicketDto,
    @Headers('authorization') authHeader?: string,
  ) {
    const customerId = this.extractCustomerId(authHeader);
    return this.portalService.replyClientTicket(customerId, id, dto);
  }

  @Post('orders/:orderId/satisfaction')
  async submitOrderSatisfaction(
    @Param('orderId') orderId: string,
    @Body() dto: SubmitSatisfactionDto,
    @Headers('authorization') authHeader?: string,
  ) {
    const customerId = this.extractCustomerId(authHeader);
    return this.portalService.submitOrderSatisfaction(customerId, orderId, dto);
  }
}
