import { HttpException, HttpStatus } from '@nestjs/common';

/** Error body per OpenAPI #/components/schemas/Error (requestId added by the filter). */
export class ApiError extends HttpException {
  constructor(status: HttpStatus, code: string, message: string, details?: Record<string, unknown>) {
    super({ code, message, details }, status);
  }
  static badRequest(code: string, message: string, details?: Record<string, unknown>) {
    return new ApiError(HttpStatus.BAD_REQUEST, code, message, details);
  }
  static unauthorized(code = 'UNAUTHORIZED', message = 'Authentication required') {
    return new ApiError(HttpStatus.UNAUTHORIZED, code, message);
  }
  static notFound(message = 'Not found') {
    return new ApiError(HttpStatus.NOT_FOUND, 'NOT_FOUND', message);
  }
  static conflict(code: string, message: string) {
    return new ApiError(HttpStatus.CONFLICT, code, message);
  }
  static forbidden(code: string, message: string) {
    return new ApiError(HttpStatus.FORBIDDEN, code, message);
  }
  static tooMany(code: string, message: string, details?: Record<string, unknown>) {
    return new ApiError(HttpStatus.TOO_MANY_REQUESTS, code, message, details);
  }
  static unavailable(code: string, message: string) {
    return new ApiError(HttpStatus.SERVICE_UNAVAILABLE, code, message);
  }
  static unprocessable(code: string, message: string) {
    return new ApiError(HttpStatus.UNPROCESSABLE_ENTITY, code, message);
  }
}
