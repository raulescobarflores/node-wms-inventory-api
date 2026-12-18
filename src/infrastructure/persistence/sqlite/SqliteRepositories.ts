import { DatabaseSync } from 'node:sqlite';
import { AllocationStrategy, Product } from '../../../domain/entities/Product.js';
import { AlertStatus, AlertType, StockAlert } from '../../../domain/entities/StockAlert.js';
import { StockLot } from '../../../domain/entities/StockLot.js';
import { MovementType, StockMovement } from '../../../domain/entities/StockMovement.js';
import { ReservationStatus, StockReservation } from '../../../domain/entities/StockReservation.js';
import { Warehouse } from '../../../domain/entities/Warehouse.js';
import { ConcurrencyConflictError } from '../../../domain/errors/DomainError.js';
import {
  AlertFilter,
  AlertRepository,
  MovementFilter,
  MovementRepository,
  ProductRepository,
  ReservationFilter,
  ReservationRepository,
  StockLotRepository,
  WarehouseRepository,
} from '../../../domain/ports/Repositories.js';

type Row = Record<string, unknown>;

export class SqliteWarehouseRepository implements WarehouseRepository {
  constructor(private readonly db: DatabaseSync) {}

  public save(warehouse: Warehouse): void {
    this.db
      .prepare(
        `INSERT INTO warehouses (id, code, name, location, is_active, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        warehouse.id,
        warehouse.code,
        warehouse.name,
        warehouse.location,
        warehouse.isActive ? 1 : 0,
        warehouse.createdAt.toISOString(),
      );
  }

  public findById(id: string): Warehouse | null {
    const row = this.db
      .prepare('SELECT * FROM warehouses WHERE id = ?')
      .get(id) as Row | undefined;
    return row ? this.map(row) : null;
  }

  public findByCode(code: string): Warehouse | null {
    const row = this.db
      .prepare('SELECT * FROM warehouses WHERE code = ?')
      .get(code) as Row | undefined;
    return row ? this.map(row) : null;
  }

  public findAll(): Warehouse[] {
    const rows = this.db
      .prepare('SELECT * FROM warehouses ORDER BY created_at ASC')
      .all() as Row[];
    return rows.map((r) => this.map(r));
  }

  private map(row: Row): Warehouse {
    return new Warehouse({
      id: String(row.id),
      code: String(row.code),
      name: String(row.name),
      location: String(row.location),
      isActive: Boolean(row.is_active),
      createdAt: new Date(String(row.created_at)),
    });
  }
}

export class SqliteProductRepository implements ProductRepository {
  constructor(private readonly db: DatabaseSync) {}

  public save(product: Product): void {
    this.db
      .prepare(
        `INSERT INTO products (id, sku, name, description, min_stock, allocation_strategy, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        product.id,
        product.sku,
        product.name,
        product.description,
        product.minStock,
        product.allocationStrategy,
        product.createdAt.toISOString(),
      );
  }

  public findById(id: string): Product | null {
    const row = this.db
      .prepare('SELECT * FROM products WHERE id = ?')
      .get(id) as Row | undefined;
    return row ? this.map(row) : null;
  }

  public findBySku(sku: string): Product | null {
    const row = this.db
      .prepare('SELECT * FROM products WHERE sku = ?')
      .get(sku) as Row | undefined;
    return row ? this.map(row) : null;
  }

  public findAll(): Product[] {
    const rows = this.db
      .prepare('SELECT * FROM products ORDER BY created_at ASC')
      .all() as Row[];
    return rows.map((r) => this.map(r));
  }

  private map(row: Row): Product {
    return new Product({
      id: String(row.id),
      sku: String(row.sku),
      name: String(row.name),
      description: String(row.description),
      minStock: Number(row.min_stock),
      allocationStrategy: String(row.allocation_strategy) as AllocationStrategy,
      createdAt: new Date(String(row.created_at)),
    });
  }
}

export class SqliteStockLotRepository implements StockLotRepository {
  constructor(private readonly db: DatabaseSync) {}

