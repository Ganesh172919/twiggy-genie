export type CommerceErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'RATE_LIMITED'
  | 'EMAIL_TAKEN'
  | 'INVALID_CREDENTIALS'
  | 'RESTAURANT_NOT_FOUND'
  | 'DISH_NOT_FOUND'
  | 'RESTAURANT_CLOSED'
  | 'OUTSIDE_DELIVERY_CITY'
  | 'ALLERGEN_CONFLICT'
  | 'DIET_CONFLICT'
  | 'DIFFERENT_RESTAURANT'
  | 'QUANTITY_LIMIT'
  | 'NOT_IN_CART'
  | 'CART_EMPTY'
  | 'CONFIRMATION_NOT_FOUND'
  | 'CONFIRMATION_EXPIRED'
  | 'CONFIRMATION_ALREADY_USED'
  | 'CONFIRMATION_SUPERSEDED'
  | 'CART_CHANGED_SINCE_PREVIEW'
  | 'INVALID_ACK_CODE'
  | 'ORDER_NOT_FOUND'
  | 'ORDER_NOT_CANCELLABLE';

const STATUS: Partial<Record<CommerceErrorCode, number>> = {
  VALIDATION_ERROR: 400,
  UNAUTHORIZED: 401,
  INVALID_CREDENTIALS: 401,
  FORBIDDEN: 403,
  RESTAURANT_NOT_FOUND: 404,
  DISH_NOT_FOUND: 404,
  CONFIRMATION_NOT_FOUND: 404,
  ORDER_NOT_FOUND: 404,
  NOT_IN_CART: 404,
  EMAIL_TAKEN: 409,
  DIFFERENT_RESTAURANT: 409,
  CONFIRMATION_ALREADY_USED: 409,
  CONFIRMATION_SUPERSEDED: 409,
  CART_CHANGED_SINCE_PREVIEW: 409,
  ORDER_NOT_CANCELLABLE: 409,
  CONFIRMATION_EXPIRED: 410,
  RATE_LIMITED: 429,
};

/**
 * A business-rule failure. The message and hint are written for two readers: a person in the UI
 * and an LLM agent, which uses the hint to recover (e.g. "call preview_order again").
 */
export class CommerceError extends Error {
  readonly code: CommerceErrorCode;
  readonly hint?: string;
  readonly details?: Record<string, unknown>;
  readonly status: number;

  constructor(
    code: CommerceErrorCode,
    message: string,
    options: { hint?: string; details?: Record<string, unknown>; status?: number } = {},
  ) {
    super(message);
    this.name = 'CommerceError';
    this.code = code;
    this.hint = options.hint;
    this.details = options.details;
    this.status = options.status ?? STATUS[code] ?? 422;
  }

  toJSON() {
    return {
      error: {
        code: this.code,
        message: this.message,
        ...(this.hint ? { hint: this.hint } : {}),
        ...(this.details ? { details: this.details } : {}),
      },
    };
  }
}

export function isCommerceError(error: unknown): error is CommerceError {
  return error instanceof CommerceError;
}
