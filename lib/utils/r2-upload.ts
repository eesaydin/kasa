export type R2UploadResponse = {
  url: string;
  key: string;
  contentType: string;
  size: number;
};

export const MAX_PRODUCT_IMAGE_SIZE = 5 * 1024 * 1024;

const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export const validateProductImageFile = (file: File) => {
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    return "Sadece JPEG, PNG veya WebP formatında resim yükleyebilirsiniz";
  }

  if (file.size > MAX_PRODUCT_IMAGE_SIZE) {
    return "Resim boyutu 5MB'dan küçük olmalıdır";
  }

  return null;
};

export const uploadProductImageToR2 = async (file: File, token: string): Promise<R2UploadResponse> => {
  const formData = new FormData();
  formData.append("file", file);

  const response = await fetch("/api/r2/upload", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
    },
    body: formData,
  });

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(data?.error || "Resim yüklenemedi");
  }

  return data as R2UploadResponse;
};
