import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import SellerDocuments from "../../modules/admin/components/sellers/SellerDocuments";

const files = [
  { key: "sellerPhoto", label: "Seller Photo", url: "https://cdn.test/me.jpg", isViewable: true, fileType: "image" },
  { key: "businessProof", label: "Business Proof: Udyam / MSME Registration", url: "https://cdn.test/udyam.pdf", isViewable: true, fileType: "pdf" },
  { key: "panCard", label: "PAN Card", url: "", isViewable: false, fileType: "image" },
];
const html = (props) => renderToStaticMarkup(<SellerDocuments {...props} />);

describe("admin: documents the seller gave at registration (seen again after approval)", () => {
  it("shows the GST number and every document with a View link that opens in a new tab", () => {
    const out = html({ gstNumber: "27AAPFU0939F1ZV", files });
    expect(out).toContain("27AAPFU0939F1ZV");
    expect(out).toContain("3 documents");
    expect(out).toContain("Business Proof: Udyam / MSME Registration");
    expect(out).toMatch(/<a href="https:\/\/cdn\.test\/me\.jpg" target="_blank" rel="noopener noreferrer"[^>]*>View<\/a>/);
    expect(out).toContain(">PDF<");
    expect(out).toContain(">Photo<");
  });

  it("a document without a usable link says 'No file' instead of a dead button", () => {
    const out = html({ gstNumber: "27AAPFU0939F1ZV", files });
    expect(out.match(/>View<\/a>/g)).toHaveLength(2);
    expect(out).toContain("No file");
  });

  it("an old seller with nothing saved and no GST number", () => {
    const out = html({ files: [] });
    expect(out).toContain("not given");
    expect(out).toContain("No documents were saved for this seller.");
    expect(out).toContain("0 documents");
  });
});
