import {
  ExecutionContext,
  Injectable,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Role } from '@prisma/client';
import { isObservable, lastValueFrom } from 'rxjs';
import { PrismaService } from '../prisma/prisma.service';
import { IS_PUBLIC_KEY } from './decorators/public.decorator';
import {
  intersectKioskPermissions,
  narrowKioskRole,
  verifyKioskOperatorJwt,
} from './kiosk-operator.util';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(
    private reflector: Reflector,
    @Optional() private readonly jwtService?: JwtService,
    @Optional() private readonly prisma?: PrismaService,
  ) {
    super();
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    const rawResult = super.canActivate(context);
    const allowed = isObservable(rawResult)
      ? await lastValueFrom(rawResult)
      : await rawResult;
    if (!allowed) {
      return false;
    }

    await this.applyVerifiedKioskOperator(context);
    return true;
  }

  /**
   * اعتبارسنجی هدر `X-Operator-Token` روی تبلت مشترک کارگاه (STAB-28 / DEC-02):
   * - روی مسیرهای مدیریت نشست (`AuthController`) توکن کهنه نادیده گرفته می‌شود تا تعویض پین یا خروج قفل نشود.
   * - روی سایر مسیرها، هدر نامعتبر/منقضی/متعلق به ایستگاه دیگر/کارمند غیرفعال با `401 INVALID_OPERATOR_TOKEN` رد می‌شود.
   * - انتساب هویت عملیاتی (`req.user`) صرفاً در محدوده کارگاه (`WoodIndustryController`) اعمال می‌شود
   *   و نقش/مجوز مؤثر به حداقل اشتراک ایستگاه و اپراتور محدود می‌ماند تا هیچ ارتقای دسترسی ممکن نباشد.
   */
  private async applyVerifiedKioskOperator(context: ExecutionContext): Promise<void> {
    if (context.getType() !== 'http') return;
    const req = context.switchToHttp().getRequest();
    if (!req?.user || req.__kioskOperatorResolved) return;

    const controllerName = context.getClass()?.name ?? '';
    if (controllerName === 'AuthController') {
      return;
    }

    const rawHeader = req.headers?.['x-operator-token'];
    const hasOperatorToken =
      rawHeader !== undefined &&
      rawHeader !== null &&
      !(typeof rawHeader === 'string' && rawHeader.trim() === '');

    // اگر تبلت در حالت کیوسک اپراتورمحور باشد (یا توکن اپراتور وسط شیفت منقضی شده باشد)
    // و عملیات نوشتنی کارگاهی بدون توکن معتبر ارسال شود، هرگز نباید بی‌صدا به نام ایستگاه ثبت شود (STAB-28 Addendum).
    const kioskRequiredHeader = String(
      req.headers?.['x-kiosk-operator-required'] ?? '',
    )
      .trim()
      .toLowerCase();
    const isKioskRequired =
      kioskRequiredHeader === '1' || kioskRequiredHeader === 'true';
    const httpMethod = String(req.method ?? 'GET').toUpperCase();
    const isMutating =
      httpMethod !== 'GET' && httpMethod !== 'HEAD' && httpMethod !== 'OPTIONS';

    if (!hasOperatorToken) {
      if (isKioskRequired && controllerName === 'WoodIndustryController' && isMutating) {
        throw new UnauthorizedException({
          error: 'OPERATOR_TOKEN_EXPIRED',
          message:
            'اعتبار پین اپراتور ایستگاه به پایان رسیده است — برای ثبت عملیات دوباره پین وارد کنید.',
        });
      }
      return;
    }

    if (Array.isArray(rawHeader) || typeof rawHeader !== 'string') {
      throw new UnauthorizedException({
        error: 'INVALID_OPERATOR_TOKEN',
        message: 'هدر توکن اپراتور ایستگاه نامعتبر است.',
      });
    }

    if (!this.jwtService || !this.prisma) {
      throw new UnauthorizedException({
        error: 'INVALID_OPERATOR_TOKEN',
        message: 'امکان اعتبارسنجی توکن اپراتور ایستگاه فراهم نیست.',
      });
    }

    const stationUser = req.user;
    const stationUserId = String(stationUser.userId ?? stationUser.id ?? '').trim();
    if (!stationUserId) {
      throw new UnauthorizedException({
        error: 'INVALID_OPERATOR_TOKEN',
        message: 'نشست ایستگاه برای تطبیق توکن اپراتور معتبر نیست.',
      });
    }

    const verified = verifyKioskOperatorJwt(
      this.jwtService,
      rawHeader.trim(),
      stationUserId,
    );

    const employee = await this.prisma.employee.findUnique({
      where: { id: verified.employeeId },
      select: {
        id: true,
        personnelCode: true,
        firstName: true,
        lastName: true,
        isActive: true,
        userId: true,
        user: {
          select: {
            id: true,
            username: true,
            fullName: true,
            role: true,
            permissions: true,
            isActive: true,
          },
        },
      },
    });

    if (!employee || employee.isActive === false) {
      throw new UnauthorizedException({
        error: 'INVALID_OPERATOR_TOKEN',
        message: 'پرونده اپراتور ایستگاه دیگر فعال نیست.',
      });
    }

    // اگر اتصال حساب کاربری کارمند (Employee.userId) در میانهٔ شیفت تغییر کرده، وصل یا قطع شده باشد،
    // توکن قبلی فوراً باطل می‌شود تا عملیات به حساب اشتباه منتسب نشود (STAB-28 Addendum).
    const currentLinkedUserId = employee.userId ?? null;
    const tokenLinkedUserId = verified.linkedUserId ?? null;
    if (currentLinkedUserId !== tokenLinkedUserId) {
      throw new UnauthorizedException({
        error: 'INVALID_OPERATOR_TOKEN',
        message:
          'حساب کاربری متصل به این اپراتور تغییر کرده است — دوباره پین وارد کنید.',
      });
    }

    if (employee.userId && (!employee.user || employee.user.isActive === false)) {
      throw new UnauthorizedException({
        error: 'INVALID_OPERATOR_TOKEN',
        message: 'حساب کاربری اپراتور ایستگاه غیرفعال شده است.',
      });
    }

    const resolvedFullName =
      `${employee.firstName ?? ''} ${employee.lastName ?? ''}`.trim() ||
      verified.fullName;

    const kioskOperator = {
      employeeId: employee.id,
      linkedUserId: employee.user?.id ?? null,
      stationUserId,
      personnelCode: employee.personnelCode,
      fullName: resolvedFullName,
    };

    req.kioskOperator = kioskOperator;
    req.__kioskOperatorResolved = true;

    if (controllerName === 'WoodIndustryController') {
      const linkedUser = employee.user;
      const stationActor = {
        role: stationUser.role,
        permissions: stationUser.permissions,
        canManageSite: stationUser.canManageSite,
      };
      if (linkedUser) {
        const operatorActor = {
          role: linkedUser.role,
          permissions: linkedUser.permissions,
          canManageSite: false,
        };
        req.user = {
          ...stationUser,
          stationUserId,
          kioskOperator,
          kioskEffectiveRoles: [stationUser.role, linkedUser.role],
          kioskDualActor: {
            station: stationActor,
            operator: operatorActor,
          },
          userId: linkedUser.id,
          id: linkedUser.id,
          username: linkedUser.username,
          fullName: linkedUser.fullName || resolvedFullName,
          role: narrowKioskRole(stationUser.role, linkedUser.role),
          permissions: intersectKioskPermissions(
            stationUser.role,
            stationUser.permissions,
            linkedUser.role,
            linkedUser.permissions,
          ),
        };
      } else {
        const operatorActor = {
          role: Role.STAFF,
          permissions: [],
          canManageSite: false,
        };
        req.user = {
          ...stationUser,
          stationUserId,
          kioskOperator,
          kioskEffectiveRoles: [stationUser.role, Role.STAFF],
          kioskDualActor: {
            station: stationActor,
            operator: operatorActor,
          },
          fullName: resolvedFullName,
          role: narrowKioskRole(stationUser.role, Role.STAFF),
          permissions: intersectKioskPermissions(
            stationUser.role,
            stationUser.permissions,
            Role.STAFF,
            [],
          ),
        };
      }
    } else {
      req.user = {
        ...stationUser,
        stationUserId,
        kioskOperator,
      };
    }
  }
}
