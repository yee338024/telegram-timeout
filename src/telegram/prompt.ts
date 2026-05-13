import * as readline from 'node:readline'

export async function promptText(question: string) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true })
  const answer = await new Promise<string>((resolve) => rl.question(question, resolve))
  rl.close()
  return answer.trim()
}

export async function promptSecret(question: string) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true }) as readline.Interface & {
    stdoutMuted?: boolean
  }
  ;(rl as any).stdoutMuted = true
  const originalWrite = (rl as any)._writeToOutput
  ;(rl as any)._writeToOutput = function _writeToOutput(stringToWrite: string) {
    if ((rl as any).stdoutMuted) {
      if (stringToWrite.trim().length > 0) {
        ;(rl as any).output.write('*')
      }
      return
    }
    originalWrite.call(this, stringToWrite)
  }

  const answer = await new Promise<string>((resolve) => rl.question(question, resolve))
  rl.close()
  process.stdout.write('\n')
  return answer.trim()
}