  public insert(lot: StockLot): void {
    this.db
      .prepare(
        `INSERT INTO stock_lots
          (id, warehouse_id, product_id, lot_number, quantity_on_hand, quantity_reserved, expires_at, received_at, version)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        lot.id,
        lot.warehouseId,
        lot.productId,
        lot.lotNumber,
        lot.quantityOnHand,
        lot.quantityReserved,
        lot.expiresAt ? lot.expiresAt.toISOString() : null,
        lot.receivedAt.toISOString(),
        lot.version,
      );
  }

  public updateWithOptimisticLock(lot: StockLot, expectedVersion: number): void {
    const result = this.db
      .prepare(
        `UPDATE stock_lots
         SET quantity_on_hand = ?,
             quantity_reserved = ?,
             version = ?
         WHERE id = ? AND version = ?`,
      )
      .run(
        lot.quantityOnHand,
        lot.quantityReserved,
        lot.version,
        lot.id,
        expectedVersion,
      );

    if (result.changes === 0) {
      throw new ConcurrencyConflictError('StockLot', lot.id, expectedVersion);
    }
  }

  public findById(id: string): StockLot | null {
    const row = this.db
      .prepare('SELECT * FROM stock_lots WHERE id = ?')
      .get(id) as Row | undefined;
    return row ? this.map(row) : null;
  }

  public findByWarehouseProductAndLotNumber(
    warehouseId: string,
    productId: string,
    lotNumber: string,
  ): StockLot | null {
    const row = this.db
      .prepare(
        `SELECT * FROM stock_lots
         WHERE warehouse_id = ? AND product_id = ? AND lot_number = ?`,
      )
      .get(warehouseId, productId, lotNumber) as Row | undefined;
    return row ? this.map(row) : null;
  }

  public findByWarehouseAndProduct(warehouseId: string, productId: string): StockLot[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM stock_lots
         WHERE warehouse_id = ? AND product_id = ?
         ORDER BY received_at ASC`,
      )
      .all(warehouseId, productId) as Row[];
    return rows.map((r) => this.map(r));
  }

  public findByWarehouse(warehouseId: string): StockLot[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM stock_lots
         WHERE warehouse_id = ?
         ORDER BY received_at ASC`,
      )
      .all(warehouseId) as Row[];
    return rows.map((r) => this.map(r));
  }

  public findAll(): StockLot[] {
    const rows = this.db
      .prepare('SELECT * FROM stock_lots ORDER BY received_at ASC')
      .all() as Row[];
    return rows.map((r) => this.map(r));
  }

  private map(row: Row): StockLot {
    return new StockLot({
      id: String(row.id),
      warehouseId: String(row.warehouse_id),
      productId: String(row.product_id),
      lotNumber: String(row.lot_number),
      quantityOnHand: Number(row.quantity_on_hand),
      quantityReserved: Number(row.quantity_reserved),
      expiresAt: row.expires_at ? new Date(String(row.expires_at)) : null,
      receivedAt: new Date(String(row.received_at)),
      version: Number(row.version),
    });
  }
}

export class SqliteMovementRepository implements MovementRepository {
  constructor(private readonly db: DatabaseSync) {}

  public append(movement: StockMovement): void {
    this.db
      .prepare(
        `INSERT INTO stock_movements
          (id, type, warehouse_id, product_id, lot_id, quantity_delta, balance_after, reference_id, reason, performed_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        movement.id,
        movement.type,
        movement.warehouseId,
        movement.productId,
        movement.lotId,
        movement.quantityDelta,
        movement.balanceAfter,
        movement.referenceId,
        movement.reason,
        movement.performedBy,
        movement.createdAt.toISOString(),
      );
  }

  public find(filter: MovementFilter): StockMovement[] {
    const conditions: string[] = [];
    const params: (string | number)[] = [];

    if (filter.warehouseId) {
      conditions.push('warehouse_id = ?');
      params.push(filter.warehouseId);
    }
    if (filter.productId) {
      conditions.push('product_id = ?');
      params.push(filter.productId);
    }
    if (filter.lotId) {
      conditions.push('lot_id = ?');
      params.push(filter.lotId);
    }
    if (filter.type) {
      conditions.push('type = ?');
      params.push(filter.type);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const limit = filter.limit ?? 100;
    params.push(limit);

    const rows = this.db
      .prepare(
        `SELECT * FROM stock_movements ${whereClause} ORDER BY created_at DESC LIMIT ?`,
      )
      .all(...params) as Row[];

    return rows.map((r) => this.map(r));
  }

  private map(row: Row): StockMovement {
    return new StockMovement({
      id: String(row.id),
      type: String(row.type) as MovementType,
      warehouseId: String(row.warehouse_id),
      productId: String(row.product_id),
      lotId: String(row.lot_id),
      quantityDelta: Number(row.quantity_delta),
      balanceAfter: Number(row.balance_after),
      referenceId: row.reference_id ? String(row.reference_id) : null,
      reason: String(row.reason),
      performedBy: String(row.performed_by),
      createdAt: new Date(String(row.created_at)),
    });
  }
}

export class SqliteReservationRepository implements ReservationRepository {
  constructor(private readonly db: DatabaseSync) {}

