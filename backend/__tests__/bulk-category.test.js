import { describe, expect, test } from "@jest/globals";
import ExcelJS from "exceljs";
import { planCategories, rowsFromMatrix, publicPlan, MAX_ROWS } from "../app/services/bulkCategory/plan.js";
import { commitPlan, payloadFor } from "../app/services/bulkCategory/commit.js";
import { buildTemplateBuffer, readCategoriesMatrix } from "../app/services/bulkCategory/workbook.js";

const HEAD = ["Header Category *", "Main Category", "Sub Category"];
const rowsOf = (...lines) => rowsFromMatrix([HEAD, ...lines]).rows;
const plan = (lines, existing = []) => planCategories(rowsOf(...lines), existing);
const status = (p) => p.rows.map((r) => r.status);

describe("category bulk upload: reading the rows", () => {
  test("finds the columns, skips empty rows and the template's Example rows", () => {
    const { rows, fileErrors } = rowsFromMatrix([
      HEAD,
      ["Example: Mobile", "Apple", "iPhone 16"],
      ["Example: Mobile", "Samsung", ""],
      [null, null, null],
      ["Mobile", "Apple", "iPhone 16"],
    ]);
    expect(fileErrors).toEqual([]);
    expect(rows).toEqual([{ rowNumber: 5, header: "Mobile", main: "Apple", sub: "iPhone 16" }]);
  });

  test("a real header that merely starts with the word Example (no colon) is kept", () => {
    expect(rowsOf(["Example Foods", "", ""]).map((r) => r.header)).toEqual(["Example Foods"]);
  });

  test("columns are found even when moved, and a title row above is tolerated", () => {
    const { rows } = rowsFromMatrix([["Upload me"], ["Sub Category", "Header Category", "Main Category"], ["iPhone", "Mobile", "Apple"]]);
    expect(rows).toEqual([{ rowNumber: 3, header: "Mobile", main: "Apple", sub: "iPhone" }]);
  });

  test("a file without the columns is refused with a clear message", () => {
    const { fileErrors } = rowsFromMatrix([["Name", "Price"], ["x", 1]]);
    expect(fileErrors[0]).toMatch(/Could not find the columns/);
  });

  test("a file with no rows is refused", () => {
    expect(rowsFromMatrix([HEAD, ["Example: Mobile", "Apple", ""]]).fileErrors[0]).toMatch(/No category rows/);
  });

  test("too many rows is refused", () => {
    const lines = Array.from({ length: MAX_ROWS + 1 }, (_, i) => [`H${i}`, "", ""]);
    expect(rowsFromMatrix([HEAD, ...lines]).fileErrors[0]).toMatch(new RegExp(`at most ${MAX_ROWS}`));
  });

  test("odd cells (numbers, rich text, extra spaces) become clean text", () => {
    const { rows } = rowsFromMatrix([HEAD, [{ richText: [{ text: "  Mo" }, { text: "bile  " }] }, 123, "  Sub   Name "]]);
    expect(rows[0]).toMatchObject({ header: "Mobile", main: "123", sub: "Sub Name" });
  });
});

