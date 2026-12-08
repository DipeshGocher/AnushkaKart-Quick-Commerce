import React, { useEffect, useState, useMemo } from "react";
import {
  HiOutlinePhoto,
  HiOutlinePlus,
  HiOutlineXMark,
  HiOutlineCheck,
  HiOutlineArrowUp,
  HiOutlineArrowDown,
  HiOutlineSparkles,
  HiOutlineTrash,
  HiOutlineTag,
  HiOutlineBolt,
  HiOutlineArrowPath,
  HiOutlineSun,
  HiOutlineStar,
} from "react-icons/hi2";
import { adminApi } from "../services/adminApi";
import Card from "@shared/components/ui/Card";
import { useToast } from "@shared/components/ui/Toast";
import { cn } from "@/lib/utils";
import { getDefaultHomeHeroBanners } from "@shared/constants/homeHeroDefaults";
import { clearAllCache } from "@/core/api/dedupe";
import ThemedSelect from "@shared/components/ThemedSelect";
import MultiSelectDropdown from "@shared/components/MultiSelectDropdown";

// Default banners for "All" page header category sections
import freshGroceryAllBanner from "@/assets/banners/fresh_grocery_all_banner.jpg";
import electronicsAllBanner from "@/assets/banners/electronics_all_banner.jpg";
import mobilesAllBanner from "@/assets/banners/mobiles_all_banner.jpg";
import beautyAllBanner from "@/assets/banners/beauty_all_banner.jpg";
import fashionAllBanner from "@/assets/banners/fashion_all_banner.jpg";
import homeAllBanner from "@/assets/banners/home_all_banner.jpg";

// Default banners for Category pages
import groceryBannerImg from "@/assets/banners/groceries_header_banner.jpg";
import electronicsBannerImg from "@/assets/banners/electronics_section_banner.jpg";
import mobilesBannerImg from "@/assets/banners/mobiles_section_banner.jpg";
import beautyBannerImg from "@/assets/banners/beauty_section_banner.jpg";
import fashionBannerImg from "@/assets/banners/fashion_section_banner.jpg";
import homeAppliancesBannerImg from "@/assets/banners/home_appliances_section_banner.jpg";

const getDefaultCategoryHeroBanner = (name = "", slug = "") => {
  const text = `${name || ""} ${slug || ""}`.toLowerCase();
  if (/grocer/i.test(text)) return groceryBannerImg;
  if (/electr/i.test(text)) return electronicsBannerImg;
  if (/mobil|phone|smartphon/i.test(text)) return mobilesBannerImg;
  if (/beaut|cosmetic|skin/i.test(text)) return beautyBannerImg;
  if (/fashion|cloth|apparel/i.test(text)) return fashionBannerImg;
  if (/home|appliance|kitchen/i.test(text)) return homeAppliancesBannerImg;
  return null;
};

const getDefaultSectionBannerForCategory = (name = "", slug = "") => {
  const text = `${name || ""} ${slug || ""}`.toLowerCase();
  if (/grocer/i.test(text)) return freshGroceryAllBanner;
  if (/electr/i.test(text)) return electronicsAllBanner;
  if (/mobil|phone|smartphon/i.test(text)) return mobilesAllBanner;
  if (/beaut|cosmetic|skin/i.test(text)) return beautyAllBanner;
  if (/fashion|cloth|apparel/i.test(text)) return fashionAllBanner;
  if (/home|appliance|kitchen/i.test(text)) return homeAllBanner;
  return null;
};

const emptyBannerItem = () => ({
  imageUrl: "",
  title: "",
  subtitle: "",
  linkType: "none",
  linkValue: "",
  isUploading: false,
});

const ensureValidHex = (val, fallback = "#ffffff") => {
  if (!val) return fallback;
  const s = String(val).trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(s)) return s;
  if (/^#[0-9a-f]{3}$/.test(s)) {
    return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
  }
  return fallback;
};

const showHideCls =
  "w-full px-3.5 py-2 bg-white rounded-xl text-xs font-bold text-slate-900 border border-slate-200 outline-none cursor-pointer focus:border-indigo-500";

/** One colour box: picker + typed value + ready colours. Same look as the other colour boxes of this page. */
function ColorField({ label, tag, value, onChange, presets, placeholder, fallback = "#ffffff", testId }) {
  return (
    <div className="p-3.5 bg-slate-50/80 rounded-2xl border border-slate-200/80 space-y-2" data-testid={testId}>
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-bold text-slate-800">{label}</label>
        {tag ? <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">{tag}</span> : null}
      </div>
      <div className="flex items-center gap-2">
        <input
          type="color"
          value={ensureValidHex(value, fallback)}
          onChange={(e) => onChange(e.target.value.toLowerCase())}
          className="w-9 h-9 rounded-xl border border-slate-300 p-0.5 cursor-pointer bg-white flex-shrink-0"
        />
        <input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          data-testid={testId ? testId + "-text" : undefined}
          className="flex-1 min-w-0 px-2.5 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-mono text-slate-900 outline-none focus:border-indigo-500"
          placeholder={placeholder}
        />
      </div>
      <div className="flex flex-wrap items-center gap-1.5 pt-1">
        {presets.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => onChange(c)}
            className={cn(
              "w-5 h-5 rounded-full border border-slate-300 transition-transform hover:scale-110",
              value === c && "ring-2 ring-indigo-500 ring-offset-1"
            )}
            style={{ background: c }}
            title={c}
          />
        ))}
      </div>
    </div>
  );
}

const SECTION_VISIBILITY_OPTIONS = (
  <>
    <option value="active">Show on the app</option>
    <option value="hidden">Hide from the app</option>
  </>
);

