export function getMessageTextPreview(message: any) {
  const content = message?.content
  if (!content || typeof content !== 'object') return ''
  if (content._ === 'messageText') {
    return String(content.text?.text ?? '').slice(0, 500)
  }
  if (content._ === 'messagePhoto') return '[photo]'
  if (content._ === 'messageVideo') return '[video]'
  if (content._ === 'messageVoiceNote') return '[voice]'
  if (content._ === 'messageAudio') return '[audio]'
  if (content._ === 'messageDocument') return '[document]'
  if (content._ === 'messageSticker') return '[sticker]'
  return `[${String(content._ ?? 'unknown')}]`
}

export function getSenderUserId(message: any) {
  const sender = message?.sender_id
  if (!sender || typeof sender !== 'object') return null
  if (sender._ === 'messageSenderUser') return Number(sender.user_id)
  return null
}
