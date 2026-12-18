import { ValidationError } from '../errors/DomainError.js';

export interface WarehouseProps {
  id: string;
  code: string;
  name: string;
  location: string;
  isActive: boolean;
  createdAt: Date;
}

export class Warehouse {
  public readonly id: string;
  public readonly code: string;
  public readonly name: string;
  public readonly location: string;
  public readonly isActive: boolean;
  public readonly createdAt: Date;

  constructor(props: WarehouseProps) {
    const normalizedCode = props.code.trim().toUpperCase();
    if (!/^[A-Z0-9_-]{2,20}$/.test(normalizedCode)) {
      throw new ValidationError(
        'Warehouse code must be 2-20 alphanumeric characters, hyphens, or underscores',
        { code: props.code },
      );
    }
    if (!props.name.trim()) {
      throw new ValidationError('Warehouse name is required');
    }

    this.id = props.id;
    this.code = normalizedCode;
    this.name = props.name.trim();
    this.location = props.location.trim();
    this.isActive = props.isActive;
    this.createdAt = props.createdAt;
  }
}
