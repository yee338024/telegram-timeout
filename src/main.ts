import 'reflect-metadata'
import { type INestApplicationContext, Logger } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import * as dotenv from 'dotenv'
import { AppModule } from './app.module'

dotenv.config()

const logger = new Logger('Bootstrap')
let currentApp: INestApplicationContext | undefined

function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms))
}

async function bootstrap() {
  process.on('unhandledRejection', (reason: any) => {
    logger.error(reason?.message ?? String(reason), reason?.stack)
  })

  process.on('uncaughtException', (err: any) => {
    logger.error(err?.message ?? String(err), err?.stack)
  })

  const shutdown = async () => {
    try {
      await currentApp?.close()
    } finally {
      process.exit(0)
    }
  }

  process.on('SIGINT', () => void shutdown())
  process.on('SIGTERM', () => void shutdown())

  while (true) {
    try {
      currentApp = await NestFactory.createApplicationContext(AppModule, {
        logger: ['log', 'error', 'warn', 'debug', 'verbose'],
      })
      logger.log('Started')
      break
    } catch (e: any) {
      logger.error(`Bootstrap failed, retry in 5s: ${e?.message ?? e}`, e?.stack)
      await sleep(5000)
    }
  }
}

void bootstrap()
