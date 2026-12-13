import { LuffyError } from "@/components/shared/luffy-error"
import { cn } from "@/components/ui/core/styling"
import { Skeleton } from "@/components/ui/skeleton"
import React from "react"

const gridClass = cn(
    "grid grid-cols-2 min-[768px]:grid-cols-3 min-[1080px]:grid-cols-4 min-[1320px]:grid-cols-5 min-[1750px]:grid-cols-6 min-[1850px]:grid-cols-7 min-[2000px]:grid-cols-8 gap-4",
)
const gridClassMax7 = cn(
    "grid grid-cols-2 min-[768px]:grid-cols-3 min-[1080px]:grid-cols-4 min-[1320px]:grid-cols-5 min-[1750px]:grid-cols-6 min-[1850px]:grid-cols-7 min-[2000px]:grid-cols-7 gap-4",
)
const gridClassMax6 = cn(
    "grid grid-cols-2 min-[768px]:grid-cols-3 min-[1080px]:grid-cols-4 min-[1320px]:grid-cols-5 min-[1750px]:grid-cols-6 min-[1850px]:grid-cols-6 min-[2000px]:grid-cols-6 gap-4",
)
const gridClassMax5 = cn(
    "grid grid-cols-2 min-[768px]:grid-cols-3 min-[1080px]:grid-cols-4 min-[1320px]:grid-cols-5 min-[1750px]:grid-cols-5 min-[1850px]:grid-cols-5 min-[2000px]:grid-cols-5 gap-4",
)
const gridClassMax4 = cn(
    "grid grid-cols-2 min-[768px]:grid-cols-3 min-[1080px]:grid-cols-4 min-[1320px]:grid-cols-4 min-[1750px]:grid-cols-4 min-[1850px]:grid-cols-4 min-[2000px]:grid-cols-4 gap-4",
)

type MediaCardGridProps = {
    children?: React.ReactNode
    maxCol?: number
} & React.HTMLAttributes<HTMLDivElement>

export function MediaCardGrid(props: MediaCardGridProps) {

    const {
        children,
        maxCol = 8,
        ...rest
    } = props

    if (React.Children.toArray(children).length === 0) {
        return <LuffyError title={null}>
            <p>Nothing to see</p>
        </LuffyError>
    }

    return (
        <>
            <div
                data-media-card-grid
                className={cn(
                    maxCol === 7 ? gridClassMax7 : maxCol === 6 ? gridClassMax6 : maxCol === 5 ? gridClassMax5 : maxCol === 4
                        ? gridClassMax4
                        : gridClass,
                )}
                {...rest}
            >
                {children}
            </div>
        </>
    )
}

type MediaCardLazyGridProps = {
    children: React.ReactNode
    itemCount: number
    containerRef?: React.RefObject<HTMLElement | null>
    maxCol?: number
} & React.HTMLAttributes<HTMLDivElement>;

export function MediaCardLazyGrid({
    children,
    itemCount,
    ...rest
}: MediaCardLazyGridProps) {
    if (itemCount === 0) {
        return <LuffyError title={null}>
            <p>Nothing to see</p>
        </LuffyError>
    }

    if (itemCount <= 48) {
        return (
            <MediaCardGrid {...rest}>
                {children}
            </MediaCardGrid>
        )
    }

    return (
        <MediaCardLazyGridRenderer itemCount={itemCount} {...rest}>
            {children}
        </MediaCardLazyGridRenderer>
    )
}

const colClasses = [
    { min: 0, cols: 2 },
    { min: 768, cols: 3 },
    { min: 1080, cols: 4 },
    { min: 1320, cols: 5 },
    { min: 1750, cols: 6 },
    { min: 1850, cols: 7 },
    { min: 2000, cols: 8 },
]

