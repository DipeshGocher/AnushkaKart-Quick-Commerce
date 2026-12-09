import React, { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams, Link } from "react-router-dom";
import { motion } from "framer-motion";
import { BadgeCheck, CheckCircle2, Clock, Loader2, ShieldCheck, ShoppingBag, XCircle } from "lucide-react";
import { customerApi } from "../services/customerApi";
import { paymentPendingView } from "../utils/upiPending";

const POLL_MS = 6000;

const Step = ({ done, active, title, text }) => (
  <div className="flex gap-3">
    <div className="flex flex-col items-center">
      <div
        className={`flex h-7 w-7 items-center justify-center rounded-full border-2 ${
          done ? "border-emerald-600 bg-emerald-600 text-white" : active ? "border-amber-500 bg-amber-50 text-amber-600" : "border-slate-200 bg-white text-slate-300"
        }`}
      >
        {done ? <CheckCircle2 size={16} /> : active ? <Loader2 size={15} className="animate-spin" /> : <span className="h-2 w-2 rounded-full bg-slate-200" />}
      </div>
    </div>
    <div className="pb-5">
      <p className={`text-[14px] font-bold ${done || active ? "text-slate-900" : "text-slate-400"}`}>{title}</p>
      <p className="text-[12px] text-slate-500">{text}</p>
    </div>
  </div>
);

