import { randomUUID } from "node:crypto";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

type UploadObjectInput = {
  key: string;
  body: Uint8Array;
  contentType: string;
  cacheControl?: string;
};

const PRODUCT_IMAGE_EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

let r2Client: S3Client | null = null;

const requiredEnv = (name: string) => {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is required`);
  }

  return value;
};

const trimTrailingSlash = (value: string) => value.replace(/\/+$/, "");

export const getR2Config = () => {
  const accountId = requiredEnv("R2_ACCOUNT_ID");

  return {
    accountId,
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    accessKeyId: requiredEnv("R2_ACCESS_KEY_ID"),
    secretAccessKey: requiredEnv("R2_SECRET_ACCESS_KEY"),
    bucketName: requiredEnv("R2_BUCKET_NAME"),
    publicBaseUrl: trimTrailingSlash(requiredEnv("R2_PUBLIC_BASE_URL")),
  };
};

export const getR2Client = () => {
  if (r2Client) {
    return r2Client;
  }

  const config = getR2Config();

  r2Client = new S3Client({
    region: "auto",
    endpoint: config.endpoint,
    forcePathStyle: true,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  });

  return r2Client;
};

export const productImageExtensionForContentType = (contentType: string) =>
  PRODUCT_IMAGE_EXTENSIONS[contentType];

export const buildR2PublicUrl = (key: string) => {
  const { publicBaseUrl } = getR2Config();
  return `${publicBaseUrl}/${key.split("/").map(encodeURIComponent).join("/")}`;
};

export const createProductUploadKey = (contentType: string) => {
  const extension = productImageExtensionForContentType(contentType);
  if (!extension) {
    throw new Error(`Unsupported content type: ${contentType}`);
  }

  return `products/catalog/${randomUUID()}.${extension}`;
};

export const uploadObjectToR2 = async ({
  key,
  body,
  contentType,
  cacheControl = "public, max-age=31536000, immutable",
}: UploadObjectInput) => {
  const config = getR2Config();

  await getR2Client().send(
    new PutObjectCommand({
      Bucket: config.bucketName,
      Key: key,
      Body: body,
      ContentType: contentType,
      ContentLength: body.byteLength,
      CacheControl: cacheControl,
    })
  );

  return {
    key,
    url: buildR2PublicUrl(key),
  };
};
