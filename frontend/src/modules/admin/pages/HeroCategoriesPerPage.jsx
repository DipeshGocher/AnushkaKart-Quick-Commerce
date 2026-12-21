import React, { useEffect, useState, useMemo } from "react";
import {
  HiOutlinePhoto,
  HiOutlineCheck,
  HiOutlineArrowUp,
  HiOutlineArrowDown,
  HiOutlineSparkles,
  HiOutlineTrash,
  HiOutlineBolt,
  HiOutlineArrowPath,
} from "react-icons/hi2";
import { adminApi } from "../services/adminApi";
import Card from "@shared/components/ui/Card";
import { useToast } from "@shared/components/ui/Toast";
import { cn } from "@/lib/utils";
import { clearAllCache } from "@/core/api/dedupe";
import ThemedSelect from "@shared/components/ThemedSelect";
import MultiSelectDropdown from "@shared/components/MultiSelectDropdown";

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

const SECTION_VISIBILITY_OPTIONS = (
  <>
    <option value="active">Show on the app</option>
    <option value="hidden">Hide from the app</option>
  </>
);

// the products of the picker + the products already selected (the server sends those with name / price / picture)
const withSelectedProducts = (fetched, selected) => {
  const list = Array.isArray(fetched) ? [...fetched] : [];
  const have = new Set(list.map((p) => String(p._id || p.id)));
  (Array.isArray(selected) ? selected : []).forEach((p) => {
    if (p && typeof p === "object" && (p._id || p.id) && !have.has(String(p._id || p.id))) {
      have.add(String(p._id || p.id));
      list.push(p);
    }
  });
  return list;
};
const productIdOfLink = (link) => {
  const m = String(link || "").match(/^\/product\/([a-f0-9]{24})$/i);
  return m ? m[1] : "";
};

