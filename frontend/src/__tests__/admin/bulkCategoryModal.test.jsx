import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import BulkCategoryUploadModal from "../../modules/admin/components/categories/BulkCategoryUploadModal";

const html = (props) => renderToStaticMarkup(<BulkCategoryUploadModal onClose={() => {}} onSaved={() => {}} {...props} />);

describe("admin bulk category upload window", () => {
  it("closed: shows nothing", () => {
    expect(html({ isOpen: false })).toBe("");
  });

  it("open: explains the 3 columns, offers the template and a file chooser, Save is off until a file is checked", () => {
    const out = html({ isOpen: true });
    expect(out).toContain("Bulk Upload Categories");
    expect(out).toContain("Header (must), Main Category and Sub Category (both optional)");
    expect(out).toContain("2 example rows");
    expect(out).toContain("bulk-category-template");
    expect(out).toContain("type=\"file\"");
    expect(out).toContain("accept=\".xlsx\"");
    expect(out).toMatch(/data-testid="bulk-category-save"[^>]*disabled|disabled=""[^>]*data-testid="bulk-category-save"/);
    expect(out).not.toContain("bulk-category-table");
  });
});
