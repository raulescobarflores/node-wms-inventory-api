import { ValidationError } from '../errors/DomainError.js';

export type AllocationStrategy = 'FEFO' | 'FIFO';

export interface ProductProps {
  id: string;
  sku: string;
  name: string;
  description: string;
  minStock: number;
  allocationStrategy: AllocationStrategy;
  createdAt: Date;
}

export class Product {
  public readonly id: string;
  public readonly sku: string;
  public readonly name: string;
  public readonly description: string;
  public readonly minStock: number;
  public readonly allocationStrategy: AllocationStrategy;
  public readonly createdAt: Date;

  constructor(props: ProductProps) {
    const normalizedSku = props.sku.trim().toUpperCase();
    if (!/^[A-Z0-9_-]{3,32}$/.test(normalizedSku)) {
      throw new ValidationError(
        'Product SKU must be 3-32 alphanumeric characters, hyphens, or underscores',
        { sku: props.sku },
      );
    }
    if (!props.name.trim()) {
      throw new ValidationError('Product name is required');
    }
    if (!Number.isInteger(props.minStock) || props.minStock < 0) {
      throw new ValidationError('Minimum stock must be a non-negative integer', {
        minStock: props.minStock,
      });
    }

    this.id = props.id;
    this.sku = normalizedSku;
    this.name = props.name.trim();
    this.description = props.description.trim();
    this.minStock = props.minStock;
    this.allocationStrategy = props.allocationStrategy;
    this.createdAt = props.createdAt;
  }
}
