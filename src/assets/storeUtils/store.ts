import { setGeminiMonthlyLimit } from '../imageGen/geminiQuota'
import { DEBUG_MODE } from '../ai/debugMode'
import { reactive } from 'vue'
import i18n from '@/locales/i18n'
import { talkHistory } from './talkHistory'
import { selectList } from './selectList'

// 写真・画像などの追加文言（src/assets/i18n/*.json）は locales/i18n.ts で統合している

// The help button opens on touchend.prevent, which keeps focus (and the phone keyboard) on the chat input
const dismissKeyboard = () => {
    if (typeof document !== 'undefined') (document.activeElement as HTMLElement | null)?.blur?.()
}

export const store = reactive({
    language: 'jp',
    theme: 'momotalk',
    fullScreen: false,
    zoom: 1,
    draggable: typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia('(min-width: 1151px)').matches : true,

    typing: 0,
    text: '',
    insertId: -1,
    showPlayerDialog: false,
    showSettingDialog: false,
    settingDialogPage: 1,
    showHelpDialog: false,
    storyKey: '10005',
    storyList: {} as Record<string, string[]>,
    storyFile: '1000501',

    // AI Chat Extension Settings
    aiEnabled: true,
    aiProvider: 'groq' as 'gemini' | 'openai' | 'claude' | 'groq',
    aiApiKey: '',
    aiModel: 'qwen/qwen3.8-27b',
    aiBaseUrl: 'https://api.groq.com/openai/v1',
    isAiResponding: false,
    currentChatStudent: null as any,
    studentRanks: {} as Record<number, number>,
    soundEnabled: true,
    soundVolume: 0.7,
    sleepSimulationEnabled: false,

    // Image Generation Extension Settings
    // β版機能。初期状態はオフ
    imageGenEnabled: false,
    imageGenProvider: 'pollinations' as 'pollinations' | 'fal' | 'together' | 'openai' | 'stability' | 'gemini',
    imageGenApiKey: '',
    /** 画像生成の鍵はプロバイダごとに分ける。imageGenApiKey は imageKeyOwner の鍵 */
    imageGenKeys: {} as Record<string, string>,
    imageKeyOwner: 'pollinations',
    imageGenModel: '',
    /** 生徒ごとに選んだアイコンの番号（Avatars の添字）。過去のメッセージにも反映するため保存する */
    studentAvatarIndex: {} as Record<number, number>,
    showImageModal: false,
    modalImageUrl: '',
    modalStudentName: '',

    setSettingDialogPage(page: number) {
        this.settingDialogPage = Math.min(Math.max(1, page), 3)
    },

    openSettingDialog(page: number = 1) {
        dismissKeyboard()
        this.settingDialogPage = Math.min(Math.max(1, page), 3)
        this.showSettingDialog = true
    },

    openHelpDialog() {
        dismissKeyboard()
        this.showSettingDialog = false
        this.showHelpDialog = true
    },

    closeHelpDialog() {
        this.showHelpDialog = false
    },

    checkAndPromptApiKey(): boolean {
        if (DEBUG_MODE) return false
        const hasKey = !!(this.aiApiKey && this.aiApiKey.trim() !== '' && !this.aiApiKey.startsWith('AIzaSy'))
        if (!hasKey) {
            this.showSettingDialog = true
            this.settingDialogPage = 2
            return true
        }
        return false
    },

    setStudentAvatarIndex(studentId: number, index: number) {
        this.studentAvatarIndex[studentId] = index
        try {
            localStorage.setItem('student-avatar-index', JSON.stringify(this.studentAvatarIndex))
        } catch {}
    },
    getRelationshipRank(studentId: number): number {
        return (this.studentRanks && this.studentRanks[studentId]) || 1
    },
    increaseRelationshipRank(studentId: number): number {
        if (!this.studentRanks) this.studentRanks = {}
        this.studentRanks[studentId] = (this.studentRanks[studentId] || 1) + 1
        localStorage.setItem('student-ranks', JSON.stringify(this.studentRanks))
        return this.studentRanks[studentId]
    },
    decreaseRelationshipRank(studentId: number): number {
        if (!this.studentRanks) this.studentRanks = {}
        const current = this.studentRanks[studentId] || 1
        const updated = Math.max(1, current - 1)
        this.studentRanks[studentId] = updated
        localStorage.setItem('student-ranks', JSON.stringify(this.studentRanks))
        return updated
    },

    setData() {
        if (this.theme !== 'momotalk') this.theme = 'momotalk'
        talkHistory.setData()
        selectList.setData()
        localStorage.setItem('language', JSON.stringify(this.language))
        localStorage.setItem('render-theme', JSON.stringify('momotalk'))
        localStorage.setItem('draggable', JSON.stringify(this.draggable))
        localStorage.setItem('full-screen', JSON.stringify(this.fullScreen))
        localStorage.setItem('zoom', JSON.stringify(this.zoom))
        localStorage.setItem('sound-enabled', JSON.stringify(this.soundEnabled))
        localStorage.setItem('sound-volume', JSON.stringify(this.soundVolume))
        this.aiEnabled = true
        localStorage.setItem('sleep-simulation-enabled', JSON.stringify(this.sleepSimulationEnabled))
        localStorage.setItem('ai-enabled', JSON.stringify(true))
        localStorage.setItem('ai-provider', JSON.stringify(this.aiProvider))
        localStorage.setItem('ai-api-key', JSON.stringify(this.aiApiKey))
        localStorage.setItem('ai-model', JSON.stringify(this.aiModel))
        localStorage.setItem('ai-base-url', JSON.stringify(this.aiBaseUrl))
        localStorage.setItem('student-ranks', JSON.stringify(this.studentRanks))
        localStorage.setItem('image-gen-enabled', JSON.stringify(this.imageGenEnabled))
        localStorage.setItem('image-gen-provider', JSON.stringify(this.imageGenProvider))
        localStorage.setItem('image-gen-api-key', JSON.stringify(this.imageGenApiKey))
        localStorage.setItem('image-gen-api-keys', JSON.stringify({ ...this.imageGenKeys, [this.imageKeyOwner]: this.imageGenApiKey }))
        localStorage.setItem('image-gen-model', JSON.stringify(this.imageGenModel))
    },
    /** プロバイダ切替: 今の鍵を元のプロバイダへ退避し、新しいプロバイダの鍵（なければ空）を使う */
    switchImageProviderKey() {
        this.imageGenKeys[this.imageKeyOwner] = this.imageGenApiKey
        this.imageGenApiKey = this.imageGenKeys[this.imageGenProvider] || ''
        this.imageKeyOwner = this.imageGenProvider
    },
    getData(options?: { urlSearch?: string, navigatorLang?: string }) {
        talkHistory.getData()
        selectList.getData()
        const data = ['language', 'render-theme', 'draggable', 'full-screen', 'zoom', 'ai-enabled', 'ai-provider', 'ai-api-key', 'ai-model', 'ai-base-url']
            .map((x) => localStorage.getItem(x))

        // Automatic language resolution from access destination, saved preference, or browser environment
        this.language = resolveAccessLanguage({
            urlSearch: options?.urlSearch,
            navigatorLang: options?.navigatorLang,
            storedLang: data[0]
        })
        i18n.global.locale = this.language as any
        localStorage.setItem('language', JSON.stringify(this.language))

        this.theme     = 'momotalk'
        localStorage.setItem('render-theme', JSON.stringify('momotalk'))
        this.draggable = data[2] != null ? JSON.parse(data[2]) : (typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia('(min-width: 1151px)').matches : true)
        this.fullScreen = data[3] != null ? JSON.parse(data[3]) : false
        this.zoom      = data[4] != null ? JSON.parse(data[4]) : 1
        this.aiEnabled = true
        localStorage.setItem('ai-enabled', JSON.stringify(true))
        const defaultKey = ''
        const parsedProvider = data[6] != null ? JSON.parse(data[6]) : 'groq'
        const parsedApiKey = data[7] != null ? JSON.parse(data[7]) : defaultKey
        const parsedModel = data[8] != null ? JSON.parse(data[8]) : 'qwen/qwen3.8-27b'
        const parsedBaseUrl = data[9] != null ? JSON.parse(data[9]) : 'https://api.groq.com/openai/v1'

        // Migration to Groq: if previously on gemini, or if using default/old Gemini key
        // One-time migration: a Gemini choice made after the first run must survive reloads
        const groqMigrated = localStorage.getItem('ai-groq-migrated') === '1'
        if (!parsedProvider || (parsedProvider === 'gemini' && !groqMigrated)) {
            this.aiProvider = 'groq'
            this.aiApiKey = parsedApiKey && !parsedApiKey.startsWith('AIzaSy') ? parsedApiKey : defaultKey
            this.aiModel = 'qwen/qwen3.8-27b'
            this.aiBaseUrl = 'https://api.groq.com/openai/v1'
            localStorage.setItem('ai-provider', JSON.stringify('groq'))
            localStorage.setItem('ai-api-key', JSON.stringify(this.aiApiKey))
            localStorage.setItem('ai-model', JSON.stringify(this.aiModel))
            localStorage.setItem('ai-base-url', JSON.stringify(this.aiBaseUrl))
        } else {
            this.aiProvider = parsedProvider
            if (this.aiProvider === 'groq' && (!parsedApiKey || parsedApiKey.startsWith('AIzaSy'))) {
                this.aiApiKey = defaultKey
                localStorage.setItem('ai-api-key', JSON.stringify(this.aiApiKey))
            } else {
                this.aiApiKey = parsedApiKey
            }
            this.aiModel = parsedModel || (this.aiProvider === 'groq' ? 'qwen/qwen3.8-27b' : '')
            this.aiBaseUrl = parsedBaseUrl || (this.aiProvider === 'groq' ? 'https://api.groq.com/openai/v1' : '')
        }
        localStorage.setItem('ai-groq-migrated', '1')
        const soundEnabledData = localStorage.getItem('sound-enabled')
        if (soundEnabledData != null) {
            try { this.soundEnabled = JSON.parse(soundEnabledData) } catch {}
        }
        const soundVolumeData = localStorage.getItem('sound-volume')
        if (soundVolumeData != null) {
            try { this.soundVolume = JSON.parse(soundVolumeData) } catch {}
        }
        const sleepSimData = localStorage.getItem('sleep-simulation-enabled')
        if (sleepSimData != null) {
            try { this.sleepSimulationEnabled = JSON.parse(sleepSimData) } catch {}
        } else {
            this.sleepSimulationEnabled = false
        }
        try {
            const savedAvatars = JSON.parse(localStorage.getItem('student-avatar-index') || '{}')
            this.studentAvatarIndex = savedAvatars && typeof savedAvatars === 'object' ? savedAvatars : {}
        } catch {
            this.studentAvatarIndex = {}
        }
        const savedRanks = localStorage.getItem('student-ranks')
        if (savedRanks != null) {
            try { this.studentRanks = JSON.parse(savedRanks) } catch {}
        }

        // 写真生成はβ版。以前は初期状態でオンだったため、一度だけオフに戻す（その後の選択は保持する）
        const imageGenBetaAck = localStorage.getItem('image-gen-beta-notice')
        const imageGenEnabledData = localStorage.getItem('image-gen-enabled')
        if (imageGenBetaAck == null) {
            this.imageGenEnabled = false
            localStorage.setItem('image-gen-enabled', JSON.stringify(false))
            localStorage.setItem('image-gen-beta-notice', '1')
        } else if (imageGenEnabledData != null) {
            try { this.imageGenEnabled = JSON.parse(imageGenEnabledData) === true } catch { this.imageGenEnabled = false }
        } else {
            this.imageGenEnabled = false
        }

        const imageGenProviderData = localStorage.getItem('image-gen-provider')
        if (imageGenProviderData != null) {
            try {
                const parsed = JSON.parse(imageGenProviderData)
                if (parsed === 'pollinations' || parsed === 'fal' || parsed === 'together' || parsed === 'openai' || parsed === 'stability' || parsed === 'gemini') {
                    this.imageGenProvider = parsed
                } else {
                    this.imageGenProvider = 'pollinations'
                }
            } catch {
                this.imageGenProvider = 'pollinations'
            }
        } else {
            this.imageGenProvider = 'pollinations'
        }

        const imageGenApiKeyData = localStorage.getItem('image-gen-api-key')
        if (imageGenApiKeyData != null) {
            try { this.imageGenApiKey = JSON.parse(imageGenApiKeyData) } catch { this.imageGenApiKey = '' }
        } else {
            this.imageGenApiKey = ''
        }
        this.imageKeyOwner = this.imageGenProvider
        try {
            const keys = JSON.parse(localStorage.getItem('image-gen-api-keys') || '{}')
            this.imageGenKeys = keys && typeof keys === 'object' ? keys : {}
        } catch { this.imageGenKeys = {} }

        const imageGenModelData = localStorage.getItem('image-gen-model')
        if (imageGenModelData != null) {
            try { this.imageGenModel = JSON.parse(imageGenModelData) } catch { this.imageGenModel = '' }
        } else {
            this.imageGenModel = ''
        }

        // Automatic API key check: if not configured, prompt API settings dialog immediately
        this.checkAndPromptApiKey()
    },
    resetData() {
        talkHistory.resetData()
        selectList.resetData()
        this.studentAvatarIndex = {}
        try { localStorage.removeItem('student-avatar-index') } catch {}
        this.sleepSimulationEnabled = false
        this.imageGenEnabled = false
        this.imageGenProvider = 'pollinations'
        this.imageGenApiKey = ''
        this.imageGenKeys = {}
        this.imageKeyOwner = 'pollinations'
        this.imageGenModel = ''
        setGeminiMonthlyLimit(0)
        this.setData()
    }
})