const PaymentPendingPage = () => {
  const { orderId } = useParams();
  const navigate = useNavigate();
  const [order, setOrder] = useState(null);
  const [failed, setFailed] = useState(false);
  const redirected = useRef(false);

  const load = useCallback(async () => {
    try {
      const res = await customerApi.getOrderDetails(orderId);
      if (res.data?.result) {
        setOrder(res.data.result);
        setFailed(false);
      }
    } catch {
      setFailed(true);
    }
  }, [orderId]);

  useEffect(() => {
    load();
    const t = setInterval(() => {
      if (document.visibilityState === "visible") load();
    }, POLL_MS);
    return () => clearInterval(t);
  }, [load]);

  const view = paymentPendingView(order);

  // Approved: show the good news for a moment, then open the real order.
  useEffect(() => {
    if (view !== "approved" || redirected.current) return undefined;
    const t = setTimeout(() => {
      redirected.current = true;
      navigate(`/orders/${order.orderId || orderId}`, { replace: true });
    }, 2600);
    return () => clearTimeout(t);
  }, [view, order, orderId, navigate]);

  const amount = order?.pricing?.total ?? order?.total ?? 0;

  return (
    <div className="min-h-screen bg-[#F5F7FA] px-4 pb-24 pt-10" data-testid="payment-pending-page" data-view={view}>
      <div className="mx-auto max-w-md">
        {view === "loading" && (
          <div className="flex flex-col items-center gap-3 pt-24 text-slate-500">
            <Loader2 className="animate-spin" size={32} />
            <p className="text-sm">{failed ? "Could not load. Retrying..." : "Loading..."}</p>
          </div>
        )}

        {view === "waiting" && (
          <>
            <div className="flex flex-col items-center text-center">
              <div className="relative flex h-28 w-28 items-center justify-center">
                <motion.span
                  className="absolute inset-0 rounded-full bg-amber-200/60"
                  animate={{ scale: [1, 1.35, 1], opacity: [0.7, 0, 0.7] }}
                  transition={{ duration: 2.2, repeat: Infinity, ease: "easeOut" }}
                />
                <motion.span
                  className="absolute inset-3 rounded-full bg-amber-200/80"
                  animate={{ scale: [1, 1.18, 1], opacity: [0.9, 0.2, 0.9] }}
                  transition={{ duration: 2.2, repeat: Infinity, ease: "easeOut", delay: 0.3 }}
                />
                <div className="relative flex h-16 w-16 items-center justify-center rounded-full bg-white text-amber-600 shadow-md">
                  <motion.div animate={{ rotate: [0, 180, 180, 360] }} transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}>
                    <Clock size={30} />
                  </motion.div>
                </div>
              </div>
              <h1 className="mt-5 text-[20px] font-extrabold text-slate-900">Waiting for payment approval</h1>
              <p className="mt-2 text-[13.5px] leading-relaxed text-slate-600">
                We have got your payment details. As soon as our team approves the payment, your order will be placed and sent to the seller.
              </p>
              <p className="mt-1 text-[13.5px] font-semibold text-emerald-700">Please do not worry and do not pay again.</p>
            </div>

            <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <Step done title="Payment details sent" text={order?.utrNumber ? `UTR ${order.utrNumber}` : "We have your UTR"} />
              <Step active title="Admin is checking the payment" text="This is usually quick. It can take up to 48 hours." />
              <Step title="Order placed" text="Your order goes to the seller." />
              <Step title="Seller confirms" text="You will see it as Confirmed on My Orders." />
            </div>

            <div className="mt-4 flex items-center justify-between rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3">
              <span className="flex items-center gap-2 text-[12px] font-bold uppercase tracking-wide text-emerald-800">
                <ShieldCheck size={16} /> Amount paid
              </span>
              <span className="text-lg font-black text-emerald-700">₹{amount}</span>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-3">
              <Link to="/orders" className="rounded-xl border border-slate-300 bg-white py-3 text-center text-[14px] font-bold text-slate-800">
                My orders
              </Link>
              <Link to="/" className="flex items-center justify-center gap-2 rounded-xl bg-slate-900 py-3 text-[14px] font-bold text-white">
                <ShoppingBag size={16} /> Keep shopping
              </Link>
            </div>
            <p className="mt-3 text-center text-[11.5px] text-slate-400">You can close this page. We will tell you when it is approved.</p>
          </>
        )}

        {view === "approved" && (
          <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="flex flex-col items-center pt-16 text-center">
            <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 260, damping: 16 }} className="flex h-24 w-24 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
              <BadgeCheck size={52} />
            </motion.div>
            <h1 className="mt-5 text-[21px] font-extrabold text-slate-900">Payment approved</h1>
            <p className="mt-2 text-[14px] text-slate-600">Your order is placed and sent to the seller.</p>
            <p className="mt-1 text-[12px] text-slate-400">Opening your order...</p>
          </motion.div>
        )}

        {view === "rejected" && (
          <div className="flex flex-col items-center pt-14 text-center">
            <div className="flex h-20 w-20 items-center justify-center rounded-full bg-rose-100 text-rose-600">
              <XCircle size={44} />
            </div>
            <h1 className="mt-5 text-[20px] font-extrabold text-slate-900">Payment could not be verified</h1>
            {order?.paymentRejectedReason && <p className="mt-2 text-[13px] text-slate-600">Reason: {order.paymentRejectedReason}</p>}
            <p className="mt-2 text-[13px] text-slate-600">If you have paid, please enter the correct 12-digit UTR again.</p>
            <Link to={`/orders/${order?.orderId || orderId}`} className="mt-5 w-full rounded-xl bg-slate-900 py-3 text-[14px] font-bold text-white">
              Enter UTR again
            </Link>
          </div>
        )}

        {view === "cancelled" && (
          <div className="flex flex-col items-center pt-14 text-center">
            <div className="flex h-20 w-20 items-center justify-center rounded-full bg-slate-200 text-slate-600">
              <XCircle size={44} />
            </div>
            <h1 className="mt-5 text-[20px] font-extrabold text-slate-900">Order cancelled</h1>
            <p className="mt-2 text-[13px] text-slate-600">The payment was not verified in time. If you have paid, please contact support with your UTR.</p>
            <Link to="/orders" className="mt-5 w-full rounded-xl bg-slate-900 py-3 text-[14px] font-bold text-white">
              My orders
            </Link>
          </div>
        )}
      </div>
    </div>
  );
};

export default PaymentPendingPage;
