export interface DraftLineItem {
  book_id: string;
  book_title: string;
  author_name: string;
  isbn: string;
  category: string;
  cover_url: string | null;
  available_stock: number;
  mrp: number;
  printing_cost: number;
  royalty_percent: number;
  unit_price: number;
  quantity: number;
  discount_percent: number;
}

export interface ComputedLineItem extends DraftLineItem {
  gross_amount: number;
  discount_amount: number;
  final_unit_price: number;
  line_total: number;
  total_mrp_value: number;
  total_printing_cost: number;
  royalty_amount: number;
  estimated_profit: number;
}

export function round2(value: number): number {
  return Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;
}

export function computeLineItem(item: DraftLineItem): ComputedLineItem {
  const qty = Math.max(0, Math.floor(Number(item.quantity || 0)));
  const unitPrice = Math.max(0, Number(item.unit_price || 0));
  const discPct = Math.min(100, Math.max(0, Number(item.discount_percent || 0)));
  const mrp = Math.max(0, Number(item.mrp || 0));
  const printCost = Math.max(0, Number(item.printing_cost || 0));
  const royaltyPct = Math.min(100, Math.max(0, Number(item.royalty_percent || 0)));

  const grossAmount = round2(unitPrice * qty);
  const discountAmount = round2(grossAmount * (discPct / 100));
  const finalUnitPrice = round2(unitPrice * (1 - discPct / 100));
  const lineTotal = round2(grossAmount - discountAmount);

  // Author royalty is calculated on ORIGINAL MRP before discount
  const totalMrpValue = round2(mrp * qty);
  const totalPrintingCost = round2(printCost * qty);
  const royaltyAmount = round2(totalMrpValue * (royaltyPct / 100));
  const estimatedProfit = round2(lineTotal - totalPrintingCost - royaltyAmount);

  return {
    ...item,
    quantity: qty,
    unit_price: unitPrice,
    discount_percent: discPct,
    gross_amount: grossAmount,
    discount_amount: discountAmount,
    final_unit_price: finalUnitPrice,
    line_total: lineTotal,
    total_mrp_value: totalMrpValue,
    total_printing_cost: totalPrintingCost,
    royalty_amount: royaltyAmount,
    estimated_profit: estimatedProfit,
  };
}

export function computeInvoiceTotals(
  items: DraftLineItem[],
  gstEnabled: boolean,
  gstPercent: number,
  paidAmount: number
) {
  const computed = items.map(computeLineItem);
  const subtotal = round2(computed.reduce((sum, i) => sum + i.gross_amount, 0));
  const totalDiscountAmount = round2(computed.reduce((sum, i) => sum + i.discount_amount, 0));
  const totalDiscountPercent = subtotal > 0 ? round2((totalDiscountAmount / subtotal) * 100) : 0;
  const taxableAmount = round2(subtotal - totalDiscountAmount);
  const effectiveGstPct = gstEnabled ? Math.min(100, Math.max(0, Number(gstPercent || 0))) : 0;
  const gstAmount = gstEnabled ? round2(taxableAmount * (effectiveGstPct / 100)) : 0;
  const grandTotal = round2(taxableAmount + gstAmount);

  const safePaid = Math.min(grandTotal, Math.max(0, round2(paidAmount)));
  const balanceAmount = round2(Math.max(0, grandTotal - safePaid));

  const totalMrpValue = round2(computed.reduce((sum, i) => sum + i.total_mrp_value, 0));
  const totalPrintingCost = round2(computed.reduce((sum, i) => sum + i.total_printing_cost, 0));
  const totalRoyalty = round2(computed.reduce((sum, i) => sum + i.royalty_amount, 0));
  // Profit before other operating expenses = Sales Revenue (excl. GST) - Printing Cost - Author Royalty
  const profitBeforeExpenses = round2(taxableAmount - totalPrintingCost - totalRoyalty);

  return {
    items: computed,
    subtotal,
    totalDiscountPercent,
    totalDiscountAmount,
    taxableAmount,
    gstEnabled,
    gstPercent: effectiveGstPct,
    gstAmount,
    grandTotal,
    paidAmount: safePaid,
    balanceAmount,
    totalMrpValue,
    totalPrintingCost,
    totalRoyalty,
    profitBeforeExpenses,
  };
}
