import { AlertStatus, AlertType, StockAlert } from '../../domain/entities/StockAlert.js';
import { MovementType, StockMovement } from '../../domain/entities/StockMovement.js';
import { NotFoundError } from '../../domain/errors/DomainError.js';
import { Clock } from '../../domain/ports/Clock.js';
import { UnitOfWork } from '../../domain/ports/UnitOfWork.js';

export interface InventoryLotView {
  lotId: string;
  lotNumber: string;
  quantityOnHand: number;
  quantityReserved: number;
  availableQuantity: number;
  expiresAt: string | null;
  isExpired: boolean;
  receivedAt: string;
  version: number;
}

export interface InventorySummaryItem {
  warehouseId: string;
  productId: string;
  sku: string;
  productName: string;
  allocationStrategy: string;
  minStock: number;
  totalOnHand: number;
  totalReserved: number;
  totalAvailable: number;
  expiredQuantity: number;
  belowMinStock: boolean;
  lots: InventoryLotView[];
}

export class GetInventorySummaryUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  public execute(warehouseId: string, productId?: string): InventorySummaryItem[] {
    return this.uow.execute((ctx) => {
      const warehouse = ctx.warehouses.findById(warehouseId);
      if (!warehouse) throw new NotFoundError('Warehouse', warehouseId);

      const now = this.clock.now();
      const lots = productId
        ? ctx.lots.findByWarehouseAndProduct(warehouseId, productId)
        : ctx.lots.findByWarehouse(warehouseId);

      const grouped = new Map<string, typeof lots>();
      for (const lot of lots) {
        const list = grouped.get(lot.productId) ?? [];
        list.push(lot);
        grouped.set(lot.productId, list);
      }

      const summaries: InventorySummaryItem[] = [];

      for (const [prodId, prodLots] of grouped.entries()) {
        const product = ctx.products.findById(prodId);
        if (!product) continue;

        let totalOnHand = 0;
        let totalReserved = 0;
        let totalAvailable = 0;
        let expiredQuantity = 0;

        const lotViews: InventoryLotView[] = prodLots.map((lot) => {
          const expired = lot.isExpired(now);
          totalOnHand += lot.quantityOnHand;
          totalReserved += lot.quantityReserved;
          if (expired) {
            expiredQuantity += lot.quantityOnHand;
          } else {
            totalAvailable += lot.availableQuantity;
          }

          return {
            lotId: lot.id,
            lotNumber: lot.lotNumber,
            quantityOnHand: lot.quantityOnHand,
            quantityReserved: lot.quantityReserved,
            availableQuantity: expired ? 0 : lot.availableQuantity,
            expiresAt: lot.expiresAt ? lot.expiresAt.toISOString() : null,
            isExpired: expired,
            receivedAt: lot.receivedAt.toISOString(),
            version: lot.version,
          };
        });

        summaries.push({
          warehouseId,
          productId: product.id,
          sku: product.sku,
          productName: product.name,
          allocationStrategy: product.allocationStrategy,
          minStock: product.minStock,
          totalOnHand,
          totalReserved,
          totalAvailable,
          expiredQuantity,
          belowMinStock: product.minStock > 0 && totalAvailable < product.minStock,
          lots: lotViews,
        });
      }

      return summaries;
    });
  }
}

export class GetMovementHistoryUseCase {
  constructor(private readonly uow: UnitOfWork) {}

  public execute(filter: {
    warehouseId?: string;
    productId?: string;
    lotId?: string;
    type?: MovementType;
    limit?: number;
  }): StockMovement[] {
    return this.uow.execute((ctx) => ctx.movements.find(filter));
  }
}

export interface ExpiringLotAlert {
  type: 'EXPIRING_SOON' | 'EXPIRED';
  warehouseId: string;
  productId: string;
  lotId: string;
  lotNumber: string;
  quantityOnHand: number;
  expiresAt: string;
  daysUntilExpiry: number;
}

export class GetAlertsUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
    private readonly expiryAlertDays: number = 30,
  ) {}

  public execute(filter: {
    warehouseId?: string;
    productId?: string;
    type?: AlertType;
    status?: AlertStatus;
  }): { lowStockAlerts: StockAlert[]; expiryAlerts: ExpiringLotAlert[] } {
    return this.uow.execute((ctx) => {
      const lowStockAlerts = ctx.alerts.find(filter);

      const now = this.clock.now();
      const lots = filter.warehouseId
        ? ctx.lots.findByWarehouse(filter.warehouseId)
        : ctx.lots.findAll();

      const expiryAlerts: ExpiringLotAlert[] = [];
      const msPerDay = 24 * 60 * 60 * 1000;

      for (const lot of lots) {
        if (lot.quantityOnHand <= 0 || !lot.expiresAt) continue;
        if (filter.productId && lot.productId !== filter.productId) continue;

        const daysUntilExpiry = Math.ceil(
          (lot.expiresAt.getTime() - now.getTime()) / msPerDay,
        );

        if (daysUntilExpiry <= 0) {
          expiryAlerts.push({
            type: 'EXPIRED',
            warehouseId: lot.warehouseId,
            productId: lot.productId,
            lotId: lot.id,
            lotNumber: lot.lotNumber,
            quantityOnHand: lot.quantityOnHand,
            expiresAt: lot.expiresAt.toISOString(),
            daysUntilExpiry,
          });
        } else if (daysUntilExpiry <= this.expiryAlertDays) {
          expiryAlerts.push({
            type: 'EXPIRING_SOON',
            warehouseId: lot.warehouseId,
            productId: lot.productId,
            lotId: lot.id,
            lotNumber: lot.lotNumber,
            quantityOnHand: lot.quantityOnHand,
            expiresAt: lot.expiresAt.toISOString(),
            daysUntilExpiry,
          });
        }
      }

      return { lowStockAlerts, expiryAlerts };
    });
  }
}
