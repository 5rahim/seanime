import { describe, expect, it } from "vitest"
import { getMissingEpisodeKey } from "./missing-episodes.atoms"

const episode = (id: number, episodeNumber: number, displayTitle: string) => ({
    baseAnime: { id },
    episodeNumber,
    displayTitle,
}) as any

describe("missing episode keys", () => {
    it("keeps regular episode keys stable", () => {
        expect(getMissingEpisodeKey(episode(1, 2, "Episode 2"))).toBe("1:2:Episode 2")
    })

    it("changes when a missing group grows", () => {
        expect(getMissingEpisodeKey(episode(1, 2, "Episode 2 & 1 more")))
            .not.toBe(getMissingEpisodeKey(episode(1, 2, "Episode 2 & 2 more")))
    })
})
