// Port of shared/utils/codFee.js: the COD fee the server quotes with the checkout preview.
const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

export function getCodFeeView({ pricingPreview, selectedMode, finalAmountToPay }) {
  const quote = Number(pricingPreview?.breakdown?.codFeeQuote ?? pricingPreview?.codFeeQuote ?? 0);
  const codFeeQuote = Number.isFinite(quote) && quote > 0 ? round2(quote) : 0;
  const codFee = selectedMode === "cod" ? codFeeQuote : 0;
  return { codFeeQuote, codFee, payableAmount: round2(Number(finalAmountToPay || 0) + codFee) };
}