  public insert(reservation: StockReservation): void {
    this.db
      .prepare(
        `INSERT INTO stock_reservations
          (id, warehouse_id, product_id, lot_id, quantity, order_id, status, expires_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        reservation.id,
        reservation.warehouseId,
        reservation.productId,
        reservation.lotId,
        reservation.quantity,
        reservation.orderId,
        reservation.status,
        reservation.expiresAt.toISOString(),
        reservation.createdAt.toISOString(),
        reservation.updatedAt.toISOString(),
      );
  }

  public update(reservation: StockReservation): void {
    this.db
      .prepare(
        `UPDATE stock_reservations
         SET status = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(reservation.status, reservation.updatedAt.toISOString(), reservation.id);
  }

  public findById(id: string): StockReservation | null {
    const row = this.db
      .prepare('SELECT * FROM stock_reservations WHERE id = ?')
      .get(id) as Row | undefined;
    return row ? this.map(row) : null;
  }

  public find(filter: ReservationFilter): StockReservation[] {
    const conditions: string[] = [];
    const params: string[] = [];

    if (filter.warehouseId) {
      conditions.push('warehouse_id = ?');
      params.push(filter.warehouseId);
    }
    if (filter.productId) {
      conditions.push('product_id = ?');
      params.push(filter.productId);
    }
    if (filter.orderId) {
      conditions.push('order_id = ?');
      params.push(filter.orderId);
    }
    if (filter.status) {
      conditions.push('status = ?');
      params.push(filter.status);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = this.db
      .prepare(`SELECT * FROM stock_reservations ${whereClause} ORDER BY created_at DESC`)
      .all(...params) as Row[];

    return rows.map((r) => this.map(r));
  }

  public findExpiredActive(now: Date): StockReservation[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM stock_reservations
         WHERE status = 'ACTIVE' AND expires_at <= ?`,
      )
      .all(now.toISOString()) as Row[];
    return rows.map((r) => this.map(r));
  }

  private map(row: Row): StockReservation {
    return new StockReservation({
      id: String(row.id),
      warehouseId: String(row.warehouse_id),
      productId: String(row.product_id),
      lotId: String(row.lot_id),
      quantity: Number(row.quantity),
      orderId: String(row.order_id),
      status: String(row.status) as ReservationStatus,
      expiresAt: new Date(String(row.expires_at)),
      createdAt: new Date(String(row.created_at)),
      updatedAt: new Date(String(row.updated_at)),
    });
  }
}

export class SqliteAlertRepository implements AlertRepository {
  constructor(private readonly db: DatabaseSync) {}

  public insert(alert: StockAlert): void {
    this.db
      .prepare(
        `INSERT INTO stock_alerts
          (id, type, warehouse_id, product_id, lot_id, message, current_value, threshold_value, status, created_at, resolved_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        alert.id,
        alert.type,
        alert.warehouseId,
        alert.productId,
        alert.lotId,
        alert.message,
        alert.currentValue,
        alert.thresholdValue,
        alert.status,
        alert.createdAt.toISOString(),
        alert.resolvedAt ? alert.resolvedAt.toISOString() : null,
      );
  }

  public update(alert: StockAlert): void {
    this.db
      .prepare(
        `UPDATE stock_alerts
         SET status = ?, resolved_at = ?
         WHERE id = ?`,
      )
      .run(alert.status, alert.resolvedAt ? alert.resolvedAt.toISOString() : null, alert.id);
  }

  public find(filter: AlertFilter): StockAlert[] {
    const conditions: string[] = [];
    const params: string[] = [];

    if (filter.warehouseId) {
      conditions.push('warehouse_id = ?');
      params.push(filter.warehouseId);
    }
    if (filter.productId) {
      conditions.push('product_id = ?');
      params.push(filter.productId);
    }
    if (filter.type) {
      conditions.push('type = ?');
      params.push(filter.type);
    }
    if (filter.status) {
      conditions.push('status = ?');
      params.push(filter.status);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = this.db
      .prepare(`SELECT * FROM stock_alerts ${whereClause} ORDER BY created_at DESC`)
      .all(...params) as Row[];

    return rows.map((r) => this.map(r));
  }

  public findOpenLowStock(warehouseId: string, productId: string): StockAlert | null {
    const row = this.db
      .prepare(
        `SELECT * FROM stock_alerts
         WHERE warehouse_id = ? AND product_id = ? AND type = 'LOW_STOCK' AND status = 'OPEN'
         LIMIT 1`,
      )
      .get(warehouseId, productId) as Row | undefined;
    return row ? this.map(row) : null;
  }

  private map(row: Row): StockAlert {
    return new StockAlert({
      id: String(row.id),
      type: String(row.type) as AlertType,
      warehouseId: String(row.warehouse_id),
      productId: String(row.product_id),
      lotId: row.lot_id ? String(row.lot_id) : null,
      message: String(row.message),
      currentValue: Number(row.current_value),
      thresholdValue: Number(row.threshold_value),
      status: String(row.status) as AlertStatus,
      createdAt: new Date(String(row.created_at)),
      resolvedAt: row.resolved_at ? new Date(String(row.resolved_at)) : null,
    });
  }
}
