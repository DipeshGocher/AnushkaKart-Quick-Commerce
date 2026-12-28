import mongoose from "mongoose";

/* A link the admin saved on the "Platforms Links" page (the three panel links are not stored; they are made from the site address). */
const platformLinkSchema = new mongoose.Schema(
  {
    label: { type: String, required: true, trim: true, maxlength: 60 },
    url: { type: String, required: true, trim: true, maxlength: 500 },
    sortOrder: { type: Number, default: 0 },
  },
  { timestamps: true },
);

export default mongoose.model("PlatformLink", platformLinkSchema);
