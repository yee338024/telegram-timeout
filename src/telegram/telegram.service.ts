import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common'
import * as fs from 'node:fs'
import * as path from 'node:path'
import type { Client } from 'tdl'
import { TDLibError } from 'tdl'
import * as tdl from 'tdl'
import { getTdjson } from 'prebuilt-tdlib'
import { EmailService } from '../email/email.service'
import { promptSecret, promptText } from './prompt'
import { getMessageTextPreview, getSenderUserId } from './tdlib-utils'

tdl.configure({ tdjson: getTdjson() })

interface PendingMessage {
  chatId: number
  messageId: number
  date: number
  senderUserId: number | null
  textPreview: string
}

@Injectable()
export class TelegramService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TelegramService.name)
  private client: Client | undefined
  private readonly pendingTimers = new Map<string, NodeJS.Timeout>()
  private readonly pendingMessages = new Map<string, PendingMessage>()
  private readonly lastReadInbox = new Map<number, number>()
  private readonly chatTypeCache = new Map<number, string>()

  constructor(private readonly emailService: EmailService) {}

  async onModuleInit() {
    const apiId = Number(process.env.TELEGRAM_API_ID)
    const apiHash = process.env.TELEGRAM_API_HASH
    if (!apiId || !apiHash) {
      throw new Error('Missing TELEGRAM_API_ID / TELEGRAM_API_HASH in env')
    }

    const databaseDirectory = process.env.TDLIB_DATABASE_DIR || 'tdlib/database'
    const filesDirectory = process.env.TDLIB_FILES_DIR || 'tdlib/files'
    fs.mkdirSync(path.resolve(databaseDirectory), { recursive: true })
    fs.mkdirSync(path.resolve(filesDirectory), { recursive: true })

    this.client = tdl.createClient({
      apiId,
      apiHash,
      databaseDirectory,
      filesDirectory,
    })

    this.client.on('update', (update) => void this.onUpdate(update))

    await this.loginInteractive()
    this.logger.log('TDLib logged in')
  }

  async onModuleDestroy() {
    for (const timer of this.pendingTimers.values()) {
      clearTimeout(timer)
    }
    this.pendingTimers.clear()
    this.pendingMessages.clear()

    if (this.client) {
      await this.client.close()
      this.client = undefined
    }
  }

  private getUnreadTimeoutMs() {
    const ms = Number(process.env.UNREAD_TIMEOUT_MS ?? '120000')
    if (!Number.isFinite(ms) || ms <= 0) return 120000
    return ms
  }

  private async loginInteractive() {
    if (!this.client) throw new Error('TDLib client not ready')

    await this.client.login({
      getPhoneNumber: async () => {
        while (true) {
          const input = await promptText('Telegram phone number (with country code, e.g. +8613xxxxxxxxx): ')
          if (input) return input
        }
      },
      getAuthCode: async (retry) => {
        if (retry) {
          this.logger.warn('Login code invalid, please try again.')
        }
        while (true) {
          const input = await promptText('Telegram login code: ')
          if (input) return input
        }
      },
      getPassword: async (_hint, retry) => {
        if (retry) {
          this.logger.warn('2FA password invalid, please try again.')
        }
        while (true) {
          const hint = String(_hint ?? '').trim()
          const input = await promptSecret(`Telegram 2FA password${hint ? ` (hint: ${hint})` : ''}: `)
          if (input) return input
        }
      },
    })
  }

  private async onUpdate(update: any) {
    try {
      if (!update || typeof update !== 'object') return

      if (update._ === 'updateNewMessage') {
        await this.onNewMessage(update.message)
        return
      }

      if (update._ === 'updateChatReadInbox') {
        const chatId = Number(update.chat_id)
        const lastRead = Number(update.last_read_inbox_message_id ?? 0)
        if (!chatId) return
        this.lastReadInbox.set(chatId, lastRead)
        this.cancelPendingUpTo(chatId, lastRead)
        return
      }
    } catch (e: any) {
      this.logger.error(e?.message ?? e, e?.stack)
    }
  }

  private cancelPendingUpTo(chatId: number, lastReadMessageId: number) {
    for (const [key, timer] of this.pendingTimers.entries()) {
      const [kChatId, kMessageId] = key.split(':')
      if (Number(kChatId) !== chatId) continue
      if (Number(kMessageId) > lastReadMessageId) continue
      clearTimeout(timer)
      this.pendingTimers.delete(key)
      this.pendingMessages.delete(key)
    }
  }

  private async isPrivateChat(chatId: number) {
    const cached = this.chatTypeCache.get(chatId)
    if (cached) {
      return cached === 'chatTypePrivate' || cached === 'chatTypeSecret'
    }
    const chat = await this.invoke({ _: 'getChat', chat_id: chatId })
    const type = String(chat?.type?._ ?? '')
    if (type) this.chatTypeCache.set(chatId, type)
    return type === 'chatTypePrivate' || type === 'chatTypeSecret'
  }

  private async onNewMessage(message: any) {
    if (!this.client) return
    if (!message || typeof message !== 'object') return
    if (message.is_outgoing) return

    const chatId = Number(message.chat_id)
    const messageId = Number(message.id)
    if (!chatId || !messageId) return
    if (!(await this.isPrivateChat(chatId))) return

    const lastRead = this.lastReadInbox.get(chatId) ?? 0
    if (lastRead >= messageId) return

    const key = `${chatId}:${messageId}`
    if (this.pendingTimers.has(key)) return

    const pending: PendingMessage = {
      chatId,
      messageId,
      date: Number(message.date ?? Math.floor(Date.now() / 1000)),
      senderUserId: getSenderUserId(message),
      textPreview: getMessageTextPreview(message),
    }
    this.pendingMessages.set(key, pending)

    const timer = setTimeout(() => void this.onUnreadTimeout(key), this.getUnreadTimeoutMs())
    this.pendingTimers.set(key, timer)

    this.logger.log(`Watch message ${key}`)
  }

  private async onUnreadTimeout(key: string) {
    const timer = this.pendingTimers.get(key)
    if (timer) clearTimeout(timer)
    this.pendingTimers.delete(key)

    const pending = this.pendingMessages.get(key)
    this.pendingMessages.delete(key)
    if (!pending) return

    const chat = await this.invoke({ _: 'getChat', chat_id: pending.chatId })
    const lastRead = Number(chat?.last_read_inbox_message_id ?? 0)
    this.lastReadInbox.set(pending.chatId, lastRead)
    if (lastRead >= pending.messageId) return

    const chatTitle = String(chat?.title ?? pending.chatId)
    const senderInfo = await this.getUserInfo(pending.senderUserId)

    const subject = `[Telegram] 未读私聊消息超过 ${Math.round(this.getUnreadTimeoutMs() / 1000)} 秒`
    const text = [
      `chat: ${chatTitle} (${pending.chatId})`,
      `from: ${senderInfo.label}`,
      `name: ${senderInfo.name ?? '(none)'}`,
      `username: ${senderInfo.username ?? '(none)'}`,
      `date: ${new Date(pending.date * 1000).toISOString()}`,
      `text: ${pending.textPreview || '(non-text message)'}`,
    ].join('\n')

    await this.emailService.sendAlert({ subject, text })
  }

  private async getUserInfo(userId: number | null) {
    if (!userId) return { label: '(unknown)', name: null as string | null, username: null as string | null }
    try {
      const user = await this.invoke({ _: 'getUser', user_id: userId })
      const first = String(user?.first_name ?? '').trim()
      const last = String(user?.last_name ?? '').trim()
      const legacyUsername = String(user?.username ?? '').trim()
      const activeUsernames = Array.isArray(user?.usernames?.active_usernames) ? (user.usernames.active_usernames as string[]) : []
      const primaryUsername = (activeUsernames[0] ?? legacyUsername ?? '').trim()
      const full = `${first} ${last}`.trim()
      const u = primaryUsername ? `@${primaryUsername}` : null
      if (full) return { label: `${full} (${userId})`, name: full, username: u }
      if (u) return { label: `${u} (${userId})`, name: null, username: u }
      return { label: String(userId), name: null, username: null }
    } catch {
      return { label: String(userId), name: null, username: null }
    }
  }

  private async invoke<T = any>(params: any): Promise<T> {
    if (!this.client) throw new Error('TDLib client not ready')
    return this.client.invoke(params) as any
  }
}
