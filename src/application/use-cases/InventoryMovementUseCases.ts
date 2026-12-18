import crypto from 'node:crypto';
import { StockLot } from '../../domain/entities/StockLot.js';
import { StockMovement } from '../../domain/entities/StockMovement.js';
import {
  NotFoundError,
  ValidationError,
} from '../../domain/errors/DomainError.js';
import { Clock } from '../../domain/ports/Clock.js';
import { UnitOfWork } from '../../domain/ports/UnitOfWork.js';
import { AllocationService } from '../../domain/services/AllocationService.js';
import { evaluateLowStockAlert } from './StockAlertEvaluator.js';

export interface RecordInboundInput {
  warehouseId: string;
  productId: string;
  lotNumber: string;
  quantity: number;
  expiresAt?: string | null;
  referenceId?: string | null;
  reason?: string;
  performedBy?: string;
}

export class RecordInboundUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  public execute(input: RecordInboundInput): { lot: StockLot; movement: StockMovement } {
    return this.uow.execute((ctx) => {
      const warehouse = ctx.warehouses.findById(input.warehouseId);
      if (!warehouse) throw new NotFoundError('Warehouse', input.warehouseId);

      const product = ctx.products.findById(input.productId);
      if (!product) throw new NotFoundError('Product', input.productId);

      const now = this.clock.now();
      const normalizedLotNumber = input.lotNumber.trim().toUpperCase();
      let lot = ctx.lots.findByWarehouseProductAndLotNumber(
        warehouse.id,
        product.id,
        normalizedLotNumber,
      );

      if (lot) {
        const expectedVersion = lot.version;
        lot.addStock(input.quantity);
        lot.incrementVersion();
        ctx.lots.updateWithOptimisticLock(lot, expectedVersion);
      } else {
        const expiresAt = input.expiresAt ? new Date(input.expiresAt) : null;
        if (expiresAt && Number.isNaN(expiresAt.getTime())) {
          throw new ValidationError('Invalid expiresAt ISO date string');
        }
        lot = new StockLot({
          id: crypto.randomUUID(),
          warehouseId: warehouse.id,
          productId: product.id,
          lotNumber: normalizedLotNumber,
          quantityOnHand: input.quantity,
          quantityReserved: 0,
          expiresAt,
          receivedAt: now,
          version: 1,
        });
        ctx.lots.insert(lot);
      }

      const movement = new StockMovement({
        id: crypto.randomUUID(),
        type: 'INBOUND',
        warehouseId: warehouse.id,
        productId: product.id,
        lotId: lot.id,
        quantityDelta: input.quantity,
        balanceAfter: lot.quantityOnHand,
        referenceId: input.referenceId ?? null,
        reason: input.reason ?? 'Inbound stock receipt',
        performedBy: input.performedBy ?? 'system',
        createdAt: now,
      });

      ctx.movements.append(movement);
      evaluateLowStockAlert(ctx, warehouse.id, product, now);

      return { lot, movement };
    });
  }
}

export interface RecordOutboundInput {
  warehouseId: string;
  productId: string;
  quantity: number;
  referenceId?: string | null;
  reason?: string;
  performedBy?: string;
}

export class RecordOutboundUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
    private readonly allocationService: AllocationService,
  ) {}

  public execute(input: RecordOutboundInput): { movements: StockMovement[] } {
    return this.uow.execute((ctx) => {
      const warehouse = ctx.warehouses.findById(input.warehouseId);
      if (!warehouse) throw new NotFoundError('Warehouse', input.warehouseId);

      const product = ctx.products.findById(input.productId);
      if (!product) throw new NotFoundError('Product', input.productId);

      const now = this.clock.now();
      const lots = ctx.lots.findByWarehouseAndProduct(warehouse.id, product.id);
      const allocations = this.allocationService.allocate(
        lots,
        input.quantity,
        product.allocationStrategy,
        now,
        product.id,
        warehouse.id,
      );

      const movements: StockMovement[] = [];

      for (const { lot, quantity } of allocations) {
        const expectedVersion = lot.version;
        lot.deductStock(quantity, now);
        lot.incrementVersion();
        ctx.lots.updateWithOptimisticLock(lot, expectedVersion);

        const movement = new StockMovement({
          id: crypto.randomUUID(),
          type: 'OUTBOUND',
          warehouseId: warehouse.id,
          productId: product.id,
          lotId: lot.id,
          quantityDelta: -quantity,
          balanceAfter: lot.quantityOnHand,
          referenceId: input.referenceId ?? null,
          reason: input.reason ?? `Outbound dispatch (${product.allocationStrategy})`,
          performedBy: input.performedBy ?? 'system',
          createdAt: now,
        });
        ctx.movements.append(movement);
        movements.push(movement);
      }

      evaluateLowStockAlert(ctx, warehouse.id, product, now);

      return { movements };
    });
  }
}

export interface TransferStockInput {
  fromWarehouseId: string;
  toWarehouseId: string;
  productId: string;
  quantity: number;
  referenceId?: string | null;
  reason?: string;
  performedBy?: string;
}

