import { describe, it, expect, vi, afterEach } from 'vitest'
import { buildGeminiImageRequest, buildGeminiPrompt, generateGeminiImage } from '@/assets/imageGen/providers/gemini'
import { synthesizePrompt } from '@/assets/imageGen/promptSynthesizer'
import { generateStudentPhoto } from '@/assets/imageGen/imageService'
import { registerOutfitId } from '@/assets/requestUtils/outfitRegistry'

const imageResponse = () =>
  new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'ok' }, { inlineData: { mimeType: 'image/png', data: 'AAAA' } }] } }] }))

describe('Gemini image provider', () => {
  afterEach(() => vi.unstubAllGlobals())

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
