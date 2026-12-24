/** Why a seller's product is only a draft, in plain words. */
export const draftReasonLabel = (r) => (r === "photo" ? "photo needed" : r === "parcel" ? "parcel size needed" : String(r));
