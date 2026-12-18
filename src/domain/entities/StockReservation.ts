import { InvalidStateTransitionError, ValidationError } from '../errors/DomainError.js';

export type ReservationStatus = 'ACTIVE' | 'CONFIRMED' | 'RELEASED' | 'EXPIRED';

export interface StockReservationProps {
  id: string;
  warehouseId: string;
  productId: string;
  lotId: string;
  quantity: number;
  orderId: string;
  status: ReservationStatus;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Temporary stock hold that prevents overselling when concurrent orders
 * compete for the last available units.
 */
export class StockReservation {
  public readonly id: string;
  public readonly warehouseId: string;
  public readonly productId: string;
  public readonly lotId: string;
  public readonly quantity: number;
  public readonly orderId: string;
  private _status: ReservationStatus;
  public readonly expiresAt: Date;
  public readonly createdAt: Date;
  private _updatedAt: Date;

  constructor(props: StockReservationProps) {
    if (!Number.isInteger(props.quantity) || props.quantity <= 0) {
      throw new ValidationError('Reservation quantity must be a positive integer');
    }
    if (!props.orderId.trim()) {
      throw new ValidationError('Reservation orderId is required');
    }

    this.id = props.id;
    this.warehouseId = props.warehouseId;
    this.productId = props.productId;
    this.lotId = props.lotId;
    this.quantity = props.quantity;
    this.orderId = props.orderId.trim();
    this._status = props.status;
    this.expiresAt = props.expiresAt;
    this.createdAt = props.createdAt;
    this._updatedAt = props.updatedAt;
  }

  public get status(): ReservationStatus {
    return this._status;
  }

  public get updatedAt(): Date {
    return this._updatedAt;
  }

  public isExpired(now: Date): boolean {
    return this._status === 'ACTIVE' && this.expiresAt.getTime() <= now.getTime();
  }

  public confirm(now: Date): void {
    if (this._status !== 'ACTIVE') {
      throw new InvalidStateTransitionError('StockReservation', this._status, 'CONFIRMED');
    }
    if (this.isExpired(now)) {
      throw new InvalidStateTransitionError('StockReservation', 'EXPIRED', 'CONFIRMED');
    }
    this._status = 'CONFIRMED';
    this._updatedAt = now;
  }

  public release(now: Date): void {
    if (this._status !== 'ACTIVE') {
      throw new InvalidStateTransitionError('StockReservation', this._status, 'RELEASED');
    }
    this._status = 'RELEASED';
    this._updatedAt = now;
  }

  public expire(now: Date): void {
    if (this._status !== 'ACTIVE') {
      throw new InvalidStateTransitionError('StockReservation', this._status, 'EXPIRED');
    }
    this._status = 'EXPIRED';
    this._updatedAt = now;
  }
}