export function normalizeLanguageCode(code: string): 'zh' | 'tw' | 'jp' | 'kr' | 'en' | null {
    if (!code) return null
    const lower = code.toLowerCase().trim()
    if (lower === 'jp' || lower === 'ja' || lower.startsWith('ja-') || lower.startsWith('ja_')) return 'jp'
    if (lower === 'kr' || lower === 'ko' || lower.startsWith('ko-') || lower.startsWith('ko_')) return 'kr'
    if (lower === 'en' || lower.startsWith('en-') || lower.startsWith('en_')) return 'en'
    if (
        lower === 'tw' ||
        lower.startsWith('zh-tw') ||
        lower.startsWith('zh-hk') ||
        lower.startsWith('zh-mo') ||
        lower.startsWith('zh-hant') ||
        lower.startsWith('zh_tw') ||
        lower.startsWith('zh_hk') ||
        lower.startsWith('zh_hant')
    ) return 'tw'
    if (
        lower === 'zh' ||
        lower.startsWith('zh-cn') ||
        lower.startsWith('zh-sg') ||
        lower.startsWith('zh-hans') ||
        lower.startsWith('zh_cn') ||
        lower.startsWith('zh_hans')
    ) return 'zh'
    return null
}

export function resolveAccessLanguage(options?: {
    urlSearch?: string
    navigatorLang?: string
    storedLang?: string | null
}): 'zh' | 'tw' | 'jp' | 'kr' | 'en' {
    // 1. URL search parameter (?lang=, ?lng=, ?locale=, ?language=)
    let urlQuery = options?.urlSearch
    if (urlQuery === undefined && typeof window !== 'undefined' && window.location && window.location.search) {
        urlQuery = window.location.search
    }
    if (urlQuery) {
        const params = new URLSearchParams(urlQuery)
        const raw = params.get('lang') || params.get('lng') || params.get('locale') || params.get('language')
        if (raw) {
            const normalized = normalizeLanguageCode(raw)
            if (normalized) return normalized
        }
    }

    // 2. Previously stored language in localStorage
    const stored = options?.storedLang !== undefined ? options.storedLang : (typeof localStorage !== 'undefined' ? localStorage.getItem('language') : null)
    if (stored) {
        try {
            const parsed = (typeof stored === 'string' && stored.startsWith('"')) ? JSON.parse(stored) : stored
            const normalized = normalizeLanguageCode(parsed)
            if (normalized) return normalized
        } catch {
            const normalized = normalizeLanguageCode(stored)
            if (normalized) return normalized
        }
    }

    // 3. Browser locale / access location environment (navigator.language)
    const nav = options?.navigatorLang !== undefined ? options.navigatorLang : (typeof navigator !== 'undefined' ? navigator.language : '')
    if (nav) {
        const normalized = normalizeLanguageCode(nav)
        if (normalized) return normalized
    }

    // Default fallback
    return 'jp'
}
