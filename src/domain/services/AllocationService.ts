import { AllocationStrategy } from '../entities/Product.js';
import { StockLot } from '../entities/StockLot.js';
import { InsufficientStockError, ValidationError } from '../errors/DomainError.js';

export interface LotAllocation {
  lot: StockLot;
  quantity: number;
}

/**
 * Pure domain service that selects lots according to FEFO (First-Expired, First-Out)
 * or FIFO (First-In, First-Out), automatically excluding expired lots.
 */
export class AllocationService {
  public allocate(
    lots: StockLot[],
    requestedQuantity: number,
    strategy: AllocationStrategy,
    now: Date,
    productId: string,
    warehouseId: string,
  ): LotAllocation[] {
    if (!Number.isInteger(requestedQuantity) || requestedQuantity <= 0) {
      throw new ValidationError('Requested quantity must be a positive integer');
    }

    const eligibleLots = lots
      .filter((lot) => lot.availableQuantity > 0 && !lot.isExpired(now))
      .sort((a, b) => this.compareLots(a, b, strategy));

    const totalAvailable = eligibleLots.reduce(
      (sum, lot) => sum + lot.availableQuantity,
      0,
    );

    if (totalAvailable < requestedQuantity) {
      throw new InsufficientStockError(
        productId,
        warehouseId,
        requestedQuantity,
        totalAvailable,
      );
    }

    const allocations: LotAllocation[] = [];
    let remaining = requestedQuantity;

    for (const lot of eligibleLots) {
      if (remaining === 0) break;
      const take = Math.min(lot.availableQuantity, remaining);
      allocations.push({ lot, quantity: take });
      remaining -= take;
    }

    return allocations;
  }

  private compareLots(
    a: StockLot,
    b: StockLot,
    strategy: AllocationStrategy,
  ): number {
    if (strategy === 'FEFO') {
      // Lots with an expiration date come before non-perishable (null) lots
      if (a.expiresAt && b.expiresAt) {
        const diff = a.expiresAt.getTime() - b.expiresAt.getTime();
        if (diff !== 0) return diff;
      } else if (a.expiresAt && !b.expiresAt) {
        return -1;
      } else if (!a.expiresAt && b.expiresAt) {
        return 1;
      }
    }

    // FIFO (and tie-breaker for FEFO): oldest receivedAt first
    const receivedDiff = a.receivedAt.getTime() - b.receivedAt.getTime();
    if (receivedDiff !== 0) return receivedDiff;

    return a.id.localeCompare(b.id);
  }
}
