# WMS Core API — Sistema de Inventario Multi-Bodega y Trazabilidad

API RESTful construida en **Node.js + TypeScript** bajo **Clean Architecture (Hexagonal / Ports & Adapters)** que implementa el núcleo transaccional de un **Warehouse Management System (WMS)** multi-bodega con trazabilidad inmutable, control por lotes **FEFO/FIFO**, reservas temporales con control de concurrencia y alertas automáticas.

---

## Reglas de Negocio (Dominio)

1. **Inmutabilidad y Trazabilidad (Append-Only Ledger):** El stock **nunca** se edita directamente. Toda variación ocurre mediante movimientos inmutables (`INBOUND`, `OUTBOUND`, `TRANSFER_OUT`, `TRANSFER_IN`, `ADJUSTMENT`) que registran `quantityDelta`, `balanceAfter`, `referenceId`, `reason` y `performedBy`.
2. **Reservas Temporales y Prevención de Sobreventa:** Los pedidos reservan stock con un TTL configurable (`ACTIVE` -> `CONFIRMED` | `RELEASED` | `EXPIRED`). Ante solicitudes concurrentes por las últimas unidades, el sistema garantiza **cero sobreventa** combinando transacciones **ACID** (`BEGIN IMMEDIATE`) y **Bloqueo Optimista** (`version`).
3. **Control por Lotes y Vencimientos (FEFO / FIFO):** Cada unidad pertenece a un lote físico (`StockLot`) con fecha de vencimiento opcional. El servicio de dominio `AllocationService` selecciona automáticamente los lotes según **FEFO** (*First-Expired, First-Out*) o **FIFO** (*First-In, First-Out*), excluyendo lotes vencidos.
4. **Stock Mínimo y Alertas:** Cada transacción evalúa automáticamente si el stock disponible cayó por debajo de `minStock` para abrir una alerta `LOW_STOCK` (y resolverla automáticamente al reabastecer), además de reportar lotes próximos a vencer (`EXPIRING_SOON`) o vencidos (`EXPIRED`).

---

## Arquitectura (Clean Architecture)

```mermaid
flowchart TB
    HTTP["Presentation Layer (Express, Zod, OpenAPI, RFC 7807)"]
    APP["Application Layer (Use Cases, Alert Evaluator)"]
    DOM["Domain Layer (Entities, Invariants, FEFO/FIFO Service, Ports)"]
    INFRA["Infrastructure Layer (SQLite WAL, ACID UnitOfWork, OCC)"]

    HTTP --> APP
    APP --> DOM
    INFRA -. implements .-> DOM
```

- **`src/domain/`**: TypeScript puro, **cero dependencias externas**. Contiene entidades con invariantes estrictos, jerarquía de errores de dominio, el servicio `AllocationService` y los puertos (`Repositories`, `UnitOfWork`, `Clock`).
- **`src/application/`**: Casos de uso que orquestan transacciones atómicas sin conocer detalles de HTTP ni de SQL.
- **`src/infrastructure/`**: Adaptadores concretos. Implementa persistencia con `node:sqlite` (modo WAL, `FOREIGN KEYS`, `CHECK constraints` y `UnitOfWork` ACID).
- **`src/presentation/`**: Capa HTTP con Express 5, validación con Zod, documentación interactiva OpenAPI/Swagger (`/docs`) y respuestas de error estandarizadas según **RFC 7807 Problem Details**.

Para una explicación detallada de decisiones técnicas, concurrencia y trade-offs, ver [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md).

---

## Inicio Rápido

### Requisitos
- Node.js >= 22.13 (usa `node:sqlite` nativo, sin dependencias nativas que compilar).

### Instalación y ejecución

```bash
# 1. Instalar dependencias
npm install

# 2. Ejecutar en modo desarrollo (hot-reload)
npm run dev

# 3. Ejecutar pruebas unitarias, de integración y concurrencia
npm test

# 4. Verificar tipos y compilar para producción
npm run typecheck
npm run build
npm start
```

Una vez iniciado el servidor:
- **Swagger UI:** `http://localhost:3000/docs`
- **OpenAPI JSON:** `http://localhost:3000/openapi.json`
- **Health Check:** `http://localhost:3000/health`

---

## Endpoints Principales (`/api/v1`)

| Método | Ruta | Descripción |
| :--- | :--- | :--- |
| `POST` | `/warehouses` | Crea una bodega/sucursal |
| `GET` | `/warehouses` | Lista todas las bodegas |
| `GET` | `/warehouses/:id/inventory` | Resumen de stock en tiempo real (`onHand`, `reserved`, `available`, lotes) |
| `POST` | `/products` | Crea un producto (SKU, `minStock`, estrategia `FEFO`/`FIFO`) |
| `GET` | `/products` | Lista el catálogo de productos |
| `POST` | `/movements/inbound` | Registra ingreso de mercadería a un lote |
| `POST` | `/movements/outbound` | Registra despacho automático vía FEFO/FIFO |
| `POST` | `/movements/transfer` | Transferencia atómica entre dos bodegas preservando lote y vencimiento |
| `POST` | `/movements/adjustment` | Ajuste de inventario físico con motivo obligatorio |
| `GET` | `/movements` | Historial inmutable de movimientos (trazabilidad) |
| `POST` | `/reservations` | Crea reserva temporal con TTL |
| `POST` | `/reservations/:id/confirm` | Confirma reserva y genera movimiento `OUTBOUND` atómico |
| `POST` | `/reservations/:id/release` | Libera una reserva activa |
| `POST` | `/reservations/expire` | Libera reservas vencidas |
| `GET` | `/alerts` | Alertas de stock mínimo (`LOW_STOCK`) y vencimientos (`EXPIRING_SOON`, `EXPIRED`) |

---

## Licencia

MIT
