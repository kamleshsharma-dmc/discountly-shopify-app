
import { z } from "zod";

const AVATAR_DATA_URL = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

export const influencerSchema = z.object({
    name: z
        .string()
        .trim()
        .min(2, "Name must be at least 2 characters.")
        .max(50, "Name cannot exceed 50 characters.")
        .regex(
            /^[\p{L}\p{M} .'-]+$/u,
            "Name contains invalid characters."
        ),

    email: z
        .string()
        .trim()
        .email("Please enter a valid email address.")
        .max(254, "Email is too long.")
        .transform((value) => value.toLowerCase()),

    contactNumber: z
        .string()
        .trim()
        .regex(
            /^\+?[0-9\s().-]+$/,
            "Please enter a valid contact number."
        )
        .refine((value) => {
            const digits = value.replace(/\D/g, "");
            return digits.length >= 7 && digits.length <= 15;
        }, "Contact number must contain 7 to 15 digits."),

    status: z.enum(["Active", "Inactive"]).optional(),

    // Profile fields (blueprint: social platform, handle, profile URL, notes)
    platform: z.string().trim().max(40, "Platform is too long.").optional().default(""),
    handle: z
        .string()
        .trim()
        .max(60, "Handle is too long.")
        .transform((value) => value.replace(/^@/, ""))
        .optional()
        .default(""),
    profileUrl: z
        .string()
        .trim()
        .max(300, "Profile URL is too long.")
        .refine((value) => !value || /^https?:\/\//i.test(value), "Profile URL must start with http:// or https://")
        .optional()
        .default(""),
    notes: z.string().trim().max(2000, "Notes are too long.").optional().default(""),

    // Profile photo: browser se resize hokar aaya data URL. SVG allowed nahi (script ho sakti hai).
    avatar: z
        .string()
        .max(200_000, "Profile photo is too large.")
        .refine(
            (value) => !value || AVATAR_DATA_URL.test(value),
            "Profile photo must be a JPEG, PNG or WebP image."
        )
        .optional()
        .default(""),
});
