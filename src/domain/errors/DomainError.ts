export abstract class DomainError extends Error {
  public readonly code: string;
  public readonly statusCode: number;
  public readonly details?: Record<string, unknown>;

  constructor(
    message: string,
    code: string,
    statusCode: number,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = this.constructor.name;
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
    Error.captureStackTrace?.(this, this.constructor);
  }
}

export class ValidationError extends DomainError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, 'VALIDATION_ERROR', 400, details);
  }
}

export class NotFoundError extends DomainError {
  constructor(resource: string, identifier: string) {
    super(`${resource} '${identifier}' was not found`, 'NOT_FOUND', 404, {
      resource,
      identifier,
    });
  }
}

export class ConflictError extends DomainError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, 'CONFLICT', 409, details);
  }
}

export class ConcurrencyConflictError extends DomainError {
  constructor(entity: string, id: string, expectedVersion: number) {
    super(
      `Optimistic concurrency conflict on ${entity} '${id}' (expected version ${expectedVersion})`,
      'CONCURRENCY_CONFLICT',
      409,
      { entity, id, expectedVersion },
    );
  }
}

export class InsufficientStockError extends DomainError {
  constructor(
    productId: string,
    warehouseId: string,
    requested: number,
    available: number,
  ) {
    super(
      `Insufficient available stock for product '${productId}' in warehouse '${warehouseId}': requested ${requested}, available ${available}`,
      'INSUFFICIENT_STOCK',
      409,
      { productId, warehouseId, requested, available },
    );
  }
}

export class LotExpiredError extends DomainError {
  constructor(lotNumber: string, expiresAt: Date) {
    super(
      `Lot '${lotNumber}' expired on ${expiresAt.toISOString()} and cannot be allocated`,
      'LOT_EXPIRED',
      422,
      { lotNumber, expiresAt: expiresAt.toISOString() },
    );
  }
}

export class InvalidStateTransitionError extends DomainError {
  constructor(entity: string, currentState: string, targetState: string) {
    super(
      `Cannot transition ${entity} from '${currentState}' to '${targetState}'`,
      'INVALID_STATE_TRANSITION',
      422,
      { entity, currentState, targetState },
    );
  }
}
