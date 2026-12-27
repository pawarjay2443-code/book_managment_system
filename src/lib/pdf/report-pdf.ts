import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { formatDate } from "@/lib/format";
import { fetchPublicationBranding, fitImageInBox, loadPdfImage } from "./image";

export async function downloadTableReportPdf(options: {
  title: string;
  subtitle?: string;
  publicationName?: string;
  logoUrl?: string | null;
  headers: string[];
  rows: Array<Array<string | number>>;
  summaryLines?: Array<[string, string]>;
  filename: string;
}) {
  // Resolve official publication name & logo from Supabase when not explicitly provided
  const branding =
    options.logoUrl !== undefined && options.publicationName
      ? { publicationName: options.publicationName, logoUrl: options.logoUrl }
      : await fetchPublicationBranding();

  const publicationName = options.publicationName || branding.publicationName || "Lalit Publication";
  const logoUrl = options.logoUrl !== undefined ? options.logoUrl : branding.logoUrl;
  const loadedLogo = await loadPdfImage(logoUrl);

  const doc = new jsPDF({
    orientation: options.headers.length > 6 ? "landscape" : "portrait",
    unit: "mm",
    format: "a4",
  });

  const primaryBlue: [number, number, number] = [37, 99, 235];
  const navy: [number, number, number] = [15, 23, 42];
  const slate: [number, number, number] = [71, 85, 105];
  const muted: [number, number, number] = [148, 163, 184];
  const borderGrey: [number, number, number] = [226, 232, 240];
  const margin = 14;
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const generatedLabel = `Generated: ${formatDate(new Date().toISOString())}`;

  // First-page full header
  const drawFirstPageHeader = (): number => {
    doc.setFillColor(...primaryBlue);
    doc.rect(0, 0, pageWidth, 4, "F");

    let textX = margin;
    let logoBottomY = 10;

    if (loadedLogo) {
      const fitted = fitImageInBox(loadedLogo, 28, 18);
      const logoY = 9 + (18 - fitted.h) / 2;
      try {
        doc.addImage(
          loadedLogo.dataUrl,
          loadedLogo.format,
          margin,
          logoY,
          fitted.w,
          fitted.h,
          undefined,
          "SLOW"
        );
        textX = margin + fitted.w + 5;
        logoBottomY = Math.max(logoBottomY, logoY + fitted.h);
      } catch {
        textX = margin;
      }
    }

    // Publication name + report title + subtitle
    doc.setTextColor(...navy);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(15);
    doc.text(publicationName, textX, 14.5);

    doc.setTextColor(...primaryBlue);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11.5);
    doc.text(options.title, textX, 20.5);

    doc.setTextColor(...slate);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.2);
    const maxSubWidth = pageWidth - textX - margin - 38;
    if (options.subtitle) {
      const subLines = doc.splitTextToSize(options.subtitle, Math.max(maxSubWidth, 60));
      doc.text(subLines.slice(0, 2), textX, 25.5);
      logoBottomY = Math.max(logoBottomY, 25.5 + (Math.min(subLines.length, 2) - 1) * 3.8);
    }

    // Right-aligned generation date badge
    doc.setTextColor(...slate);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.8);
    doc.text(generatedLabel, pageWidth - margin, 14.5, { align: "right" });

    const dividerY = Math.max(logoBottomY + 4, 30);
    doc.setDrawColor(...borderGrey);
    doc.setLineWidth(0.4);
    doc.line(margin, dividerY, pageWidth - margin, dividerY);

    return dividerY + 5;
  };

  // Compact repeating header for additional pages (page 2+)
  const drawContinuationHeader = () => {
    doc.setFillColor(...primaryBlue);
    doc.rect(0, 0, pageWidth, 3, "F");

    let textX = margin;
    if (loadedLogo) {
      const fitted = fitImageInBox(loadedLogo, 18, 11);
      const logoY = 5.5 + (11 - fitted.h) / 2;
      try {
        doc.addImage(
          loadedLogo.dataUrl,
          loadedLogo.format,
          margin,
          logoY,
          fitted.w,
          fitted.h,
          undefined,
          "SLOW"
        );
        textX = margin + fitted.w + 3.5;
      } catch {
        textX = margin;
      }
    }

    doc.setTextColor(...navy);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.text(publicationName, textX, 10);

    doc.setTextColor(...primaryBlue);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.text(options.title, textX, 14.5);

    doc.setTextColor(...slate);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.text(generatedLabel, pageWidth - margin, 10, { align: "right" });

    doc.setDrawColor(...borderGrey);
    doc.setLineWidth(0.3);
    doc.line(margin, 18.5, pageWidth - margin, 18.5);
  };

  let startY = drawFirstPageHeader();

  if (options.summaryLines && options.summaryLines.length > 0) {
    doc.setFillColor(239, 246, 255);
    const cols = Math.min(options.summaryLines.length, 3);
    const boxH = Math.ceil(options.summaryLines.length / 3) * 8 + 4;
    doc.roundedRect(margin, startY, pageWidth - margin * 2, boxH, 1.5, 1.5, "F");
    const colW = (pageWidth - margin * 2 - 8) / cols;
    options.summaryLines.forEach(([k, v], i) => {
      const col = i % 3;
      const row = Math.floor(i / 3);
      const x = margin + 4 + col * colW;
      const y = startY + 7 + row * 8;
      doc.setFont("helvetica", "normal");
      doc.setTextColor(...slate);
      doc.setFontSize(7.5);
      doc.text(`${k}: `, x, y);
      doc.setFont("helvetica", "bold");
      doc.setTextColor(...navy);
      doc.text(v, x + doc.getTextWidth(`${k}: `) + 1, y);
    });
    startY += boxH + 5;
  }

  autoTable(doc, {
    startY,
    // margin.top applies ONLY to continuation pages (page 2+), keeping clear of repeated header
    margin: { top: 23, left: margin, right: margin, bottom: 14 },
    head: [options.headers],
    body: options.rows,
    theme: "grid",
    headStyles: {
      fillColor: primaryBlue,
      textColor: [255, 255, 255],
      fontStyle: "bold",
      fontSize: 8,
    },
    bodyStyles: {
      textColor: navy,
      fontSize: 7.5,
      lineColor: borderGrey,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    didDrawPage: (data) => {
      if (data.pageNumber > 1) {
        drawContinuationHeader();
      }
      doc.setTextColor(...muted);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7);
      doc.text(
        `${publicationName} • ${options.title}`,
        margin,
        pageHeight - 6
      );
    },
  });

  // Stamp exact page numbers ("Page X of Y") across all pages
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setTextColor(...muted);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - margin, pageHeight - 6, {
      align: "right",
    });
  }

  const safeName = options.filename.endsWith(".pdf") ? options.filename : `${options.filename}.pdf`;
  doc.save(safeName);
}
