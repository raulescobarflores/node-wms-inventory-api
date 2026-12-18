import crypto from 'node:crypto';
import { Warehouse } from '../../domain/entities/Warehouse.js';
import { ConflictError } from '../../domain/errors/DomainError.js';
import { Clock } from '../../domain/ports/Clock.js';
import { UnitOfWork } from '../../domain/ports/UnitOfWork.js';

export interface CreateWarehouseInput {
  code: string;
  name: string;
  location: string;
}

export class CreateWarehouseUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  public execute(input: CreateWarehouseInput): Warehouse {
    return this.uow.execute((ctx) => {
      const normalizedCode = input.code.trim().toUpperCase();
      const existing = ctx.warehouses.findByCode(normalizedCode);
      if (existing) {
        throw new ConflictError(`Warehouse with code '${normalizedCode}' already exists`, {
          code: normalizedCode,
        });
      }

      const warehouse = new Warehouse({
        id: crypto.randomUUID(),
        code: normalizedCode,
        name: input.name,
        location: input.location,
        isActive: true,
        createdAt: this.clock.now(),
      });

      ctx.warehouses.save(warehouse);
      return warehouse;
    });
  }
}

export class ListWarehousesUseCase {
  constructor(private readonly uow: UnitOfWork) {}

  public execute(): Warehouse[] {
    return this.uow.execute((ctx) => ctx.warehouses.findAll());
  }
}
