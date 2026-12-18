export type AlertType = 'LOW_STOCK' | 'EXPIRING_SOON' | 'EXPIRED';
export type AlertStatus = 'OPEN' | 'RESOLVED';

export interface StockAlertProps {
  id: string;
  type: AlertType;
  warehouseId: string;
  productId: string;
  lotId: string | null;
  message: string;
  currentValue: number;
  thresholdValue: number;
  status: AlertStatus;
  createdAt: Date;
  resolvedAt: Date | null;
}

export class StockAlert {
  public readonly id: string;
  public readonly type: AlertType;
  public readonly warehouseId: string;
  public readonly productId: string;
  public readonly lotId: string | null;
  public readonly message: string;
  public readonly currentValue: number;
  public readonly thresholdValue: number;
  private _status: AlertStatus;
  public readonly createdAt: Date;
  private _resolvedAt: Date | null;

  constructor(props: StockAlertProps) {
    this.id = props.id;
    this.type = props.type;
    this.warehouseId = props.warehouseId;
    this.productId = props.productId;
    this.lotId = props.lotId;
    this.message = props.message;
    this.currentValue = props.currentValue;
    this.thresholdValue = props.thresholdValue;
    this._status = props.status;
    this.createdAt = props.createdAt;
    this._resolvedAt = props.resolvedAt;
  }

  public get status(): AlertStatus {
    return this._status;
  }

  public get resolvedAt(): Date | null {
    return this._resolvedAt;
  }

  public resolve(now: Date): void {
    if (this._status === 'OPEN') {
      this._status = 'RESOLVED';
      this._resolvedAt = now;
    }
  }
}
