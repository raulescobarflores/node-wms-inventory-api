import { DatabaseSync } from 'node:sqlite';
import { TransactionalContext, UnitOfWork } from '../../../domain/ports/UnitOfWork.js';
import {
  SqliteAlertRepository,
  SqliteMovementRepository,
  SqliteProductRepository,
  SqliteReservationRepository,
  SqliteStockLotRepository,
  SqliteWarehouseRepository,
} from './SqliteRepositories.js';

/**
 * ACID Unit of Work backed by SQLite WAL + BEGIN IMMEDIATE write locks.
 * Guarantees atomicity and serialized writes across repositories, rolling back
 * immediately if any domain invariant or optimistic lock check fails.
 */
export class SqliteUnitOfWork implements UnitOfWork {
  private readonly context: TransactionalContext;

  constructor(private readonly db: DatabaseSync) {
    this.context = {
      warehouses: new SqliteWarehouseRepository(db),
      products: new SqliteProductRepository(db),
      lots: new SqliteStockLotRepository(db),
      movements: new SqliteMovementRepository(db),
      reservations: new SqliteReservationRepository(db),
      alerts: new SqliteAlertRepository(db),
    };
  }

  public execute<T>(work: (ctx: TransactionalContext) => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = work(this.context);
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }
}
