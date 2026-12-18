// Influencer profile photo helpers.
// Photo browser mein hi chhoti ki jaati hai (160x160 JPEG, ~10 KB) aur data URL
// ke roop mein backend ko jaati hai — server par koi file nahi banti.

export const AVATAR_SIZE = 160;
export const AVATAR_MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB original
export const AVATAR_ACCEPT = "image/jpeg,image/png,image/webp";

const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];

function loadImage(file) {
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const img = new Image();

        img.onload = () => {
            URL.revokeObjectURL(url);
            resolve(img);
        };
        img.onerror = () => {
            URL.revokeObjectURL(url);
            reject(new Error("This file could not be read as an image."));
        };
        img.src = url;
    });
}

/**
 * File -> beech se square crop -> AVATAR_SIZE px JPEG data URL.
 * Galat type / bahut badi file par Error throw karta hai (message user ko dikhane layak).
 */
export async function fileToAvatarDataUrl(file) {
    if (!file) throw new Error("No file selected.");

    if (!ALLOWED_TYPES.includes(file.type)) {
        throw new Error("Please choose a JPG, PNG or WebP image.");
    }

    if (file.size > AVATAR_MAX_UPLOAD_BYTES) {
        throw new Error("Image is too large. Please choose one under 5 MB.");
    }

    const img = await loadImage(file);
    const side = Math.min(img.naturalWidth, img.naturalHeight);

    if (!side) throw new Error("This image looks empty.");

    const sx = (img.naturalWidth - side) / 2;
    const sy = (img.naturalHeight - side) / 2;

    const canvas = document.createElement("canvas");
    canvas.width = AVATAR_SIZE;
    canvas.height = AVATAR_SIZE;

    const ctx = canvas.getContext("2d");
    // Transparent PNG ka background kaala na ho
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, AVATAR_SIZE, AVATAR_SIZE);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, sx, sy, side, side, 0, 0, AVATAR_SIZE, AVATAR_SIZE);

    return canvas.toDataURL("image/jpeg", 0.85);
}

/** Sirf hamare format wale data URL ko <img src> mein use karo */
export function isSafeAvatar(value) {
    return typeof value === "string" && /^data:image\/(jpeg|png|webp);base64,/.test(value);
}
