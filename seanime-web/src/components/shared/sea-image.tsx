import { HIDE_IMAGES } from "@/types/constants"
import { getImageUrl } from "@/lib/server/assets"
import React, { forwardRef, useCallback, useEffect, useRef, useState } from "react"

type ImageProps = React.ImgHTMLAttributes<HTMLImageElement> & {
    fill?: boolean
    priority?: boolean
    overrideSrc?: string
    quality?: number | string
    placeholder?: string
    blurDataURL?: string
    sizes?: string
    allowGif?: boolean
    resizeWidth?: number
    resizeHeight?: number
}

export const SeaImage = forwardRef<HTMLImageElement, ImageProps & { isExternal?: boolean }>(
    ({ isExternal, fill, priority, quality, placeholder, sizes, allowGif, resizeWidth, resizeHeight, ...props }, ref) => {
        const [hasError, setHasError] = useState(false)
        const imageRef = useRef<HTMLImageElement | null>(null)
        const [measuredSize, setMeasuredSize] = useState<{ width: number; height: number } | null>(null)

        const isExternalSrc = typeof props.src === "string" && /^https?:\/\//i.test(props.src)
        const shouldMeasure = !HIDE_IMAGES && isExternalSrc && (!!fill || props.width != null || props.height != null)

        useEffect(() => {
            setHasError(false)
        }, [props.src])

        useEffect(() => {
            if (!shouldMeasure) {
                setMeasuredSize(null)
                return
            }
            const element = imageRef.current
            if (!element) return

            let frame: number | null = null
            const update = () => {
                if (frame !== null) return
                frame = window.requestAnimationFrame(() => {
                    frame = null
                    const rect = element.getBoundingClientRect()
                    if (rect.width < 1 || rect.height < 1) return
                    const dpr = Math.min(window.devicePixelRatio || 1, 3)
                    const width = Math.min(1024, Math.max(64, Math.round((rect.width * dpr) / 32) * 32))
                    const height = Math.min(1024, Math.max(64, Math.round((rect.height * dpr) / 32) * 32))
                    setMeasuredSize(prev => prev?.width === width && prev?.height === height ? prev : { width, height })
                })
            }

            update()
            const observer = new ResizeObserver(update)
            observer.observe(element)
            return () => {
                observer.disconnect()
                if (frame !== null) window.cancelAnimationFrame(frame)
            }
        }, [shouldMeasure, props.src])

        const setImageRef = useCallback((node: HTMLImageElement | null) => {
            imageRef.current = node
            if (typeof ref === "function") {
                ref(node)
            } else if (ref) {
                (ref as React.MutableRefObject<HTMLImageElement | null>).current = node
            }
        }, [ref])

        if (HIDE_IMAGES) {
            return <Image
                ref={setImageRef}
                {...props}
                src="/no-cover.png"
                className={props.className}
                alt={props.alt || "cover"}
                fill={fill}
            />
        }

        const blocked = isExternal && props.src && typeof props.src === "string" && !(
            props.src.endsWith(".png")
            || props.src.endsWith(".jpg")
            || props.src.endsWith(".jpeg")
            || props.src.endsWith(".avif")
            || props.src.endsWith(".webp")
            || props.src.endsWith(".ico")
            || (allowGif && props.src.endsWith(".gif"))
        )

        const resolvedSrc = typeof props.src === "string"
            ? getImageUrl(props.src, {
                width: resizeWidth ?? measuredSize?.width,
                height: resizeHeight ?? measuredSize?.height,
            })
            : props.src
        const isProxied = typeof resolvedSrc === "string" && resolvedSrc.includes("/api/v1/image-proxy")
        const effectiveOverride = (blocked || hasError) ? "/no-cover.png" : props.overrideSrc

        function handleError() {
            setHasError(true)
            console.warn(`Error loading image ${props.src}`)
        }

        return <Image
            ref={setImageRef}
            {...props}
            src={resolvedSrc || ""}
            alt={props.alt || ""}
            fill={fill}
            priority={priority}
            placeholder={placeholder}
            overrideSrc={effectiveOverride}
            crossOrigin={isProxied ? "anonymous" : undefined}
            onError={handleError}
        />
    },
)

SeaImage.displayName = "SeaImage"

interface _ImageProps extends React.ImgHTMLAttributes<HTMLImageElement> {
    src: string | any
    alt: string
    width?: number | string
    height?: number | string
    fill?: boolean
    quality?: number | string
    priority?: boolean
    loader?: any
    placeholder?: string
    blurDataURL?: string
    unoptimized?: boolean
    onLoadingComplete?: (img: HTMLImageElement) => void
    layout?: string
    objectFit?: string
    overrideSrc?: string
}

const Image = forwardRef<HTMLImageElement, _ImageProps>((
    {
        src,
        alt,
        width,
        height,
        fill,
        style,
        className,
        quality,
        priority,
        loader,
        placeholder,
        blurDataURL,
        unoptimized,
        onLoadingComplete,
        layout,
        objectFit,
        overrideSrc,
        onLoad,
        ...props
    },
    ref,
) => {
    const [isLoaded, setIsLoaded] = useState(false)
    const previousImageSrc = useRef<string | undefined>(undefined)

    const isStaticImport = typeof src === "object" && src !== null && "src" in src
    const imageSrc = overrideSrc || (isStaticImport ? src.src : src)

    const staticBlur = isStaticImport ? src.blurDataURL : undefined

    useEffect(() => {
        const previous = previousImageSrc.current
        const next = typeof imageSrc === "string" ? imageSrc : undefined
        previousImageSrc.current = next
        if (previous && next && previous.split("?")[0] === next.split("?")[0]) {
            return
        }
        setIsLoaded(false)
    }, [imageSrc])

    const blurUrl = (placeholder && placeholder !== "blur" && placeholder !== "empty")
        ? placeholder
        : (placeholder === "blur" ? (blurDataURL || staticBlur) : undefined)

    const fillStyle: React.CSSProperties = fill ? {
        position: "absolute",
        height: "100%",
        width: "100%",
        left: 0,
        top: 0,
        right: 0,
        bottom: 0,
        color: "transparent",
    } : {}

    const placeholderStyle: React.CSSProperties = (blurUrl && !isLoaded) ? {
        backgroundImage: `url("${blurUrl}")`,
        backgroundSize: objectFit === "contain" ? "contain" : "cover",
        backgroundPosition: "center",
        backgroundRepeat: "no-repeat",
    } : {}

    const imageWidth = fill ? undefined : (width || (isStaticImport ? src.width : undefined))
    const imageHeight = fill ? undefined : (height || (isStaticImport ? src.height : undefined))

    return (
        <img
            ref={ref}
            src={imageSrc}
            alt={alt}
            width={imageWidth}
            height={imageHeight}
            decoding="async"
            loading={priority ? "eager" : "lazy"}
            className={className}
            style={{
                ...fillStyle,
                ...placeholderStyle,
                ...(objectFit ? { objectFit: objectFit as any } : {}),
                ...style,
            }}
            onLoad={(e) => {
                setIsLoaded(true)
                onLoad?.(e)
            }}
            {...props}
        />
    )
})

Image.displayName = "Image"
