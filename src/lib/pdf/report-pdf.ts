import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { formatDate } from "@/lib/format";

export function downloadTableReportPdf(options: {
  title: string;
  subtitle?: string;
  publicationName?: string;
  headers: string[];
  rows: Array<Array<string | number>>;
  summaryLines?: Array<[string, string]>;
  filename: string;
}) {
  const doc = new jsPDF({
    orientation: options.headers.length > 6 ? "landscape" : "portrait",
    unit: "mm",
    format: "a4",
  });

  const primaryBlue: [number, number, number] = [37, 99, 235];
  const navy: [number, number, number] = [15, 23, 42];
  const slate: [number, number, number] = [71, 85, 105];
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFillColor(...primaryBlue);
  doc.rect(0, 0, pageWidth, 4, "F");

  doc.setTextColor(...navy);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.text(options.publicationName || "Lalit Publication", 14, 15);

  doc.setTextColor(...primaryBlue);
  doc.setFontSize(12);
  doc.text(options.title, 14, 22);

  doc.setTextColor(...slate);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  const sub = options.subtitle || `Generated on ${formatDate(new Date().toISOString())}`;
  doc.text(sub, 14, 27);

  let startY = 32;
  if (options.summaryLines && options.summaryLines.length > 0) {
    doc.setFillColor(239, 246, 255);
    const boxH = Math.ceil(options.summaryLines.length / 3) * 8 + 4;
    doc.roundedRect(14, startY, pageWidth - 28, boxH, 1.5, 1.5, "F");
    const colW = (pageWidth - 36) / 3;
    options.summaryLines.forEach(([k, v], i) => {
      const col = i % 3;
      const row = Math.floor(i / 3);
      const x = 18 + col * colW;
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
    margin: { left: 14, right: 14 },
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
      lineColor: [226, 232, 240],
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
  });

  const safeName = options.filename.endsWith(".pdf") ? options.filename : `${options.filename}.pdf`;
  doc.save(safeName);
}
