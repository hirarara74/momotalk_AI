/**
 * Google Gemini API image generation (Nano Banana models, BYOK).
 *
 * POST https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent
 * x-goog-api-key: {apiKey}
 *
 * Docs: https://ai.google.dev/gemini-api/docs/generate-content/image-generation
 * No free tier for image models. The official docs' newer Interactions API examples send an
 * Api-Revision header that fails the browser CORS preflight, so generateContent is used.
 */
import { compressionFile, fileToDataURL } from '../../imgUtils/readFile'
import { reserveGeminiImage } from '../geminiQuota'

export const DEFAULT_GEMINI_IMAGE_MODEL = 'gemini-nano-banana-3'
export const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models'

export interface GeminiImageOptions {
  model?: string
  /** Character icon: face, hair and halo reference */
  referenceImageUrl?: string
  /** Full-body art: clothing reference */
  outfitImageUrl?: string
  signal?: AbortSignal
}

/** The model name goes into the URL path, so only plain Gemini model ids are accepted */
export function resolveGeminiImageModel(model?: string): string {
  return model && /^gemini-[a-z0-9.-]+$/.test(model) ? model : DEFAULT_GEMINI_IMAGE_MODEL
}

type Reference = { mimeType: string; data: string } | null | undefined

export function buildGeminiImageRequest(
  prompt: string,
  apiKey: string,
  options?: { model?: string; reference?: Reference; outfit?: Reference }
): { url: string; method: string; headers: Record<string, string>; body: string } {
  const { reference, outfit } = options || {}
  const instruction = [
    prompt,
    reference
      ? 'The attached icon shows her: match the face, hairstyle and hair colour, eye colours and halo shape. Do not copy its pose, framing or background.'
      : '',
    outfit
      ? `The ${reference ? 'second' : 'attached'} image is her official full-body art: dress her in exactly these clothes and accessories (same garments, colours and patterns), unless the chat calls for different ones. Do not copy its pose, weapons, bags or blank background unless the chat mentions them.`
      : ''
  ].filter(Boolean).join('\n')
  const images = [reference, outfit].flatMap((image) => (image ? [{ inlineData: image }] : []))

  return {
    url: `${GEMINI_API_BASE}/${resolveGeminiImageModel(options?.model)}:generateContent`,
    method: 'POST',
    headers: {
      'x-goog-api-key': String(apiKey || '').replace(/[\r\n]/g, '').trim(),
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      contents: [{ parts: [{ text: instruction }, ...images] }],
      generationConfig: {
        responseModalities: ['TEXT', 'IMAGE'],
        imageConfig: { aspectRatio: '1:1', imageSize: '1K' }
      }
    })
  }
}

export interface GeminiScene {
  /** Danbooru identity tags from synthesizePrompt */
  characterTags: string[]
  userMessage?: string
  studentReply?: string
  /** [PHOTO: ...] directive tags written by the chat model */
  sceneTags?: string[]
  /** Clothing tags to leave out because the full-body art shows the clothes */
  shownOutfit?: string[]
  hour?: number
}

