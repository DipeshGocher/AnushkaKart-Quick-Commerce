import mongoose from "mongoose";

// One small counter document. A number goes up whenever an admin or a seller saves something; the apps
// compare the numbers to know that what they show is out of date (services/liveVersion.js).
const liveVersionSchema = new mongoose.Schema(
  {
    _id: { type: String },
    catalog: { type: Number, default: 0 }, // products, stock, categories, brands, shops
    content: { type: Number, default: 0 }, // settings, banners, page blocks, offers, coupons, legal pages, FAQs
    activity: { type: Number, default: 0 }, // everything else: orders, returns, payments, approvals
  },
  { versionKey: false },
);

export default mongoose.models.LiveVersion || mongoose.model("LiveVersion", liveVersionSchema);
