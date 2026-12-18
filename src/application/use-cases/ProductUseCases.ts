import crypto from 'node:crypto';
import { AllocationStrategy, Product } from '../../domain/entities/Product.js';
import { ConflictError } from '../../domain/errors/DomainError.js';
import { Clock } from '../../domain/ports/Clock.js';
import { UnitOfWork } from '../../domain/ports/UnitOfWork.js';

export interface CreateProductInput {
  sku: string;
  name: string;
  description?: string;
  minStock?: number;
  allocationStrategy?: AllocationStrategy;
}

export class CreateProductUseCase {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  public execute(input: CreateProductInput): Product {
    return this.uow.execute((ctx) => {
      const normalizedSku = input.sku.trim().toUpperCase();
      const existing = ctx.products.findBySku(normalizedSku);
      if (existing) {
        throw new ConflictError(`Product with SKU '${normalizedSku}' already exists`, {
          sku: normalizedSku,
        });
      }

      const product = new Product({
        id: crypto.randomUUID(),
        sku: normalizedSku,
        name: input.name,
        description: input.description ?? '',
        minStock: input.minStock ?? 0,
        allocationStrategy: input.allocationStrategy ?? 'FEFO',
        createdAt: this.clock.now(),
      });

      ctx.products.save(product);
      return product;
    });
  }
}

export class ListProductsUseCase {
  constructor(private readonly uow: UnitOfWork) {}

  public execute(): Product[] {
    return this.uow.execute((ctx) => ctx.products.findAll());
  }
}
