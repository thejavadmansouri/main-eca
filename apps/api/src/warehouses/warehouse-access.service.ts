import { ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export interface WarehouseAccessActor {
  userId?: string;
  id?: string;
  role?: string;
}

@Injectable()
export class WarehouseAccessService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Resolves allowed warehouse IDs for an authenticated user:
   * - ADMIN (or missing actor in internal calls) -> null (unrestricted)
   * - Non-ADMIN with 0 UserWarehouseAccess rows -> null (unrestricted, back-compat)
   * - Non-ADMIN with >= 1 UserWarehouseAccess rows -> string[] of allowed warehouseIds
   */
  async resolveAllowedWarehouseIds(
    actor?: WarehouseAccessActor | null,
  ): Promise<string[] | null> {
    if (!actor) return null;
    if (actor.role === 'ADMIN') return null;

    const userId = actor.userId ?? actor.id;
    if (!userId) return null;

    const accesses = await this.prisma.userWarehouseAccess.findMany({
      where: { userId },
      select: { warehouseId: true },
    });

    if (accesses.length === 0) return null;
    return accesses.map((a) => a.warehouseId);
  }

  async assertWarehouseAccess(
    actor: WarehouseAccessActor | null | undefined,
    warehouseId: string | null | undefined,
  ): Promise<void> {
    const allowed = await this.resolveAllowedWarehouseIds(actor);
    if (allowed === null) return;
    if (!warehouseId || !allowed.includes(warehouseId)) {
      throw new ForbiddenException({
        error: 'WAREHOUSE_ACCESS_DENIED',
        warehouseId: warehouseId ?? null,
        message: 'دسترسی به این انبار مجاز نیست',
      });
    }
  }

  async assertLocationAccess(
    actor: WarehouseAccessActor | null | undefined,
    locationId: string | null | undefined,
  ): Promise<void> {
    const allowed = await this.resolveAllowedWarehouseIds(actor);
    if (allowed === null) return;
    if (!locationId) {
      throw new ForbiddenException({
        error: 'WAREHOUSE_ACCESS_DENIED',
        message: 'دسترسی به این موقعیت مجاز نیست',
      });
    }
    const loc = await this.prisma.location.findUnique({
      where: { id: locationId },
      select: { warehouseId: true },
    });
    if (!loc) return;
    if (!loc.warehouseId || !allowed.includes(loc.warehouseId)) {
      throw new ForbiddenException({
        error: 'WAREHOUSE_ACCESS_DENIED',
        locationId,
        warehouseId: loc.warehouseId,
        message: 'دسترسی به انبارِ این موقعیت مجاز نیست',
      });
    }
  }

  async assertLocationBarcodeAccess(
    actor: WarehouseAccessActor | null | undefined,
    barcode: string | null | undefined,
  ): Promise<void> {
    const allowed = await this.resolveAllowedWarehouseIds(actor);
    if (allowed === null) return;
    const code = (barcode ?? '').trim();
    if (!code) return;
    const loc = await this.prisma.location.findUnique({
      where: { barcode: code },
      select: { id: true, warehouseId: true },
    });
    if (!loc) return;
    if (!loc.warehouseId || !allowed.includes(loc.warehouseId)) {
      throw new ForbiddenException({
        error: 'WAREHOUSE_ACCESS_DENIED',
        locationId: loc.id,
        warehouseId: loc.warehouseId,
        message: 'دسترسی به انبارِ این موقعیت مجاز نیست',
      });
    }
  }
}
