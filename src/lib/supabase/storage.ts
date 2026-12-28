"use client";

import { createClient } from "./client";

const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export async function uploadPublicAsset(
  bucket: "publication-assets" | "book-covers",
  file: File,
  folder: string
): Promise<string> {
  if (!file.type || !file.type.startsWith("image/")) {
    throw new Error("Please select a valid image file (PNG, JPG, WebP, etc.).");
  }
  if (file.size > MAX_IMAGE_SIZE_BYTES) {
    throw new Error("Image size must be 5 MB or smaller.");
  }

  const supabase = createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    throw new Error("You must be signed in to upload images.");
  }

  const rawExt = file.name.split(".").pop()?.toLowerCase() || "png";
  const ext = rawExt.replace(/[^a-z0-9]/g, "") || "png";
  const safeFolder = folder.replace(/[^a-zA-Z0-9_-]/g, "") || "assets";
  // Prefix with user.id to satisfy strict per-user Storage RLS policies
  const safeName = `${user.id}/${safeFolder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

  const { error } = await supabase.storage.from(bucket).upload(safeName, file, {
    cacheControl: "3600",
    upsert: true,
    contentType: file.type,
  });

  if (error) {
    throw new Error(`Upload failed: ${error.message}`);
  }

  const { data } = supabase.storage.from(bucket).getPublicUrl(safeName);
  return data.publicUrl;
}
