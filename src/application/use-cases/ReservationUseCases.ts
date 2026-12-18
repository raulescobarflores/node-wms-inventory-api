import crypto from 'node:crypto';
import { StockMovement } from '../../domain/entities/StockMovement.js';
import { StockReservation } from '../../domain/entities/StockReservation.js';
import { NotFoundError, ValidationError } from '../../domain/errors/DomainError.js';
import { Clock } from '../../domain/ports/Clock.js';
import { TransactionalContext, UnitOfWork } from '../../domain/ports/UnitOfWork.js';
import { AllocationService } from '../../domain/services/AllocationService.js';
import { evaluateLowStockAlert } from './StockAlertEvaluator.js';

function releaseExpiredReservationsInTx(ctx: TransactionalContext, now: Date): number {
  const expired = ctx.reservations.findExpiredActive(now);
  for (const reservation of expired) {
    const lot = ctx.lots.findById(reservation.lotId);
    if (lot) {
      const expectedVersion = lot.version;
      lot.releaseReservation(reservation.quantity);
      lot.incrementVersion();
      ctx.lots.updateWithOptimisticLock(lot, expectedVersion);
    }
    reservation.expire(now);
    ctx.reservations.update(reservation);
  }
  return expired.length;
}

export interface ReserveStockInput {
  warehouseId: string;
  productId: string;
  quantity: number;
  orderId: string;
  ttlSeconds?: number;
}

export class ReserveStockUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
    private readonly allocationService: AllocationService,
    private readonly defaultTtlSeconds: number = 900,
  ) {}

  public execute(input: ReserveStockInput): { reservations: StockReservation[] } {
    const ttlSeconds = input.ttlSeconds ?? this.defaultTtlSeconds;
    if (!Number.isInteger(ttlSeconds) || ttlSeconds <= 0) {
      throw new ValidationError('ttlSeconds must be a positive integer');
    }

    return this.uow.execute((ctx) => {
      const warehouse = ctx.warehouses.findById(input.warehouseId);
      if (!warehouse) throw new NotFoundError('Warehouse', input.warehouseId);

      const product = ctx.products.findById(input.productId);
      if (!product) throw new NotFoundError('Product', input.productId);

      const now = this.clock.now();
      // Reclaim any expired reservations before checking available stock
      releaseExpiredReservationsInTx(ctx, now);

      const lots = ctx.lots.findByWarehouseAndProduct(warehouse.id, product.id);
      const allocations = this.allocationService.allocate(
        lots,
        input.quantity,
        product.allocationStrategy,
        now,
        product.id,
        warehouse.id,
      );

      const expiresAt = new Date(now.getTime() + ttlSeconds * 1000);
      const reservations: StockReservation[] = [];

      for (const { lot, quantity } of allocations) {
        const expectedVersion = lot.version;
        lot.reserve(quantity, now);
        lot.incrementVersion();
        ctx.lots.updateWithOptimisticLock(lot, expectedVersion);

        const reservation = new StockReservation({
          id: crypto.randomUUID(),
          warehouseId: warehouse.id,
          productId: product.id,
          lotId: lot.id,
          quantity,
          orderId: input.orderId,
          status: 'ACTIVE',
          expiresAt,
          createdAt: now,
          updatedAt: now,
        });

        ctx.reservations.insert(reservation);
        reservations.push(reservation);
      }

      evaluateLowStockAlert(ctx, warehouse.id, product, now);

      return { reservations };
    });
  }
}

export class ConfirmReservationUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  public execute(
    reservationId: string,
    performedBy = 'system',
  ): { reservation: StockReservation; movement: StockMovement } {
    return this.uow.execute((ctx) => {
      const reservation = ctx.reservations.findById(reservationId);
      if (!reservation) throw new NotFoundError('StockReservation', reservationId);

      const lot = ctx.lots.findById(reservation.lotId);
      if (!lot) throw new NotFoundError('StockLot', reservation.lotId);

      const product = ctx.products.findById(reservation.productId);
      if (!product) throw new NotFoundError('Product', reservation.productId);

      const now = this.clock.now();
      reservation.confirm(now);
      ctx.reservations.update(reservation);

      const expectedVersion = lot.version;
      lot.confirmReservation(reservation.quantity);
      lot.incrementVersion();
      ctx.lots.updateWithOptimisticLock(lot, expectedVersion);

      const movement = new StockMovement({
        id: crypto.randomUUID(),
        type: 'OUTBOUND',
        warehouseId: reservation.warehouseId,
        productId: reservation.productId,
        lotId: lot.id,
        quantityDelta: -reservation.quantity,
        balanceAfter: lot.quantityOnHand,
        referenceId: reservation.orderId,
        reason: `Confirmed reservation ${reservation.id}`,
        performedBy,
        createdAt: now,
      });

      ctx.movements.append(movement);
      evaluateLowStockAlert(ctx, reservation.warehouseId, product, now);

      return { reservation, movement };
    });
  }
}

export class ReleaseReservationUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  public execute(reservationId: string): { reservation: StockReservation } {
    return this.uow.execute((ctx) => {
      const reservation = ctx.reservations.findById(reservationId);
      if (!reservation) throw new NotFoundError('StockReservation', reservationId);

      const lot = ctx.lots.findById(reservation.lotId);
      if (!lot) throw new NotFoundError('StockLot', reservation.lotId);

      const product = ctx.products.findById(reservation.productId);
      if (!product) throw new NotFoundError('Product', reservation.productId);

      const now = this.clock.now();
      reservation.release(now);
      ctx.reservations.update(reservation);

      const expectedVersion = lot.version;
      lot.releaseReservation(reservation.quantity);
      lot.incrementVersion();
      ctx.lots.updateWithOptimisticLock(lot, expectedVersion);

      evaluateLowStockAlert(ctx, reservation.warehouseId, product, now);

      return { reservation };
    });
  }
}

export class ExpireReservationsUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  public execute(): { expiredCount: number } {
    return this.uow.execute((ctx) => {
      const expiredCount = releaseExpiredReservationsInTx(ctx, this.clock.now());
      return { expiredCount };
    });
  }
}
