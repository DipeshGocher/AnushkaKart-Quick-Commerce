const rupees = (n) => `₹${Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

/**
 * The cards of the admin Wallet page: who holds what, who is owed what. One colour each, so they cannot be mixed up:
 *   blue    Money with Platform        green   Owed to Sellers      pink   Owed to Riders
 *   amber   Cash with Riders           purple  Our Earning
 *
 * `overview` is what the server sends. `tone` names the colour; the page maps it to classes.
 */
export function walletCards(overview = {}) {
  const o = overview || {};
  const sellers = Number(o.owedToSellers) || 0;
  const riders = Number(o.owedToRiders) || 0;
  const onHold = Math.min(Number(o.sellerOnHold) || 0, sellers);
  const claimable = Math.max(sellers - onHold, 0);

  return [
    {
      id: "platform-holds",
      tone: "blue",
      label: "Money with Platform",
      value: rupees(o.platformHolds),
      description: "Everything we hold right now. It includes the money of sellers and riders.",
    },
    {
      id: "owed-sellers",
      tone: "green",
      label: "Owed to Sellers",
      value: rupees(sellers),
      description:
        sellers <= 0
          ? "Nothing to pay sellers."
          : onHold > 0
            ? `${rupees(claimable)} they can ask for now. ${rupees(onHold)} is on hold until the return period ends.`
            : `${rupees(claimable)} they can ask for now.`,
      actionText: "Money Requests",
      actionPath: "/admin/withdrawals",
    },
    {
      id: "owed-riders",
      tone: "pink",
      label: "Owed to Riders",
      value: rupees(riders),
      description: riders <= 0 ? "Nothing to pay riders." : "The riders' own earnings we still have to pay.",
      actionText: "Money Requests",
      actionPath: "/admin/withdrawals",
    },
    {
      id: "rider-cash",
      tone: "amber",
      label: "Cash with Riders",
      value: rupees(o.riderCash),
      description:
        (Number(o.riderCash) > 0 ? "Customer cash the riders must hand over to us." : "All clear. No cash pending.") +
        (Number(o.courierCash) > 0 ? ` ${rupees(o.courierCash)} more is with the courier (Shiprocket).` : ""),
      actionText: "Collect Cash",
      actionPath: "/admin/cash-collection",
    },
    {
      id: "our-earning",
      tone: "purple",
      label: "Our Earning",
      value: rupees(o.ourEarning),
      description:
        Number(o.ourEarningCashPending) > 0
          ? `After rider / courier cost and coupons. ${rupees(o.ourEarningCashPending)} of it is still cash with riders.`
          : "After rider / courier cost and coupons.",
    },
  ];
}
