import { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { DomainError } from '../../../domain/errors/DomainError.js';

/**
 * Centralized error handler returning RFC 7807 Problem Details.
 */
export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof ZodError) {
    res.status(400).type('application/problem+json').json({
      type: 'https://wms-core.dev/errors/validation-error',
      title: 'Request Validation Failed',
      status: 400,
      code: 'VALIDATION_ERROR',
      detail: 'One or more request fields failed validation',
      instance: req.originalUrl,
      errors: err.errors.map((e) => ({
        path: e.path.join('.'),
        message: e.message,
      })),
    });
    return;
  }

  if (err instanceof DomainError) {
    res.status(err.statusCode).type('application/problem+json').json({
      type: `https://wms-core.dev/errors/${err.code.toLowerCase().replaceAll('_', '-')}`,
      title: err.name,
      status: err.statusCode,
      code: err.code,
      detail: err.message,
      instance: req.originalUrl,
      ...(err.details ? { details: err.details } : {}),
    });
    return;
  }

  req.log?.error({ err }, 'Unhandled internal error');
  res.status(500).type('application/problem+json').json({
    type: 'https://wms-core.dev/errors/internal-error',
    title: 'Internal Server Error',
    status: 500,
    code: 'INTERNAL_ERROR',
    detail: 'An unexpected error occurred',
    instance: req.originalUrl,
  });
}
