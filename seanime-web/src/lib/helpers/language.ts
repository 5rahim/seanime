type LanguageSource = {
    label?: string;
    language?: string;
};

type LanguageMatchSource = LanguageSource & {
    title?: string;
};

const LANG_MAP: Record<string, string> = {
    en: "en", eng: "en", english: "en",
    ru: "ru", rus: "ru", russian: "ru",
    fr: "fr", fre: "fr", fra: "fr", french: "fr",
    de: "de", ger: "de", deu: "de", german: "de",
    es: "es", spa: "es", spanish: "es",
    it: "it", ita: "it", italian: "it",
    pt: "pt", por: "pt", portuguese: "pt",
    nl: "nl", dut: "nl", nld: "nl", dutch: "nl",
    pl: "pl", pol: "pl", polish: "pl",
    uk: "uk", ukr: "uk", ukrainian: "uk",
    ja: "ja", jpn: "ja", japanese: "ja",
    zh: "zh", chi: "zh", zho: "zh", chinese: "zh",
    ko: "ko", kor: "ko", korean: "ko",
    ar: "ar", ara: "ar", arabic: "ar",
    hi: "hi", hin: "hi", hindi: "hi",
    tr: "tr", tur: "tr", turkish: "tr",
    vi: "vi", vie: "vi", vietnamese: "vi",
    sv: "sv", swe: "sv", swedish: "sv",
    da: "da", dan: "da", danish: "da",
    fi: "fi", fin: "fi", finnish: "fi",
    no: "no", nor: "no", norwegian: "no",
    el: "el", gre: "el", greek: "el",
    he: "he", heb: "he", hebrew: "he",
    id: "id", ind: "id", indonesian: "id",
    th: "th", tha: "th", thai: "th",

    deutsch: "de",
    español: "es", castellano: "es",
    français: "fr",
    italiano: "it",
    português: "pt", brazilian: "pt",
    polski: "pl",
    nederlands: "nl",
    dansk: "da",
    suomi: "fi",
    norsk: "no",
    svenska: "sv",
}

const SCRIPT_CHECKS = [
    { code: "ko", re: /[\uAC00-\uD7AF]/ },        // Hangul
    { code: "ja", re: /[\u3040-\u30FF]/ },        // Hiragana/Katakana
    { code: "zh", re: /[\u4E00-\u9FFF]/ },        // Han (Chinese)
    { code: "uk", re: /[ЄІЇҐєіїґ]/ },             // Specific Ukrainian Cyrillic
    { code: "ru", re: /[\u0400-\u04FF]/ },        // General Cyrillic
    { code: "th", re: /[\u0E00-\u0E7F]/ },        // Thai
    { code: "ar", re: /[\u0600-\u06FF]/ },        // Arabic
    { code: "he", re: /[\u0590-\u05FF]/ },        // Hebrew
    { code: "el", re: /[\u0370-\u03FF]/ },        // Greek
    { code: "hi", re: /[\u0900-\u097F]/ },        // Devanagari
    { code: "bn", re: /[\u0980-\u09FF]/ },        // Bengali
    { code: "vi", re: /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/ }, // Viet specific
]

const HAS_NON_ASCII = /[^\u0000-\u007f]/

const TOKENIZER = /[a-z0-9\u00C0-\u00FF]+/g

export function detectTrackLanguage(source: LanguageSource): string | null {
    if (source.language) {
        const cleanLang = source.language.trim().toLowerCase()
        if (LANG_MAP[cleanLang]) return LANG_MAP[cleanLang]
        if (cleanLang.length === 2) return cleanLang // Fallback for valid ISO codes
    }

    if (!source.label) return null
    const label = source.label

    if (HAS_NON_ASCII.test(label)) {
        for (let i = 0; i < SCRIPT_CHECKS.length; i++) {
            if (SCRIPT_CHECKS[i].re.test(label)) {
                return SCRIPT_CHECKS[i].code
            }
        }
    }

    const lowerLabel = label.toLowerCase()
    const tokens = lowerLabel.match(TOKENIZER)

    if (tokens) {
        for (let i = 0; i < tokens.length; i++) {
            const match = LANG_MAP[tokens[i]]
            if (match) return match
        }
    }

    return null
}

function tokenizeLanguageValue(value?: string | null): string[] {
    return value?.toLowerCase().match(TOKENIZER) ?? []
}

