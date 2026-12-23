import QRCode from "qrcode";

export function buildUpiUri(params: {
  upiId: string;
  payeeName: string;
  amount?: number;
  note?: string;
}): string {
  const query = new URLSearchParams();
  query.set("pa", params.upiId.trim());
  query.set("pn", params.payeeName.trim() || "Lalit Publication");
  if (params.amount && params.amount > 0) {
    query.set("am", params.amount.toFixed(2));
  }
  query.set("cu", "INR");
  if (params.note) {
    query.set("tn", params.note.slice(0, 50));
  }
  return `upi://pay?${query.toString()}`;
}

export async function generateQrDataUrl(text: string): Promise<string | null> {
  if (!text.trim()) return null;
  try {
    return await QRCode.toDataURL(text, {
      width: 240,
      margin: 1,
      color: {
        dark: "#0F172A",
        light: "#FFFFFF",
      },
      errorCorrectionLevel: "M",
    });
  } catch {
    return null;
  }
}
