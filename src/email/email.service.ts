import { Injectable, Logger } from '@nestjs/common'
import * as nodemailer from 'nodemailer'

export interface EmailAlertPayload {
  subject: string
  text: string
}

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name)
  private readonly transporter: nodemailer.Transporter
  private readonly to: string
  private readonly from: string

  constructor() {
    const host = process.env.SMTP_HOST
    const port = Number(process.env.SMTP_PORT ?? '587')
    const secure = (process.env.SMTP_SECURE ?? 'false') === 'true'
    const user = process.env.SMTP_USER
    const pass = process.env.SMTP_PASS
    const from = process.env.SMTP_FROM || user
    const to = process.env.ALERT_EMAIL_TO

    if (!host || !user || !pass || !from) {
      throw new Error('Missing SMTP config in env')
    }

    if(!to) {
      throw new Error('Missing ALERT_EMAIL_TO in env')
    }

    this.transporter = nodemailer.createTransport({
      host,
      port,
      secure,
      auth: { user, pass },
    })
    this.to = to
    this.from = from
  }

  async sendAlert(payload: EmailAlertPayload) {
    await this.transporter.sendMail({
      from: this.from,
      to: this.to,
      subject: payload.subject,
      text: payload.text,
    })
    this.logger.log(`Alert email sent to ${this.to}`)
  }
}
