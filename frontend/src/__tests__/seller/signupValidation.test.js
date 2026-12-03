import {
  BUSINESS_PROOF_TYPES,
  SIGNUP_DOCUMENTS,
  documentsOfStep,
  emptyDocuments,
  firstError,
  gstProblem,
  hasPin,
  mandatory,
  normalizeGst,
  validateDocumentFile,
  validateSignupStep,
} from "../../modules/seller/utils/signupValidation";

const good1 = { name: "Ravi Kumar", shopName: "Noyo Mart", email: "a@b.com", phone: "9876543210", password: "secret1", sellingHeaders: ["64b000000000000000000001"] };
const good2 = { locality: "Civil Lines", pincode: "284001", city: "Jhansi", state: "UP", address: "MG Road, Civil Lines" };
const GST = "27AAPFU0939F1ZV";
const file = (type = "image/jpeg", size = 1000, name = "x") => ({ type, size, name });
const G3 = { gstNumber: GST, businessProofType: "udyam" };
const PIN = { lat: 25.4484, lng: 78.5685 };
const allDocs = () => ({ sellerPhoto: file(), businessProof: file("application/pdf"), panCard: file(), aadhaarFront: file(), aadhaarBack: file(), shopPhoto: file() });

describe("seller signup: mandatory messages", () => {
  it("message wording", () => {
    expect(mandatory("City")).toBe("City is mandatory. Please fill it.");
  });

  it("step 1: every empty field gets its own mandatory message", () => {
    const e = validateSignupStep(1, {});
    expect(e).toEqual({
      name: "Owner name is mandatory. Please fill it.",
      shopName: "Shop / Business name is mandatory. Please fill it.",
      email: "Business email is mandatory. Please fill it.",
      phone: "Contact number is mandatory. Please fill it.",
      password: "Password is mandatory. Please fill it.",
      sellingHeaders: "Please select what you will sell. Choose at least one category.",
    });
    expect(Object.keys(e)).toEqual(["name", "shopName", "email", "phone", "password", "sellingHeaders"]); // screen order
  });

  it("step 1: spaces only counts as empty; wrong values get their own message", () => {
    expect(validateSignupStep(1, { ...good1, name: "   " }).name).toMatch(/mandatory/);
    expect(validateSignupStep(1, { ...good1, name: "A" }).name).toMatch(/at least 2 letters/);
    expect(validateSignupStep(1, { ...good1, shopName: "ab" }).shopName).toMatch(/at least 3/);
    expect(validateSignupStep(1, { ...good1, email: "nope" }).email).toMatch(/valid business email/);
    expect(validateSignupStep(1, { ...good1, phone: "12345" }).phone).toMatch(/10-digit/);
    expect(validateSignupStep(1, { ...good1, password: "123" }).password).toMatch(/at least 6/);
  });

  it("step 1: 'what will you sell' needs at least one Header chosen", () => {
    for (const none of [undefined, null, [], "x"]) expect(validateSignupStep(1, { ...good1, sellingHeaders: none }).sellingHeaders).toBe("Please select what you will sell. Choose at least one category.");
    expect(validateSignupStep(1, { ...good1, sellingHeaders: ["a", "b"] })).toEqual({});
  });

  it("step 1: a fully filled step has no errors", () => {
    expect(validateSignupStep(1, good1)).toEqual({});
  });

  it("step 2: shop photo, map pin and the address boxes are all mandatory, in screen order", () => {
    const e = validateSignupStep(2, {}, emptyDocuments());
    expect(Object.keys(e)).toEqual(["shopPhoto", "location", "locality", "pincode", "city", "state", "address"]);
    expect(e.shopPhoto).toBe("Shop photo is mandatory. Please fill it.");
    expect(e.location).toBe("Shop location on the map is mandatory. Please pin your shop.");
    for (const k of ["locality", "pincode", "city", "state", "address"]) expect(e[k]).toMatch(/is mandatory[.] Please fill it[.]$/);
  });

  it("step 2: wrong pincode / short address; a filled step is fine", () => {
    const docs = { shopPhoto: file() };
    const ok = { ...good2, ...PIN };
    expect(validateSignupStep(2, { ...ok, pincode: "12" }, docs).pincode).toMatch(/6 digits/);
    expect(validateSignupStep(2, { ...ok, pincode: "012345" }, docs).pincode).toMatch(/6 digits/);
    expect(validateSignupStep(2, { ...ok, address: "abc" }, docs).address).toMatch(/at least 5/);
    expect(validateSignupStep(2, ok, docs)).toEqual({});
  });

  it("step 2: only the pin missing, or only the photo missing, is reported alone", () => {
    expect(validateSignupStep(2, good2, { shopPhoto: file() })).toEqual({ location: "Shop location on the map is mandatory. Please pin your shop." });
    expect(Object.keys(validateSignupStep(2, { ...good2, ...PIN }, {}))).toEqual(["shopPhoto"]);
  });

  it("the shop photo is on step 2 with the pin, every other box is on step 3", () => {
    expect(documentsOfStep(2).map((d) => d.id)).toEqual(["shopPhoto"]);
    expect(documentsOfStep(3).map((d) => d.id)).toEqual(["sellerPhoto", "aadhaarFront", "aadhaarBack", "panCard", "businessProof", "gstCertificate"]);
  });

  it("step 3: GST number, proof type and the 4 required files are mandatory, the GST certificate is not", () => {
    const e = validateSignupStep(3, {}, emptyDocuments());
    expect(Object.keys(e)).toEqual(["gstNumber", "sellerPhoto", "aadhaarFront", "aadhaarBack", "panCard", "businessProofType", "businessProof"]);
    expect(e.gstNumber).toBe("GST number is mandatory. Please fill it.");
    expect(e.panCard).toBe("PAN Card photo is mandatory. Please fill it.");
    expect(e.aadhaarBack).toBe("Aadhaar Card photo (back) is mandatory. Please fill it.");
    expect(e.shopPhoto).toBeUndefined(); // that one is asked on step 2
    expect(e.location).toBeUndefined();
    expect(e.gstCertificate).toBeUndefined();
  });

  it("step 3: all filled = fine, with or without the optional GST certificate", () => {
    expect(validateSignupStep(3, G3, allDocs())).toEqual({});
    expect(validateSignupStep(3, G3, { ...allDocs(), gstCertificate: file("application/pdf") })).toEqual({});
  });

  it("step 3: each required file missing is reported alone", () => {
    for (const doc of documentsOfStep(3).filter((d) => d.required)) {
      const docs = allDocs();
      docs[doc.id] = null;
      expect(Object.keys(validateSignupStep(3, G3, docs))).toEqual([doc.id]);
    }
  });

  it("business proof: the type must be chosen, with its own message", () => {
    const e = validateSignupStep(3, { gstNumber: GST }, allDocs());
    expect(e).toEqual({ businessProofType: "Business proof type is mandatory. Please select it." });
    expect(BUSINESS_PROOF_TYPES.map((t) => t.value)).toEqual(["trade_license", "shop_establishment", "udyam", "gst_certificate", "fssai", "company_registration", "other"]);
  });

  it("what counts as a pin", () => {
    for (const bad of [{}, { lat: null, lng: null }, { lat: "", lng: "" }, { lat: 25.4 }, { lat: "x", lng: 1 }]) expect(hasPin(bad)).toBe(false);
    for (const ok of [{ lat: 25.4, lng: 78.5 }, { lat: "25.4", lng: "78.5" }, { lat: 0.5, lng: -3 }]) expect(hasPin(ok)).toBe(true);
  });

  it("the seller photo is mandatory and must be a photo", () => {
    const e = validateSignupStep(3, G3, { ...allDocs(), sellerPhoto: null });
    expect(e).toEqual({ sellerPhoto: "Seller photo is mandatory. Please fill it." });
    expect(validateDocumentFile("sellerPhoto", file("application/pdf"))).toMatch(/Seller photo: please choose a photo \(JPG, PNG or WEBP\)/);
    expect(validateDocumentFile("sellerPhoto", file("image/png"))).toBe("");
  });

  it("firstError picks the first one (for the pop-up)", () => {
    expect(firstError(validateSignupStep(1, {}))).toBe("Owner name is mandatory. Please fill it.");
    expect(firstError({})).toBe("");
  });
});

