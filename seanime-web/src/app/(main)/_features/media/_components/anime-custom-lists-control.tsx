import {
    useGetAnilistCustomLists,
    useGetRawAnimeCollection,
    useUpdateAnilistCustomLists,
} from "@/api/hooks/anilist.hooks"
import {
    buildCustomListsMutationPayload,
    getMediaCustomLists,
    mergeCustomListNames,
} from "@/app/(main)/_features/media/_lib/custom-lists"
import { useCurrentUser } from "@/app/(main)/_hooks/use-server-status"
import { Badge } from "@/components/ui/badge"
import { Button, ButtonProps } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { LoadingSpinner } from "@/components/ui/loading-spinner"
import { Popover } from "@/components/ui/popover"
import React from "react"
import { LuChevronDown, LuListPlus } from "react-icons/lu"
import { toast } from "sonner"

type AnimeCustomListsState = {
    enabled: boolean
    allCustomLists: string[]
    selectedLists: string[]
    isLoading: boolean
    isPending: boolean
    toggleList: (listName: string) => void
}

function useAnimeCustomListsState(mediaId: number | undefined, hasExistingEntry: boolean): AnimeCustomListsState {
    const user = useCurrentUser()
    const enabled = Boolean(user && !user.isSimulated && mediaId)

    const { data: viewerCustomLists, isLoading: isLoadingViewer } = useGetAnilistCustomLists(enabled)
    const { data: rawCollection, isLoading: isLoadingCollection } = useGetRawAnimeCollection()
    const { mutate: updateCustomLists, isPending } = useUpdateAnilistCustomLists(mediaId, "anime")

    const allCustomLists = React.useMemo(
        () => mergeCustomListNames(viewerCustomLists?.anime, rawCollection),
        [viewerCustomLists?.anime, rawCollection],
    )

    const serverSelectedLists = React.useMemo(
        () => getMediaCustomLists(rawCollection, mediaId),
        [rawCollection, mediaId],
    )

    const [optimisticLists, setOptimisticLists] = React.useState<string[] | null>(null)

    React.useEffect(() => {
        setOptimisticLists(null)
    }, [mediaId, serverSelectedLists])

    const selectedLists = optimisticLists ?? serverSelectedLists

    const toggleList = React.useCallback((listName: string) => {
        if (!mediaId || isPending) return

        const current = optimisticLists ?? serverSelectedLists
        const {
            nextLists,
            added,
            autoAddedToPlanning,
            payload,
        } = buildCustomListsMutationPayload({
            mediaId,
            currentLists: current,
            listName,
            hasExistingEntry,
            type: "anime",
        })

        setOptimisticLists(nextLists)

        updateCustomLists(payload, {
            onSuccess: () => {
                if (autoAddedToPlanning) {
                    toast.success(`Added to Planning & "${listName}"`)
                } else if (added) {
                    toast.success(`Added to "${listName}"`)
                } else {
                    toast.success(`Removed from "${listName}"`)
                }
            },
            onError: () => {
                setOptimisticLists(null)
            },
        })
    }, [mediaId, isPending, optimisticLists, serverSelectedLists, hasExistingEntry, updateCustomLists])

    return {
        enabled,
        allCustomLists,
        selectedLists,
        isLoading: isLoadingViewer || isLoadingCollection,
        isPending,
        toggleList,
    }
}

export function AnimeCustomListsDropdown(props: {
    mediaId: number
    hasExistingEntry: boolean
    size?: ButtonProps["size"]
}) {
    const { mediaId, hasExistingEntry, size = "md" } = props
    const {
        enabled,
        allCustomLists,
        selectedLists,
        isLoading,
        isPending,
        toggleList,
    } = useAnimeCustomListsState(mediaId, hasExistingEntry)

    if (!enabled) return null

    const assignedLabel = selectedLists.length > 0 ? selectedLists.join(", ") : undefined

    return (
        <Popover
            align="start"
            className="w-64 p-3"
            trigger={
                <Button
                    data-anime-custom-lists-dropdown-button
                    intent={selectedLists.length > 0 ? "primary-subtle" : "gray-subtle"}
                    size={size}
                    rounded
                    leftIcon={<LuListPlus className="text-base" />}
                    rightIcon={<LuChevronDown className="text-sm opacity-75" />}
                    loading={isPending}
                    title={assignedLabel}
                >
                    <span>Custom Lists</span>
                    {selectedLists.length > 0 && (
                        <Badge size="sm" intent="primary-solid" className="ml-0.5 px-1.5 min-w-5">
                            {selectedLists.length}
                        </Badge>
                    )}
                </Button>
            }
        >
            <div className="space-y-2.5" data-anime-custom-lists-popover>
                <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold uppercase tracking-wider text-[--muted]">
                        AniList Custom Lists
                    </p>
                    {isPending && <span className="text-xs text-[--muted]">Saving...</span>}
                </div>

                {!hasExistingEntry && allCustomLists.length > 0 && (
                    <p className="text-xs text-[--muted]">
                        Checking a list adds this show as Planning.
                    </p>
                )}

                {isLoading && allCustomLists.length === 0 ? (
                    <div className="py-2 flex justify-center">
                        <LoadingSpinner className="w-5 h-5" />
                    </div>
                ) : allCustomLists.length === 0 ? (
                    <p className="text-sm text-[--muted] py-1">
                        No custom lists found on AniList.
                    </p>
                ) : (
                    <div className="flex flex-col gap-1 max-h-60 overflow-y-auto pr-1">
                        {allCustomLists.map(name => (
                            <Checkbox
                                key={name}
                                label={name}
                                value={selectedLists.includes(name)}
                                disabled={isPending}
                                onValueChange={() => toggleList(name)}
                                containerClass="w-full py-1 px-1.5 rounded-md hover:bg-[--subtle] cursor-pointer"
                                labelClass="text-sm cursor-pointer flex-1 truncate"
                            />
                        ))}
                    </div>
                )}
            </div>
        </Popover>
    )
}

export function AnimeCustomListsSection(props: {
    mediaId: number
    hasExistingEntry: boolean
}) {
    const { mediaId, hasExistingEntry } = props
    const {
        enabled,
        allCustomLists,
        selectedLists,
        isPending,
        toggleList,
    } = useAnimeCustomListsState(mediaId, hasExistingEntry)

    if (!enabled || allCustomLists.length === 0) return null

    return (
        <div className="space-y-2 pt-1 border-t border-[--border]" data-anime-custom-lists-modal-section>
            <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium text-[--foreground]">Custom Lists</span>
                {isPending && <span className="text-xs text-[--muted]">Saving...</span>}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-36 overflow-y-auto pr-1">
                {allCustomLists.map(name => (
                    <Checkbox
                        key={name}
                        label={name}
                        size="sm"
                        value={selectedLists.includes(name)}
                        disabled={isPending}
                        onValueChange={() => toggleList(name)}
                        containerClass="py-1 px-1.5 rounded-md hover:bg-[--subtle] cursor-pointer"
                        labelClass="text-sm cursor-pointer truncate"
                    />
                ))}
            </div>
        </div>
    )
}