export default function HeroCategoriesPerPage() {
  const { showToast } = useToast();
  const [headers, setHeaders] = useState([]);
  const [allSubcategories, setAllSubcategories] = useState([]);
  const [pageData, setPageData] = useState([]);
  const [loading, setLoading] = useState(true);

  // Active page selector ('home' or headerId)
  const [selectedPageId, setSelectedPageId] = useState("home");
  const [activeTab, setActiveTab] = useState("topDeals");
  const [editingRow, setEditingRow] = useState(null);

  // Form states
  // Custom Top Deals & Best Selling states
  const [formTopDealsTitle, setFormTopDealsTitle] = useState("");
  const [formTopDealsProductIds, setFormTopDealsProductIds] = useState([]);
  const [formTopDealsBgColor, setFormTopDealsBgColor] = useState("");
  const [formTopDealsTextColor, setFormTopDealsTextColor] = useState("");
  const [formTopDealsProductNameColor, setFormTopDealsProductNameColor] = useState("");
  const [formTopDealsPriceColor, setFormTopDealsPriceColor] = useState("");

  // Products available for category top deals selection
  const [categoryProducts, setCategoryProducts] = useState([]);
  const [productsLoading, setProductsLoading] = useState(false);

  // Curated Category Deals states
  const [formCuratedDealsEnabled, setFormCuratedDealsEnabled] = useState(true);
  const [formCuratedDealsTitle, setFormCuratedDealsTitle] = useState("");
  const [formCuratedTopBgColor, setFormCuratedTopBgColor] = useState("#FAF8F5");
  const [formCuratedBottomBgColor, setFormCuratedBottomBgColor] = useState("");
  const [formCuratedTextColor, setFormCuratedTextColor] = useState("#FFFFFF");
  const [formCuratedItems, setFormCuratedItems] = useState([]);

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

        const rows = [
          {
            id: "home",
            label: "Home Page (All)",
            pageType: "home",
            headerId: null,
            curatedTitle: homeResult.curatedDeals?.title || "Weekly Deals",
            curatedCount: (homeResult.curatedDeals?.items || []).length,
            curatedEnabled: homeResult.curatedDeals?.enabled !== false,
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
            rows.push({
              id: h._id,
              label: h.name || "Unnamed",
              pageType: "header",
              headerId: h._id,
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
          loadConfigIntoState(homeRow);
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
  const loadConfigIntoState = async (row) => {
    setFormTopDealsTitle("");
    setFormTopDealsProductIds([]);
    setFormTopDealsBgColor("");
    setFormTopDealsTextColor("");
    setFormTopDealsProductNameColor("");
    setFormTopDealsPriceColor("");
    setCategoryProducts([]);
    setFormCuratedDealsEnabled(true);
    setFormCuratedDealsTitle("");
    setFormCuratedTopBgColor("#FAF8F5");
    setFormCuratedBottomBgColor("");
    setFormCuratedTextColor("#FFFFFF");
    setFormCuratedItems([]);

    try {
      const res = await adminApi.getHeroConfig({
        pageType: row.pageType,
        headerId: row.headerId || undefined,
      });
      const result = res.data?.result || res.data || {};

      if (row.pageType === "home") {

        // Deals of the Day (the home page of the app): the products the admin picked
        setFormTopDealsTitle(result.topDealsTitle || "");
        setFormTopDealsProductIds(
          Array.isArray(result.topDealsProductIds)
            ? result.topDealsProductIds.map((p) => String(p?._id || p))
            : []
        );
        setFormTopDealsBgColor(result.topDealsBgColor || "");
        setFormTopDealsTextColor(result.topDealsTextColor || "");
        setFormTopDealsProductNameColor(result.topDealsProductNameColor || "");
        setFormTopDealsPriceColor(result.topDealsPriceColor || "");
        setProductsLoading(true);
        try {
          const prodRes = await adminApi.getProducts({ limit: 200, allProducts: "true" });
          const fetchedProducts =
            prodRes.data?.results || prodRes.data?.result?.items || prodRes.data?.result || [];
          setCategoryProducts(withSelectedProducts(fetchedProducts, result.topDealsProductIds));
        } catch (err) {
          console.error("Failed to fetch products for Deals of the Day:", err);
          setCategoryProducts(withSelectedProducts([], result.topDealsProductIds));
        } finally {
          setProductsLoading(false);
        }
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
          setCategoryProducts(withSelectedProducts(fetchedProducts, result.topDealsProductIds));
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
            ? "Weekly Deals"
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
      if (row.pageType !== "home" && activeTab !== "topDeals") {
        setActiveTab("topDeals");
      }
    }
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

  /** The dropdown gives the whole new list of chosen products: a new one becomes a card that opens the product. */
  const setCuratedProductSelection = (nextIds) => {
    const wanted = nextIds.map(String);
    const wantedSet = new Set(wanted);
    setFormCuratedItems((prev) => {
      const kept = prev.filter((it) => {
        const pid = productIdOfLink(it.linkValue);
        return !pid || wantedSet.has(pid);
      });
      const have = new Set(kept.map((it) => productIdOfLink(it.linkValue)).filter(Boolean));
      const added = [];
      for (const id of wanted) {
        if (have.has(id)) continue;
        const p = categoryProducts.find((x) => String(x._id || x.id) === id);
        if (!p) continue;
        const price = Number(p.price || 0);
        const sale = Number(p.salePrice || 0);
        const pct = sale > 0 && price > sale ? Math.round(((price - sale) / price) * 100) : 0;
        added.push({
          categoryId: null,
          title: p.name,
          offerText: pct > 0 ? `${pct}% Off` : "Special Price",
          imageUrl: p.mainImage || p.image || p.images?.[0] || p.variants?.[0]?.images?.[0] || "",
          slug: "",
          linkValue: `/product/${id}`,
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

    setSaving(true);
    try {
      await adminApi.setHeroConfig({
        pageType: editingRow.pageType,
        headerId: editingRow.headerId || undefined,
        topDealsTitle: formTopDealsTitle,
        topDealsProductIds: formTopDealsProductIds,
        topDealsBgColor: formTopDealsBgColor,
        topDealsTextColor: formTopDealsTextColor,
        topDealsProductNameColor: formTopDealsProductNameColor,
        topDealsPriceColor: formTopDealsPriceColor,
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
      if (editingRow.pageType === "header" && editingRow.headerId) {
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
                customTitle: formTopDealsTitle,
                dealProductCount: formTopDealsProductIds.length,
                curatedTitle: formCuratedDealsTitle.trim() || "Category Deals",
                curatedCount: formCuratedItems.length,
                curatedEnabled: formCuratedDealsEnabled,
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
  const curatedValues = formCuratedItems.map((it) => String(it.categoryId || "")).filter(Boolean);
  const curatedProductValues = formCuratedItems.map((it) => productIdOfLink(it.linkValue)).filter(Boolean);

  // Dynamic tabs definition based on active page
  const tabs = useMemo(() => {
    if (!editingRow || editingRow.pageType === "home") {
      return [
        {
          id: "topDeals",
          label: "Deals of the Day",
          icon: HiOutlineBolt,
          count: formTopDealsProductIds.length,
        },
        {
          id: "curatedDeals",
          label: "Weekly Deals",
          icon: HiOutlineSparkles,
          count: formCuratedItems.length,
        },
      ];
    } else {
      return [
        {
          id: "topDeals",
          label: "Deals of the Day",
          icon: HiOutlineBolt,
          count: formTopDealsProductIds.length,
        },
      ];
    }
  }, [
    editingRow,
    formCuratedItems,
    formTopDealsProductIds,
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
                Page Content (Hero)
              </h1>
              <p className="text-xs text-slate-500 font-medium">
                Choose a page, then decide what customers see on it: Deals of the Day and the Weekly Deals cards. Slider and strip banners are in <a href="/admin/banner-manager" className="font-bold text-indigo-600 underline">Banner Manager</a>.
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

      {/* Slider banners moved to Admin CMS > Banner Manager */}
      {/* ── 6. TAB 2 (CATEGORY ONLY): TOP DEALS ON PRODUCTS ── */}
      {activeTab === "topDeals" && editingRow && (
        <Card className="p-6 bg-white border border-slate-200/80 rounded-2xl shadow-sm space-y-6">
          <div className="pb-4 border-b border-slate-100">
            <h2 className="text-base font-black text-slate-900">
              Deals of the Day ({editingRow.label} page)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {editingRow.pageType === "home"
                ? "Shown in the app on the Home page as \"Deals Of The Day\". Only the products you select are shown."
                : "Shown in the app on this page as \"Deals Of The Day\", and as the coloured Top Deals strip on the website. Only the products you select are shown."}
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
                placeholder={editingRow.pageType === "home" ? "Deals Of The Day" : `Top deals on ${editingRow.label}`}
              />
            </div>

            {editingRow.pageType !== "home" && (<>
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
            </>)}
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
              emptyText={editingRow.pageType === "home" ? "No products found" : "No products found in " + editingRow.label}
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
                {editingRow.pageType === "home" ? "Weekly Deals" : "Deal Cards"}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Small cards with an offer line (for example &quot;Min. 50% Off&quot;). One card for each sub category or product you select. A product card opens that product.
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

          {/* Which products get a card */}
          <div className="space-y-2 pt-2">
            <label className="text-xs font-black text-slate-700 uppercase tracking-wider block">
              Products to show
            </label>
            <p className="text-[11px] text-slate-400">
              Open the list and tick the products. Each ticked one becomes a card with its picture and name, and opens the product. You can change the offer text above.
            </p>
            <MultiSelectDropdown
              triggerClassName="max-w-xs"
              data-testid="curated-products"
              options={topDealOptions}
              values={curatedProductValues}
              onChange={setCuratedProductSelection}
              loading={productsLoading}
              placeholder="Select products"
              searchPlaceholder="Search products..."
              showChips={false}
              emptyText="No products found"
              noun="products selected"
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

    </div>
  );
}
