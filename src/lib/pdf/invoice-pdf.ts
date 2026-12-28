import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import type { Invoice, InvoiceItem, PublicationSettings } from "@/lib/types";
import { formatCurrencyPlain, formatDate, numberToIndianWords, paymentMethodLabel } from "@/lib/format";
import { buildUpiUri, generateQrDataUrl } from "@/lib/qr";
import { fitImageInBox, loadPdfImage } from "./image";

export async function generateInvoicePdf(
  invoice: Invoice,
  items: InvoiceItem[],
  settings: PublicationSettings
): Promise<jsPDF> {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;

  const primaryBlue: [number, number, number] = [37, 99, 235]; // #2563EB
  const navy: [number, number, number] = [15, 23, 42]; // #0F172A
  const slate: [number, number, number] = [71, 85, 105];
  const muted: [number, number, number] = [148, 163, 184];
  const lightBlue: [number, number, number] = [239, 246, 255];
  const borderGrey: [number, number, number] = [226, 232, 240];

  // Top blue accent bar
  doc.setFillColor(...primaryBlue);
  doc.rect(0, 0, pageWidth, 4, "F");

  // Header: Logo & Publication Details (Left) | Invoice Title (Right)
  let leftX = margin;
  const logo = await loadPdfImage(settings.logo_url);
  if (logo) {
    try {
      const fitted = fitImageInBox(logo, 28, 22);
      const logoY = 11 + (22 - fitted.h) / 2;
      doc.addImage(logo.dataUrl, logo.format, margin, logoY, fitted.w, fitted.h, undefined, "SLOW");
      leftX = margin + fitted.w + 4;
    } catch {
      leftX = margin;
    }
  } else {
    // Clean monogram badge derived from current publication name
    const words = (settings.publication_name || "BM").trim().split(/\s+/).filter(Boolean);
    const initials =
      words.length >= 2
        ? `${words[0][0]}${words[1][0]}`.toUpperCase()
        : (words[0] || "BM").slice(0, 2).toUpperCase();
    doc.setFillColor(...primaryBlue);
    doc.roundedRect(margin, 11, 18, 18, 2.5, 2.5, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.text(initials, margin + 9, 22.5, { align: "center" });
    leftX = margin + 22;
  }

  doc.setTextColor(...navy);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(17);
  doc.text(settings.publication_name || "Publication", leftX, 17);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...slate);
  let headerY = 22;
  if (settings.tagline) {
    doc.text(settings.tagline, leftX, headerY);
    headerY += 4.2;
  }
  if (settings.address) {
    const addrLines = doc.splitTextToSize(settings.address, 82);
    doc.text(addrLines, leftX, headerY);
    headerY += addrLines.length * 3.8;
  }
  const contactParts: string[] = [];
  if (settings.mobile) contactParts.push(`Mob: ${settings.mobile}`);
  if (settings.email) contactParts.push(settings.email);
  if (contactParts.length) {
    doc.text(contactParts.join("  |  "), leftX, headerY);
    headerY += 4;
  }
  if (settings.gst_number) {
    doc.setFont("helvetica", "bold");
    doc.text(`GSTIN: ${settings.gst_number}`, leftX, headerY);
    headerY += 4;
  }

  // Right side: TAX INVOICE / INVOICE badge
  doc.setFillColor(...lightBlue);
  doc.roundedRect(pageWidth - margin - 62, 10, 62, 26, 2, 2, "F");
  doc.setDrawColor(...primaryBlue);
  doc.setLineWidth(0.3);
  doc.roundedRect(pageWidth - margin - 62, 10, 62, 26, 2, 2, "S");

  doc.setTextColor(...primaryBlue);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.text(
    invoice.gst_enabled ? "TAX INVOICE" : "SALES INVOICE",
    pageWidth - margin - 31,
    17,
    { align: "center" }
  );

  doc.setTextColor(...navy);
  doc.setFontSize(10);
  doc.text(invoice.invoice_number, pageWidth - margin - 31, 23, { align: "center" });

  doc.setTextColor(...slate);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.text(
    `${invoice.invoice_type.toUpperCase()}  •  ${invoice.status.toUpperCase()}`,
    pageWidth - margin - 31,
    29,
    { align: "center" }
  );
  doc.setFont("helvetica", "bold");
  doc.setTextColor(...primaryBlue);
  doc.text(
    `PAYMENT: ${invoice.payment_status.toUpperCase()}`,
    pageWidth - margin - 31,
    33.5,
    { align: "center" }
  );

  // Divider
  let y = Math.max(headerY + 4, 42);
  doc.setDrawColor(...borderGrey);
  doc.setLineWidth(0.4);
  doc.line(margin, y, pageWidth - margin, y);
  y += 6;

  // Bill To & Invoice Metadata boxes
  const boxW = (contentWidth - 6) / 2;
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(margin, y, boxW, 28, 2, 2, "F");
  doc.roundedRect(margin + boxW + 6, y, boxW, 28, 2, 2, "F");
  doc.setDrawColor(...borderGrey);
  doc.roundedRect(margin, y, boxW, 28, 2, 2, "S");
  doc.roundedRect(margin + boxW + 6, y, boxW, 28, 2, 2, "S");

  // Left box: BILL TO
  doc.setTextColor(...primaryBlue);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.text("BILL TO", margin + 4, y + 5.5);

  doc.setTextColor(...navy);
  doc.setFontSize(10);
  doc.text(invoice.customer_name || "Customer", margin + 4, y + 11);

  doc.setTextColor(...slate);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  let toY = y + 15.5;
  if (invoice.customer_address) {
    const cAddr = doc.splitTextToSize(invoice.customer_address, boxW - 8);
    doc.text(cAddr.slice(0, 2), margin + 4, toY);
    toY += Math.min(cAddr.length, 2) * 3.8;
  }
  const cMeta: string[] = [];
  if (invoice.customer_mobile) cMeta.push(`Mob: ${invoice.customer_mobile}`);
  if (invoice.customer_gst) cMeta.push(`GST: ${invoice.customer_gst}`);
  if (cMeta.length) {
    doc.text(cMeta.join("  |  "), margin + 4, Math.min(toY, y + 25.5));
  }

  // Right box: INVOICE DETAILS
  const metaX = margin + boxW + 10;
  doc.setTextColor(...primaryBlue);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.text("INVOICE DETAILS", metaX, y + 5.5);

  const metaRows: Array<[string, string]> = [
    ["Invoice Date:", formatDate(invoice.invoice_date)],
    ["Due Date:", invoice.due_date ? formatDate(invoice.due_date) : "On Receipt"],
    ["Payment Method:", paymentMethodLabel(invoice.payment_method)],
    ["Payment Status:", invoice.payment_status.toUpperCase()],
  ];
  let mY = y + 11;
  metaRows.forEach(([label, val]) => {
    doc.setTextColor(...slate);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.text(label, metaX, mY);
    doc.setTextColor(...navy);
    doc.setFont("helvetica", "bold");
    doc.text(val, margin + contentWidth - 4, mY, { align: "right" });
    mY += 4.5;
  });

  y += 34;

  // Line Items Table (ISBN intentionally excluded from customer invoices)
  const tableRows = items.map((item, idx) => [
    String(idx + 1),
    `${item.book_title}\n${item.author_name}`,
    String(item.quantity),
    `Rs. ${formatCurrencyPlain(item.unit_price)}`,
    item.discount_percent > 0 ? `${item.discount_percent.toFixed(1)}%\n(Rs. ${formatCurrencyPlain(item.discount_amount)})` : "—",
    `Rs. ${formatCurrencyPlain(item.line_total)}`,
  ]);

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [["#", "Book Title / Author", "Qty", "Unit Price", "Discount", "Final Amount"]],
    body: tableRows,
    theme: "grid",
    headStyles: {
      fillColor: primaryBlue,
      textColor: [255, 255, 255],
      fontStyle: "bold",
      fontSize: 8.2,
      cellPadding: 3.2,
    },
    bodyStyles: {
      textColor: navy,
      fontSize: 8,
      cellPadding: 3,
      lineColor: borderGrey,
      lineWidth: 0.2,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { halign: "center", cellWidth: 10 },
      1: { halign: "left", cellWidth: 78 },
      2: { halign: "center", cellWidth: 14 },
      3: { halign: "right", cellWidth: 26 },
      4: { halign: "right", cellWidth: 26 },
      5: { halign: "right", cellWidth: 28, fontStyle: "bold" },
    },
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  y = (doc as any).lastAutoTable.finalY + 6;

  // Ensure enough space for footer block
  if (y > 205) {
    doc.addPage();
    y = 18;
  }

  // Left: Amount in Words + Bank Details & QR | Right: Summary Totals
  const summaryW = 74;
  const leftBlockW = contentWidth - summaryW - 6;

  // Totals Box (Right)
  const totalsX = margin + leftBlockW + 6;
  const totalsRows: Array<[string, string, boolean?]> = [
    ["Subtotal", `Rs. ${formatCurrencyPlain(invoice.subtotal)}`],
    [`Discount (${Number(invoice.discount_percent || 0).toFixed(1)}%)`, `- Rs. ${formatCurrencyPlain(invoice.discount_amount)}`],
  ];
  if (invoice.gst_enabled) {
    totalsRows.push(["Taxable Value", `Rs. ${formatCurrencyPlain(invoice.taxable_amount)}`]);
    totalsRows.push([`GST (${Number(invoice.gst_percent || 0).toFixed(1)}%)`, `Rs. ${formatCurrencyPlain(invoice.gst_amount)}`]);
  }
  totalsRows.push(["Grand Total", `Rs. ${formatCurrencyPlain(invoice.grand_total)}`, true]);
  totalsRows.push(["Paid Amount", `Rs. ${formatCurrencyPlain(invoice.paid_amount)}`]);
  totalsRows.push(["Balance Due", `Rs. ${formatCurrencyPlain(invoice.balance_amount)}`, true]);

  let tY = y;
  doc.setDrawColor(...borderGrey);
  doc.setLineWidth(0.3);
  totalsRows.forEach(([label, val, highlight], idx) => {
    const isGrand = label === "Grand Total";
    const rowH = isGrand ? 8 : 6.2;
    if (isGrand) {
      doc.setFillColor(...primaryBlue);
      doc.rect(totalsX, tY, summaryW, rowH, "F");
      doc.setTextColor(255, 255, 255);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9.5);
    } else if (highlight) {
      doc.setFillColor(...lightBlue);
      doc.rect(totalsX, tY, summaryW, rowH, "F");
      doc.setTextColor(...primaryBlue);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.5);
    } else {
      doc.setFillColor(idx % 2 === 0 ? 255 : 248, idx % 2 === 0 ? 255 : 250, idx % 2 === 0 ? 255 : 252);
      doc.rect(totalsX, tY, summaryW, rowH, "F");
      doc.setTextColor(...slate);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.2);
    }
    doc.rect(totalsX, tY, summaryW, rowH, "S");
    doc.text(label, totalsX + 3, tY + rowH / 2 + 1.2);
    doc.text(val, totalsX + summaryW - 3, tY + rowH / 2 + 1.2, { align: "right" });
    tY += rowH;
  });

  // Amount in words (Left)
  doc.setFillColor(...lightBlue);
  doc.roundedRect(margin, y, leftBlockW, 14, 1.5, 1.5, "F");
  doc.setTextColor(...primaryBlue);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.2);
  doc.text("AMOUNT IN WORDS", margin + 3, y + 4.5);
  doc.setTextColor(...navy);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.8);
  const words = doc.splitTextToSize(numberToIndianWords(Number(invoice.grand_total || 0)), leftBlockW - 6);
  doc.text(words.slice(0, 2), margin + 3, y + 9);

  // Bank Details + Dynamic UPI QR Code
  const bankY = y + 18;
  doc.setDrawColor(...borderGrey);
  doc.roundedRect(margin, bankY, leftBlockW, 32, 1.5, 1.5, "S");

  doc.setTextColor(...primaryBlue);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.text("BANK & UPI PAYMENT DETAILS", margin + 3, bankY + 5);

  let bY = bankY + 10;
  doc.setFontSize(7.8);
  const bankLines: Array<[string, string]> = [
    ["Bank:", settings.bank_name || "—"],
    ["A/C Name:", settings.account_holder_name || settings.publication_name],
    ["A/C No:", settings.account_number || "—"],
    ["IFSC:", settings.ifsc_code || "—"],
    ["UPI ID:", settings.upi_id || "—"],
  ];
  bankLines.forEach(([k, v]) => {
    doc.setFont("helvetica", "normal");
    doc.setTextColor(...slate);
    doc.text(k, margin + 3, bY);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...navy);
    doc.text(v, margin + 19, bY);
    bY += 4.2;
  });

  // Dynamic UPI QR code (prioritize live amount QR if UPI ID is configured)
  let qrImage: { dataUrl: string; format: "PNG" | "JPEG"; w: number; h: number } | null = null;
  if (settings.upi_id) {
    const payAmount = invoice.balance_amount > 0 ? invoice.balance_amount : invoice.grand_total;
    const upiUri = buildUpiUri({
      upiId: settings.upi_id,
      payeeName: settings.account_holder_name || settings.publication_name,
      amount: payAmount,
      note: `Inv ${invoice.invoice_number}`,
    });
    const dynamicQr = await generateQrDataUrl(upiUri);
    if (dynamicQr) {
      qrImage = { dataUrl: dynamicQr, format: "PNG", w: 22, h: 22 };
    }
  } else if (settings.qr_code_url) {
    const loadedQr = await loadPdfImage(settings.qr_code_url);
    if (loadedQr) {
      const fittedQr = fitImageInBox(loadedQr, 22, 22);
      qrImage = {
        dataUrl: loadedQr.dataUrl,
        format: loadedQr.format,
        w: fittedQr.w,
        h: fittedQr.h,
      };
    }
  }

  if (qrImage) {
    try {
      const qrBoxX = margin + leftBlockW - 25;
      const qrBoxY = bankY + 4;
      const qrDrawX = qrBoxX + (22 - qrImage.w) / 2;
      const qrDrawY = qrBoxY + (22 - qrImage.h) / 2;
      doc.addImage(qrImage.dataUrl, qrImage.format, qrDrawX, qrDrawY, qrImage.w, qrImage.h, undefined, "FAST");
      doc.setFont("helvetica", "normal");
      doc.setFontSize(6.2);
      doc.setTextColor(...slate);
      doc.text("Scan to Pay", margin + leftBlockW - 14, bankY + 29, { align: "center" });
    } catch {
      // Skip if image embed fails
    }
  }

  // Terms & Conditions + Authorized Signature
  const bottomY = Math.max(tY, bankY + 32) + 8;
  doc.setDrawColor(...borderGrey);
  doc.line(margin, bottomY, pageWidth - margin, bottomY);

  doc.setTextColor(...primaryBlue);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.text("TERMS & CONDITIONS", margin, bottomY + 5);

  doc.setTextColor(...slate);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.3);
  const termsText = invoice.terms || settings.default_payment_terms || "";
  if (termsText) {
    const splitTerms = doc.splitTextToSize(termsText, contentWidth - 65);
    doc.text(splitTerms.slice(0, 4), margin, bottomY + 9.5);
  }

  // Signature block on right
  const sigX = pageWidth - margin - 52;
  const sigImg = await loadPdfImage(settings.signature_url);
  if (sigImg) {
    try {
      const sigFitted = fitImageInBox(sigImg, 40, 14);
      const sigDrawX = sigX + (52 - sigFitted.w) / 2;
      const sigDrawY = bottomY + 3 + (14 - sigFitted.h);
      doc.addImage(sigImg.dataUrl, sigImg.format, sigDrawX, sigDrawY, sigFitted.w, sigFitted.h, undefined, "FAST");
    } catch {
      // Ignore
    }
  }
  doc.setDrawColor(...slate);
  doc.line(sigX, bottomY + 19, pageWidth - margin, bottomY + 19);
  doc.setTextColor(...navy);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.8);
  doc.text("Authorized Signatory", sigX + 26, bottomY + 23.5, { align: "center" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7);
  doc.setTextColor(...slate);
  doc.text(`For ${settings.publication_name}`, sigX + 26, bottomY + 27.5, { align: "center" });

  // Footer note
  doc.setTextColor(...muted);
  doc.setFontSize(7.2);
  doc.text(
    settings.invoice_footer || `Thank you for your business with ${settings.publication_name || "us"}!`,
    pageWidth / 2,
    doc.internal.pageSize.getHeight() - 8,
    { align: "center" }
  );

  return doc;
}

export async function downloadInvoicePdf(
  invoice: Invoice,
  items: InvoiceItem[],
  settings: PublicationSettings
) {
  const doc = await generateInvoicePdf(invoice, items, settings);
  doc.save(`${invoice.invoice_number}.pdf`);
}
