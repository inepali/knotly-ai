// src/components/dashboard/avatar-upload.ts — shared by the admin sidebar AccountBlock and the
// couple/vendor dashboard header: square-crop and shrink a picked photo before it's uploaded.

const SIZE = 512; // photos are cropped square and shrunk here, so uploads stay small

/** Square-crop and shrink an image file to a JPEG blob. Throws if the browser can't read it. */
export async function shrinkAvatar(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = Math.min(SIZE, side);
  canvas.getContext("2d")!.drawImage(
    bitmap,
    (bitmap.width - side) / 2,
    (bitmap.height - side) / 2,
    side,
    side,
    0,
    0,
    canvas.width,
    canvas.height
  );
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("encode"))), "image/jpeg", 0.85)
  );
}

/** Shrink the file and wrap it in the FormData the avatar upload actions expect. */
export async function avatarFormData(file: File): Promise<FormData> {
  const blob = await shrinkAvatar(file);
  const form = new FormData();
  form.set("avatar", new File([blob], "avatar.jpg", { type: "image/jpeg" }));
  return form;
}

export const AVATAR_ACCEPT = "image/jpeg,image/png,image/webp";
export const AVATAR_READ_ERROR = "We couldn't read that photo. Try a JPG, PNG or WebP.";
