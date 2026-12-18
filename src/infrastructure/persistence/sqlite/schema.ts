import { DatabaseSync } from 'node:sqlite';

export function initializeSchema(db: DatabaseSync): void {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS warehouses (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      location TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      sku TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      min_stock INTEGER NOT NULL DEFAULT 0 CHECK (min_stock >= 0),
      allocation_strategy TEXT NOT NULL DEFAULT 'FEFO' CHECK (allocation_strategy IN ('FEFO', 'FIFO')),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS stock_lots (
      id TEXT PRIMARY KEY,
      warehouse_id TEXT NOT NULL REFERENCES warehouses(id),
      product_id TEXT NOT NULL REFERENCES products(id),
      lot_number TEXT NOT NULL,
      quantity_on_hand INTEGER NOT NULL CHECK (quantity_on_hand >= 0),
      quantity_reserved INTEGER NOT NULL CHECK (quantity_reserved >= 0 AND quantity_reserved <= quantity_on_hand),
      expires_at TEXT,
      received_at TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
      UNIQUE (warehouse_id, product_id, lot_number)
    );

    CREATE INDEX IF NOT EXISTS idx_stock_lots_wh_prod
      ON stock_lots(warehouse_id, product_id);

    CREATE TABLE IF NOT EXISTS stock_movements (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL CHECK (type IN ('INBOUND', 'OUTBOUND', 'TRANSFER_OUT', 'TRANSFER_IN', 'ADJUSTMENT')),
      warehouse_id TEXT NOT NULL REFERENCES warehouses(id),
      product_id TEXT NOT NULL REFERENCES products(id),
      lot_id TEXT NOT NULL REFERENCES stock_lots(id),
      quantity_delta INTEGER NOT NULL CHECK (quantity_delta != 0),
      balance_after INTEGER NOT NULL CHECK (balance_after >= 0),
      reference_id TEXT,
      reason TEXT NOT NULL,
      performed_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_stock_movements_wh_prod
      ON stock_movements(warehouse_id, product_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS stock_reservations (
      id TEXT PRIMARY KEY,
      warehouse_id TEXT NOT NULL REFERENCES warehouses(id),
      product_id TEXT NOT NULL REFERENCES products(id),
      lot_id TEXT NOT NULL REFERENCES stock_lots(id),
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      order_id TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('ACTIVE', 'CONFIRMED', 'RELEASED', 'EXPIRED')),
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_stock_reservations_status_exp
      ON stock_reservations(status, expires_at);

    CREATE TABLE IF NOT EXISTS stock_alerts (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL CHECK (type IN ('LOW_STOCK', 'EXPIRING_SOON', 'EXPIRED')),
      warehouse_id TEXT NOT NULL REFERENCES warehouses(id),
      product_id TEXT NOT NULL REFERENCES products(id),
      lot_id TEXT REFERENCES stock_lots(id),
      message TEXT NOT NULL,
      current_value INTEGER NOT NULL,
      threshold_value INTEGER NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('OPEN', 'RESOLVED')),
      created_at TEXT NOT NULL,
      resolved_at TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_stock_alerts_status
      ON stock_alerts(status, warehouse_id, product_id);
  `);
}