describe("seller signup: GST number", () => {
  it("accepts real numbers in any case, with spaces", () => {
    expect(gstProblem(GST)).toBe("");
    expect(gstProblem("29AAGCB7383J1Z4")).toBe("");
    expect(gstProblem(" 27aapfu0939f1zv ")).toBe("");
    expect(normalizeGst(" 27aa pfu0939f1zv")).toBe("27AAPFU0939F1ZV");
  });

  it("empty, wrong shape and wrong check character", () => {
    expect(gstProblem("")).toMatch(/mandatory/);
    expect(gstProblem("27AAPFU0939F1Z")).toMatch(/15 characters/);
    expect(gstProblem("ABCDEFGHIJKLMNO")).toMatch(/15 characters/);
    expect(gstProblem("27AAPFU0939F1ZX")).toMatch(/does not look right/);
  });
});

describe("seller signup: chosen files", () => {
  it("papers: photo or PDF; the shop photo: photo only", () => {
    expect(validateDocumentFile("panCard", file("application/pdf"))).toBe("");
    expect(validateDocumentFile("panCard", file("image/png"))).toBe("");
    expect(validateDocumentFile("shopPhoto", file("image/webp"))).toBe("");
    expect(validateDocumentFile("shopPhoto", file("application/pdf"))).toMatch(/Shop photo: please choose a photo \(JPG, PNG or WEBP\)/);
    expect(validateDocumentFile("panCard", file("text/plain"))).toMatch(/PAN Card photo: please choose a photo or a PDF/);
  });

  it("5 MB limit", () => {
    expect(validateDocumentFile("businessProof", file("image/jpeg", 5 * 1024 * 1024))).toBe("");
    expect(validateDocumentFile("businessProof", file("image/jpeg", 5 * 1024 * 1024 + 1))).toMatch(/smaller than 5 MB/);
  });

  it("no file or unknown id: nothing to say", () => {
    expect(validateDocumentFile("panCard", null)).toBe("");
    expect(validateDocumentFile("unknown", file())).toBe("");
  });
});
