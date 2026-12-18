import crypto from 'node:crypto';
import { Product } from '../../domain/entities/Product.js';
import { StockAlert } from '../../domain/entities/StockAlert.js';
import { TransactionalContext } from '../../domain/ports/UnitOfWork.js';

/**
 * Evaluates low-stock invariants within an active ACID transaction.
 * Opens a LOW_STOCK alert if available non-expired stock falls below product.minStock,
 * and resolves any open LOW_STOCK alert once stock recovers.
 */
export function evaluateLowStockAlert(
  ctx: TransactionalContext,
  warehouseId: string,
  product: Product,
  now: Date,
): StockAlert | null {
  if (product.minStock <= 0) {
    return null;
  }

  const lots = ctx.lots.findByWarehouseAndProduct(warehouseId, product.id);
  const totalAvailable = lots
    .filter((l) => !l.isExpired(now))
    .reduce((sum, l) => sum + l.availableQuantity, 0);

  const openAlert = ctx.alerts.findOpenLowStock(warehouseId, product.id);

  if (totalAvailable < product.minStock) {
    if (!openAlert) {
      const alert = new StockAlert({
        id: crypto.randomUUID(),
        type: 'LOW_STOCK',
        warehouseId,
        productId: product.id,
        lotId: null,
        message: `Available stock (${totalAvailable}) for SKU '${product.sku}' fell below minimum threshold (${product.minStock})`,
        currentValue: totalAvailable,
        thresholdValue: product.minStock,
        status: 'OPEN',
        createdAt: now,
        resolvedAt: null,
      });
      ctx.alerts.insert(alert);
      return alert;
    }
    return openAlert;
  }

  if (openAlert) {
    openAlert.resolve(now);
    ctx.alerts.update(openAlert);
  }

  return null;
}
