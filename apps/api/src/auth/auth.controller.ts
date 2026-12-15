import { Controller, Post, Body, Get, UseGuards } from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { Role } from '@prisma/client';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './jwt-auth.guard';
import { RolesGuard } from './roles.guard';
import { Roles } from './roles.decorator';
import { CurrentUser } from './decorators/current-user.decorator';
import { Public } from './decorators/public.decorator';
import { LoginDto } from './dto/login.dto';
import { VerifyKioskPinDto } from './dto/kiosk-pin.dto';

@Controller('auth')
export class AuthController {
  constructor(private authService: AuthService) {}

  @Public()
  /*
   * ضد brute-force: حداکثر ۵ تلاش ورود در دقیقه به ازای هر IP. فقط همین مسیر —
   * بقیه‌ی API (به‌خصوص POS پرتردد) throttled نمی‌شود.
   */
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('login')
  async login(@Body() body: LoginDto) {
    return this.authService.login(body.username, body.password);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  me(@CurrentUser() user: any) {
    return user;
  }

  /**
   * خروج — نشست فعال را آزاد می‌کند.
   *
   * بدون این، تنها راه آزادکردن نشست ورودِ دوباره از جای دیگر بود. حالا فروشنده
   * می‌تواند صریحاً بیرون بیاید و توکنش همان لحظه بی‌اعتبار شود.
   */
  @Post('logout')
  @UseGuards(JwtAuthGuard)
  logout(@CurrentUser() user: any) {
    return this.authService.logout(user.userId);
  }

  /**
   * فهرست اپراتورهای فعال برای انتخابگر سریع روی تبلت مشترک کارگاه (DEC-02).
   */
  @Get('kiosk/operators')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  listKioskOperators() {
    return this.authService.listKioskOperators();
  }

  /**
   * تأیید پین کوتاه اپراتور روی تبلت مشترک کارگاه و دریافت توکن امضاشده (DEC-02).
   */
  @Post('kiosk/verify-pin')
  @UseGuards(JwtAuthGuard, RolesGuard, ThrottlerGuard)
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  verifyKioskPin(
    @CurrentUser() user: any,
    @Body() body: VerifyKioskPinDto,
  ) {
    return this.authService.verifyKioskPin(
      user.userId,
      body.employeeId,
      body.pin,
    );
  }
}
