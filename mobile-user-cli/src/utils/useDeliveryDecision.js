import { useEffect, useMemo, useState } from "react";
import { customerApi } from "../api/customerApi";
import { apiErrorMessage } from "../api/client";

// Port of customer/services/useDeliveryDecision.js. The server reads each product's real seller pincode and the
// current admin pincode list; never guess a courier from incomplete cart data.
export function useDeliveryDecision(items, pincode) {
  const productKey = useMemo(() => [...new Set(items.map((item) => String(item.id || item._id || "")).filter(Boolean))].sort().join("|"), [items]);
  const cleanPincode = String(pincode || "").trim();
  const requestKey = `${cleanPincode}:${productKey}`;
  const [result, setResult] = useState(null);
  const [requestError, setRequestError] = useState(null);

  useEffect(() => {
    if (!/^\d{6}$/.test(cleanPincode) || !productKey) return undefined;
    let active = true;
    customerApi
      .validateCartDelivery({ customerPincode: cleanPincode, items: productKey.split("|").map((productId) => ({ productId })) })
      .then((response) => {
        if (active) setResult({ key: requestKey, data: response.data?.result || null });
      })
      .catch((err) => {
        if (active) {
          setResult(null);
          setRequestError({ key: requestKey, message: apiErrorMessage(err, "Could not check delivery for this address. Please retry.") });
        }
      });
    return () => {
      active = false;
    };
  }, [requestKey, cleanPincode, productKey]);

  const decision = result?.key === requestKey ? result.data : null;
  const error = requestError?.key === requestKey ? requestError.message : "";
  return {
    decision,
    loading: /^\d{6}$/.test(cleanPincode) && Boolean(productKey) && !decision && !error,
    error,
    getItem: (item) => decision?.items?.find((entry) => String(entry.productId) === String(item.id || item._id)) || null,
  };
}
