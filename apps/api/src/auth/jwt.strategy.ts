import { ExtractJwt, Strategy } from 'passport-jwt';
import { PassportStrategy } from '@nestjs/passport';
import { Injectable, UnauthorizedException } from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';
import { jwtSecret } from './jwt-secret';
import { getPreviewSession, isPreviewReadOnly } from '../common/preview-read-only';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private prisma: PrismaService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: jwtSecret(),
    });
  }

  /**
   * علاوه بر امضا، نشست هم بررسی می‌شود — هر حساب فقط روی یک دستگاه.
   *
   * JWT بدون حالت است و ذاتاً قابل ابطال نیست، پس هر ورود یک شناسه‌ی نشست تازه
   * روی کاربر می‌نشاند و اینجا با `sid` داخل توکن مقایسه می‌شود. توکنِ دستگاه
   * قبلی امضایش معتبر است ولی شناسه‌اش دیگر نمی‌خواند و رد می‌شود.
   *
   * هزینه‌اش یک خواندن با کلید اصلی در هر درخواست است. برای یک سرور on-prem با
   * چند کاربر ناچیز است، و در عوض کاربرِ حذف‌شده هم بلافاصله بیرون می‌افتد.
   */
  async validate(payload: any) {
    /*
     * توکنِ مشتریِ سایت با همین کلید امضا می‌شود ولی `typ: 'customer'` دارد و
     * هرگز نباید به مسیرهای داخلی برسد. جست‌وجوی `sub` در جدول `User` عملاً
     * جلویش را می‌گیرد، ولی این ردِ صریح ارزان است و به تصادفِ شناسه تکیه نمی‌کند.
     */
    if (payload?.typ === 'customer' || payload?.typ === 'kiosk_operator') {
      throw new UnauthorizedException('این توکن برای پنل داخلی نیست');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload?.sub },
      select: {
        id: true,
        username: true,
        fullName: true,
        role: true,
        canManageSite: true,
        permissions: true,
        isActive: true,
        activeSessionId: true,
        avatarAssetId: true,
      },
    });

    if (!user) {
      throw new UnauthorizedException('کاربر دیگر وجود ندارد');
    }

    if (user.isActive === false) {
      throw new UnauthorizedException('حساب کاربری شما توسط مدیر غیرفعال شده است');
    }

    // توکن‌های صادرشده پیش از افزوده‌شدن نشست `sid` ندارند و باید دوباره وارد شوند.
    const expectedSid = isPreviewReadOnly()
      ? getPreviewSession(user.id)
      : user.activeSessionId;
    if (!payload?.sid || expectedSid !== payload.sid) {
      throw new UnauthorizedException({
        error: 'SESSION_REPLACED',
        message: 'این حساب روی دستگاه دیگری وارد شده است — دوباره وارد شوید',
      });
    }

    return {
      userId: user.id,
      username: user.username,
      fullName: user.fullName,
      role: user.role,
      canManageSite: user.canManageSite,
      // برای گاردهای سطح‌دسترسی (مثل کارگزینی) — بدون این، هر مجوزی در حافظه
      // کاربر وجود دارد ولی هیچ مسیری نمی‌تواند آن را ببیند.
      permissions: user.permissions ?? [],
      avatarAssetId: user.avatarAssetId ?? null,
    };
  }
}
