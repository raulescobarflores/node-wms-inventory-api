import {
  AlertRepository,
  MovementRepository,
  ProductRepository,
  ReservationRepository,
  StockLotRepository,
  WarehouseRepository,
} from './Repositories.js';

export interface TransactionalContext {
  warehouses: WarehouseRepository;
  products: ProductRepository;
  lots: StockLotRepository;
  movements: MovementRepository;
  reservations: ReservationRepository;
  alerts: AlertRepository;
}

/**
 * Unit of Work port guaranteeing ACID transaction boundaries.
 * Implementations acquire write locks (e.g. BEGIN IMMEDIATE in SQLite or
 * SELECT ... FOR UPDATE in PostgreSQL) and rollback on any thrown error.
 */
export interface UnitOfWork {
  execute<T>(work: (ctx: TransactionalContext) => T): T;
}
