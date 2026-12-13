export function suggestMkvMatch(filename: string): { title: string, episode?: number } {
    const stem = filename
        .replace(/\.mkv$/i, "")
        .replace(/^(?:\s*\[[^\]]+\])+\s*/, "")
        .replace(/\s*\[(?=(?:\d{3,4}p|[0-9a-f]{8}\])|[^\]]*(?:\b(?:HEVC|AVC|WEB-?DL|BluRay|x26[45]|AAC|FLAC)\b))[^\]]+\].*$/i, "")
        .replace(/\.(?=[\p{L}\d])|_/gu, " ")
        .trim()

    const technicalTags = /\s+(?:[\[(]?\d{3,4}p|WEB-?DL|WEBRip|BluRay|HEVC|x26[45])\b.*$/i
    const titleAndEpisode = stem.replace(technicalTags, "").trim()
    const ending = "(?:v\\d+)?(?:\\s*[\\[(].*)?$"
    const seasonEpisode = titleAndEpisode.match(new RegExp(
        "^(.*?)\\s+S(\\d{1,2})[ ._-]*E(\\d{1,4})" + ending,
        "i",
    ))
    const episode = titleAndEpisode.match(new RegExp(
        "^(.*?)(?:\\s+-\\s*|\\s+E(?:P(?:ISODE)?[ ._-]*)?\\s*)(\\d{1,4})" + ending,
        "i",
    ))
    const bareEpisode = titleAndEpisode.match(new RegExp("^(.*?)\\s+(\\d{2,3})" + ending, "i"))

    if (seasonEpisode) {
        const [, title, season, number] = seasonEpisode
        return { title: Number(season) > 1 ? `${title} Season ${Number(season)}` : title, episode: Number(number) || undefined }
    }
    const match = episode ?? bareEpisode
    if (match) return { title: match[1], episode: Number(match[2]) || undefined }

    return { title: titleAndEpisode.replace(/(?:\s*\[[^\]]+\])+\s*$/, "").trim() }
}
