import { HttpException } from '@nestjs/common';

export class AppError extends HttpException {
  constructor(status: number, public readonly code: string, message: string, public readonly details: unknown[] = []) {
    super({ code, message, details }, status);
  }
}

export const Errors = {
  validation: (message = 'Dữ liệu không hợp lệ', details: unknown[] = []) => new AppError(400, 'VALIDATION_ERROR', message, details),
  unauthenticated: (message = 'Chưa đăng nhập hoặc phiên đã hết hạn') => new AppError(401, 'UNAUTHENTICATED', message),
  forbidden: (message = 'Bạn không có quyền thực hiện thao tác này') => new AppError(403, 'FORBIDDEN', message),
  notFound: (what = 'Dữ liệu') => new AppError(404, 'NOT_FOUND', `${what} không tồn tại`),
  conflict: (message = 'Dữ liệu đã tồn tại hoặc xung đột') => new AppError(409, 'CONFLICT', message),
  custom: (status: number, code: string, message: string) => new AppError(status, code, message),
};
