import { describe, expect, it } from 'vitest';
import { StockLot } from '../../src/domain/entities/StockLot.js';
import { StockReservation } from '../../src/domain/entities/StockReservation.js';
import {
  InsufficientStockError,
  InvalidStateTransitionError,
  LotExpiredError,
} from '../../src/domain/errors/DomainError.js';
import { AllocationService } from '../../src/domain/services/AllocationService.js';

describe('Domain Invariants - StockLot', () => {
  const now = new Date('2026-06-01T12:00:00.000Z');

  it('prevents reserving more than available quantity', () => {
    const lot = new StockLot({
      id: 'lot-1',
      warehouseId: 'wh-1',
      productId: 'prod-1',
      lotNumber: 'LOT-A',
      quantityOnHand: 10,
      quantityReserved: 6,
      expiresAt: new Date('2026-12-01T00:00:00.000Z'),
      receivedAt: now,
      version: 1,
    });

    expect(lot.availableQuantity).toBe(4);
    expect(() => lot.reserve(5, now)).toThrow(InsufficientStockError);
  });

  it('prevents allocating or reserving an expired lot', () => {
    const expiredLot = new StockLot({
      id: 'lot-exp',
      warehouseId: 'wh-1',
      productId: 'prod-1',
      lotNumber: 'LOT-OLD',
      quantityOnHand: 20,
      quantityReserved: 0,
      expiresAt: new Date('2026-05-01T00:00:00.000Z'),
      receivedAt: new Date('2026-01-01T00:00:00.000Z'),
      version: 1,
    });

    expect(() => expiredLot.deductStock(1, now)).toThrow(LotExpiredError);
    expect(() => expiredLot.reserve(1, now)).toThrow(LotExpiredError);
  });
});

describe('Domain Service - AllocationService (FEFO & FIFO)', () => {
  const service = new AllocationService();
  const now = new Date('2026-06-01T12:00:00.000Z');

  const makeLot = (
    id: string,
    qty: number,
    expiresAt: string | null,
    receivedAt: string,
  ) =>
    new StockLot({
      id,
      warehouseId: 'wh-1',
      productId: 'prod-1',
      lotNumber: id.toUpperCase(),
      quantityOnHand: qty,
      quantityReserved: 0,
      expiresAt: expiresAt ? new Date(expiresAt) : null,
      receivedAt: new Date(receivedAt),
      version: 1,
    });

  it('allocates using FEFO (earliest non-expired expiry first) and skips expired lots', () => {
    const lots = [
      makeLot('lot-expired', 100, '2026-05-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
      makeLot('lot-late', 10, '2026-12-01T00:00:00.000Z', '2026-02-01T00:00:00.000Z'),
      makeLot('lot-soon', 5, '2026-07-01T00:00:00.000Z', '2026-03-01T00:00:00.000Z'),
    ];

    const result = service.allocate(lots, 8, 'FEFO', now, 'prod-1', 'wh-1');

    expect(result).toHaveLength(2);
    expect(result[0]?.lot.id).toBe('lot-soon');
    expect(result[0]?.quantity).toBe(5);
    expect(result[1]?.lot.id).toBe('lot-late');
    expect(result[1]?.quantity).toBe(3);
  });

  it('allocates using FIFO (oldest receivedAt first)', () => {
    const lots = [
      makeLot('lot-new', 10, '2026-07-01T00:00:00.000Z', '2026-05-01T00:00:00.000Z'),
      makeLot('lot-old', 4, '2026-12-01T00:00:00.000Z', '2026-02-01T00:00:00.000Z'),
    ];

    const result = service.allocate(lots, 6, 'FIFO', now, 'prod-1', 'wh-1');

    expect(result).toHaveLength(2);
    expect(result[0]?.lot.id).toBe('lot-old');
    expect(result[0]?.quantity).toBe(4);
    expect(result[1]?.lot.id).toBe('lot-new');
    expect(result[1]?.quantity).toBe(2);
  });
});

describe('Domain Entity - StockReservation state machine', () => {
  it('rejects confirming an already released reservation', () => {
    const now = new Date('2026-06-01T12:00:00.000Z');
    const reservation = new StockReservation({
      id: 'res-1',
      warehouseId: 'wh-1',
      productId: 'prod-1',
      lotId: 'lot-1',
      quantity: 2,
      orderId: 'ORD-1',
      status: 'ACTIVE',
      expiresAt: new Date('2026-06-01T12:15:00.000Z'),
      createdAt: now,
      updatedAt: now,
    });

    reservation.release(now);
    expect(reservation.status).toBe('RELEASED');
    expect(() => reservation.confirm(now)).toThrow(InvalidStateTransitionError);
  });
});
