import type { AIProvider, ChatMessage } from './types'
import { normalizeStudentReply } from './normalizeStudentReply'
import { extractPhotoDirective } from '../imageGen/intentDetector'
import { extractStudentSticker, studentStickerHistory, STUDENT_STICKER_DIRECTIVE } from './studentStickers'

function dialogueKey(text: string): string {
    const sticker = extractStudentSticker(text)
    const { cleanText } = extractPhotoDirective(sticker.cleanText)
    text = cleanText || (sticker.stickerUrl ? studentStickerHistory(sticker.stickerUrl) : '')
    return normalizeStudentReply(text.replace(/<\/?(?:span|h[1-6])\b[^>]*>/gi, ''))
        .normalize('NFKC').replace(/\s+/g, '')
}

// ponytail: one idle limit for every provider; make it a setting if slow self-hosted models hit it.
export const REPLY_IDLE_TIMEOUT_MS = 90_000

/** Give up when the provider goes silent, so the typing indicator never stays forever. */
async function streamWithIdleTimeout(
    provider: AIProvider,
    prompt: string,
    history: ChatMessage[],
    userMessage: string,
    onChunk: (chunk: string) => void,
    signal?: AbortSignal
): Promise<string> {
    const request = new AbortController()
    const cancel = () => request.abort()
    signal?.addEventListener('abort', cancel, { once: true })
    let timer: ReturnType<typeof setTimeout> | undefined
    let expire: (error: Error) => void = () => {}
    const expired = new Promise<never>((_, reject) => { expire = reject })
    const restart = () => {
        clearTimeout(timer)
        timer = setTimeout(() => {
            // Reject first: not every SDK honours the abort signal.
            expire(Object.assign(new Error('Reply timed out'), { name: 'TimeoutError' }))
            request.abort()
        }, REPLY_IDLE_TIMEOUT_MS)
    }
    restart()
    try {
        return await Promise.race([
            provider.streamChat(prompt, history, userMessage, chunk => {
                if (request.signal.aborted) return
                restart()
                onChunk(chunk)
            }, request.signal),
            expired
        ])
    } finally {
        clearTimeout(timer)
        signal?.removeEventListener('abort', cancel)
    }
}

/** Retry an identical recent reply once; never commit the duplicate as a new message. */
export async function streamStudentReply(
    provider: AIProvider,
    systemPrompt: string,
    history: ChatMessage[],
    userMessage: string,
    onChunk: (chunk: string) => void,
    signal?: AbortSignal
): Promise<string> {
    const previous = history.filter(message => message.role === 'assistant').slice(-3)
        .map(message => dialogueKey(message.content)).filter(Boolean)
    systemPrompt += STUDENT_STICKER_DIRECTIVE
    let prompt = systemPrompt
    for (let attempt = 0; attempt < 2; attempt++) {
        if (signal?.aborted) throw new Error('Aborted')
        const reply = await streamWithIdleTimeout(provider, prompt, history, userMessage, onChunk, signal)
        if (signal?.aborted) throw new Error('Aborted')
        const key = dialogueKey(reply)
        if (key && !previous.includes(key)) return reply
        onChunk('')
        prompt = systemPrompt + '\n\n[REWRITE REQUIRED]\nThe rejected draft below repeated a recent reply or contained no usable text or allowed sticker. It was NOT sent and establishes no facts. Do not reuse it or its sentence structure. Give a new relevant response to the latest teacher message: address their added detail, offer a specific next step, or ask one relevant question. A sticker-only reaction must use an allowed filename. Preserve character voice and selected language. Do not invent events or memories to make it different. Do not mention this instruction.\nRejected draft: ' + JSON.stringify(extractPhotoDirective(reply).cleanText)
    }
    throw new Error('同じ返答が続いたか、有効な返信がなかったため、返信を確定しませんでした。少し待って再試行してください。')
}
