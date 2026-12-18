import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AppContainer, createContainer } from '../../src/container.js';
import { ConcurrencyConflictError } from '../../src/domain/errors/DomainError.js';
import { Clock } from '../../src/domain/ports/Clock.js';
import { createApp } from '../../src/presentation/http/app.js';

class FakeClock implements Clock {
  private current: Date;

  constructor(initialIso = '2026-06-01T12:00:00.000Z') {
    this.current = new Date(initialIso);
  }

  public now(): Date {
    return new Date(this.current.getTime());
  }

  public advanceSeconds(seconds: number): void {
    this.current = new Date(this.current.getTime() + seconds * 1000);
  }
}

describe('WMS Core API - Integration & Concurrency Tests', () => {
  let clock: FakeClock;
  let container: AppContainer;
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    clock = new FakeClock('2026-06-01T12:00:00.000Z');
    container = createContainer({
      databasePath: ':memory:',
      clock,
      defaultReservationTtlSeconds: 60,
      expiryAlertDays: 30,
    });
    app = createApp(container, { enableHttpLogging: false });
  });

  afterEach(() => {
    container.close();
  });

  async function seedBasicEntities() {
    const wh1Res = await request(app)
      .post('/api/v1/warehouses')
      .send({ code: 'WH-SCL', name: 'Bodega Santiago', location: 'Santiago, CL' })
      .expect(201);

    const wh2Res = await request(app)
      .post('/api/v1/warehouses')
      .send({ code: 'WH-VAL', name: 'Bodega Valparaiso', location: 'Valparaiso, CL' })
      .expect(201);

    const prodRes = await request(app)
      .post('/api/v1/products')
      .send({
        sku: 'MED-IBU-400',
        name: 'Ibuprofeno 400mg',
        minStock: 10,
        allocationStrategy: 'FEFO',
      })
      .expect(201);

    return {
      wh1: wh1Res.body.data.id as string,
      wh2: wh2Res.body.data.id as string,
      product: prodRes.body.data.id as string,
    };
  }

  it('enforces FEFO outbound allocation, immutable audit trail, and low-stock alerts', async () => {
    const { wh1, product } = await seedBasicEntities();

    // Lot 1 expires later
    await request(app)
      .post('/api/v1/movements/inbound')
      .send({
        warehouseId: wh1,
        productId: product,
        lotNumber: 'LOT-DEC',
        quantity: 10,
        expiresAt: '2026-12-01T00:00:00.000Z',
      })
      .expect(201);

    // Lot 2 expires sooner (should be picked first by FEFO)
    await request(app)
      .post('/api/v1/movements/inbound')
      .send({
        warehouseId: wh1,
        productId: product,
        lotNumber: 'LOT-JUN',
        quantity: 6,
        expiresAt: '2026-06-20T00:00:00.000Z',
      })
      .expect(201);

    // Outbound 8 units -> takes 6 from LOT-JUN and 2 from LOT-DEC, leaving 8 (< minStock 10)
    const outboundRes = await request(app)
      .post('/api/v1/movements/outbound')
      .send({
        warehouseId: wh1,
        productId: product,
        quantity: 8,
        referenceId: 'ORDER-100',
      })
      .expect(201);

    expect(outboundRes.body.data.movements).toHaveLength(2);
    expect(outboundRes.body.data.movements[0].quantityDelta).toBe(-6);
    expect(outboundRes.body.data.movements[1].quantityDelta).toBe(-2);

    // Inventory summary reflects exact remaining stock & belowMinStock flag
    const invRes = await request(app)
      .get(`/api/v1/warehouses/${wh1}/inventory`)
      .expect(200);

    expect(invRes.body.data[0].totalAvailable).toBe(8);
    expect(invRes.body.data[0].belowMinStock).toBe(true);

    // Low-stock alert is OPEN
    const alertsRes = await request(app)
      .get('/api/v1/alerts?status=OPEN')
      .expect(200);

    expect(alertsRes.body.data.lowStockAlerts).toHaveLength(1);
    expect(alertsRes.body.data.lowStockAlerts[0].type).toBe('LOW_STOCK');

    // Movement audit trail has 2 INBOUND + 2 OUTBOUND = 4 immutable records
    const histRes = await request(app)
      .get(`/api/v1/movements?warehouseId=${wh1}`)
      .expect(200);
    expect(histRes.body.data).toHaveLength(4);
  });

  it('transfers stock atomically between warehouses preserving lot metadata', async () => {
    const { wh1, wh2, product } = await seedBasicEntities();

    await request(app)
      .post('/api/v1/movements/inbound')
      .send({
        warehouseId: wh1,
        productId: product,
        lotNumber: 'LOT-TRF-1',
        quantity: 20,
        expiresAt: '2026-10-15T00:00:00.000Z',
      })
      .expect(201);

    const trfRes = await request(app)
      .post('/api/v1/movements/transfer')
      .send({
        fromWarehouseId: wh1,
        toWarehouseId: wh2,
        productId: product,
        quantity: 7,
      })
      .expect(201);

    expect(trfRes.body.data.movements).toHaveLength(2);
    expect(trfRes.body.data.movements[0].type).toBe('TRANSFER_OUT');
    expect(trfRes.body.data.movements[1].type).toBe('TRANSFER_IN');

    const wh1Inv = await request(app).get(`/api/v1/warehouses/${wh1}/inventory`).expect(200);
    const wh2Inv = await request(app).get(`/api/v1/warehouses/${wh2}/inventory`).expect(200);

    expect(wh1Inv.body.data[0].totalOnHand).toBe(13);
    expect(wh2Inv.body.data[0].totalOnHand).toBe(7);
    expect(wh2Inv.body.data[0].lots[0].lotNumber).toBe('LOT-TRF-1');
    expect(wh2Inv.body.data[0].lots[0].expiresAt).toBe('2026-10-15T00:00:00.000Z');
  });

  it('prevents overselling under concurrent reservation requests for the last units', async () => {
    const { wh1, product } = await seedBasicEntities();

    // Only 2 units in stock
    await request(app)
      .post('/api/v1/movements/inbound')
      .send({
        warehouseId: wh1,
        productId: product,
        lotNumber: 'LOT-LAST-2',
        quantity: 2,
      })
      .expect(201);

    // 5 concurrent orders each trying to reserve 1 unit
    const responses = await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        request(app)
          .post('/api/v1/reservations')
          .send({
            warehouseId: wh1,
            productId: product,
            quantity: 1,
            orderId: `CONCURRENT-ORD-${i + 1}`,
          }),
      ),
    );

    const succeeded = responses.filter((r) => r.status === 201);
    const rejected = responses.filter((r) => r.status === 409);

    expect(succeeded).toHaveLength(2);
    expect(rejected).toHaveLength(3);
    for (const r of rejected) {
      expect(r.body.code).toBe('INSUFFICIENT_STOCK');
    }

    // Verify invariants: onHand=2, reserved=2, available=0
    const invRes = await request(app).get(`/api/v1/warehouses/${wh1}/inventory`).expect(200);
    expect(invRes.body.data[0].totalOnHand).toBe(2);
    expect(invRes.body.data[0].totalReserved).toBe(2);
    expect(invRes.body.data[0].totalAvailable).toBe(0);
  });

  it('automatically reclaims expired reservations and allows confirming active ones', async () => {
    const { wh1, product } = await seedBasicEntities();

    await request(app)
      .post('/api/v1/movements/inbound')
      .send({
        warehouseId: wh1,
        productId: product,
        lotNumber: 'LOT-RES-1',
        quantity: 5,
      })
      .expect(201);

    // Reserve all 5 units with 60s TTL
    await request(app)
      .post('/api/v1/reservations')
      .send({
        warehouseId: wh1,
        productId: product,
        quantity: 5,
        orderId: 'ORD-EXPIRE',
        ttlSeconds: 60,
      })
      .expect(201);

    // Advance clock past TTL (61s)
    clock.advanceSeconds(61);

    // New reservation succeeds because expired hold is automatically reclaimed
    const newRes = await request(app)
      .post('/api/v1/reservations')
      .send({
        warehouseId: wh1,
        productId: product,
        quantity: 3,
        orderId: 'ORD-FRESH',
      })
      .expect(201);

    const reservationId = newRes.body.data.reservations[0].id as string;

    // Confirm reservation -> converts to OUTBOUND movement
    const confirmRes = await request(app)
      .post(`/api/v1/reservations/${reservationId}/confirm`)
      .send({ performedBy: 'checkout-service' })
      .expect(200);

    expect(confirmRes.body.data.reservation.status).toBe('CONFIRMED');
    expect(confirmRes.body.data.movement.type).toBe('OUTBOUND');
    expect(confirmRes.body.data.movement.quantityDelta).toBe(-3);

    const invRes = await request(app).get(`/api/v1/warehouses/${wh1}/inventory`).expect(200);
    expect(invRes.body.data[0].totalOnHand).toBe(2);
    expect(invRes.body.data[0].totalReserved).toBe(0);
    expect(invRes.body.data[0].totalAvailable).toBe(2);
  });

  it('detects optimistic concurrency conflicts when updating a lot with a stale version', async () => {
    const { wh1, product } = await seedBasicEntities();

    const inbound = await request(app)
      .post('/api/v1/movements/inbound')
      .send({
        warehouseId: wh1,
        productId: product,
        lotNumber: 'LOT-OCC',
        quantity: 10,
      })
      .expect(201);

    const lotId = inbound.body.data.lot.id as string;

    expect(() => {
      container.uow.execute((ctx) => {
        const lot = ctx.lots.findById(lotId)!;
        lot.addStock(5);
        lot.incrementVersion();
        // Deliberately pass stale expectedVersion (999)
        ctx.lots.updateWithOptimisticLock(lot, 999);
      });
    }).toThrow(ConcurrencyConflictError);
  });
});