export function MediaCardLazyGridRenderer({
    children,
    itemCount,
    maxCol = 8,
    ...rest
}: MediaCardLazyGridProps) {
    const _colClasses = React.useMemo(
        () => colClasses.map(n => ({ min: n.min, cols: n.cols > maxCol ? maxCol : n.cols })),
        [maxCol],
    )

    // Determine initial columns from the largest matching breakpoint.
    const initialColumns = React.useMemo(() => {
        const width = typeof window !== "undefined" ? window.innerWidth : 1920
        let cols = 2
        for (const c of _colClasses) {
            if (width >= c.min) {
                cols = c.cols
            }
        }
        return cols
    }, [_colClasses])

    const [visibleIndices, setVisibleIndices] = React.useState<Set<number>>(() =>
        new Set(Array.from(Array(Math.min(initialColumns * 2, itemCount)).keys())),
    )
    const itemHeightsRef = React.useRef<Map<string, number>>(new Map())
    const gridRef = React.useRef<HTMLDivElement>(null)
    const itemRefs = React.useRef<(HTMLDivElement | null)[]>([])
    const observerRef = React.useRef<IntersectionObserver | null>(null)

    // Keep previously visible items mounted when itemCount changes (e.g. Load more or filtering)
    // instead of resetting the entire grid to skeletons.
    React.useEffect(() => {
        itemRefs.current.length = itemCount
        setVisibleIndices(prev => {
            let changed = false
            const next = new Set<number>()
            const minAlwaysVisible = Math.min(initialColumns, itemCount)
            for (let i = 0; i < minAlwaysVisible; i++) {
                next.add(i)
                if (!prev.has(i)) changed = true
            }
            prev.forEach(idx => {
                if (idx >= 0 && idx < itemCount) {
                    next.add(idx)
                } else {
                    changed = true
                }
            })
            return changed || next.size !== prev.size ? next : prev
        })
    }, [initialColumns, itemCount])

    // Intersection Observer to track which items become visible (batched per callback)
    React.useEffect(() => {
        if (!gridRef.current) return

        const observerOptions = {
            root: null,
            rootMargin: "900px 0px",
            threshold: 0,
        }

        const keepRevealedMounted = itemCount <= 300

        observerRef.current = new IntersectionObserver((entries) => {
            setVisibleIndices(prev => {
                let updated: Set<number> | null = null
                for (const entry of entries) {
                    const index = parseInt(entry.target.getAttribute("data-index") ?? "-1", 10)
                    if (index < 0) continue

                    if (entry.isIntersecting) {
                        if (!prev.has(index)) {
                            if (!updated) updated = new Set(prev)
                            updated.add(index)
                        }
                    } else if (!keepRevealedMounted && index >= initialColumns) {
                        if (prev.has(index)) {
                            if (!updated) updated = new Set(prev)
                            updated.delete(index)
                        }
                    }
                }
                return updated ?? prev
            })
        }, observerOptions)

        // Observe all current items
        for (let i = 0; i < itemCount; i++) {
            const ref = itemRefs.current[i]
            if (ref) observerRef.current.observe(ref)
        }

        return () => {
            observerRef.current?.disconnect()
        }
    }, [itemCount, initialColumns])

    // Store measured item height without forcing synchronous layout reads or re-renders
    const scheduleItemHeightMeasure = React.useCallback((itemKey: string, el: HTMLDivElement | null) => {
        if (!el || itemHeightsRef.current.has(itemKey) || typeof window === "undefined") return
        window.requestAnimationFrame(() => {
            const height = el.offsetHeight
            if (height > 0) {
                itemHeightsRef.current.set(itemKey, height)
            }
        })
    }, [])

    return (
        <div data-media-card-lazy-grid-renderer {...rest}>
            <div
                data-media-card-lazy-grid className={cn(
                maxCol === 7 ? gridClassMax7 : maxCol === 6 ? gridClassMax6 : maxCol === 5 ? gridClassMax5 : maxCol === 4 ? gridClassMax4 : gridClass,
            )} ref={gridRef}
            >
                {React.Children.map(children, (child, index) => {
                    const element = React.isValidElement(child) ? child : null
                    const elementProps = element?.props as Record<string, any> | undefined
                    const itemKey = element?.key != null ? String(element.key) : String(index)
                    const mediaId = elementProps?.media?.id ?? elementProps?.["data-media-id"]
                    const isVisible = visibleIndices.has(index)
                    const storedHeight = itemHeightsRef.current.get(itemKey)

                    return (
                        <div
                            data-media-card-lazy-grid-item
                            data-media-id={mediaId != null ? String(mediaId) : undefined}
                            ref={el => { itemRefs.current[index] = el }}
                            data-index={index}
                            key={itemKey}
                        >
                            {isVisible ? (
                                <div
                                    data-media-card-lazy-grid-item-content
                                    ref={el => scheduleItemHeightMeasure(itemKey, el)}
                                >
                                    {child}
                                </div>
                            ) : (
                                <Skeleton
                                    data-media-card-lazy-grid-item-skeleton
                                    className="w-full"
                                    style={{
                                        height: storedHeight || "300px",
                                    }}
                                ></Skeleton>
                            )}
                        </div>
                    )
                })}
            </div>
        </div>
    )
}
