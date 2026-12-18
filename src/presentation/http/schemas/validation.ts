import { z } from 'zod';

export const createWarehouseSchema = z.object({
  code: z.string().min(2).max(20),
  name: z.string().min(1).max(120),
  location: z.string().min(1).max(200),
});

export const createProductSchema = z.object({
  sku: z.string().min(3).max(32),
  name: z.string().min(1).max(150),
  description: z.string().max(500).optional(),
  minStock: z.number().int().min(0).optional(),
  allocationStrategy: z.enum(['FEFO', 'FIFO']).optional(),
});

export const recordInboundSchema = z.object({
  warehouseId: z.string().uuid(),
  productId: z.string().uuid(),
  lotNumber: z.string().min(1).max(64),
  quantity: z.number().int().positive(),
  expiresAt: z.string().datetime().nullable().optional(),
  referenceId: z.string().max(100).nullable().optional(),
  reason: z.string().max(250).optional(),
  performedBy: z.string().max(100).optional(),
});

export const recordOutboundSchema = z.object({
  warehouseId: z.string().uuid(),
  productId: z.string().uuid(),
  quantity: z.number().int().positive(),
  referenceId: z.string().max(100).nullable().optional(),
  reason: z.string().max(250).optional(),
  performedBy: z.string().max(100).optional(),
});

export const transferStockSchema = z.object({
  fromWarehouseId: z.string().uuid(),
  toWarehouseId: z.string().uuid(),
  productId: z.string().uuid(),
  quantity: z.number().int().positive(),
  referenceId: z.string().max(100).nullable().optional(),
  reason: z.string().max(250).optional(),
  performedBy: z.string().max(100).optional(),
});

export const adjustStockSchema = z.object({
  lotId: z.string().uuid(),
  quantityDelta: z.number().int().refine((v) => v !== 0, {
    message: 'quantityDelta must be non-zero',
  }),
  reason: z.string().min(3).max(250),
  performedBy: z.string().max(100).optional(),
});

export const reserveStockSchema = z.object({
  warehouseId: z.string().uuid(),
  productId: z.string().uuid(),
  quantity: z.number().int().positive(),
  orderId: z.string().min(1).max(100),
  ttlSeconds: z.number().int().positive().max(86400).optional(),
});

export const confirmReservationSchema = z.object({
  performedBy: z.string().max(100).optional(),
});
