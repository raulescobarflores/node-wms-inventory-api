export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'WMS Core API — Multi-Warehouse Inventory & Traceability',
    version: '1.0.0',
    description:
      'Clean Architecture REST API for multi-warehouse inventory management, immutable stock movements (INBOUND, OUTBOUND, TRANSFER, ADJUSTMENT), FEFO/FIFO lot allocation, temporary stock reservations with ACID locking, and low-stock / expiry alerts.',
  },
  servers: [{ url: '/api/v1', description: 'API v1' }],
  tags: [
    { name: 'Warehouses', description: 'Multi-warehouse management' },
    { name: 'Products', description: 'SKU catalog & FEFO/FIFO configuration' },
    { name: 'Movements', description: 'Immutable stock ledger operations' },
    { name: 'Reservations', description: 'Temporary stock holds to prevent overselling' },
    { name: 'Inventory & Alerts', description: 'Real-time stock views and alerts' },
  ],
  paths: {
    '/warehouses': {
      get: {
        tags: ['Warehouses'],
        summary: 'List all warehouses',
        responses: { '200': { description: 'List of warehouses' } },
      },
      post: {
        tags: ['Warehouses'],
        summary: 'Create a warehouse',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['code', 'name', 'location'],
                properties: {
                  code: { type: 'string', example: 'WH-SCL-01' },
                  name: { type: 'string', example: 'Bodega Central Santiago' },
                  location: { type: 'string', example: 'Santiago, CL' },
                },
              },
            },
          },
        },
        responses: {
          '201': { description: 'Warehouse created' },
          '409': { description: 'Warehouse code already exists' },
        },
      },
    },
    '/products': {
      get: {
        tags: ['Products'],
        summary: 'List all products',
        responses: { '200': { description: 'List of products' } },
      },
      post: {
        tags: ['Products'],
        summary: 'Create a product',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['sku', 'name'],
                properties: {
                  sku: { type: 'string', example: 'MED-IBU-400' },
                  name: { type: 'string', example: 'Ibuprofeno 400mg' },
                  description: { type: 'string', example: 'Caja x 20 comprimidos' },
                  minStock: { type: 'integer', example: 50 },
                  allocationStrategy: {
                    type: 'string',
                    enum: ['FEFO', 'FIFO'],
                    default: 'FEFO',
                  },
                },
              },
            },
          },
        },
        responses: {
          '201': { description: 'Product created' },
          '409': { description: 'SKU already exists' },
        },
      },
    },
    '/movements': {
      get: {
        tags: ['Movements'],
        summary: 'Query immutable stock movement audit trail',
        parameters: [
          { name: 'warehouseId', in: 'query', schema: { type: 'string' } },
          { name: 'productId', in: 'query', schema: { type: 'string' } },
          { name: 'lotId', in: 'query', schema: { type: 'string' } },
          {
            name: 'type',
            in: 'query',
            schema: {
              type: 'string',
              enum: ['INBOUND', 'OUTBOUND', 'TRANSFER_OUT', 'TRANSFER_IN', 'ADJUSTMENT'],
            },
          },
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 100 } },
        ],
        responses: { '200': { description: 'Movement history' } },
      },
    },
    '/movements/inbound': {
      post: {
        tags: ['Movements'],
        summary: 'Record an INBOUND stock receipt into a lot',
        responses: { '201': { description: 'Inbound recorded' } },
      },
    },
    '/movements/outbound': {
      post: {
        tags: ['Movements'],
        summary: 'Record an OUTBOUND dispatch using FEFO/FIFO lot allocation',
        responses: {
          '201': { description: 'Outbound recorded' },
          '409': { description: 'Insufficient available stock' },
        },
      },
    },
    '/movements/transfer': {
      post: {
        tags: ['Movements'],
        summary: 'Atomically transfer stock between two warehouses',
        responses: {
          '201': { description: 'Transfer completed' },
          '409': { description: 'Insufficient available stock' },
        },
      },
    },
    '/movements/adjustment': {
      post: {
        tags: ['Movements'],
        summary: 'Record an inventory count ADJUSTMENT on a specific lot',
        responses: { '201': { description: 'Adjustment recorded' } },
      },
    },
    '/reservations': {
      post: {
        tags: ['Reservations'],
        summary: 'Create a temporary stock reservation (with TTL)',
        responses: {
          '201': { description: 'Stock reserved' },
          '409': { description: 'Insufficient available stock' },
        },
      },
    },
    '/reservations/{id}/confirm': {
      post: {
        tags: ['Reservations'],
        summary: 'Confirm an active reservation and convert it to an OUTBOUND movement',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          '200': { description: 'Reservation confirmed' },
          '422': { description: 'Invalid state transition or expired' },
        },
      },
    },
    '/reservations/{id}/release': {
      post: {
        tags: ['Reservations'],
        summary: 'Release an active reservation back to available stock',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Reservation released' } },
      },
    },
    '/reservations/expire': {
      post: {
        tags: ['Reservations'],
        summary: 'Sweep and release all expired active reservations',
        responses: { '200': { description: 'Expired reservations released' } },
      },
    },
    '/warehouses/{warehouseId}/inventory': {
      get: {
        tags: ['Inventory & Alerts'],
        summary: 'Get real-time inventory summary (onHand, reserved, available, lots)',
        parameters: [
          { name: 'warehouseId', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'productId', in: 'query', schema: { type: 'string' } },
        ],
        responses: { '200': { description: 'Inventory summary' } },
      },
    },
    '/alerts': {
      get: {
        tags: ['Inventory & Alerts'],
        summary: 'Get low-stock and expiring-lot alerts',
        parameters: [
          { name: 'warehouseId', in: 'query', schema: { type: 'string' } },
          { name: 'productId', in: 'query', schema: { type: 'string' } },
          { name: 'status', in: 'query', schema: { type: 'string', enum: ['OPEN', 'RESOLVED'] } },
        ],
        responses: { '200': { description: 'Alerts list' } },
      },
    },
  },
};
