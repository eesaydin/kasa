import { NextRequest, NextResponse } from "next/server";
import { AuthError, requireActiveAdmin } from "@/lib/server/firebase-admin";
import { createProductUploadKey, productImageExtensionForContentType, uploadObjectToR2 } from "@/lib/server/r2";

export const runtime = "nodejs";

const MAX_IMAGE_SIZE = 5 * 1024 * 1024;

const jsonError = (status: number, error: string) =>
  NextResponse.json({ error }, { status });

export async function POST(request: NextRequest) {
  try {
    await requireActiveAdmin(request.headers.get("authorization"));

    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return jsonError(400, "Image file is required");
    }

    if (!productImageExtensionForContentType(file.type)) {
      return jsonError(400, "Only JPEG, PNG and WebP images are supported");
    }

    if (file.size > MAX_IMAGE_SIZE) {
      return jsonError(400, "Image size must be less than 5MB");
    }

    const contentType = file.type;
    const key = createProductUploadKey(contentType);
    const body = new Uint8Array(await file.arrayBuffer());
    const uploaded = await uploadObjectToR2({ key, body, contentType });

    return NextResponse.json({
      url: uploaded.url,
      key: uploaded.key,
      contentType,
      size: file.size,
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return jsonError(error.status, error.message);
    }

    console.error("R2 upload error:", error);
    return jsonError(500, "Image upload failed");
  }
}
