import cors from 'cors';
import express, { Express, Router } from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import { AppContainer } from '../../container.js';
import { AlertStatus, AlertType } from '../../domain/entities/StockAlert.js';
import { MovementType } from '../../domain/entities/StockMovement.js';
import { errorHandler } from './middleware/errorHandler.js';
import { openApiSpec } from './openapi.js';
import {
  adjustStockSchema,
  confirmReservationSchema,
  createProductSchema,
  createWarehouseSchema,
  recordInboundSchema,
  recordOutboundSchema,
  reserveStockSchema,
  transferStockSchema,
} from './schemas/validation.js';

export interface AppOptions {
  enableHttpLogging?: boolean;
}

export function createApp(container: AppContainer, options: AppOptions = {}): Express {
  const app = express();
  const { useCases } = container;

  app.use(helmet());
  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  if (options.enableHttpLogging !== false) {
    app.use(
      pinoHttp({
        level: process.env.LOG_LEVEL ?? 'info',
      }),
    );
  }

  // Health check
  app.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'wms-core-api',
      timestamp: container.clock.now().toISOString(),
    });
  });

  // OpenAPI / Swagger UI
  app.get('/openapi.json', (_req, res) => {
    res.json(openApiSpec);
  });
  app.use('/docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));

  const api = Router();

  // Warehouses
  api.post('/warehouses', (req, res) => {
    const input = createWarehouseSchema.parse(req.body);
    const warehouse = useCases.createWarehouse.execute(input);
    res.status(201).json({ data: warehouse });
  });

  api.get('/warehouses', (_req, res) => {
    const warehouses = useCases.listWarehouses.execute();
    res.json({ data: warehouses });
  });

  api.get('/warehouses/:warehouseId/inventory', (req, res) => {
    const productId =
      typeof req.query.productId === 'string' ? req.query.productId : undefined;
    const summary = useCases.getInventorySummary.execute(
      req.params.warehouseId,
      productId,
    );
    res.json({ data: summary });
  });

  // Products
  api.post('/products', (req, res) => {
    const input = createProductSchema.parse(req.body);
    const product = useCases.createProduct.execute(input);
    res.status(201).json({ data: product });
  });

  api.get('/products', (_req, res) => {
    const products = useCases.listProducts.execute();
    res.json({ data: products });
  });

  // Immutable Stock Movements
  api.get('/movements', (req, res) => {
    const movements = useCases.getMovementHistory.execute({
      warehouseId:
        typeof req.query.warehouseId === 'string' ? req.query.warehouseId : undefined,
      productId:
        typeof req.query.productId === 'string' ? req.query.productId : undefined,
      lotId: typeof req.query.lotId === 'string' ? req.query.lotId : undefined,
      type:
        typeof req.query.type === 'string'
          ? (req.query.type as MovementType)
          : undefined,
      limit:
        typeof req.query.limit === 'string' ? Number(req.query.limit) : undefined,
    });
    res.json({ data: movements });
  });

  api.post('/movements/inbound', (req, res) => {
    const input = recordInboundSchema.parse(req.body);
    const result = useCases.recordInbound.execute(input);
    res.status(201).json({
      data: {
        lot: serializeLot(result.lot),
        movement: result.movement,
      },
    });
  });

  api.post('/movements/outbound', (req, res) => {
    const input = recordOutboundSchema.parse(req.body);
    const result = useCases.recordOutbound.execute(input);
    res.status(201).json({ data: result });
  });

  api.post('/movements/transfer', (req, res) => {
    const input = transferStockSchema.parse(req.body);
    const result = useCases.transferStock.execute(input);
    res.status(201).json({ data: result });
  });

  api.post('/movements/adjustment', (req, res) => {
    const input = adjustStockSchema.parse(req.body);
    const result = useCases.adjustStock.execute(input);
    res.status(201).json({
      data: {
        lot: serializeLot(result.lot),
        movement: result.movement,
      },
    });
  });

  // Temporary Stock Reservations
  api.post('/reservations', (req, res) => {
    const input = reserveStockSchema.parse(req.body);
    const result = useCases.reserveStock.execute(input);
    res.status(201).json({
      data: {
        reservations: result.reservations.map(serializeReservation),
      },
    });
  });

  api.post('/reservations/expire', (_req, res) => {
    const result = useCases.expireReservations.execute();
    res.json({ data: result });
  });

  api.post('/reservations/:id/confirm', (req, res) => {
    const body = confirmReservationSchema.parse(req.body ?? {});
    const result = useCases.confirmReservation.execute(
      req.params.id,
      body.performedBy,
    );
    res.json({
      data: {
        reservation: serializeReservation(result.reservation),
        movement: result.movement,
      },
    });
  });

  api.post('/reservations/:id/release', (req, res) => {
    const result = useCases.releaseReservation.execute(req.params.id);
    res.json({
      data: {
        reservation: serializeReservation(result.reservation),
      },
    });
  });

  // Alerts
  api.get('/alerts', (req, res) => {
    const result = useCases.getAlerts.execute({
      warehouseId:
        typeof req.query.warehouseId === 'string' ? req.query.warehouseId : undefined,
      productId:
        typeof req.query.productId === 'string' ? req.query.productId : undefined,
      type:
        typeof req.query.type === 'string' ? (req.query.type as AlertType) : undefined,
      status:
        typeof req.query.status === 'string'
          ? (req.query.status as AlertStatus)
          : undefined,
    });
    res.json({
      data: {
        lowStockAlerts: result.lowStockAlerts.map((a) => ({
          id: a.id,
          type: a.type,
          warehouseId: a.warehouseId,
          productId: a.productId,
          lotId: a.lotId,
          message: a.message,
          currentValue: a.currentValue,
          thresholdValue: a.thresholdValue,
          status: a.status,
          createdAt: a.createdAt.toISOString(),
          resolvedAt: a.resolvedAt ? a.resolvedAt.toISOString() : null,
        })),
        expiryAlerts: result.expiryAlerts,
      },
    });
  });

  app.use('/api/v1', api);
  app.use(errorHandler);

  return app;
}

function serializeLot(lot: {
  id: string;
  warehouseId: string;
  productId: string;
  lotNumber: string;
  quantityOnHand: number;
  quantityReserved: number;
  availableQuantity: number;
  expiresAt: Date | null;
  receivedAt: Date;
  version: number;
}) {
  return {
    id: lot.id,
    warehouseId: lot.warehouseId,
    productId: lot.productId,
    lotNumber: lot.lotNumber,
    quantityOnHand: lot.quantityOnHand,
    quantityReserved: lot.quantityReserved,
    availableQuantity: lot.availableQuantity,
    expiresAt: lot.expiresAt ? lot.expiresAt.toISOString() : null,
    receivedAt: lot.receivedAt.toISOString(),
    version: lot.version,
  };
}

function serializeReservation(r: {
  id: string;
  warehouseId: string;
  productId: string;
  lotId: string;
  quantity: number;
  orderId: string;
  status: string;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: r.id,
    warehouseId: r.warehouseId,
    productId: r.productId,
    lotId: r.lotId,
    quantity: r.quantity,
    orderId: r.orderId,
    status: r.status,
    expiresAt: r.expiresAt.toISOString(),
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}
