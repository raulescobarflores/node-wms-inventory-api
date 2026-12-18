import { Product } from '../entities/Product.js';
import { AlertStatus, AlertType, StockAlert } from '../entities/StockAlert.js';
import { StockLot } from '../entities/StockLot.js';
import { MovementType, StockMovement } from '../entities/StockMovement.js';
import { ReservationStatus, StockReservation } from '../entities/StockReservation.js';
import { Warehouse } from '../entities/Warehouse.js';

export interface WarehouseRepository {
  save(warehouse: Warehouse): void;
  findById(id: string): Warehouse | null;
  findByCode(code: string): Warehouse | null;
  findAll(): Warehouse[];
}

export interface ProductRepository {
  save(product: Product): void;
  findById(id: string): Product | null;
  findBySku(sku: string): Product | null;
  findAll(): Product[];
}

export interface StockLotRepository {
  insert(lot: StockLot): void;
  /**
   * Updates the lot using Optimistic Concurrency Control (checks expectedVersion).
   * Throws ConcurrencyConflictError if the row was modified concurrently.
   */
  updateWithOptimisticLock(lot: StockLot, expectedVersion: number): void;
  findById(id: string): StockLot | null;
  findByWarehouseProductAndLotNumber(
    warehouseId: string,
    productId: string,
    lotNumber: string,
  ): StockLot | null;
  findByWarehouseAndProduct(warehouseId: string, productId: string): StockLot[];
  findByWarehouse(warehouseId: string): StockLot[];
  findAll(): StockLot[];
}

export interface MovementFilter {
  warehouseId?: string;
  productId?: string;
  lotId?: string;
  type?: MovementType;
  limit?: number;
}

export interface MovementRepository {
  append(movement: StockMovement): void;
  find(filter: MovementFilter): StockMovement[];
}

export interface ReservationFilter {
  warehouseId?: string;
  productId?: string;
  orderId?: string;
  status?: ReservationStatus;
}

export interface ReservationRepository {
  insert(reservation: StockReservation): void;
  update(reservation: StockReservation): void;
  findById(id: string): StockReservation | null;
  find(filter: ReservationFilter): StockReservation[];
  findExpiredActive(now: Date): StockReservation[];
}

export interface AlertFilter {
  warehouseId?: string;
  productId?: string;
  type?: AlertType;
  status?: AlertStatus;
}

export interface AlertRepository {
  insert(alert: StockAlert): void;
  update(alert: StockAlert): void;
  find(filter: AlertFilter): StockAlert[];
  findOpenLowStock(warehouseId: string, productId: string): StockAlert | null;
}
