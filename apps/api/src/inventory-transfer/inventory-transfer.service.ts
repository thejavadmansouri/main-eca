import { Injectable, Optional } from '@nestjs/common';
import { InventoryOperationService } from '../inventory-operation/inventory-operation.service';
import {
  WarehouseAccessService,
  type WarehouseAccessActor,
} from '../warehouses/warehouse-access.service';

@Injectable()
export class InventoryTransferService {
  constructor(
    private inventoryOperation: InventoryOperationService,
    @Optional() private warehouseAccess?: WarehouseAccessService,
  ) {}

  async transfer(
    productId: string,
    fromLocationId: string,
    toLocationId: string,
    quantity: number,
    userId?: string,
    user?: WarehouseAccessActor,
    note?: string,
  ) {
    await this.warehouseAccess?.assertLocationAccess(user, fromLocationId);
    await this.warehouseAccess?.assertLocationAccess(user, toLocationId);

    return this.inventoryOperation.execute({
      type: 'TRANSFER',
      productId,
      locationId: fromLocationId,
      toLocationId,
      quantity,
      source: 'MANUAL_TRANSFER',
      userId,
      note,
    });
  }
}
