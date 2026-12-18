import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Response } from 'express';
import { currentContext } from '../context';

const DEFAULT_CODES: Record<number, string> = {
  400: 'VALIDATION_ERROR', 401: 'UNAUTHENTICATED', 403: 'FORBIDDEN', 404: 'NOT_FOUND',
  409: 'CONFLICT', 413: 'PAYLOAD_TOO_LARGE', 429: 'RATE_LIMITED',
};

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exception');

  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    let status = 500;
    let code = 'INTERNAL_ERROR';
    let message = 'Lỗi hệ thống, vui lòng thử lại sau';
    let details: unknown[] = [];

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      code = DEFAULT_CODES[status] ?? 'HTTP_ERROR';
      if (typeof body === 'string') message = body;
      else if (body && typeof body === 'object') {
        const b = body as { code?: string; message?: string | string[]; details?: unknown[] };
        if (b.code) code = b.code;
        if (Array.isArray(b.message)) { details = b.message; message = 'Dữ liệu không hợp lệ'; }
        else if (b.message) message = b.message;
        if (Array.isArray(b.details) && b.details.length) details = b.details;
      }
      if (status === 429) { code = 'RATE_LIMITED'; message = 'Quá nhiều yêu cầu, vui lòng thử lại sau'; }
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === 'P2002') { status = 409; code = 'CONFLICT'; message = 'Dữ liệu đã tồn tại'; }
      else if (exception.code === 'P2025') { status = 404; code = 'NOT_FOUND'; message = 'Dữ liệu không tồn tại'; }
      else if (exception.code === 'P2003') { status = 409; code = 'CONFLICT'; message = 'Dữ liệu liên quan không hợp lệ'; }
      else this.logger.error(`Prisma ${exception.code}: ${exception.message}`);
    } else {
      this.logger.error((exception as Error)?.stack ?? String(exception));
    }

    res.status(status).json({
      success: false,
      error: { code, message, details, requestId: currentContext()?.requestId },
    });
  }
}
