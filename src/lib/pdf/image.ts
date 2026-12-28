import { createClient } from "@/lib/supabase/client";

export interface LoadedPdfImage {
  dataUrl: string;
  format: "PNG" | "JPEG";
  width: number;
  height: number;
}

export interface PublicationBranding {
  publicationName: string;
  logoUrl: string | null;
}

/**
 * Loads an image (data URL or remote CORS URL such as Supabase Storage),
 * measures its natural pixel dimensions, and converts unsupported formats (like WebP)
 * to high-resolution PNG so jsPDF renders it sharply without distortion.
 */
export async function loadPdfImage(
  url: string | null | undefined
): Promise<LoadedPdfImage | null> {
  if (!url) return null;

  try {
    let rawDataUrl: string;
    let mimeType = "";

    if (url.startsWith("data:image/")) {
      rawDataUrl = url;
      const semi = url.indexOf(";");
      mimeType = semi > 5 ? url.slice(5, semi).toLowerCase() : "image/png";
    } else {
      const res = await fetch(url, { mode: "cors", cache: "no-cache" });
      if (!res.ok) return null;
      const blob = await res.blob();
      mimeType = (blob.type || "").toLowerCase();
      rawDataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(String(reader.result));
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
    }

    // Measure natural dimensions via Image element in the browser
    const imgEl = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = rawDataUrl;
    });

    const naturalW = imgEl.naturalWidth || imgEl.width || 1;
    const naturalH = imgEl.naturalHeight || imgEl.height || 1;

    // jsPDF natively handles PNG and JPEG; convert WebP/GIF/SVG/others to PNG
    const isJpeg = mimeType.includes("jpeg") || mimeType.includes("jpg");
    const isPng = mimeType.includes("png");

    if (isJpeg || isPng) {
      return {
        dataUrl: rawDataUrl,
        format: isJpeg ? "JPEG" : "PNG",
        width: naturalW,
        height: naturalH,
      };
    }

    // Render onto an offscreen canvas at full natural resolution for crisp output
    const canvas = document.createElement("canvas");
    canvas.width = naturalW;
    canvas.height = naturalH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(imgEl, 0, 0, naturalW, naturalH);
    return {
      dataUrl: canvas.toDataURL("image/png"),
      format: "PNG",
      width: naturalW,
      height: naturalH,
    };
  } catch {
    return null;
  }
}

/**
 * Fits an image proportionally inside (maxW x maxH) without cropping or stretching.
 */
export function fitImageInBox(
  img: Pick<LoadedPdfImage, "width" | "height">,
  maxW: number,
  maxH: number
): { w: number; h: number } {
  if (!img.width || !img.height) {
    return { w: maxW, h: maxH };
  }
  const ratio = img.width / img.height;
  let w = maxW;
  let h = w / ratio;
  if (h > maxH) {
    h = maxH;
    w = h * ratio;
  }
  return { w, h };
}

/**
 * Fetches the official publication name & logo URL from Supabase publication_settings.
 */
export async function fetchPublicationBranding(): Promise<PublicationBranding> {
  try {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return { publicationName: "Book Management System", logoUrl: null };
    }
    const { data, error } = await supabase
      .from("publication_settings")
      .select("publication_name, logo_url")
      .eq("owner_id", user.id)
      .maybeSingle();

    if (error || !data) {
      return { publicationName: "Book Management System", logoUrl: null };
    }
    return {
      publicationName: data.publication_name || "Book Management System",
      logoUrl: data.logo_url || null,
    };
  } catch {
    return { publicationName: "Book Management System", logoUrl: null };
  }
}
