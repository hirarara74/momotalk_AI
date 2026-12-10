import { afterEach, describe, expect, it, vi } from 'vitest'
import { GroqProvider } from '../assets/ai/groq'
import { AiRateLimitError } from '../assets/ai/rateLimit'
import { REPLY_IDLE_TIMEOUT_MS, streamStudentReply } from '../assets/ai/streamStudentReply'
import type { AIProvider } from '../assets/ai/types'
import { detectPhotoIntent } from '../assets/imageGen/intentDetector'

afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
})

const provider = (streamChat: AIProvider['streamChat']): AIProvider => ({ id: 'mock', name: 'mock', streamChat })

describe('reply idle timeout', () => {
    it('gives up and cancels the request when nothing arrives', async () => {
        vi.useFakeTimers()
        let seen: AbortSignal | undefined
        const hung = provider((_s, _h, _u, _c, signal) => {
            seen = signal
            return new Promise<string>(() => {})
        })
        const result = expect(streamStudentReply(hung, 'system', [], 'hi', vi.fn()))
            .rejects.toMatchObject({ name: 'TimeoutError' })
        await vi.advanceTimersByTimeAsync(REPLY_IDLE_TIMEOUT_MS)
        await result
        expect(seen?.aborted).toBe(true)
    })

    it('keeps a slow reply that is still sending text', async () => {
        vi.useFakeTimers()
        const slow = provider(async (_s, _h, _u, onChunk) => {
            for (const text of ['a', 'ab', 'abc']) {
                await new Promise(resolve => setTimeout(resolve, REPLY_IDLE_TIMEOUT_MS - 1))
                onChunk(text)
            }
            return 'abc'
        })
        const result = streamStudentReply(slow, 'system', [], 'hi', vi.fn())
        await vi.advanceTimersByTimeAsync(REPLY_IDLE_TIMEOUT_MS * 3)
        expect(await result).toBe('abc')
    })

    it('still cancels when the user aborts', async () => {
        const controller = new AbortController()
        const waiting = provider((_s, _h, _u, _c, signal) => new Promise<string>((_, reject) => {
            signal?.addEventListener('abort', () => reject(new Error('Aborted')))
        }))
        const result = expect(streamStudentReply(waiting, 'system', [], 'hi', vi.fn(), controller.signal))
            .rejects.toThrow('Aborted')
        controller.abort()
        await result
    })
})

describe('Groq rate limit', () => {
    it('keeps the recovery time when a later model fails for another reason', async () => {
        vi.useFakeTimers()
        vi.stubGlobal('fetch', vi.fn()
            .mockImplementationOnce(async () => new Response('limit', { status: 429, headers: { 'retry-after': '60' } }))
            .mockImplementation(async () => new Response('down', { status: 503 })))
        const result = expect(new GroqProvider('k').streamChat('s', [], 'hi', vi.fn()))
            .rejects.toBeInstanceOf(AiRateLimitError)
        await vi.runAllTimersAsync()
        await result
    })
})

describe('photo request detection', () => {
    it.each([
        '写真送って',
        '写真見せて',
        '写真部の写真見せて',
        '写真撮りに行ったの？見せて',
        'send me a photo',
        'show me a picture',
        '给我看看照片',
        '사진 보내줘'
    ])('still treats %s as a request', message => {
        expect(detectPhotoIntent(message).isPhotoRequested).toBe(true)
    })
})
