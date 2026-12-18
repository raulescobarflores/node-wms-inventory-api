import { ValidationError } from '../errors/DomainError.js';

export type MovementType =
  | 'INBOUND'
  | 'OUTBOUND'
  | 'TRANSFER_OUT'
  | 'TRANSFER_IN'
  | 'ADJUSTMENT';

export interface StockMovementProps {
  id: string;
  type: MovementType;
  warehouseId: string;
  productId: string;
  lotId: string;
  quantityDelta: number;
  balanceAfter: number;
  referenceId: string | null;
  reason: string;
  performedBy: string;
  createdAt: Date;
}

/**
 * Immutable ledger entry recording every stock change.
 * Stock is NEVER edited directly; every mutation produces an immutable StockMovement.
 */
export class StockMovement {
  public readonly id: string;
  public readonly type: MovementType;
  public readonly warehouseId: string;
  public readonly productId: string;
  public readonly lotId: string;
  public readonly quantityDelta: number;
  public readonly balanceAfter: number;
  public readonly referenceId: string | null;
  public readonly reason: string;
  public readonly performedBy: string;
  public readonly createdAt: Date;

  constructor(props: StockMovementProps) {
    if (!Number.isInteger(props.quantityDelta) || props.quantityDelta === 0) {
      throw new ValidationError('Movement quantityDelta must be a non-zero integer');
    }
    if (!Number.isInteger(props.balanceAfter) || props.balanceAfter < 0) {
      throw new ValidationError('Movement balanceAfter must be a non-negative integer');
    }

    this.id = props.id;
    this.type = props.type;
    this.warehouseId = props.warehouseId;
    this.productId = props.productId;
    this.lotId = props.lotId;
    this.quantityDelta = props.quantityDelta;
    this.balanceAfter = props.balanceAfter;
    this.referenceId = props.referenceId;
    this.reason = props.reason.trim();
    this.performedBy = props.performedBy.trim() || 'system';
    this.createdAt = props.createdAt;
  }
}
