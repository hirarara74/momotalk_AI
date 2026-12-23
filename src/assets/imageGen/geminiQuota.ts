/**
 * Gemini 画像の月間上限（このブラウザ内だけの安全弁。Google の請求を止めるものではない）。
 * 既定は 0 枚 = 送らない。送信の前に 1 枚ぶん数え、失敗しても戻さない（課金されたか分からないため）。
 */
const LIMIT_KEY = 'gemini-image-monthly-limit'
const USAGE_KEY = 'gemini-image-usage' // "2026-12:3"

const currentMonth = (now = new Date()) => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`

export function getGeminiMonthlyLimit(): number {
  const limit = Number(localStorage.getItem(LIMIT_KEY))
  return Number.isInteger(limit) && limit > 0 ? limit : 0
}

export function setGeminiMonthlyLimit(value: unknown): number {
  const limit = Math.max(0, Math.floor(Number(value)) || 0)
  localStorage.setItem(LIMIT_KEY, String(limit))
  return limit
}

/** 壊れた記録は使い切り扱いにする */
export function getGeminiUsedThisMonth(): number {
  const raw = localStorage.getItem(USAGE_KEY)
  if (raw === null) return 0
  const match = /^(\d{4}-\d{2}):(\d+)$/.exec(raw)
  if (!match) return Infinity
  return match[1] === currentMonth() ? Number(match[2]) : 0
}

/** 1 枚ぶんを確保する。上限に達している・記録できない時は false */
export async function reserveGeminiImage(): Promise<boolean> {
  const take = () => {
    try {
      const used = getGeminiUsedThisMonth()
      if (!(used < getGeminiMonthlyLimit())) return false
      localStorage.setItem(USAGE_KEY, `${currentMonth()}:${used + 1}`)
      return true
    } catch {
      return false
    }
  }
  // 複数タブが同時に数えないようにする
  return navigator.locks ? navigator.locks.request(USAGE_KEY, take) : take()
}
