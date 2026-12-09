import { paymentPendingView, isAwaitingUpiApproval } from "../../modules/customer/utils/upiPending";

describe("UPI QR waiting page rules", () => {
  const base = { paymentMode: "UPI_QR", utrNumber: "402938491029", status: "pending", workflowStatus: "CREATED" };

  test("UTR sent, admin has not approved -> waiting (not a placed order)", () => {
    const o = { ...base, paymentStatus: "AWAITING_VERIFICATION" };
    expect(paymentPendingView(o)).toBe("waiting");
    expect(isAwaitingUpiApproval(o)).toBe(true);
  });
  test("admin approved -> approved, no longer waiting", () => {
    const o = { ...base, paymentStatus: "PAID", workflowStatus: "SELLER_PENDING" };
    expect(paymentPendingView(o)).toBe("approved");
    expect(isAwaitingUpiApproval(o)).toBe(false);
  });
  test("rejected -> rejected view, order page stays usable to enter the UTR again", () => {
    const o = { ...base, paymentStatus: "REJECTED" };
    expect(paymentPendingView(o)).toBe("rejected");
    expect(isAwaitingUpiApproval(o)).toBe(false);
  });
  test("cancelled wins over everything", () => {
    const o = { ...base, paymentStatus: "AWAITING_VERIFICATION", status: "cancelled" };
    expect(paymentPendingView(o)).toBe("cancelled");
    expect(isAwaitingUpiApproval(o)).toBe(false);
  });
  test("COD / online orders and old orders without UTR are never sent to the waiting page", () => {
    expect(isAwaitingUpiApproval({ paymentMode: "COD", paymentStatus: "PENDING_CASH_COLLECTION" })).toBe(false);
    expect(isAwaitingUpiApproval({ ...base, utrNumber: "", paymentStatus: "AWAITING_VERIFICATION" })).toBe(false);
  });
  test("nothing loaded yet", () => expect(paymentPendingView(null)).toBe("loading"));
});
