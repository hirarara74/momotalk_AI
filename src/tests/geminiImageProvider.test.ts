import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { buildGeminiImageRequest, buildGeminiPrompt, generateGeminiImage } from '@/assets/imageGen/providers/gemini'
import { synthesizePrompt } from '@/assets/imageGen/promptSynthesizer'
import { generateStudentPhoto } from '@/assets/imageGen/imageService'
import { registerOutfitId } from '@/assets/requestUtils/outfitRegistry'
import { getGeminiUsedThisMonth, setGeminiMonthlyLimit } from '@/assets/imageGen/geminiQuota'

const imageResponse = () =>
  new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'ok' }, { inlineData: { mimeType: 'image/png', data: 'AAAA' } }] } }] }))

describe('Gemini image provider', () => {
  beforeEach(() => {
    localStorage.clear()
    setGeminiMonthlyLimit(5)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })
  const send = () => generateGeminiImage('p', 'k')
  const limitError = 'monthly image limit'

  it('sends nothing until the user raises the limit from 0', async () => {
    localStorage.clear()
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    await expect(send()).rejects.toThrow(limitError)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('stops at the limit, even for parallel requests', async () => {
    setGeminiMonthlyLimit(2)
    const fetchMock = vi.fn().mockImplementation(async () => imageResponse())
    vi.stubGlobal('fetch', fetchMock)
    const results = await Promise.allSettled([send(), send(), send(), send(), send()])
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(2)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('counts failed requests and does not retry 429 or 402', async () => {
    setGeminiMonthlyLimit(2)
    for (const status of [429, 402]) {
      const fetchMock = vi.fn().mockResolvedValue(new Response('quota', { status }))
      vi.stubGlobal('fetch', fetchMock)
      await expect(send()).rejects.toThrow(String(status))
      expect(fetchMock).toHaveBeenCalledTimes(1)
    }
    await expect(send()).rejects.toThrow(limitError)
  })

  it('counts again from zero in a new month', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 31, 23, 0))
    setGeminiMonthlyLimit(1)
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => imageResponse()))
    await send()
    await expect(send()).rejects.toThrow(limitError)
    vi.setSystemTime(new Date(2027, 0, 1, 1, 0))
    expect(getGeminiUsedThisMonth()).toBe(0)
    await expect(send()).resolves.toContain('data:image/png')
  })

  it('refuses when the usage record is broken', async () => {
    localStorage.setItem('gemini-image-usage', 'broken')
    vi.stubGlobal('fetch', vi.fn())
    await expect(send()).rejects.toThrow(limitError)
  })

  it('sends the key only to the Gemini API, even with an odd model name', () => {
    for (const model of ['https://evil.example/x', 'gemini-../../x?y', 'flux', undefined]) {
      expect(buildGeminiImageRequest('p', 'k', { model }).url).toBe(
        'https://generativelanguage.googleapis.com/v1beta/models/gemini-nano-banana-3:generateContent'
      )
    }
  })

  it('attaches the student icon as a reference and returns a data URL', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, blob: async () => new Blob(['icon'], { type: 'image/webp' }) })
      .mockResolvedValueOnce(imageResponse())
    vi.stubGlobal('fetch', fetchMock)

    await expect(generateGeminiImage('p', 'k', { referenceImageUrl: 'https://example.test/a.webp' }))
      .resolves.toBe('data:image/png;base64,AAAA')
    const parts = JSON.parse(fetchMock.mock.calls[1][1].body).contents[0].parts
    expect(parts[1].inlineData.mimeType).toBe('image/webp')
  })

  it('takes the clothes from the full-body art of the selected outfit', async () => {
    registerOutfitId('https://example.test/swim.webp', 20027)
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, blob: async () => new Blob(['icon'], { type: 'image/webp' }) })
      .mockResolvedValueOnce({ ok: true, blob: async () => new Blob(['body'], { type: 'image/webp' }) })
      .mockResolvedValueOnce(imageResponse())
    vi.stubGlobal('fetch', fetchMock)

    await generateStudentPhoto(10010, { userMessage: '自撮り送って', referenceImageUrl: 'https://example.test/swim.webp' }, {
      enabled: true, provider: 'gemini', apiKey: 'k'
    })
    expect(fetchMock.mock.calls[1][0]).toBe('https://schaledb.com/images/student/portrait/20027.webp')
    const parts = JSON.parse(fetchMock.mock.calls[2][1].body).contents[0].parts
    expect(parts).toHaveLength(3)
    expect(parts[0].text).toContain('full-body art')
    expect(parts[0].text).not.toContain('abydos school uniform')
  })

  it('describes the scene with the chat itself, without attached image data', () => {
    const prompt = buildGeminiPrompt({
      characterTags: ['1girl', 'solo', 'takanashi_hoshino_(blue_archive)', 'blue_archive', 'pink_halo'],
      userMessage: '写真見せて data:image/png;base64,AAAA',
      studentReply: '屋上でお昼寝してたよ〜',
      hour: 13
    })
    expect(prompt).toContain('Takanashi Hoshino')
    expect(prompt).toContain('屋上でお昼寝してたよ〜')
    expect(prompt).toContain('pink halo')
    expect(prompt).toContain('daytime')
    expect(prompt).not.toContain('base64')
    expect(prompt).not.toContain('1girl')
  })

  it('does not mix the usual uniform into a swimsuit scene', () => {
    const tags = synthesizePrompt({ studentIdOrName: 13010, userMessage: '水着の写真送って' }).characterTags
    expect(tags).not.toContain('millennium_school_uniform')
  })

  it('falls back to Pollinations without the Gemini model name', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('no credit', { status: 402 })))
    const url = await generateStudentPhoto(10010, { userMessage: '自撮り送って' }, {
      enabled: true, provider: 'gemini', apiKey: 'k', model: 'gemini-nano-banana-3'
    })
    expect(url).toContain('image.pollinations.ai')
    expect(url).not.toContain('gemini')
  })
})
