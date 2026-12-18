import { LoggerService } from '@nestjs/common';
import { currentContext } from './context';

/** Structured JSON logger (one line per event) suitable for Loki/ELK ingestion. */
export class JsonLogger implements LoggerService {
  private write(level: string, message: unknown, context?: string, extra?: Record<string, unknown>) {
    const line = {
      level,
      time: new Date().toISOString(),
      requestId: currentContext()?.requestId,
      context,
      message: typeof message === 'string' ? message : JSON.stringify(message),
      ...extra,
    };
    (level === 'error' ? process.stderr : process.stdout).write(JSON.stringify(line) + '\n');
  }
  log(message: unknown, context?: string) { this.write('info', message, context); }
  error(message: unknown, trace?: string, context?: string) { this.write('error', message, context, { trace }); }
  warn(message: unknown, context?: string) { this.write('warn', message, context); }
  debug(message: unknown, context?: string) { if (process.env.NODE_ENV !== 'production') this.write('debug', message, context); }
  verbose(message: unknown, context?: string) { if (process.env.NODE_ENV !== 'production') this.write('verbose', message, context); }
}
