import {
  InsufficientStockError,
  LotExpiredError,
  ValidationError,
} from '../errors/DomainError.js';

export interface StockLotProps {
  id: string;
  warehouseId: string;
  productId: string;
  lotNumber: string;
  quantityOnHand: number;
  quantityReserved: number;
  expiresAt: Date | null;
  receivedAt: Date;
  version: number;
}

/**
 * Represents a physical batch/lot of a product stored in a specific warehouse.
 * Enforces strict stock invariants:
 * - quantityOnHand >= 0
 * - quantityReserved >= 0
 * - quantityReserved <= quantityOnHand
 * - Optimistic locking via `version`
 */
export class StockLot {
  public readonly id: string;
  public readonly warehouseId: string;
  public readonly productId: string;
  public readonly lotNumber: string;
  private _quantityOnHand: number;
  private _quantityReserved: number;
  public readonly expiresAt: Date | null;
  public readonly receivedAt: Date;
  private _version: number;

  constructor(props: StockLotProps) {
    if (!props.lotNumber.trim()) {
      throw new ValidationError('Lot number is required');
    }
    if (!Number.isInteger(props.quantityOnHand) || props.quantityOnHand < 0) {
      throw new ValidationError('quantityOnHand must be a non-negative integer');
    }
    if (!Number.isInteger(props.quantityReserved) || props.quantityReserved < 0) {
      throw new ValidationError('quantityReserved must be a non-negative integer');
    }
    if (props.quantityReserved > props.quantityOnHand) {
      throw new ValidationError('quantityReserved cannot exceed quantityOnHand');
    }

    this.id = props.id;
    this.warehouseId = props.warehouseId;
    this.productId = props.productId;
    this.lotNumber = props.lotNumber.trim().toUpperCase();
    this._quantityOnHand = props.quantityOnHand;
    this._quantityReserved = props.quantityReserved;
    this.expiresAt = props.expiresAt;
    this.receivedAt = props.receivedAt;
    this._version = props.version;
  }

  public get quantityOnHand(): number {
    return this._quantityOnHand;
  }

  public get quantityReserved(): number {
    return this._quantityReserved;
  }

  public get availableQuantity(): number {
    return this._quantityOnHand - this._quantityReserved;
  }

  public get version(): number {
    return this._version;
  }

  public isExpired(now: Date): boolean {
    return this.expiresAt !== null && this.expiresAt.getTime() <= now.getTime();
  }

  public addStock(quantity: number): void {
    this.assertPositiveInteger(quantity, 'addStock quantity');
    this._quantityOnHand += quantity;
  }

  public deductStock(quantity: number, now: Date): void {
    this.assertPositiveInteger(quantity, 'deductStock quantity');
    if (this.isExpired(now)) {
      throw new LotExpiredError(this.lotNumber, this.expiresAt!);
    }
    if (quantity > this.availableQuantity) {
      throw new InsufficientStockError(
        this.productId,
        this.warehouseId,
        quantity,
        this.availableQuantity,
      );
    }
    this._quantityOnHand -= quantity;
  }

  public adjustStock(delta: number): void {
    if (!Number.isInteger(delta) || delta === 0) {
      throw new ValidationError('Adjustment delta must be a non-zero integer');
    }
    const nextOnHand = this._quantityOnHand + delta;
    if (nextOnHand < this._quantityReserved) {
      throw new InsufficientStockError(
        this.productId,
        this.warehouseId,
        Math.abs(delta),
        this.availableQuantity,
      );
    }
    this._quantityOnHand = nextOnHand;
  }

  public reserve(quantity: number, now: Date): void {
    this.assertPositiveInteger(quantity, 'reserve quantity');
    if (this.isExpired(now)) {
      throw new LotExpiredError(this.lotNumber, this.expiresAt!);
    }
    if (quantity > this.availableQuantity) {
      throw new InsufficientStockError(
        this.productId,
        this.warehouseId,
        quantity,
        this.availableQuantity,
      );
    }
    this._quantityReserved += quantity;
  }

  public releaseReservation(quantity: number): void {
    this.assertPositiveInteger(quantity, 'releaseReservation quantity');
    if (quantity > this._quantityReserved) {
      throw new ValidationError('Cannot release more stock than currently reserved');
    }
    this._quantityReserved -= quantity;
  }

  public confirmReservation(quantity: number): void {
    this.assertPositiveInteger(quantity, 'confirmReservation quantity');
    if (quantity > this._quantityReserved || quantity > this._quantityOnHand) {
      throw new ValidationError('Cannot confirm more stock than currently reserved');
    }
    this._quantityReserved -= quantity;
    this._quantityOnHand -= quantity;
  }

  public incrementVersion(): void {
    this._version += 1;
  }

  private assertPositiveInteger(value: number, field: string): void {
    if (!Number.isInteger(value) || value <= 0) {
      throw new ValidationError(`${field} must be a positive integer`, { value });
    }
  }
}
