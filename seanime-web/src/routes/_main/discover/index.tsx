import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

export const discoverTabSchema = z.enum(["anime", "donghua", "studios", "schedule", "manga"])
export type DiscoverTab = z.infer<typeof discoverTabSchema>

const searchSchema = z.object({
    type: discoverTabSchema.optional(),
})

export const Route = createFileRoute("/_main/discover/")({
    validateSearch: searchSchema,
})