describe("category bulk upload: the plan", () => {
  test("header, main and sub: each Header is created once, children go inside it", () => {
    const p = plan([
      ["Mobile", "Apple", "iPhone 16"],
      ["Mobile", "Apple", "iPhone 15"],
      ["Mobile", "Samsung", ""],
      ["Grocery", "", ""],
    ]);
    expect(status(p)).toEqual(["new", "new", "new", "new"]);
    expect(p.summary).toMatchObject({ rows: 4, newHeaders: 2, newMain: 2, newSub: 2, newTotal: 6, errors: 0 });
    expect(p.nodes.map((n) => `${n.type}:${n.name}`)).toEqual([
      "header:Mobile", "category:Apple", "subcategory:iPhone 16", "subcategory:iPhone 15", "category:Samsung", "header:Grocery",
    ]);
    const apple = p.nodes.find((n) => n.name === "Apple");
    expect(apple.parent.name).toBe("Mobile");
    expect(p.nodes.find((n) => n.name === "iPhone 15").parent).toBe(apple);
  });

  test("a Main Category alone (no Sub) and a Header alone are fine", () => {
    const p = plan([["Mobile", "Samsung", ""], ["Grocery", "", ""]]);
    expect(p.summary.errors).toBe(0);
    expect(p.summary.newSub).toBe(0);
  });

  test("a wrong row is skipped with the reason, the other rows are still planned", () => {
    const p = plan([
      ["", "Apple", ""],
      ["Mobile", "", "iPhone"],
      ["Mobile", "Apple", ""],
      ["x".repeat(61), "", ""],
      ["!!!", "", ""],
      ["Mobile", "Samsung", "x".repeat(61)],
    ]);
    expect(status(p)).toEqual(["error", "error", "new", "error", "error", "error"]);
    expect(p.rows[0].message).toMatch(/Header Category is empty/);
    expect(p.rows[1].message).toMatch(/Main Category is empty/);
    expect(p.rows[3].message).toMatch(/too long/);
    expect(p.rows[4].message).toMatch(/English letters or numbers/);
    expect(p.summary).toMatchObject({ errors: 5, newTotal: 2 });
    // a wrong row creates nothing: no stray "Samsung" from the last row
    expect(p.nodes.map((n) => n.name)).toEqual(["Mobile", "Apple"]);
  });

  test("the same row twice is only created once and the second is marked as a repeat", () => {
    const p = plan([["Mobile", "Apple", ""], ["mobile ", " APPLE", ""]]);
    expect(status(p)).toEqual(["new", "duplicate"]);
    expect(p.rows[1].message).toMatch(/Same as row 2/);
    expect(p.summary.newTotal).toBe(2);
  });

  test("what already exists is not created again, new things go inside it", () => {
    const hid = "64b000000000000000000001";
    const cid = "64b000000000000000000002";
    const existing = [
      { _id: hid, name: "Mobile", slug: "mobile", type: "header", parentId: null, sortOrder: 1, catalogType: "grocery" },
      { _id: cid, name: "Apple", slug: "apple", type: "category", parentId: hid, sortOrder: 1, catalogType: "grocery" },
    ];
    const p = plan([["mobile", "apple", ""], ["Mobile", "Apple", "iPhone 16"], ["Mobile", "Nokia", ""]], existing);
    expect(status(p)).toEqual(["exists", "new", "new"]);
    expect(p.nodes.map((n) => n.name)).toEqual(["iPhone 16", "Nokia"]);
    expect(String(p.nodes[0].parent.existing._id)).toBe(cid);
    expect(p.nodes[0].sortOrder).toBe(1);
    expect(p.nodes[1].sortOrder).toBe(2); // after Apple
  });

  test("uploading the same file again creates nothing", () => {
    const first = plan([["Mobile", "Apple", "iPhone 16"]]);
    const asExisting = [];
    let i = 0;
    for (const n of first.nodes) {
      n._id = `64b00000000000000000000${++i}`;
      asExisting.push({ _id: n._id, name: n.name, slug: n.slug, type: n.type, parentId: n.parent ? n.parent._id : null, sortOrder: n.sortOrder, catalogType: "grocery" });
    }
    const second = plan([["Mobile", "Apple", "iPhone 16"]], asExisting);
    expect(status(second)).toEqual(["exists"]);
    expect(second.nodes).toEqual([]);
    expect(second.summary.newTotal).toBe(0);
  });

  test("the same name under another parent is a different category", () => {
    const p = plan([["Mobile", "Accessories", ""], ["Laptop", "Accessories", ""]]);
    expect(p.summary.newMain).toBe(2);
  });

  test("page links (slugs) are unique, also against existing ones and inside the file", () => {
    const existing = [{ _id: "64b000000000000000000009", name: "Apple Fruits", slug: "apple", type: "header", parentId: null, sortOrder: 5, catalogType: "grocery" }];
    const p = plan([["Mobile", "Apple", ""], ["Laptop", "Apple", ""], ["Phones", "", ""], ["PHONES!", "", ""]], existing);
    const slugs = p.nodes.map((n) => n.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    expect(slugs).not.toContain("apple");
    expect(p.nodes.find((n) => n.name === "Apple" && n.parent.name === "Mobile").slug).toBe("apple-mobile");
    expect(p.nodes.find((n) => n.name === "Apple" && n.parent.name === "Laptop").slug).toBe("apple-laptop");
    expect(p.nodes.find((n) => n.name === "Phones").slug).toBe("phones");
    expect(p.nodes.find((n) => n.name === "PHONES!").slug).toBe("phones-2");
  });

  test("the sub-category of a new main category is planned under it, in order", () => {
    const p = plan([["Mobile", "Apple", "iPhone"]]);
    expect(p.nodes.map((n) => n.sortOrder)).toEqual([1, 1, 1]);
  });

  test("publicPlan returns plain data only", () => {
    const pub = publicPlan(plan([["Mobile", "Apple", ""], ["", "x", ""]]));
    expect(pub.rows).toEqual([
      { row: 2, path: "Mobile > Apple", status: "new", message: expect.stringMatching(/^Will create/) },
      { row: 3, path: "x", status: "error", message: expect.any(String) },
    ]);
    expect(pub.willCreate).toEqual([
      { type: "header", name: "Mobile", slug: "mobile" },
      { type: "category", name: "Apple", slug: "apple" },
    ]);
    expect(JSON.stringify(pub)).not.toMatch(/parent/);
  });
});

describe("category bulk upload: saving", () => {
  const fakeDb = (failFor = () => false) => {
    const created = [];
    return {
      created,
      createCategory: async (data) => {
        if (failFor(data)) {
          const e = new Error("boom");
          throw e;
        }
        const doc = { _id: `id${created.length + 1}`, ...data };
        created.push(doc);
        return doc;
      },
    };
  };

  test("parents are saved first and children point to them", async () => {
    const p = plan([["Mobile", "Apple", "iPhone 16"], ["Grocery", "", ""]]);
    const db = fakeDb();
    const out = await commitPlan(p, db);
    expect(out).toMatchObject({ created: 4, failed: 0 });
    const [mobile, apple, iphone, grocery] = db.created;
    expect(mobile).toMatchObject({ type: "header", parentId: null, catalogType: "grocery", status: "active", deliveryMode: "both", headerFontColor: "#FFFFFF" });
    expect(apple).toMatchObject({ type: "category", parentId: mobile._id, slug: "apple" });
    expect(iphone).toMatchObject({ type: "subcategory", parentId: apple._id });
    expect(grocery.parentId).toBeNull();
    expect([...out.rowStatus.values()].map((x) => x.status)).toEqual(["created", "created"]);
  });

  test("a new category goes under an EXISTING parent", async () => {
    const hid = "64b000000000000000000001";
    const p = plan([["Mobile", "Nokia", ""]], [{ _id: hid, name: "Mobile", slug: "mobile", type: "header", parentId: null, sortOrder: 1, catalogType: "refurbished" }]);
    const db = fakeDb();
    await commitPlan(p, db);
    expect(db.created).toHaveLength(1);
    expect(db.created[0]).toMatchObject({ name: "Nokia", parentId: hid, catalogType: "refurbished" });
  });

  test("when a Header cannot be saved its rows fail, the other rows are saved", async () => {
    const p = plan([["Bad", "Child", ""], ["Good", "Child", ""]]);
    const db = fakeDb((d) => d.name === "Bad");
    const out = await commitPlan(p, db);
    expect(db.created.map((d) => d.name)).toEqual(["Good", "Child"]);
    expect(out.rowStatus.get(2)).toMatchObject({ status: "error" });
    expect(out.rowStatus.get(2).message).toMatch(/Bad/);
    expect(out.rowStatus.get(3)).toMatchObject({ status: "created" });
    expect(out).toMatchObject({ created: 2, failed: 2 });
  });

  test("a clash on the page link is retried with another link", async () => {
    const p = plan([["Mobile", "", ""]]);
    let tries = 0;
    const out = await commitPlan(p, {
      createCategory: async (data) => {
        tries += 1;
        if (tries === 1) {
          const e = new Error("E11000 duplicate key error index: slug_1");
          e.code = 11000;
          e.keyPattern = { slug: 1 };
          throw e;
        }
        return { _id: "x1", ...data };
      },
    });
    expect(tries).toBe(2);
    expect(out.created).toBe(1);
  });

  test("a row that repeated an earlier row follows that row's result", async () => {
    const p = plan([["Bad", "", ""], ["Bad", "", ""]]);
    const out = await commitPlan(p, fakeDb(() => true));
    expect(out.rowStatus.get(2).status).toBe("error");
    expect(out.rowStatus.get(3).status).toBe("error");
  });

  test("payloadFor: only headers get the header colours", () => {
    const base = { name: "A", slug: "a", sortOrder: 2, catalogType: "grocery" };
    expect(payloadFor({ ...base, type: "category" }, "p").headerColor).toBeUndefined();
    expect(payloadFor({ ...base, type: "header" }, null).headerColor).toMatch(/gradient/);
  });
});

describe("category bulk upload: the Excel file", () => {
  test("the template has the 3 columns, 2 grey examples and a Read Me, and the examples are ignored", async () => {
    const buf = await buildTemplateBuffer();
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf);
    expect(wb.worksheets.map((w) => w.name)).toEqual(["Read Me First", "Categories"]);
    const matrix = await readCategoriesMatrix(buf);
    expect(matrix[0].slice(0, 3)).toEqual(["Header Category *", "Main Category", "Sub Category"]);
    expect(matrix[1][0]).toMatch(/^Example:/);
    expect(matrix.length).toBe(3);
    expect(rowsFromMatrix(matrix).fileErrors[0]).toMatch(/No category rows/);
  });

  test("a filled template is read back and planned", async () => {
    const buf = await buildTemplateBuffer();
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf);
    const ws = wb.getWorksheet("Categories");
    [["Mobile", "Apple", "iPhone 16"], ["Mobile", "Samsung", null], ["Grocery", null, null]].forEach((r, i) => {
      r.forEach((v, c) => { if (v) ws.getRow(i + 4).getCell(c + 1).value = v; });
    });
    const filled = Buffer.from(await wb.xlsx.writeBuffer());
    const { rows, fileErrors } = rowsFromMatrix(await readCategoriesMatrix(filled));
    expect(fileErrors).toEqual([]);
    expect(rows.map((r) => [r.header, r.main, r.sub])).toEqual([["Mobile", "Apple", "iPhone 16"], ["Mobile", "Samsung", ""], ["Grocery", "", ""]]);
    expect(planCategories(rows, []).summary).toMatchObject({ newHeaders: 2, newMain: 2, newSub: 1, errors: 0 });
  });

  test("something that is not an Excel file is refused", async () => {
    await expect(readCategoriesMatrix(Buffer.from("not excel"))).rejects.toThrow(/could not be read/);
  });
});
