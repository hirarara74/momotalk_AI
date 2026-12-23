// アイコンURL → 衣装名（例: 「水着」）。基本のアイコンは登録しない。
const outfitByAvatar = new Map<string, string>()

export function registerOutfitAvatars(avatarUrl: string, outfit: string | undefined): void {
    if (outfit) outfitByAvatar.set(avatarUrl, outfit)
    else outfitByAvatar.delete(avatarUrl)
}

// アイコンURL → 衣装違いの生徒 Id（全身絵の参照に使う）
const outfitIdByAvatar = new Map<string, number>()

export function registerOutfitId(avatarUrl: string, id: number | undefined): void {
    if (id) outfitIdByAvatar.set(avatarUrl, id)
    else outfitIdByAvatar.delete(avatarUrl)
}

export function getOutfitIdForAvatar(avatarUrl: string | undefined | null): number | undefined {
    return avatarUrl ? outfitIdByAvatar.get(avatarUrl) : undefined
}

export function getOutfitForAvatar(avatarUrl: string | undefined | null): string {
    return (avatarUrl && outfitByAvatar.get(avatarUrl)) || ''
}
