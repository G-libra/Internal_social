import { Injectable, Logger } from '@nestjs/common';
import { createTransport, Transporter } from 'nodemailer';
import { getEnv } from '../../config/env';

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transporter: Transporter | null;
  private readonly from: string;

  constructor() {
    const smtp = getEnv().smtp;
    this.from = smtp?.from ?? 'no-reply@company.local';
    this.transporter = smtp
      ? createTransport({ host: smtp.host, port: smtp.port, secure: smtp.port === 465, auth: smtp.user ? { user: smtp.user, pass: smtp.password ?? '' } : undefined })
      : null;
  }

  async send(to: string, subject: string, text: string): Promise<void> {
    if (!this.transporter) {
      // Development convenience only: never print message bodies (they contain secrets) in production.
      if (getEnv().isProd) this.logger.warn(`SMTP not configured; email "${subject}" to ${to} NOT sent`);
      else this.logger.log(`[mail disabled] to=${to} subject="${subject}"\n${text}`);
      return;
    }
    try {
      await this.transporter.sendMail({ from: this.from, to, subject, text });
    } catch (e) {
      this.logger.error(`Failed to send email to ${to}: ${(e as Error).message}`);
    }
  }
}