const spaced = (tag: string) => tag.replace(/_/g, ' ')
/** Chat text can carry an attached data: image; keep only a short piece of the words */
const chatLine = (text?: string) =>
  (text || '').replace(/data:image\/[^\s"'>]+|<[^>]*>/g, '').trim().slice(0, 300)

/**
 * Gemini follows a described scene better than a tag list, so the chat itself is the scene.
 * https://ai.google.dev/gemini-api/docs/generate-content/image-generation (Prompting guide)
 */
export function buildGeminiPrompt(scene: GeminiScene): string {
  const nameTag = scene.characterTags.find((t) => t.endsWith('_(blue_archive)'))
  const name = nameTag
    ? spaced(nameTag.replace('_(blue_archive)', '')).replace(/\b\w/g, (c) => c.toUpperCase())
    : 'the student'
  const looks = scene.characterTags
    .filter((t) => t !== nameTag && !['1girl', 'solo', 'blue_archive', ...(scene.shownOutfit || [])].includes(t))
    .map(spaced)
  const hour = scene.hour ?? new Date().getHours()
  const time = hour >= 5 && hour < 9 ? 'early morning' : hour < 16 && hour >= 9 ? 'daytime' : hour >= 16 && hour < 19 ? 'early evening' : 'night'

  return [
    `Create one 2D anime illustration in the clean, soft cel-shaded style of Blue Archive official art. It is a photo that ${name}, a student in Blue Archive, sends to her teacher ("Sensei") in a chat app.`,
    `Her usual look: ${looks.join(', ')}. Change the clothes only if the chat calls for different ones.`,
    'Base the place, action and expression on this chat (it may be in any language):',
    `Sensei: "${chatLine(scene.userMessage)}"`,
    scene.studentReply ? `${name}: "${chatLine(scene.studentReply)}"` : '',
    scene.sceneTags?.length ? `Shot notes: ${scene.sceneTags.map(spaced).join(', ')}` : '',
    `If the chat does not say the time of day, it is ${time}.`,
    'Framing: a casual smartphone photo sharing this moment, taken at eye level and framed from the waist up, with a detailed background. If it is a selfie, she holds the phone at arm\'s length, so the phone itself is out of frame.',
    'All-ages and non-sexual. She is the only person. No text, captions, watermark or app interface.'
  ].filter(Boolean).join('\n')
}

/** Returns null when the icon cannot be used; generation then runs from the text prompt alone */
async function loadReference(url?: string, signal?: AbortSignal) {
  if (!url) return null
  try {
    const response = await fetch(url, { signal })
    if (!response.ok) return null
    const blob = await response.blob()
    if (!/^image\/(png|jpeg|webp)$/.test(blob.type)) return null
    const dataUrl: string = await fileToDataURL(blob)
    return { mimeType: blob.type, data: dataUrl.slice(dataUrl.indexOf(',') + 1) }
  } catch (error) {
    console.warn('[Gemini] Could not load the reference icon:', error)
    return null
  }
}

/** A 1K image is over 1MB; shrink it so chat history still fits in localStorage (about 5MB) */
async function shrink(dataUrl: string, mimeType: string): Promise<string> {
  if (typeof createImageBitmap !== 'function') return dataUrl // no canvas (tests)
  const bytes = Uint8Array.from(atob(dataUrl.slice(dataUrl.indexOf(',') + 1)), (c) => c.charCodeAt(0))
  const small = await compressionFile(new File([bytes], 'photo', { type: mimeType }), 0.75, 768)
  return fileToDataURL(small)
}

/** Resolves with a data URL of the generated image */
export async function generateGeminiImage(
  prompt: string | ((outfitShown: boolean) => string),
  apiKey: string,
  options?: GeminiImageOptions
): Promise<string> {
  const [reference, outfit] = await Promise.all([
    loadReference(options?.referenceImageUrl, options?.signal),
    loadReference(options?.outfitImageUrl, options?.signal)
  ])
  const text = typeof prompt === 'function' ? prompt(Boolean(outfit)) : prompt
  const req = buildGeminiImageRequest(text, apiKey, { model: options?.model, reference, outfit })

  // 課金が起きうる唯一の呼び出し。直前に月の上限を確保し、再試行はしない
  if (!(await reserveGeminiImage())) throw new Error('Gemini monthly image limit reached')
  const response = await fetch(req.url, {
    method: req.method,
    headers: req.headers,
    body: req.body,
    signal: options?.signal
  })

  if (!response.ok) {
    const errorBody = await response.text().catch(() => '')
    throw new Error(`Gemini API error (${response.status}): ${errorBody || response.statusText}`)
  }

  const data = await response.json()
  const candidate = data?.candidates?.[0]
  const image = candidate?.content?.parts?.find((part: any) => part?.inlineData?.data && !part.thought)?.inlineData
  if (!image) {
    throw new Error(`Gemini API returned no image (${candidate?.finishReason || data?.promptFeedback?.blockReason || 'unknown'})`)
  }

  const mimeType = image.mimeType || 'image/png'
  return shrink(`data:${mimeType};base64,${image.data}`, mimeType)
}