export class TransferStockUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
    private readonly allocationService: AllocationService,
  ) {}

  public execute(input: TransferStockInput): {
    transferId: string;
    movements: StockMovement[];
  } {
    if (input.fromWarehouseId === input.toWarehouseId) {
      throw new ValidationError('Source and destination warehouses must be different');
    }

    return this.uow.execute((ctx) => {
      const fromWarehouse = ctx.warehouses.findById(input.fromWarehouseId);
      if (!fromWarehouse) throw new NotFoundError('Warehouse', input.fromWarehouseId);

      const toWarehouse = ctx.warehouses.findById(input.toWarehouseId);
      if (!toWarehouse) throw new NotFoundError('Warehouse', input.toWarehouseId);

      const product = ctx.products.findById(input.productId);
      if (!product) throw new NotFoundError('Product', input.productId);

      const now = this.clock.now();
      const transferId = input.referenceId ?? crypto.randomUUID();
      const sourceLots = ctx.lots.findByWarehouseAndProduct(fromWarehouse.id, product.id);
      const allocations = this.allocationService.allocate(
        sourceLots,
        input.quantity,
        product.allocationStrategy,
        now,
        product.id,
        fromWarehouse.id,
      );

      const movements: StockMovement[] = [];

      for (const { lot: sourceLot, quantity } of allocations) {
        // 1. Deduct from source warehouse lot
        const sourceExpectedVersion = sourceLot.version;
        sourceLot.deductStock(quantity, now);
        sourceLot.incrementVersion();
        ctx.lots.updateWithOptimisticLock(sourceLot, sourceExpectedVersion);

        const outMovement = new StockMovement({
          id: crypto.randomUUID(),
          type: 'TRANSFER_OUT',
          warehouseId: fromWarehouse.id,
          productId: product.id,
          lotId: sourceLot.id,
          quantityDelta: -quantity,
          balanceAfter: sourceLot.quantityOnHand,
          referenceId: transferId,
          reason:
            input.reason ??
            `Transfer to warehouse ${toWarehouse.code}`,
          performedBy: input.performedBy ?? 'system',
          createdAt: now,
        });
        ctx.movements.append(outMovement);
        movements.push(outMovement);

        // 2. Credit destination warehouse preserving lot number & expiration date
        let destLot = ctx.lots.findByWarehouseProductAndLotNumber(
          toWarehouse.id,
          product.id,
          sourceLot.lotNumber,
        );

        if (destLot) {
          const destExpectedVersion = destLot.version;
          destLot.addStock(quantity);
          destLot.incrementVersion();
          ctx.lots.updateWithOptimisticLock(destLot, destExpectedVersion);
        } else {
          destLot = new StockLot({
            id: crypto.randomUUID(),
            warehouseId: toWarehouse.id,
            productId: product.id,
            lotNumber: sourceLot.lotNumber,
            quantityOnHand: quantity,
            quantityReserved: 0,
            expiresAt: sourceLot.expiresAt,
            receivedAt: now,
            version: 1,
          });
          ctx.lots.insert(destLot);
        }

        const inMovement = new StockMovement({
          id: crypto.randomUUID(),
          type: 'TRANSFER_IN',
          warehouseId: toWarehouse.id,
          productId: product.id,
          lotId: destLot.id,
          quantityDelta: quantity,
          balanceAfter: destLot.quantityOnHand,
          referenceId: transferId,
          reason:
            input.reason ??
            `Transfer from warehouse ${fromWarehouse.code}`,
          performedBy: input.performedBy ?? 'system',
          createdAt: now,
        });
        ctx.movements.append(inMovement);
        movements.push(inMovement);
      }

      evaluateLowStockAlert(ctx, fromWarehouse.id, product, now);
      evaluateLowStockAlert(ctx, toWarehouse.id, product, now);

      return { transferId, movements };
    });
  }
}

export interface AdjustStockInput {
  lotId: string;
  quantityDelta: number;
  reason: string;
  performedBy?: string;
}

export class AdjustStockUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  public execute(input: AdjustStockInput): { lot: StockLot; movement: StockMovement } {
    if (!input.reason.trim()) {
      throw new ValidationError('A reason is required for stock adjustments');
    }

    return this.uow.execute((ctx) => {
      const lot = ctx.lots.findById(input.lotId);
      if (!lot) throw new NotFoundError('StockLot', input.lotId);

      const product = ctx.products.findById(lot.productId);
      if (!product) throw new NotFoundError('Product', lot.productId);

      const now = this.clock.now();
      const expectedVersion = lot.version;
      lot.adjustStock(input.quantityDelta);
      lot.incrementVersion();
      ctx.lots.updateWithOptimisticLock(lot, expectedVersion);

      const movement = new StockMovement({
        id: crypto.randomUUID(),
        type: 'ADJUSTMENT',
        warehouseId: lot.warehouseId,
        productId: lot.productId,
        lotId: lot.id,
        quantityDelta: input.quantityDelta,
        balanceAfter: lot.quantityOnHand,
        referenceId: null,
        reason: input.reason,
        performedBy: input.performedBy ?? 'system',
        createdAt: now,
      });

      ctx.movements.append(movement);
      evaluateLowStockAlert(ctx, lot.warehouseId, product, now);

      return { lot, movement };
    });
  }
}