export default function HeroCategoriesPerPage() {
  const { showToast } = useToast();
  const [headers, setHeaders] = useState([]);
  const [allCategories, setAllCategories] = useState([]);
  const [allSubcategories, setAllSubcategories] = useState([]);
  const [pageData, setPageData] = useState([]);
  const [loading, setLoading] = useState(true);

  // Active page selector ('home' or headerId)
  const [selectedPageId, setSelectedPageId] = useState("home");
  const [activeTab, setActiveTab] = useState("heroBanners");
  const [editingRow, setEditingRow] = useState(null);

  // Form states
  const [formBanners, setFormBanners] = useState([emptyBannerItem()]);
  const [formCategoryIds, setFormCategoryIds] = useState([]);

  // Custom Top Deals & Best Selling states
  const [formTopDealsTitle, setFormTopDealsTitle] = useState("");
  const [formTopDealsProductIds, setFormTopDealsProductIds] = useState([]);
  const [formTopDealsBgColor, setFormTopDealsBgColor] = useState("");
  const [formTopDealsTextColor, setFormTopDealsTextColor] = useState("");
  const [formTopDealsProductNameColor, setFormTopDealsProductNameColor] = useState("");
  const [formTopDealsPriceColor, setFormTopDealsPriceColor] = useState("");
  const [formBestSellingTitle, setFormBestSellingTitle] = useState("Best Selling Categories");
  const [formBestSellingCategoryIds, setFormBestSellingCategoryIds] = useState([]);

  // Custom Category Sections Banners for Home ("All") page
  const [formSectionBanners, setFormSectionBanners] = useState([]);

  // Products available for category top deals selection
  const [categoryProducts, setCategoryProducts] = useState([]);
  const [productsLoading, setProductsLoading] = useState(false);
  const [subcatSearchQuery, setSubcatSearchQuery] = useState("");

  // Curated Category Deals states
  const [formCuratedDealsEnabled, setFormCuratedDealsEnabled] = useState(true);
  const [formCuratedDealsTitle, setFormCuratedDealsTitle] = useState("");
  const [formCuratedTopBgColor, setFormCuratedTopBgColor] = useState("#FAF8F5");
  const [formCuratedBottomBgColor, setFormCuratedBottomBgColor] = useState("");
  const [formCuratedTextColor, setFormCuratedTextColor] = useState("#FFFFFF");
  const [formCuratedItems, setFormCuratedItems] = useState([]);

  // Greeting Section states ("Good afternoon..." on "All" page)
  const [formGreetingEnabled, setFormGreetingEnabled] = useState(true);
  const [formGreetingTitle, setFormGreetingTitle] = useState("Good Afternoon, {name}! ☀️");
  const [formGreetingTitleColor, setFormGreetingTitleColor] = useState("#242424");
  const [formGreetingBgColor, setFormGreetingBgColor] = useState(
    "linear-gradient(135deg, #ffe078 0%, #ffeb9c 50%, #fff2bc 100%)"
  );
  const [formGreetingCardBgColor, setFormGreetingCardBgColor] = useState("#ffffff");
  const [formGreetingCardNameBgColor, setFormGreetingCardNameBgColor] = useState("#2563eb");
  const [formGreetingCardNameTextColor, setFormGreetingCardNameTextColor] = useState("#FFFFFF");
  const [formGreetingCategoryIds, setFormGreetingCategoryIds] = useState([]);
  const [extraCategoryInfo, setExtraCategoryInfo] = useState({});

  const [saving, setSaving] = useState(false);

  // 1. Initial Load: Fetch category tree & all configs
  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      setLoading(true);
      try {
        const treeRes = await adminApi.getCategoryTree();
        const tree = treeRes.data?.results || treeRes.data?.result || [];
        const rawHeaders = Array.isArray(tree) ? tree : [];
        const headerList = rawHeaders.filter(
          (h) =>
            h.name?.trim().toLowerCase() !== "all" &&
            h.slug?.trim().toLowerCase() !== "all"
        );
        if (cancelled) return;
        setHeaders(headerList);

        const flatCategories = headerList.flatMap((h) =>
          (h.children || []).map((c) => ({ ...c, headerName: h.name }))
        );
        setAllCategories(flatCategories);

        const flatSubs = headerList.flatMap((h) =>
          (h.children || []).flatMap((c) =>
            (c.children || []).map((s) => ({
              ...s,
              parentName: c.name,
              parentId: c._id,
              headerName: h.name,
              headerId: h._id,
            }))
          )
        );
        setAllSubcategories(flatSubs);

        const homeRes = await adminApi.getHeroConfig({ pageType: "home" });
        const homeResult = homeRes.data?.result || homeRes.data || {};
        const homeBanners = homeResult.banners?.items || [];
        const homeCatIds = homeResult.categoryIds || [];

        const rows = [
          {
            id: "home",
            label: "Home Page (All)",
            pageType: "home",
            headerId: null,
            bannerCount:
              homeBanners.length > 0
                ? homeBanners.length
                : getDefaultHomeHeroBanners().length,
            categoryCount: homeCatIds.length,
            customTitle: homeResult.bestSellingTitle || "Best Selling Categories",
            curatedTitle: homeResult.curatedDeals?.title || "Top Category Deals",
            curatedCount: (homeResult.curatedDeals?.items || []).length,
            curatedEnabled: homeResult.curatedDeals?.enabled !== false,
            greetingTitle:
              homeResult.greetingSection?.title || "Good Afternoon, {name}! ☀️",
            greetingCount: (homeResult.greetingSection?.categoryIds || []).length,
            greetingEnabled: homeResult.greetingSection?.enabled !== false,
          },
        ];

        await Promise.all(
          headerList.map(async (h) => {
            const res = await adminApi.getHeroConfig({
              pageType: "header",
              headerId: h._id,
            });
            if (cancelled) return;
            const result = res.data?.result || res.data || {};
            const items = result.banners?.items || [];
            const catIds = result.categoryIds || [];
            rows.push({
              id: h._id,
              label: h.name || "Unnamed",
              pageType: "header",
              headerId: h._id,
              bannerCount: items.length,
              categoryCount: catIds.length,
              customTitle: result.topDealsTitle || `Top deals on ${h.name || "category"}`,
              dealProductCount: (result.topDealsProductIds || []).length,
              curatedTitle:
                result.curatedDeals?.title ||
                (/beaut/i.test(h.name)
                  ? "Men's grooming deals"
                  : `Deals on ${h.name}`),
              curatedCount: (result.curatedDeals?.items || []).length,
              curatedEnabled: result.curatedDeals?.enabled !== false,
            });
          })
        );

        if (!cancelled) {
          setPageData(rows);
          // Set initial page as 'home'
          const homeRow = rows[0];
          setEditingRow(homeRow);
          loadConfigIntoState(homeRow, headerList);
        }
      } catch (e) {
        if (!cancelled) console.error(e);
        showToast("Failed to load hero config", "error");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [showToast]);

  // Load configuration for selected page
  const loadConfigIntoState = async (row, availableHeaders = headers) => {
    setFormCategoryIds([]);
    setFormBanners([emptyBannerItem()]);
    setFormTopDealsTitle("");
    setFormTopDealsProductIds([]);
    setFormTopDealsBgColor("");
    setFormTopDealsTextColor("");
    setFormTopDealsProductNameColor("");
    setFormTopDealsPriceColor("");
    setFormBestSellingTitle("Best Selling Categories");
    setFormBestSellingCategoryIds([]);
    setCategoryProducts([]);
    setSubcatSearchQuery("");
    setFormCuratedDealsEnabled(true);
    setFormCuratedDealsTitle("");
    setFormCuratedTopBgColor("#FAF8F5");
    setFormCuratedBottomBgColor("");
    setFormCuratedTextColor("#FFFFFF");
    setFormCuratedItems([]);
    setFormGreetingEnabled(true);
    setFormGreetingTitle("Good Afternoon, {name}! ☀️");
    setFormGreetingTitleColor("#242424");
    setFormGreetingBgColor(
      "linear-gradient(135deg, #ffe078 0%, #ffeb9c 50%, #fff2bc 100%)"
    );
    setFormGreetingCardBgColor("#ffffff");
    setFormGreetingCardNameBgColor("#2563eb");
    setFormGreetingCardNameTextColor("#FFFFFF");
    setFormGreetingCategoryIds([]);

    try {
      const res = await adminApi.getHeroConfig({
        pageType: row.pageType,
        headerId: row.headerId || undefined,
      });
      const result = res.data?.result || res.data || {};
      const items = result.banners?.items || [];
      const catIds = result.categoryIds || [];

      if (row.pageType === "home") {
        setFormBanners(
          items.length === 0
            ? getDefaultHomeHeroBanners().map((banner) => ({
                ...banner,
                isUploading: false,
              }))
            : items.map((b) => ({ ...b, isUploading: false }))
        );
      } else {
        if (items.length > 0) {
          setFormBanners([{ ...items[0], isUploading: false, isDefault: false }]);
        } else {
          const defBanner = getDefaultCategoryHeroBanner(row.label, row.label);
          setFormBanners([
            defBanner
              ? {
                  imageUrl: defBanner,
                  title: row.label,
                  isUploading: false,
                  isDefault: true,
                }
              : emptyBannerItem(),
          ]);
        }
      }
      setFormCategoryIds(Array.isArray(catIds) ? catIds : []);

      if (row.pageType === "home") {
        const greeting = result.greetingSection || {};
        setFormGreetingEnabled(greeting.enabled !== false);
        setFormGreetingTitle(greeting.title || "Good Afternoon, {name}! ☀️");
        setFormGreetingTitleColor(greeting.titleColor || "#242424");
        setFormGreetingBgColor(
          greeting.bgColor ||
            "linear-gradient(135deg, #ffe078 0%, #ffeb9c 50%, #fff2bc 100%)"
        );
        setFormGreetingCardBgColor(greeting.cardBgColor || "#ffffff");
        setFormGreetingCardNameBgColor(greeting.cardNameBgColor || "#2563eb");
        setFormGreetingCardNameTextColor(
          greeting.cardNameTextColor || "#FFFFFF"
        );
        const extraMap = {};
        if (Array.isArray(greeting.categoryIds)) {
          greeting.categoryIds.forEach((c) => {
            if (c && typeof c === "object" && (c._id || c.id)) {
              extraMap[String(c._id || c.id)] = c;
            }
          });
        }
        setExtraCategoryInfo(extraMap);
        setFormGreetingCategoryIds(
          Array.isArray(greeting.categoryIds)
            ? greeting.categoryIds.map((c) => String(c?._id || c))
            : []
        );

        setFormBestSellingTitle(
          result.bestSellingTitle || "Best Selling Categories"
        );
        setFormBestSellingCategoryIds(
          Array.isArray(result.bestSellingCategoryIds)
            ? result.bestSellingCategoryIds.map((c) => String(c?._id || c))
            : []
        );

        const savedSections = Array.isArray(result.categorySectionBanners)
          ? result.categorySectionBanners
          : [];
        const validHeaders = availableHeaders.filter(
          (h) =>
            h.name?.trim().toLowerCase() !== "all" &&
            h.slug?.trim().toLowerCase() !== "all"
        );

        const initialSections = validHeaders.map((h) => {
          const found = savedSections.find(
            (s) => String(s.headerId) === String(h._id)
          );
          if (found && Array.isArray(found.banners) && found.banners.length > 0) {
            return {
              headerId: h._id,
              headerName: h.name,
              banners: [
                { ...found.banners[0], isUploading: false, isDefault: false },
              ],
            };
          }
          const defBanner = getDefaultSectionBannerForCategory(h.name, h.slug);
          return {
            headerId: h._id,
            headerName: h.name,
            banners: [
              defBanner
                ? {
                    imageUrl: defBanner,
                    title: h.name,
                    isUploading: false,
                    isDefault: true,
                  }
                : emptyBannerItem(),
            ],
          };
        });
        setFormSectionBanners(initialSections);
      } else {
        setFormTopDealsTitle(
          result.topDealsTitle || `Top deals on ${row.label}`
        );
        setFormTopDealsProductIds(
          Array.isArray(result.topDealsProductIds)
            ? result.topDealsProductIds.map((p) => String(p?._id || p))
            : []
        );
        setFormTopDealsBgColor(result.topDealsBgColor || "");
        setFormTopDealsTextColor(result.topDealsTextColor || "");
        setFormTopDealsProductNameColor(result.topDealsProductNameColor || "");
        setFormTopDealsPriceColor(result.topDealsPriceColor || "");

        // Fetch products for category top deals selection
        setProductsLoading(true);
        try {
          const prodRes = await adminApi.getProducts({
            headerId: row.headerId,
            limit: 150,
            allProducts: "true",
          });
          const fetchedProducts =
            prodRes.data?.results ||
            prodRes.data?.result?.items ||
            prodRes.data?.result ||
            [];
          setCategoryProducts(
            Array.isArray(fetchedProducts) ? fetchedProducts : []
          );
        } catch (err) {
          console.error("Failed to fetch category products:", err);
        } finally {
          setProductsLoading(false);
        }
      }

      // Curated Deals Section
      const curated = result.curatedDeals || {};
      setFormCuratedDealsEnabled(curated.enabled !== false);
      setFormCuratedDealsTitle(
        curated.title ||
          (row.pageType === "home"
            ? "Top Category Deals"
            : `Deals on ${row.label}`)
      );
      setFormCuratedTopBgColor(curated.cardTopBgColor || "#FAF8F5");
      setFormCuratedBottomBgColor(curated.cardBottomBgColor || "");
      setFormCuratedTextColor(curated.cardTextColor || "#FFFFFF");
      setFormCuratedItems(
        Array.isArray(curated.items)
          ? curated.items.map((it) => ({
              categoryId: it.categoryId?._id || it.categoryId || null,
              title: it.title || "",
              offerText: it.offerText || "Min. 50% Off",
              imageUrl: it.imageUrl || "",
              slug: it.slug || "",
              linkValue: it.linkValue || "",
            }))
          : []
      );
    } catch (e) {
      console.error(e);
      showToast("Failed to fetch page configuration", "error");
    }
  };

  // Switch active page via dropdown
  const handlePageSelect = (pageId) => {
    setSelectedPageId(pageId);
    const row = pageData.find((r) => String(r.id) === String(pageId));
    if (row) {
      setEditingRow(row);
      loadConfigIntoState(row);
      // Reset active tab if current tab is not applicable to target page
      if (row.pageType !== "home" && (activeTab === "greetingCategories" || activeTab === "sectionBanners" || activeTab === "bestSelling")) {
        setActiveTab("heroBanners");
      }
    }
  };

  const updateBannerItem = (idx, changes) => {
    setFormBanners((prev) => {
      const next = [...prev];
      next[idx] = { ...next[idx], ...changes };
      return next;
    });
  };

  const addBannerItem = () => {
    setFormBanners((prev) => [...prev, emptyBannerItem()]);
  };

  const removeBannerItem = (idx) => {
    setFormBanners((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleBannerFileChange = async (idx, file) => {
    if (!file) return;
    updateBannerItem(idx, { isUploading: true });
    try {
      const fd = new FormData();
      fd.append("image", file);
      const res = await adminApi.uploadExperienceBanner(fd);
      const url = res.data?.result?.url || res.data?.url;
      if (!url) throw new Error("Upload failed");
      updateBannerItem(idx, { imageUrl: url, isUploading: false, isDefault: false });
      showToast("Banner image uploaded", "success");
    } catch (e) {
      console.error(e);
      updateBannerItem(idx, { isUploading: false });
      showToast("Failed to upload banner image", "error");
    }
  };

  const updateSectionBannerItem = (secIdx, changes) => {
    setFormSectionBanners((prev) => {
      const next = [...prev];
      const sec = { ...next[secIdx] };
      const current = sec.banners?.[0] || emptyBannerItem();
      sec.banners = [{ ...current, ...changes, isDefault: false }];
      next[secIdx] = sec;
      return next;
    });
  };

  const handleSectionBannerFileChange = async (secIdx, file) => {
    if (!file) return;
    updateSectionBannerItem(secIdx, { isUploading: true });
    try {
      const fd = new FormData();
      fd.append("image", file);
      const res = await adminApi.uploadExperienceBanner(fd);
      const url = res.data?.result?.url || res.data?.url;
      if (!url) throw new Error("Upload failed");
      updateSectionBannerItem(secIdx, { imageUrl: url, isUploading: false, isDefault: false });
      showToast("Section banner image uploaded successfully", "success");
    } catch (e) {
      console.error(e);
      updateSectionBannerItem(secIdx, { isUploading: false });
      showToast("Failed to upload section banner image", "error");
    }
  };

  const toggleGreetingCategory = (catId) => {
    const idStr = String(catId);
    setFormGreetingCategoryIds((prev) =>
      prev.includes(idStr) ? prev.filter((id) => id !== idStr) : [...prev, idStr]
    );
  };

  const moveGreetingCategory = (idx, direction) => {
    setFormGreetingCategoryIds((prev) => {
      const targetIdx = idx + direction;
      if (targetIdx < 0 || targetIdx >= prev.length) return prev;
      const copy = [...prev];
      const temp = copy[idx];
      copy[idx] = copy[targetIdx];
      copy[targetIdx] = temp;
      return copy;
    });
  };

  /** The dropdown gives the whole new list of chosen sub categories: new ones become cards, removed ones are dropped. */
  const setCuratedSelection = (nextIds) => {
    const wanted = nextIds.map(String);
    const wantedSet = new Set(wanted);
    setFormCuratedItems((prev) => {
      const kept = prev.filter((it) => !it.categoryId || wantedSet.has(String(it.categoryId)));
      const have = new Set(kept.map((it) => String(it.categoryId)));
      const added = [];
      for (const id of wanted) {
        if (have.has(id)) continue;
        const sub = scopedAvailableSubcategories.find((x) => String(x._id || x.id) === id);
        if (!sub) continue;
        added.push({
          categoryId: id,
          title: sub.name,
          offerText: "Min. 50% Off",
          imageUrl: sub.image || sub.icon || "",
          slug: sub.slug || "",
        });
      }
      return [...kept, ...added];
    });
  };

  const removeCuratedItem = (idx) => {
    setFormCuratedItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const moveCuratedItem = (idx, direction) => {
    setFormCuratedItems((prev) => {
      const targetIdx = idx + direction;
      if (targetIdx < 0 || targetIdx >= prev.length) return prev;
      const copy = [...prev];
      const temp = copy[idx];
      copy[idx] = copy[targetIdx];
      copy[targetIdx] = temp;
      return copy;
    });
  };

  const updateCuratedItemOffer = (idx, offerText) => {
    setFormCuratedItems((prev) => {
      const copy = [...prev];
      copy[idx] = { ...copy[idx], offerText };
      return copy;
    });
  };

  const updateCuratedItemTitle = (idx, title) => {
    setFormCuratedItems((prev) => {
      const copy = [...prev];
      copy[idx] = { ...copy[idx], title };
      return copy;
    });
  };

  const handleSave = async () => {
    if (!editingRow) return;

    const rawBanners =
      editingRow.pageType === "home" ? formBanners : formBanners.slice(0, 1);
    const items = rawBanners
      .filter((b) => b && b.imageUrl && !b.isDefault)
      .map((b) => ({
        imageUrl: b.imageUrl,
        title: b.title || "",
        subtitle: b.subtitle || "",
        linkType: b.linkType || "none",
        linkValue: b.linkValue || "",
        status: b.status || "active",
      }));

    setSaving(true);
    try {
      const cleanedSectionBanners =
        editingRow.pageType === "home"
          ? formSectionBanners
              .map((sec) => {
                const b = sec.banners?.[0];
                const hasCustom = b && b.imageUrl && !b.isDefault;
                return {
                  headerId: sec.headerId,
                  headerName: sec.headerName,
                  banners: hasCustom
                    ? [
                        {
                          imageUrl: b.imageUrl,
                          title: b.title || sec.headerName,
                          subtitle: b.subtitle || "",
                          linkType: b.linkType || "header",
                          linkValue: b.linkValue || String(sec.headerId),
                          status: b.status || "active",
                        },
                      ]
                    : [],
                };
              })
              .filter((sec) => sec.banners.length > 0)
          : [];

      await adminApi.setHeroConfig({
        pageType: editingRow.pageType,
        headerId: editingRow.headerId || undefined,
        banners: { items },
        categoryIds: formCategoryIds,
        greetingSection:
          editingRow.pageType === "home"
            ? {
                enabled: formGreetingEnabled,
                title: formGreetingTitle.trim(),
                titleColor: formGreetingTitleColor.trim() || "#242424",
                bgColor:
                  formGreetingBgColor.trim() ||
                  "linear-gradient(135deg, #ffe078 0%, #ffeb9c 50%, #fff2bc 100%)",
                cardBgColor: formGreetingCardBgColor.trim() || "#ffffff",
                cardNameBgColor: formGreetingCardNameBgColor.trim() || "#2563eb",
                cardNameTextColor:
                  formGreetingCardNameTextColor.trim() || "#FFFFFF",
                categoryIds: formGreetingCategoryIds,
              }
            : undefined,
        topDealsTitle: formTopDealsTitle,
        topDealsProductIds: formTopDealsProductIds,
        topDealsBgColor: formTopDealsBgColor,
        topDealsTextColor: formTopDealsTextColor,
        topDealsProductNameColor: formTopDealsProductNameColor,
        topDealsPriceColor: formTopDealsPriceColor,
        bestSellingTitle: formBestSellingTitle,
        bestSellingCategoryIds: formBestSellingCategoryIds,
        categorySectionBanners: cleanedSectionBanners,
        curatedDeals: {
          enabled: formCuratedDealsEnabled,
          title: formCuratedDealsTitle.trim(),
          cardTopBgColor: formCuratedTopBgColor?.trim() || "#FAF8F5",
          cardBottomBgColor:
            formCuratedBottomBgColor?.trim() ||
            (editingRow.pageType === "home" ? "#1e3a8a" : ""),
          cardTextColor: formCuratedTextColor?.trim() || "#FFFFFF",
          items: formCuratedItems.map((it, idx) => ({
            categoryId: (typeof it.categoryId === "object" ? it.categoryId?._id : it.categoryId) || null,
            title: it.title?.trim() || "",
            offerText: it.offerText?.trim() || "Min. 50% Off",
            imageUrl: it.imageUrl?.trim() || "",
            linkValue: it.linkValue?.trim() || "",
            sortOrder: idx,
          })),
        },
      });

      // Synchronize with platform settings for full dual compatibility
      if (editingRow.pageType === "home") {
        try {
          await adminApi.updateSettings({
            bestSellingTitle: formBestSellingTitle,
            bestSellingCategoryIds: formBestSellingCategoryIds,
          });
        } catch (_) {}
      } else if (editingRow.pageType === "header" && editingRow.headerId) {
        try {
          await adminApi.updateSettings({
            categoryTopDeals: {
              [editingRow.headerId]: {
                title: formTopDealsTitle,
                productIds: formTopDealsProductIds,
                bgColor: formTopDealsBgColor,
                textColor: formTopDealsTextColor,
              },
            },
          });
        } catch (_) {}
      }

      try {
        clearAllCache();
        localStorage.removeItem("anushkakart:home_cache:v6");
        sessionStorage.removeItem("anushkakart:header_products_cache:v2");
        localStorage.setItem("anushkakart:cms_version", String(Date.now()));
        window.dispatchEvent(new CustomEvent("anushkakart:cms_updated"));
        if (typeof BroadcastChannel !== "undefined") {
          const bc = new BroadcastChannel("anushkakart_cms");
          bc.postMessage({ type: "cms_updated", timestamp: Date.now() });
          bc.close();
        }
      } catch (_) {}

      showToast(`${editingRow.label} CMS updated successfully`, "success");

      // Update local pageData row summary
      setPageData((prev) =>
        prev.map((p) =>
          p.id === editingRow.id
            ? {
                ...p,
                bannerCount:
                  editingRow.pageType === "home"
                    ? items.length > 0
                      ? items.length
                      : getDefaultHomeHeroBanners().length
                    : items.length,
                customTitle:
                  editingRow.pageType === "home"
                    ? formBestSellingTitle
                    : formTopDealsTitle,
                dealProductCount: formTopDealsProductIds.length,
                curatedTitle: formCuratedDealsTitle.trim() || "Category Deals",
                curatedCount: formCuratedItems.length,
                curatedEnabled: formCuratedDealsEnabled,
                greetingTitle:
                  formGreetingTitle.trim() || "Good Afternoon, {name}! ☀️",
                greetingCount: formGreetingCategoryIds.length,
                greetingEnabled: formGreetingEnabled,
              }
            : p
        )
      );
    } catch (e) {
      console.error(e);
      showToast(e.response?.data?.message || "Failed to save", "error");
    } finally {
      setSaving(false);
    }
  };

  const categoryNameMap = useMemo(() => {
    const map = new Map();
    (headers || []).forEach((h) => {
      map.set(String(h._id || h.id), { ...h, type: "header" });
    });
    (allCategories || []).forEach((c) => {
      map.set(String(c._id || c.id), { ...c, type: "category" });
    });
    (allSubcategories || []).forEach((s) => {
      map.set(String(s._id || s.id), { ...s, type: "subcategory" });
    });
    return map;
  }, [headers, allCategories, allSubcategories]);

  const allSelectableGreetingItems = useMemo(() => {
    const list = [];
    const seen = new Set();

    (allCategories || []).forEach((c) => {
      const idStr = String(c._id || c.id);
      if (!seen.has(idStr)) {
        seen.add(idStr);
        list.push({
          _id: idStr,
          name: c.name,
          image: c.image || c.icon,
          group: c.headerName ? `Main in ${c.headerName}` : "Main Category",
          type: "category",
        });
      }
    });

    (allSubcategories || []).forEach((s) => {
      const idStr = String(s._id || s.id);
      if (!seen.has(idStr)) {
        seen.add(idStr);
        list.push({
          _id: idStr,
          name: s.name,
          image: s.image || s.icon,
          group: s.parentName ? `${s.headerName} › ${s.parentName}` : s.headerName || "Subcategory",
          type: "subcategory",
        });
      }
    });

    return list;
  }, [allCategories, allSubcategories]);

  const scopedAvailableSubcategories = (allSubcategories || []).filter((s) => {
    if (!editingRow) return false;
    if (editingRow.pageType === "home") return true;
    const matchesHeaderId =
      s.headerId && String(s.headerId) === String(editingRow.headerId);
    const matchesHeaderName =
      (s.headerName || "").toLowerCase().trim() ===
      (editingRow.label || "").toLowerCase().trim();
    return matchesHeaderId || matchesHeaderName;
  });

  // What each dropdown offers (value = id; the small grey line tells where the item lives)
  const greetingOptions = allSelectableGreetingItems.map((c) => ({
    value: c._id,
    label: c.name,
    sub: c.group,
    image: c.image || "",
  }));
  const topDealOptions = categoryProducts.map((p) => ({
    value: String(p._id || p.id),
    label: p.name,
    sub: "Rs. " + (p.salePrice || p.price || 0),
    image: p.mainImage || p.image || p.variants?.[0]?.images?.[0] || "",
  }));
  const curatedOptions = scopedAvailableSubcategories.map((x) => ({
    value: String(x._id || x.id),
    label: x.name,
    sub: [x.headerName, x.parentName].filter(Boolean).join(" > "),
    image: x.image || x.icon || "",
  }));
  const bestSellingOptions = (allSubcategories || []).map((x) => ({
    value: String(x._id || x.id),
    label: x.name,
    sub: [x.headerName, x.parentName].filter(Boolean).join(" > "),
    image: x.image || x.icon || "",
  }));
  const curatedValues = formCuratedItems.map((it) => String(it.categoryId || "")).filter(Boolean);

  // Dynamic tabs definition based on active page
  const tabs = useMemo(() => {
    if (!editingRow || editingRow.pageType === "home") {
      return [
        {
          id: "heroBanners",
          label: "Top Banners",
          icon: HiOutlinePhoto,
          count: formBanners.filter((b) => b && b.imageUrl).length,
        },
        {
          id: "greetingCategories",
          label: "Welcome & Categories",
          icon: HiOutlineSun,
          count: formGreetingCategoryIds.length,
        },
        {
          id: "curatedDeals",
          label: "Deal Cards",
          icon: HiOutlineSparkles,
          count: formCuratedItems.length,
        },
        {
          id: "bestSelling",
          label: "Best Selling",
          icon: HiOutlineStar,
          count: formBestSellingCategoryIds.length,
        },
        {
          id: "sectionBanners",
          label: "Section Banners",
          icon: HiOutlineTag,
          count: formSectionBanners.filter((s) => s.banners?.[0]?.imageUrl).length,
        },
      ];
    } else {
      return [
        {
          id: "heroBanners",
          label: "Top Banner",
          icon: HiOutlinePhoto,
          count: formBanners[0]?.imageUrl ? 1 : 0,
        },
        {
          id: "curatedDeals",
          label: "Deal Cards",
          icon: HiOutlineSparkles,
          count: formCuratedItems.length,
        },
        {
          id: "topDeals",
          label: "Top Deals",
          icon: HiOutlineBolt,
          count: formTopDealsProductIds.length,
        },
      ];
    }
  }, [
    editingRow,
    formBanners,
    formGreetingCategoryIds,
    formCuratedItems,
    formSectionBanners,
    formTopDealsProductIds,
    formBestSellingCategoryIds,
  ]);

  if (loading) {
    return (
      <div className="p-8 flex items-center justify-center min-h-[400px]">
        <div className="flex flex-col items-center gap-3">
          <HiOutlineArrowPath className="h-8 w-8 text-indigo-600 animate-spin" />
          <p className="text-sm font-semibold text-slate-500">
            Loading...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-20">
      {/* ── 1. PAGE HEADER CARD ── */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-100 shadow-sm">
        <div>
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-indigo-50 text-indigo-600 rounded-xl">
              <HiOutlinePhoto className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-xl font-black text-slate-900 tracking-tight">
                Hero & Page Banners
              </h1>
              <p className="text-xs text-slate-500 font-medium">
                Choose a page, then decide what customers see on it: banners, welcome box, deal cards and products. Only what you select is shown.
              </p>
            </div>
          </div>
        </div>

        {/* Global Save Button */}
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="flex items-center justify-center gap-2 px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all shadow-md shadow-indigo-100 disabled:opacity-50 cursor-pointer active:scale-95 shrink-0"
        >
          {saving ? (
            <>
              <HiOutlineArrowPath className="h-4 w-4 animate-spin" />
              <span>Saving Changes...</span>
            </>
          ) : (
            <>
              <HiOutlineCheck className="h-4 w-4 stroke-[2.5]" />
              <span>Save Configuration</span>
            </>
          )}
        </button>
      </div>

      {/* ── 2. HEADER CATEGORY (PAGE) SELECTOR CARD (MATCHING BESTSELLERS IMAGE) ── */}
      <Card className="p-6 bg-white border border-slate-200/80 rounded-2xl shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5 flex-1 max-w-xs">
            <label className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
              <span>Page to change</span>
            </label>
            <ThemedSelect
              value={selectedPageId}
              onChange={(e) => handlePageSelect(e.target.value)}
              data-testid="hero-page-select"
              className="w-full px-4 py-2.5 bg-slate-50 hover:bg-slate-100/70 border border-slate-200 rounded-xl text-xs font-bold text-slate-900 outline-none cursor-pointer transition-colors shadow-2xs"
            >
              <option value="home">Home page</option>
              {headers.map((h) => (
                <option key={h._id} value={h._id}>
                  {h.name} page
                </option>
              ))}
            </ThemedSelect>
            <p className="text-[11px] text-slate-400 font-medium">
              Pick the page you want to change. Then use the tabs below.
            </p>
          </div>

          {editingRow && (
            <div className="flex items-center gap-2 px-4 py-2.5 bg-indigo-50/60 rounded-xl border border-indigo-100 text-xs font-semibold text-indigo-900">
              <span className="font-bold text-indigo-700">{editingRow.label}</span>
              <span className="text-indigo-400">•</span>
              <span>
                {editingRow.pageType === "home"
                  ? `${formBanners.length} top banner${formBanners.length === 1 ? "" : "s"}`
                  : formBanners[0]?.imageUrl
                  ? "Custom banner active"
                  : "Default banner"}
              </span>
            </div>
          )}
        </div>
      </Card>

      {/* ── 3. MAIN TABS NAVIGATION (MATCHING LAYOUT & BRANDING IMAGE) ── */}
      <div className="flex flex-wrap gap-2 p-1.5 bg-slate-100/80 rounded-2xl border border-slate-200/60 max-w-fit">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                "flex items-center gap-2.5 px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer",
                isActive
                  ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200/80"
                  : "text-slate-500 hover:text-slate-800 hover:bg-slate-200/40"
              )}
            >
              <Icon
                className={cn(
                  "h-4 w-4",
                  isActive ? "text-indigo-600" : "text-slate-400"
                )}
              />
              <span>{tab.label}</span>
              {tab.count !== null && (
                <span
                  className={cn(
                    "px-1.5 py-0.5 rounded-md text-[10px] font-black",
                    isActive
                      ? "bg-indigo-50 text-indigo-600"
                      : "bg-slate-200 text-slate-600"
                  )}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ── 4. TAB 1: HERO BANNERS ── */}
      {activeTab === "heroBanners" && editingRow && (
        <Card className="p-6 bg-white border border-slate-200/80 rounded-2xl shadow-sm space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-base font-black text-slate-900">
                {editingRow.pageType === "home" ? "Top Banners (slider)" : `Top Banner (${editingRow.label} page)`}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {editingRow.pageType === "home"
                  ? "These banners slide at the top of the Home page. Add as many as you want. A banner set to Hide is not shown."
                  : `One banner at the top of the ${editingRow.label} page.`}
              </p>
            </div>
            {editingRow.pageType === "home" && (
              <button
                type="button"
                onClick={addBannerItem}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-indigo-50 text-indigo-700 hover:bg-indigo-100 transition-colors cursor-pointer shadow-2xs self-start"
              >
                <HiOutlinePlus className="h-4 w-4" />
                <span>Add Banner</span>
              </button>
            )}
          </div>

          <div className="space-y-4">
            {formBanners.map((item, idx) => (
              <div
                key={idx}
                className="p-5 bg-slate-50/70 border border-slate-200/80 rounded-2xl relative group hover:border-slate-300 transition-all"
              >
                <div className="flex flex-col md:flex-row items-start md:items-center gap-5">
                  {/* Banner Image Preview / Thumbnail */}
                  <div className="w-full md:w-56 h-28 rounded-xl bg-white border border-slate-200 overflow-hidden flex items-center justify-center shrink-0 shadow-2xs relative">
                    {item.imageUrl ? (
                      <img
                        src={item.imageUrl}
                        alt={item.title || `Banner ${idx + 1}`}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="flex flex-col items-center justify-center text-slate-300">
                        <HiOutlinePhoto className="h-8 w-8" />
                        <span className="text-[10px] font-bold mt-1">No Image</span>
                      </div>
                    )}
                    {item.isUploading && (
                      <div className="absolute inset-0 bg-white/80 backdrop-blur-xs flex items-center justify-center">
                        <HiOutlineArrowPath className="h-6 w-6 text-indigo-600 animate-spin" />
                      </div>
                    )}
                  </div>

                  {/* Actions & Inputs */}
                  <div className="flex-1 min-w-0 space-y-3 w-full">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        id={`hero-banner-file-${idx}`}
                        onChange={(e) =>
                          handleBannerFileChange(idx, e.target.files?.[0])
                        }
                      />
                      <label
                        htmlFor={`hero-banner-file-${idx}`}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold cursor-pointer hover:bg-indigo-700 shadow-2xs active:scale-95 transition-all"
                      >
                        {item.imageUrl ? "Replace Image" : "Upload Banner"}
                      </label>
                      {editingRow.pageType !== "home" &&
                        !item.isDefault &&
                        getDefaultCategoryHeroBanner(editingRow.label, editingRow.label) && (
                          <button
                            type="button"
                            onClick={() => {
                              const def = getDefaultCategoryHeroBanner(
                                editingRow.label,
                                editingRow.label
                              );
                              updateBannerItem(idx, {
                                imageUrl: def,
                                isDefault: true,
                              });
                            }}
                            className="px-3 py-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 text-xs font-bold text-slate-700 transition-colors cursor-pointer"
                          >
                            Reset to Default
                          </button>
                        )}
                      <span className="text-[11px] font-medium text-slate-400">
                        {editingRow.pageType !== "home" && item.isDefault
                          ? "(Default Category Banner)"
                          : "Best size 1920 × 500 px"}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      <input
                        value={item.imageUrl || ""}
                        onChange={(e) =>
                          updateBannerItem(idx, {
                            imageUrl: e.target.value,
                            isDefault: false,
                          })
                        }
                        className="w-full px-3 py-2 bg-white rounded-xl text-xs font-medium border border-slate-200 outline-none focus:border-indigo-500"
                        placeholder="Picture link (or press Upload Banner)"
                      />
                      <input
                        value={item.linkValue || ""}
                        onChange={(e) =>
                          updateBannerItem(idx, { linkValue: e.target.value })
                        }
                        className="w-full px-3 py-2 bg-white rounded-xl text-xs font-medium border border-slate-200 outline-none focus:border-indigo-500"
                        placeholder="Where it opens, e.g. /category/electronics"
                      />
                    </div>

                    {item.imageUrl && !item.isDefault ? (
                      <div className="flex items-center gap-2.5 max-w-xs">
                        <span className="text-[11px] font-bold text-slate-600 shrink-0">On the app</span>
                        <ThemedSelect
                          value={item.status === "inactive" ? "inactive" : "active"}
                          onChange={(e) => updateBannerItem(idx, { status: e.target.value })}
                          data-testid={"hero-banner-status-" + idx}
                          className={showHideCls}
                        >
                          <option value="active">Show</option>
                          <option value="inactive">Hide</option>
                        </ThemedSelect>
                      </div>
                    ) : null}
                  </div>

                  {/* Remove Button for Carousel items */}
                  {editingRow.pageType === "home" && formBanners.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeBannerItem(idx)}
                      className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-all cursor-pointer self-start md:self-center"
                      title="Remove banner"
                    >
                      <HiOutlineTrash className="w-5 h-5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Bottom Save Action Bar */}
          <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3">
            <span className="text-xs text-slate-500 font-medium">
              Press Save to show these banners on the {editingRow.label} page.
            </span>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="flex items-center gap-2 px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all shadow-md shadow-indigo-100 disabled:opacity-50 cursor-pointer active:scale-95 shrink-0"
            >
              {saving ? (
                <>
                  <HiOutlineArrowPath className="h-4 w-4 animate-spin" />
                  <span>Saving Changes...</span>
                </>
              ) : (
                <>
                  <HiOutlineCheck className="h-4 w-4 stroke-[2.5]" />
                  <span>Save Configuration</span>
                </>
              )}
            </button>
          </div>
        </Card>
      )}

      {/* ── 5. TAB 2 (HOME ONLY): GREETING & CATEGORIES SECTION ── */}
      {activeTab === "greetingCategories" && editingRow?.pageType === "home" && (
        <Card className="p-6 bg-white border border-slate-200/80 rounded-2xl shadow-sm space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-black text-slate-900">
                  Welcome Box & Categories
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-indigo-50 text-indigo-700">
                  Home page
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                The welcome box under the top banners: a greeting, then a row of category cards. Only the categories you select are shown.
              </p>
            </div>
            <div className="w-full sm:w-52">
              <ThemedSelect
                value={formGreetingEnabled ? "active" : "hidden"}
                onChange={(e) => setFormGreetingEnabled(e.target.value === "active")}
                data-testid="greeting-visibility"
                className={showHideCls}
              >
                {SECTION_VISIBILITY_OPTIONS}
              </ThemedSelect>
            </div>
          </div>

          {/* Greeting Config Inputs */}
          <div className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700">
                Welcome text <span className="text-slate-400 font-normal">(write {"{name}"} to show the customer name)</span>
              </label>
              <input
                value={formGreetingTitle}
                onChange={(e) => setFormGreetingTitle(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900 outline-none focus:border-indigo-500"
                placeholder="Good Afternoon, {name}! ☀️"
              />
            </div>

            {/* The welcome box itself: its background and the colour of the welcome text */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5" data-testid="welcome-box-colors">
              <ColorField
                testId="greeting-bg"
                label="Welcome box background"
                tag="Whole box"
                value={formGreetingBgColor}
                onChange={setFormGreetingBgColor}
                fallback="#ffeb9c"
                placeholder="#ffeb9c or linear-gradient(...)"
                presets={[
                  "linear-gradient(135deg, #ffe078 0%, #ffeb9c 50%, #fff2bc 100%)",
                  "#ffffff",
                  "#f1f5f9",
                  "#dcfce7",
                  "#dbeafe",
                  "#fce7f3",
                  "#0f172a",
                ]}
              />
              <ColorField
                testId="greeting-title-color"
                label="Welcome text color"
                tag="Text"
                value={formGreetingTitleColor}
                onChange={setFormGreetingTitleColor}
                fallback="#242424"
                placeholder="#242424"
                presets={["#242424", "#ffffff", "#0f172a", "#7c2d12", "#14532d", "#1e3a8a"]}
              />
            </div>

            {/* 3 Color Pickers: Top BG, Bottom Name Bar BG, Name Bar Text Color */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              {/* 1. Card Top Image BG */}
              <div className="p-3.5 bg-slate-50/80 rounded-2xl border border-slate-200/80 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-800">
                    Card picture background
                  </label>
                  <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Top part</span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={formGreetingCardBgColor || "#ffffff"}
                    onChange={(e) => setFormGreetingCardBgColor(e.target.value)}
                    className="w-9 h-9 rounded-xl border border-slate-300 p-0.5 cursor-pointer bg-white flex-shrink-0"
                  />
                  <input
                    value={formGreetingCardBgColor}
                    onChange={(e) => setFormGreetingCardBgColor(e.target.value)}
                    className="flex-1 min-w-0 px-2.5 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-mono text-slate-900 outline-none focus:border-indigo-500"
                    placeholder="#ffffff"
                  />
                </div>
                <div className="flex items-center gap-1.5 pt-1">
                  {["#ffffff", "#dfece5", "#f1f5f9", "#fef3c7", "#ede9fe", "#fee2e2"].map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setFormGreetingCardBgColor(c)}
                      className={cn(
                        "w-5 h-5 rounded-full border border-slate-300 transition-transform hover:scale-110",
                        formGreetingCardBgColor === c && "ring-2 ring-indigo-500 ring-offset-1"
                      )}
                      style={{ backgroundColor: c }}
                      title={c}
                    />
                  ))}
                </div>
              </div>

              {/* 2. Name Bar BG Color (Bottom) */}
              <div className="p-3.5 bg-slate-50/80 rounded-2xl border border-slate-200/80 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-800">
                    Card name strip color
                  </label>
                  <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Bottom part</span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={formGreetingCardNameBgColor || "#2563eb"}
                    onChange={(e) => setFormGreetingCardNameBgColor(e.target.value)}
                    className="w-9 h-9 rounded-xl border border-slate-300 p-0.5 cursor-pointer bg-white flex-shrink-0"
                  />
                  <input
                    value={formGreetingCardNameBgColor}
                    onChange={(e) => setFormGreetingCardNameBgColor(e.target.value)}
                    className="flex-1 min-w-0 px-2.5 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-mono text-slate-900 outline-none focus:border-indigo-500"
                    placeholder="#2563eb"
                  />
                </div>
                <div className="flex items-center gap-1.5 pt-1">
                  {["#2563eb", "#3dae54", "#dc2626", "#7c3aed", "#0f172a", "#d97706"].map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setFormGreetingCardNameBgColor(c)}
                      className={cn(
                        "w-5 h-5 rounded-full border border-slate-300 transition-transform hover:scale-110",
                        formGreetingCardNameBgColor === c && "ring-2 ring-indigo-500 ring-offset-1"
                      )}
                      style={{ backgroundColor: c }}
                      title={c}
                    />
                  ))}
                </div>
              </div>

              {/* 3. Name Bar Text Color */}
              <div className="p-3.5 bg-slate-50/80 rounded-2xl border border-slate-200/80 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-800">
                    Card name text color
                  </label>
                  <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Text</span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={ensureValidHex(formGreetingCardNameTextColor, "#ffffff")}
                    onChange={(e) => setFormGreetingCardNameTextColor(e.target.value.toLowerCase())}
                    className="w-9 h-9 rounded-xl border border-slate-300 p-0.5 cursor-pointer bg-white flex-shrink-0"
                  />
                  <input
                    value={formGreetingCardNameTextColor}
                    onChange={(e) => setFormGreetingCardNameTextColor(e.target.value)}
                    className="flex-1 min-w-0 px-2.5 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-mono text-slate-900 outline-none focus:border-indigo-500"
                    placeholder="#ffffff"
                  />
                </div>
                <div className="flex items-center gap-1.5 pt-1">
                  {["#ffffff", "#000000", "#334155", "#fef08a", "#bbf7d0", "#fecaca"].map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setFormGreetingCardNameTextColor(c)}
                      className={cn(
                        "w-5 h-5 rounded-full border border-slate-300 transition-transform hover:scale-110",
                        ensureValidHex(formGreetingCardNameTextColor) === c && "ring-2 ring-indigo-500 ring-offset-1"
                      )}
                      style={{ backgroundColor: c }}
                      title={c}
                    />
                  ))}
                </div>
              </div>
            </div>

            {/* Live preview: the welcome box as the customer sees it */}
            <div
              className="rounded-2xl border border-black/10 p-3.5 sm:p-4 space-y-3 overflow-hidden"
              style={{ background: formGreetingBgColor || "#ffeb9c" }}
              data-testid="welcome-preview"
            >
              <span
                className="text-sm font-extrabold block"
                style={{ color: formGreetingTitleColor || "#242424" }}
                data-testid="welcome-preview-title"
              >
                {(formGreetingTitle || "Welcome, {name}!").replace(/\{name\}/gi, "Rahul")}
              </span>
              <div className="flex items-stretch gap-2.5 overflow-x-auto pb-1">
                {(formGreetingCategoryIds.length > 0
                  ? formGreetingCategoryIds.slice(0, 4).map((id) => {
                      const c = categoryNameMap.get(String(id)) || extraCategoryInfo[String(id)];
                      return { name: c?.name || "Category", image: c?.image || c?.icon || "" };
                    })
                  : [{ name: "Sample category", image: "" }]
                ).map((c, i) => (
                  <div
                    key={i}
                    className="w-24 shrink-0 rounded-xl overflow-hidden shadow-sm border border-black/5 flex flex-col"
                    style={{ backgroundColor: formGreetingCardBgColor || "#ffffff" }}
                  >
                    <div className="w-full h-14 flex items-center justify-center p-1" style={{ backgroundColor: formGreetingCardBgColor || "#ffffff" }}>
                      {c.image ? <img src={c.image} alt="" className="h-full w-full object-contain" /> : <span className="text-xl">🧸</span>}
                    </div>
                    <div className="w-full py-1.5 px-1.5 text-center" style={{ backgroundColor: formGreetingCardNameBgColor || "#2563eb" }}>
                      <span className="text-[10px] font-bold tracking-tight truncate block" style={{ color: formGreetingCardNameTextColor || "#ffffff" }}>
                        {c.name}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Reordering Row for Selected Categories */}
          {formGreetingCategoryIds.length > 0 && (
            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-2">
              <span className="text-xs font-bold text-slate-700 block">
                Order on the app ({formGreetingCategoryIds.length} selected). Use the arrows to move:
              </span>
              <div className="flex flex-wrap gap-2">
                {formGreetingCategoryIds.map((catId, idx) => {
                  const cat =
                    categoryNameMap.get(String(catId)) ||
                    extraCategoryInfo[String(catId)];
                  const catName = cat?.name || "Category";
                  const catImg = cat?.image || cat?.icon;
                  return (
                    <div
                      key={catId}
                      className="flex items-center gap-2 pl-2.5 pr-1.5 py-1.5 rounded-xl text-xs font-bold shadow-2xs border transition-all"
                      style={{
                        backgroundColor: formGreetingCardNameBgColor || "#2563eb",
                        color: formGreetingCardNameTextColor || "#ffffff",
                        borderColor: "rgba(0,0,0,0.12)",
                      }}
                    >
                      {catImg && (
                        <img
                          src={catImg}
                          alt={catName}
                          className="w-4 h-4 object-contain rounded-sm"
                          onError={(e) => {
                            e.currentTarget.style.display = "none";
                          }}
                        />
                      )}
                      <span className="truncate max-w-[160px]">{catName}</span>
                      <div className="flex items-center gap-0.5 ml-1 border-l border-white/30 pl-1.5">
                        <button
                          type="button"
                          onClick={() => moveGreetingCategory(idx, -1)}
                          disabled={idx === 0}
                          className="p-0.5 hover:opacity-75 disabled:opacity-30 cursor-pointer"
                          style={{ color: formGreetingCardNameTextColor || "#ffffff" }}
                          title="Move Left"
                        >
                          <HiOutlineArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveGreetingCategory(idx, 1)}
                          disabled={idx === formGreetingCategoryIds.length - 1}
                          className="p-0.5 hover:opacity-75 disabled:opacity-30 cursor-pointer"
                          style={{ color: formGreetingCardNameTextColor || "#ffffff" }}
                          title="Move Right"
                        >
                          <HiOutlineArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleGreetingCategory(catId)}
                          className="p-0.5 hover:opacity-75 ml-0.5 cursor-pointer"
                          style={{ color: formGreetingCardNameTextColor || "#ffffff" }}
                          title="Remove"
                        >
                          <HiOutlineXMark className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Which categories the welcome box shows */}
          <div className="space-y-2 pt-2">
            <label className="text-xs font-black text-slate-700 uppercase tracking-wider block">
              Categories to show
            </label>
            <p className="text-[11px] text-slate-400">
              Open the list and tick the categories. Only the ticked ones are shown on the app. If you tick none, all main categories are shown.
            </p>
            <MultiSelectDropdown
              triggerClassName="max-w-xs"
              data-testid="greeting-categories"
              options={greetingOptions}
              values={formGreetingCategoryIds}
              onChange={setFormGreetingCategoryIds}
              placeholder="Select categories"
              searchPlaceholder="Search categories..."
              showChips={false}
              noun="categories selected"
            />
          </div>

          {/* Bottom Save Action Bar */}
          <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3">
            <span className="text-xs text-slate-500 font-medium">
              Press Save to show these changes on the app.
            </span>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="flex items-center gap-2 px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all shadow-md shadow-indigo-100 disabled:opacity-50 cursor-pointer active:scale-95 shrink-0"
            >
              {saving ? (
                <>
                  <HiOutlineArrowPath className="h-4 w-4 animate-spin" />
                  <span>Saving Changes...</span>
                </>
              ) : (
                <>
                  <HiOutlineCheck className="h-4 w-4 stroke-[2.5]" />
                  <span>Save Configuration</span>
                </>
              )}
            </button>
          </div>
        </Card>
      )}

      {/* ── 6. TAB 2 (CATEGORY ONLY): TOP DEALS ON PRODUCTS ── */}
      {activeTab === "topDeals" && editingRow?.pageType !== "home" && (
        <Card className="p-6 bg-white border border-slate-200/80 rounded-2xl shadow-sm space-y-6">
          <div className="pb-4 border-b border-slate-100">
            <h2 className="text-base font-black text-slate-900">
              Top Deals ({editingRow.label} page)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              A coloured strip with the products you select. Only the products you select are shown.
            </p>
          </div>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700">
                Heading
              </label>
              <input
                value={formTopDealsTitle}
                onChange={(e) => setFormTopDealsTitle(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900 outline-none focus:border-indigo-500"
                placeholder={`Top deals on ${editingRow.label}`}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {/* 1. Section Background Color / Gradient */}
              <div className="p-3.5 bg-slate-50/80 rounded-2xl border border-slate-200/80 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-800">
                    Strip background
                  </label>
                  <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Background</span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={ensureValidHex(formTopDealsBgColor, "#2563eb")}
                    onChange={(e) => setFormTopDealsBgColor(e.target.value.toLowerCase())}
                    className="w-9 h-9 rounded-xl border border-slate-300 p-0.5 cursor-pointer bg-white flex-shrink-0"
                  />
                  <input
                    value={formTopDealsBgColor}
                    onChange={(e) => setFormTopDealsBgColor(e.target.value)}
                    className="flex-1 min-w-0 px-2.5 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-mono text-slate-900 outline-none focus:border-indigo-500"
                    placeholder="#2563eb or linear-gradient(...)"
                  />
                </div>
                <div className="flex items-center gap-1.5 pt-1">
                  {["#2563eb", "#059669", "#dc2626", "#7c3aed", "#0f172a", "#d97706"].map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setFormTopDealsBgColor(c)}
                      className={cn(
                        "w-5 h-5 rounded-full border border-slate-300 transition-transform hover:scale-110",
                        formTopDealsBgColor === c && "ring-2 ring-indigo-500 ring-offset-1"
                      )}
                      style={{ backgroundColor: c }}
                      title={c}
                    />
                  ))}
                </div>
              </div>

              {/* 2. Title & Card Text Color */}
              <div className="p-3.5 bg-slate-50/80 rounded-2xl border border-slate-200/80 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-800">
                    Strip text color
                  </label>
                  <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Text</span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={ensureValidHex(formTopDealsTextColor, "#ffffff")}
                    onChange={(e) => setFormTopDealsTextColor(e.target.value.toLowerCase())}
                    className="w-9 h-9 rounded-xl border border-slate-300 p-0.5 cursor-pointer bg-white flex-shrink-0"
                  />
                  <input
                    value={formTopDealsTextColor}
                    onChange={(e) => setFormTopDealsTextColor(e.target.value)}
                    className="flex-1 min-w-0 px-2.5 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-mono text-slate-900 outline-none focus:border-indigo-500"
                    placeholder="#ffffff"
                  />
                </div>
                <div className="flex items-center gap-1.5 pt-1">
                  {["#ffffff", "#0f172a", "#fef08a", "#bbf7d0", "#fecaca", "#ede9fe"].map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setFormTopDealsTextColor(c)}
                      className={cn(
                        "w-5 h-5 rounded-full border border-slate-300 transition-transform hover:scale-110",
                        formTopDealsTextColor === c && "ring-2 ring-indigo-500 ring-offset-1"
                      )}
                      style={{ backgroundColor: c }}
                      title={c}
                    />
                  ))}
                </div>
              </div>
            </div>

            {/* Mini Live Preview */}
            <div
              className="p-3.5 sm:p-4 rounded-2xl border border-black/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm transition-all"
              style={{
                background: formTopDealsBgColor || "#2563eb",
              }}
            >
              <div>
                <span
                  className="text-sm font-extrabold block drop-shadow-xs"
                  style={{ color: formTopDealsTextColor || "#ffffff" }}
                >
                  {formTopDealsTitle || `Top deals on ${editingRow.label}`}
                </span>
                <span
                  className="text-[11px] font-medium opacity-90 block mt-0.5"
                  style={{ color: formTopDealsTextColor || "#ffffff" }}
                >
                  How the strip looks on the app
                </span>
              </div>
              <div className="flex-shrink-0 flex items-center gap-2 self-center sm:self-auto bg-white/10 p-2 rounded-xl backdrop-blur-xs border border-white/20">
                <span className="text-xs font-bold text-white">🛍️ Featured Deals Slider</span>
              </div>
            </div>
          </div>

          {/* Which products the strip shows */}
          <div className="space-y-2 pt-2">
            <label className="text-xs font-black text-slate-700 uppercase tracking-wider block">
              Products to show
            </label>
            <p className="text-[11px] text-slate-400">
              Open the list and tick the products. Only the ticked ones are shown on the app.
            </p>
            <MultiSelectDropdown
              triggerClassName="max-w-xs"
              data-testid="topdeals-products"
              options={topDealOptions}
              values={formTopDealsProductIds}
              onChange={setFormTopDealsProductIds}
              loading={productsLoading}
              placeholder="Select products"
              searchPlaceholder="Search products..."
              emptyText={"No products found in " + editingRow.label}
              noun="products selected"
            />
          </div>

          {/* Bottom Save Action Bar */}
          <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3">
            <span className="text-xs text-slate-500 font-medium">
              Press Save to show these deals on the {editingRow.label} page.
            </span>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="flex items-center gap-2 px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all shadow-md shadow-indigo-100 disabled:opacity-50 cursor-pointer active:scale-95 shrink-0"
            >
              {saving ? (
                <>
                  <HiOutlineArrowPath className="h-4 w-4 animate-spin" />
                  <span>Saving Changes...</span>
                </>
              ) : (
                <>
                  <HiOutlineCheck className="h-4 w-4 stroke-[2.5]" />
                  <span>Save Configuration</span>
                </>
              )}
            </button>
          </div>
        </Card>
      )}

      {/* ── 7. TAB 3: CURATED CATEGORY DEALS (CARDS) ── */}
      {activeTab === "curatedDeals" && editingRow && (
        <Card className="p-6 bg-white border border-slate-200/80 rounded-2xl shadow-sm space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-base font-black text-slate-900">
                Deal Cards
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Small cards with an offer line (for example &quot;Min. 50% Off&quot;). One card for each sub category you select.
              </p>
            </div>
            <div className="w-full sm:w-52">
              <ThemedSelect
                value={formCuratedDealsEnabled ? "active" : "hidden"}
                onChange={(e) => setFormCuratedDealsEnabled(e.target.value === "active")}
                data-testid="curated-visibility"
                className={showHideCls}
              >
                {SECTION_VISIBILITY_OPTIONS}
              </ThemedSelect>
            </div>
          </div>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700">
                Heading
              </label>
              <input
                value={formCuratedDealsTitle}
                onChange={(e) => setFormCuratedDealsTitle(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900 outline-none focus:border-indigo-500"
                placeholder="Top Category Deals"
              />
            </div>

            {/* 3 Color Pickers: Top Container BG, Bottom Wave Color, Text Color */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              {/* 1. Card Top Container BG */}
              <div className="p-3.5 bg-slate-50/80 rounded-2xl border border-slate-200/80 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-800">
                    Card top color
                  </label>
                  <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Top part</span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={ensureValidHex(formCuratedTopBgColor, "#FAF8F5")}
                    onChange={(e) => setFormCuratedTopBgColor(e.target.value.toLowerCase())}
                    className="w-9 h-9 rounded-xl border border-slate-300 p-0.5 cursor-pointer bg-white flex-shrink-0"
                  />
                  <input
                    value={formCuratedTopBgColor}
                    onChange={(e) => setFormCuratedTopBgColor(e.target.value)}
                    className="flex-1 min-w-0 px-2.5 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-mono text-slate-900 outline-none focus:border-indigo-500"
                    placeholder="#FAF8F5"
                  />
                </div>
                <div className="flex items-center gap-1.5 pt-1">
                  {["#FAF8F5", "#ffffff", "#f1f5f9", "#fef3c7", "#ede9fe", "#e0f2fe"].map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setFormCuratedTopBgColor(c)}
                      className={cn(
                        "w-5 h-5 rounded-full border border-slate-300 transition-transform hover:scale-110",
                        formCuratedTopBgColor === c && "ring-2 ring-indigo-500 ring-offset-1"
                      )}
                      style={{ backgroundColor: c }}
                      title={c}
                    />
                  ))}
                </div>
              </div>

              {/* 2. Card Bottom Wave Color */}
              <div className="p-3.5 bg-slate-50/80 rounded-2xl border border-slate-200/80 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-800">
                    Card bottom color
                  </label>
                  <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Bottom part</span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={ensureValidHex(formCuratedBottomBgColor, "#1e3a8a")}
                    onChange={(e) => setFormCuratedBottomBgColor(e.target.value.toLowerCase())}
                    className="w-9 h-9 rounded-xl border border-slate-300 p-0.5 cursor-pointer bg-white flex-shrink-0"
                  />
                  <input
                    value={formCuratedBottomBgColor}
                    onChange={(e) => setFormCuratedBottomBgColor(e.target.value)}
                    className="flex-1 min-w-0 px-2.5 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-mono text-slate-900 outline-none focus:border-indigo-500"
                    placeholder="#1e3a8a or empty for auto"
                  />
                </div>
                <div className="flex items-center gap-1.5 pt-1">
                  {["#1e3a8a", "#0f766e", "#b91c1c", "#6b21a8", "#0f172a", "#c2410c"].map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setFormCuratedBottomBgColor(c)}
                      className={cn(
                        "w-5 h-5 rounded-full border border-slate-300 transition-transform hover:scale-110",
                        formCuratedBottomBgColor === c && "ring-2 ring-indigo-500 ring-offset-1"
                      )}
                      style={{ backgroundColor: c }}
                      title={c}
                    />
                  ))}
                </div>
              </div>

              {/* 3. Card Text Color */}
              <div className="p-3.5 bg-slate-50/80 rounded-2xl border border-slate-200/80 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-800">
                    Text color
                  </label>
                  <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Text</span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={ensureValidHex(formCuratedTextColor, "#ffffff")}
                    onChange={(e) => setFormCuratedTextColor(e.target.value.toLowerCase())}
                    className="w-9 h-9 rounded-xl border border-slate-300 p-0.5 cursor-pointer bg-white flex-shrink-0"
                  />
                  <input
                    value={formCuratedTextColor}
                    onChange={(e) => setFormCuratedTextColor(e.target.value)}
                    className="flex-1 min-w-0 px-2.5 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-mono text-slate-900 outline-none focus:border-indigo-500"
                    placeholder="#ffffff"
                  />
                </div>
                <div className="flex items-center gap-1.5 pt-1">
                  {["#ffffff", "#000000", "#fef08a", "#bbf7d0", "#fecaca", "#0f172a"].map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setFormCuratedTextColor(c)}
                      className={cn(
                        "w-5 h-5 rounded-full border border-slate-300 transition-transform hover:scale-110",
                        ensureValidHex(formCuratedTextColor) === c && "ring-2 ring-indigo-500 ring-offset-1"
                      )}
                      style={{ backgroundColor: c }}
                      title={c}
                    />
                  ))}
                </div>
              </div>
            </div>

            {/* Mini Live Preview of Wave Card */}
            <div className="p-3.5 sm:p-4 bg-slate-100/70 rounded-2xl border border-slate-200/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <span className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                  Card preview
                </span>
                <span className="text-[11px] text-slate-500 font-medium block mt-0.5">
                  How one deal card looks on the app
                </span>
              </div>
              <div className="flex-shrink-0 flex items-center gap-3 self-center sm:self-auto">
                {/* Wave Card Sample */}
                <div className="w-28 rounded-2xl overflow-hidden shadow-sm border border-slate-200/80 flex flex-col">
                  {/* Upper Image Box */}
                  <div
                    className="w-full h-14 p-1.5 flex items-center justify-center relative"
                    style={{ backgroundColor: formCuratedTopBgColor || "#FAF8F5" }}
                  >
                    <span className="text-2xl">⚡</span>
                  </div>
                  {/* Wave SVG */}
                  <div className="relative -mt-3 w-full overflow-hidden z-10 leading-none">
                    <svg viewBox="0 0 160 28" preserveAspectRatio="none" className="w-full h-3.5 block">
                      <path
                        d="M0 16 C35 22 75 24 110 12 C130 5 145 2 160 1 L160 28 L0 28 Z"
                        fill={formCuratedBottomBgColor || "#1e3a8a"}
                      />
                    </svg>
                  </div>
                  {/* Bottom Text Area */}
                  <div
                    className="w-full px-1 pb-1.5 pt-0.5 flex flex-col items-center justify-center text-center -mt-[1px]"
                    style={{ backgroundColor: formCuratedBottomBgColor || "#1e3a8a" }}
                  >
                    <span
                      className="text-[9px] font-medium leading-tight truncate w-full"
                      style={{ color: formCuratedTextColor || "#FFFFFF" }}
                    >
                      Deal Category
                    </span>
                    <span
                      className="text-[10px] font-extrabold tracking-tight leading-tight w-full"
                      style={{ color: formCuratedTextColor || "#FFFFFF" }}
                    >
                      Min. 50% Off
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Configured Deals Cards */}
          {formCuratedItems.length > 0 && (
            <div className="space-y-3">
              <span className="text-xs font-bold text-slate-700 block">
                Your deal cards ({formCuratedItems.length}). Change the text or order here:
              </span>
              <div className="flex flex-wrap gap-2.5">
                {formCuratedItems.map((item, idx) => (
                  <div
                    key={idx}
                    className="p-2 bg-slate-50 border border-slate-200 rounded-xl flex items-center gap-2 relative group"
                  >
                    <div className="w-10 h-10 rounded-lg bg-white border border-slate-200 overflow-hidden shrink-0 flex items-center justify-center">
                      {item.imageUrl ? (
                        <img
                          src={item.imageUrl}
                          alt={item.title}
                          className="w-full h-full object-contain p-1"
                        />
                      ) : (
                        <HiOutlinePhoto className="w-5 h-5 text-slate-300" />
                      )}
                    </div>
                    <div className="w-44 min-w-0 space-y-1">
                      <input
                        value={item.title}
                        onChange={(e) =>
                          updateCuratedItemTitle(idx, e.target.value)
                        }
                        className="w-full px-2 py-1 bg-white rounded-lg text-xs font-bold border border-slate-200 outline-none"
                        placeholder="Card title..."
                      />
                      <input
                        value={item.offerText}
                        onChange={(e) =>
                          updateCuratedItemOffer(idx, e.target.value)
                        }
                        className="w-full px-2 py-1 bg-white rounded-lg text-xs font-semibold text-amber-700 border border-slate-200 outline-none"
                        placeholder="Offer text (e.g. Min. 50% Off)"
                      />
                    </div>
                    <div className="flex flex-col items-center">
                      <button
                        type="button"
                        onClick={() => moveCuratedItem(idx, -1)}
                        disabled={idx === 0}
                        className="p-0.5 text-slate-400 hover:text-indigo-600 disabled:opacity-30 cursor-pointer"
                      >
                        <HiOutlineArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveCuratedItem(idx, 1)}
                        disabled={idx === formCuratedItems.length - 1}
                        className="p-0.5 text-slate-400 hover:text-indigo-600 disabled:opacity-30 cursor-pointer"
                      >
                        <HiOutlineArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeCuratedItem(idx)}
                        className="p-0.5 text-slate-400 hover:text-rose-500 cursor-pointer"
                        title="Remove deal card"
                      >
                        <HiOutlineTrash className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Which sub categories get a card */}
          <div className="space-y-2 pt-2">
            <label className="text-xs font-black text-slate-700 uppercase tracking-wider block">
              Sub categories to show
            </label>
            <p className="text-[11px] text-slate-400">
              Open the list and tick the sub categories. Each ticked one becomes a card. Un-tick to remove its card.
            </p>
            <MultiSelectDropdown
              triggerClassName="max-w-xs"
              data-testid="curated-subcategories"
              options={curatedOptions}
              values={curatedValues}
              onChange={setCuratedSelection}
              placeholder="Select sub categories"
              searchPlaceholder="Search sub categories..."
              showChips={false}
              noun="sub categories selected"
            />
          </div>

          {/* Bottom Save Action Bar */}
          <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3">
            <span className="text-xs text-slate-500 font-medium">
              Press Save to show these cards on the {editingRow.label} page.
            </span>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="flex items-center gap-2 px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all shadow-md shadow-indigo-100 disabled:opacity-50 cursor-pointer active:scale-95 shrink-0"
            >
              {saving ? (
                <>
                  <HiOutlineArrowPath className="h-4 w-4 animate-spin" />
                  <span>Saving Changes...</span>
                </>
              ) : (
                <>
                  <HiOutlineCheck className="h-4 w-4 stroke-[2.5]" />
                  <span>Save Configuration</span>
                </>
              )}
            </button>
          </div>
        </Card>
      )}

      {/* ── TAB (HOME ONLY): BEST SELLING CATEGORIES (shown right after the Weekly Deals cards) ── */}
      {activeTab === "bestSelling" && editingRow?.pageType === "home" && (
        <Card className="p-6 bg-white border border-slate-200/80 rounded-2xl shadow-sm space-y-6">
          <div className="pb-4 border-b border-slate-100">
            <h2 className="text-base font-black text-slate-900">Best Selling Categories</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              The two-row picture slider on the Home page, right after the deal cards. Only the sub categories you select are shown.
            </p>
          </div>

          <div className="space-y-1.5 max-w-md">
            <label className="text-xs font-bold text-slate-700">Section heading</label>
            <input
              value={formBestSellingTitle}
              onChange={(e) => setFormBestSellingTitle(e.target.value)}
              data-testid="bestselling-title"
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900 outline-none focus:border-indigo-500"
              placeholder="Best Selling Categories"
            />
          </div>

          <div className="space-y-2">
            <label className="text-xs font-black text-slate-700 uppercase tracking-wider block">
              Sub categories to show
            </label>
            <p className="text-[11px] text-slate-400">
              Open the list and tick the sub categories. They show in the order you tick them. If you tick none, the app picks popular ones by itself.
            </p>
            <MultiSelectDropdown
              triggerClassName="max-w-xs"
              data-testid="bestselling-categories"
              options={bestSellingOptions}
              values={formBestSellingCategoryIds}
              onChange={setFormBestSellingCategoryIds}
              placeholder="Select sub categories"
              searchPlaceholder="Search sub categories..."
              noun="sub categories selected"
            />
          </div>

          <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3">
            <span className="text-xs text-slate-500 font-medium">Press Save to show these on the Home page.</span>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="flex items-center gap-2 px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all shadow-md shadow-indigo-100 disabled:opacity-50 cursor-pointer active:scale-95 shrink-0"
            >
              {saving ? (
                <>
                  <HiOutlineArrowPath className="h-4 w-4 animate-spin" />
                  <span>Saving Changes...</span>
                </>
              ) : (
                <>
                  <HiOutlineCheck className="h-4 w-4 stroke-[2.5]" />
                  <span>Save Configuration</span>
                </>
              )}
            </button>
          </div>
        </Card>
      )}

      {/* ── 8. TAB 4 (HOME ONLY): CATEGORY SECTION BANNERS ── */}
      {activeTab === "sectionBanners" && editingRow?.pageType === "home" && (
        <Card className="p-6 bg-white border border-slate-200/80 rounded-2xl shadow-sm space-y-6">
          <div className="pb-4 border-b border-slate-100">
            <h2 className="text-base font-black text-slate-900">
              Section Banners (Home page)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              One banner above each category section on the Home page (Groceries, Electronics...). Set a banner to Hide to remove it from the app.
            </p>
          </div>

          <div className="space-y-4">
            {formSectionBanners.map((sec, secIdx) => {
              const banner = sec.banners?.[0] || emptyBannerItem();
              return (
                <div
                  key={sec.headerId}
                  className="p-5 bg-slate-50/70 border border-slate-200/80 rounded-2xl relative"
                >
                  <div className="flex items-center justify-between mb-3 pb-2 border-b border-slate-200/60">
                    <span className="text-xs font-black text-slate-800 uppercase tracking-wider flex items-center gap-2">
                      <HiOutlineTag className="h-4 w-4 text-indigo-600" />
                      {sec.headerName} banner
                    </span>
                    {banner.imageUrl && banner.isDefault ? (
                      <span className="text-[10px] font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full">
                        Default banner
                      </span>
                    ) : null}
                    {banner.imageUrl && !banner.isDefault ? (
                      <div className="w-36">
                        <ThemedSelect
                          value={banner.status === "inactive" ? "inactive" : "active"}
                          onChange={(e) => updateSectionBannerItem(secIdx, { status: e.target.value })}
                          data-testid={"section-banner-status-" + secIdx}
                          className={showHideCls}
                        >
                          <option value="active">Show</option>
                          <option value="inactive">Hide</option>
                        </ThemedSelect>
                      </div>
                    ) : null}
                  </div>

                  <div className="flex flex-col md:flex-row items-start md:items-center gap-5">
                    <div className="w-full md:w-56 h-28 rounded-xl bg-white border border-slate-200 overflow-hidden flex items-center justify-center shrink-0 shadow-2xs relative">
                      {banner.imageUrl ? (
                        <img
                          src={banner.imageUrl}
                          alt={banner.title || sec.headerName}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <HiOutlinePhoto className="h-8 w-8 text-slate-300" />
                      )}
                      {banner.isUploading && (
                        <div className="absolute inset-0 bg-white/80 backdrop-blur-xs flex items-center justify-center">
                          <HiOutlineArrowPath className="h-6 w-6 text-indigo-600 animate-spin" />
                        </div>
                      )}
                    </div>

                    <div className="flex-1 min-w-0 space-y-3 w-full">
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          id={`section-banner-file-${secIdx}`}
                          onChange={(e) =>
                            handleSectionBannerFileChange(
                              secIdx,
                              e.target.files?.[0]
                            )
                          }
                        />
                        <label
                          htmlFor={`section-banner-file-${secIdx}`}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold cursor-pointer hover:bg-indigo-700 shadow-2xs active:scale-95 transition-all"
                        >
                          {banner.imageUrl ? "Replace Image" : "Upload Banner"}
                        </label>
                        {!banner.isDefault && (
                          <button
                            type="button"
                            onClick={() => {
                              const def = getDefaultSectionBannerForCategory(
                                sec.headerName,
                                sec.headerName
                              );
                              updateSectionBannerItem(secIdx, {
                                imageUrl: def,
                                isDefault: true,
                              });
                            }}
                            className="px-3 py-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 text-xs font-bold text-slate-700 transition-colors cursor-pointer"
                          >
                            Reset to Default
                          </button>
                        )}
                        <span className="text-[11px] font-medium text-slate-400">
                          Best size 1200 × 300 px
                        </span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                        <input
                          value={banner.imageUrl || ""}
                          onChange={(e) =>
                            updateSectionBannerItem(secIdx, {
                              imageUrl: e.target.value,
                              isDefault: false,
                            })
                          }
                          className="w-full px-3 py-2 bg-white rounded-xl text-xs font-medium border border-slate-200 outline-none focus:border-indigo-500"
                          placeholder="Picture link (or press Upload Banner)"
                        />
                        <input
                          value={banner.linkValue || ""}
                          onChange={(e) =>
                            updateSectionBannerItem(secIdx, {
                              linkValue: e.target.value,
                            })
                          }
                          className="w-full px-3 py-2 bg-white rounded-xl text-xs font-medium border border-slate-200 outline-none focus:border-indigo-500"
                          placeholder="Where it opens, e.g. /category/electronics"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Bottom Save Action Bar */}
          <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3">
            <span className="text-xs text-slate-500 font-medium">
              Press Save to show these banners on the Home page.
            </span>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="flex items-center gap-2 px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all shadow-md shadow-indigo-100 disabled:opacity-50 cursor-pointer active:scale-95 shrink-0"
            >
              {saving ? (
                <>
                  <HiOutlineArrowPath className="h-4 w-4 animate-spin" />
                  <span>Saving Changes...</span>
                </>
              ) : (
                <>
                  <HiOutlineCheck className="h-4 w-4 stroke-[2.5]" />
                  <span>Save Configuration</span>
                </>
              )}
            </button>
          </div>
        </Card>
      )}
    </div>
  );
}