export function isTrackLanguageMatch(source: LanguageMatchSource, preference: string): boolean {
    const pref = preference.trim().toLowerCase()
    if (!pref) return false

    const normalizedPref = detectTrackLanguage({ language: pref }) || pref
    const trackLang = detectTrackLanguage({
        language: source.language,
        label: source.label ?? source.title,
    })
    if (trackLang && trackLang === normalizedPref) return true

    const lang = source.language?.trim().toLowerCase()
    if (lang && (lang === pref || lang === normalizedPref)) return true
    if (lang) {
        const langTokens = tokenizeLanguageValue(lang)
        if (langTokens.some(token => token === pref || detectTrackLanguage({ language: token }) === normalizedPref)) return true
    }

    return [
        ...tokenizeLanguageValue(source.label),
        ...tokenizeLanguageValue(source.title),
    ].some(token => token === pref || detectTrackLanguage({ language: token }) === normalizedPref)
}

export type SubtitleTrackRankSource = {
    title?: string | null;
    label?: string | null;
    language?: string | null;
    lang?: string | null;
    forced?: boolean | string | number | null;
    default?: boolean | string | number | null;
    hearingImpaired?: boolean | string | number | null;
    "hearing-impaired"?: boolean | string | number | null;
};

function isTruthyTrackFlag(value: unknown): boolean {
    if (typeof value === "boolean") return value
    if (typeof value === "number") return value !== 0
    if (typeof value === "string") {
        const lower = value.trim().toLowerCase()
        return lower === "yes" || lower === "true" || lower === "1"
    }
    return false
}

const FULL_SUBTITLE_RE = /\b(?:full|dialogue|dialog|complete|main)\b/i
const FORCED_SUBTITLE_RE = /\bforced\b/i
const EXPLICIT_SIGNS_SONGS_RE = /\b(?:signs?\s*(?:&|and|\/|\+|-)?\s*songs?|songs?\s*(?:&|and|\/|\+|-)?\s*signs?|(?:signs?|songs?)\s*only|only\s*(?:signs?|songs?)|karaoke|typeset(?:ting)?|op\s*[\/&+]\s*ed|text\s*only)\b/i
const GENERIC_SIGNS_SONGS_RE = /\b(?:signs?|songs?)\b/i
const COMMENTARY_SUBTITLE_RE = /\bcommentary\b/i
const DUBTITLE_SUBTITLE_RE = /\b(?:dubtitles?|dub\s*(?:subs?|subtitles?|cc|captions?)|english\s*dub)\b/i
const SDH_SUBTITLE_RE = /(?:\b(?:sdh|cc|closed\s*captions?|hearing\s*impaired)\b|\[hi\]|\(hi\))/i

export function isForcedOrSignsSubtitleTrack(track: SubtitleTrackRankSource): boolean {
    const title = String(track.title ?? track.label ?? "").trim()
    if (isTruthyTrackFlag(track.forced) || FORCED_SUBTITLE_RE.test(title)) {
        return true
    }
    if (EXPLICIT_SIGNS_SONGS_RE.test(title)) {
        return true
    }
    if (GENERIC_SIGNS_SONGS_RE.test(title) && !FULL_SUBTITLE_RE.test(title)) {
        return true
    }
    return false
}

// Ranks subtitle tracks so full dialogue subtitles are always preferred over
// Forced / Signs & Songs / Dubtitle / SDH / Commentary tracks.
export function getSubtitleTrackPreferenceScore(track: SubtitleTrackRankSource): number {
    const title = String(track.title ?? track.label ?? "").trim()

    if (COMMENTARY_SUBTITLE_RE.test(title)) {
        return -200
    }
    if (isForcedOrSignsSubtitleTrack(track)) {
        return -100
    }
    if (DUBTITLE_SUBTITLE_RE.test(title)) {
        return 20
    }
    if (
        isTruthyTrackFlag(track.hearingImpaired) ||
        isTruthyTrackFlag(track["hearing-impaired"]) ||
        SDH_SUBTITLE_RE.test(title)
    ) {
        return 40
    }

    let score = 100
    if (FULL_SUBTITLE_RE.test(title)) {
        score += 10
    }
    if (isTruthyTrackFlag(track.default)) {
        score += 5
    }
    return score
}

export function selectBestSubtitleTrack<T extends SubtitleTrackRankSource>(tracks: T[]): T | undefined {
    if (!tracks.length) return undefined

    let best = tracks[0]
    let bestScore = getSubtitleTrackPreferenceScore(best)
    for (let i = 1; i < tracks.length; i++) {
        const score = getSubtitleTrackPreferenceScore(tracks[i])
        if (score > bestScore) {
            best = tracks[i]
            bestScore = score
        }
    }
    return best
}
