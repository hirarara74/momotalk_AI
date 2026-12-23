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

export const DEFAULT_GEMINI_IMAGE_MODEL = 'gemini-nano-banana-3'
export const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models'

export interface GeminiImageOptions {
  model?: string
  /** Character icon sent as a visual reference */
  referenceImageUrl?: string
  signal?: AbortSignal
}

/** The model name goes into the URL path, so only plain Gemini model ids are accepted */
export function resolveGeminiImageModel(model?: string): string {
  return model && /^gemini-[a-z0-9.-]+$/.test(model) ? model : DEFAULT_GEMINI_IMAGE_MODEL
}

export function buildGeminiImageRequest(
  prompt: string,
  apiKey: string,
  options?: { model?: string; reference?: { mimeType: string; data: string } | null }
): { url: string; method: string; headers: Record<string, string>; body: string } {
  const reference = options?.reference
  const instruction = [
    'Draw one all-ages 2D anime illustration in the Blue Archive style. No text or watermark.',
    reference
      ? 'The attached icon is only a character design reference (face, hair, eyes, halo). Draw a new picture of the same character in the scene described by the tags.'
      : '',
    `Tags: ${prompt}`
  ].filter(Boolean).join('\n')

  return {
    url: `${GEMINI_API_BASE}/${resolveGeminiImageModel(options?.model)}:generateContent`,
    method: 'POST',
    headers: {
      'x-goog-api-key': String(apiKey || '').replace(/[\r\n]/g, '').trim(),
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      contents: [{ parts: [{ text: instruction }, ...(reference ? [{ inlineData: reference }] : [])] }],
      generationConfig: {
        responseModalities: ['TEXT', 'IMAGE'],
        imageConfig: { aspectRatio: '1:1', imageSize: '1K' }
      }
    })
  }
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
  prompt: string,
  apiKey: string,
  options?: GeminiImageOptions
): Promise<string> {
  const reference = await loadReference(options?.referenceImageUrl, options?.signal)
  const req = buildGeminiImageRequest(prompt, apiKey, { model: options?.model, reference })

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
