import { DatabaseSync } from 'node:sqlite';
import {
  AdjustStockUseCase,
  RecordInboundUseCase,
  RecordOutboundUseCase,
  TransferStockUseCase,
} from './application/use-cases/InventoryMovementUseCases.js';
import {
  CreateProductUseCase,
  ListProductsUseCase,
} from './application/use-cases/ProductUseCases.js';
import {
  GetAlertsUseCase,
  GetInventorySummaryUseCase,
  GetMovementHistoryUseCase,
} from './application/use-cases/QueryUseCases.js';
import {
  ConfirmReservationUseCase,
  ExpireReservationsUseCase,
  ReleaseReservationUseCase,
  ReserveStockUseCase,
} from './application/use-cases/ReservationUseCases.js';
import {
  CreateWarehouseUseCase,
  ListWarehousesUseCase,
} from './application/use-cases/WarehouseUseCases.js';
import { Clock, SystemClock } from './domain/ports/Clock.js';
import { AllocationService } from './domain/services/AllocationService.js';
import { initializeSchema } from './infrastructure/persistence/sqlite/schema.js';
import { SqliteUnitOfWork } from './infrastructure/persistence/sqlite/SqliteUnitOfWork.js';

export interface ContainerOptions {
  databasePath?: string;
  clock?: Clock;
  defaultReservationTtlSeconds?: number;
  expiryAlertDays?: number;
}

export interface AppContainer {
  db: DatabaseSync;
  uow: SqliteUnitOfWork;
  clock: Clock;
  useCases: {
    createWarehouse: CreateWarehouseUseCase;
    listWarehouses: ListWarehousesUseCase;
    createProduct: CreateProductUseCase;
    listProducts: ListProductsUseCase;
    recordInbound: RecordInboundUseCase;
    recordOutbound: RecordOutboundUseCase;
    transferStock: TransferStockUseCase;
    adjustStock: AdjustStockUseCase;
    reserveStock: ReserveStockUseCase;
    confirmReservation: ConfirmReservationUseCase;
    releaseReservation: ReleaseReservationUseCase;
    expireReservations: ExpireReservationsUseCase;
    getInventorySummary: GetInventorySummaryUseCase;
    getMovementHistory: GetMovementHistoryUseCase;
    getAlerts: GetAlertsUseCase;
  };
  close: () => void;
}

/**
 * Composition Root: wires all Clean Architecture layers via Dependency Injection.
 */
export function createContainer(options: ContainerOptions = {}): AppContainer {
  const db = new DatabaseSync(options.databasePath ?? ':memory:');
  initializeSchema(db);

  const uow = new SqliteUnitOfWork(db);
  const clock = options.clock ?? new SystemClock();
  const allocationService = new AllocationService();
  const defaultTtl = options.defaultReservationTtlSeconds ?? 900;
  const expiryAlertDays = options.expiryAlertDays ?? 30;

  return {
    db,
    uow,
    clock,
    useCases: {
      createWarehouse: new CreateWarehouseUseCase(uow, clock),
      listWarehouses: new ListWarehousesUseCase(uow),
      createProduct: new CreateProductUseCase(uow, clock),
      listProducts: new ListProductsUseCase(uow),
      recordInbound: new RecordInboundUseCase(uow, clock),
      recordOutbound: new RecordOutboundUseCase(uow, clock, allocationService),
      transferStock: new TransferStockUseCase(uow, clock, allocationService),
      adjustStock: new AdjustStockUseCase(uow, clock),
      reserveStock: new ReserveStockUseCase(uow, clock, allocationService, defaultTtl),
      confirmReservation: new ConfirmReservationUseCase(uow, clock),
      releaseReservation: new ReleaseReservationUseCase(uow, clock),
      expireReservations: new ExpireReservationsUseCase(uow, clock),
      getInventorySummary: new GetInventorySummaryUseCase(uow, clock),
      getMovementHistory: new GetMovementHistoryUseCase(uow),
      getAlerts: new GetAlertsUseCase(uow, clock, expiryAlertDays),
    },
    close: () => {
      db.close();
    },
  };
}
