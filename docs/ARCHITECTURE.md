# Arquitectura y Decisiones Técnicas — WMS Core API

Este documento explica los principios de diseño aplicados en el proyecto para demostrar buenas prácticas de ingeniería backend en Node.js y TypeScript.

---

## 1. Clean Architecture y la Regla de Dependencia

El código está dividido en cuatro capas concéntricas donde las dependencias apuntan **siempre hacia adentro**:

```
Presentation (Express/HTTP) ──▶ Application (Use Cases) ──▶ Domain (Entities & Ports)
                                                              ▲
Infrastructure (SQLite/SQL) ──────── implements ──────────────┘
```

- **Dominio independiente de frameworks:** `src/domain/` no importa Express, Zod ni `node:sqlite`. Esto permite probar todas las reglas de negocio en milisegundos sin levantar servidores ni bases de datos.
- **Inversión de Dependencias (DIP):** La capa de aplicación depende de interfaces (`UnitOfWork`, `StockLotRepository`, `Clock`), no de implementaciones concretas. El *Composition Root* (`src/container.ts`) inyecta las implementaciones reales en producción y dobles de prueba (como `FakeClock`) en los tests.

---

## 2. Integridad del Stock e Invariantes

En un WMS, el mayor riesgo es la corrupción silenciosa del inventario (stock negativo, sobreventa o pérdida de trazabilidad). Para evitarlo aplicamos **defensa en profundidad**:

1. **Invariantes en la Entidad (`StockLot`):**
   - `quantityOnHand >= 0`
   - `quantityReserved >= 0`
   - `quantityReserved <= quantityOnHand`
   - Prohibición de despachar o reservar lotes vencidos (`LotExpiredError`).
2. **Invariantes en Base de Datos (`CHECK constraints`):**
   - El esquema SQL replica las restricciones (`CHECK (quantity_reserved <= quantity_on_hand)`) y claves foráneas para garantizar consistencia incluso fuera de la aplicación.
3. **Ledger Inmutable (`stock_movements`):**
   - No existe `UPDATE` ni `DELETE` sobre `stock_movements`. Cada operación agrega un registro con el delta y el saldo resultante (`balance_after`).

---

## 3. Concurrencia: Bloqueo Pesimista + Optimista (ACID)

Cuando dos pedidos compiten simultáneamente por las últimas unidades disponibles:

1. **Unit of Work ACID (`BEGIN IMMEDIATE`):**
   - Cada caso de uso de escritura se ejecuta dentro de `uow.execute(...)`.
   - En SQLite, `BEGIN IMMEDIATE` adquiere un bloqueo de escritura al inicio de la transacción, evitando deadlocks de escalamiento y serializando las escrituras. Si cualquier paso falla, se ejecuta `ROLLBACK` automático (por ejemplo, en una transferencia entre dos bodegas).
2. **Optimistic Concurrency Control (`version`):**
   - Cada `StockLot` mantiene un entero `version`.
   - Al actualizar se ejecuta `UPDATE stock_lots SET ..., version = ? WHERE id = ? AND version = ?`.
   - Si `changes === 0`, se lanza `ConcurrencyConflictError` (HTTP `409 Conflict`). Este patrón permite migrar fácilmente el adaptador de persistencia a PostgreSQL (`SELECT ... FOR UPDATE` + OCC) sin cambiar una sola línea del dominio ni de los casos de uso.

---

## 4. Manejo de Errores (RFC 7807 Problem Details)

Los errores de dominio (`InsufficientStockError`, `NotFoundError`, `LotExpiredError`, `ConcurrencyConflictError`, `InvalidStateTransitionError`) son traducidos por un middleware centralizado a respuestas JSON compatibles con **RFC 7807** (`application/problem+json`), proporcionando códigos estables para clientes frontend o microservicios consumidores.
