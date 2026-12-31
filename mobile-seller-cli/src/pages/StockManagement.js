import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import TextInput from "../components/TextInput";
import { useRouter } from "../navigation/router";
import { Image } from "../components/Img";
import { AlertTriangle, ArrowUpDown, Box, CalendarDays, ClipboardList, PackageX, Plus, Minus } from "lucide-react-native";
import { sellerApi } from "../api/sellerApi";
import { apiErrorMessage } from "../api/client";
import Page from "../components/Page";
import { Pagination, SearchBox } from "../components/extras";
import { Button, Sheet, SelectField, VariantBadge } from "../components/ui";
import { colors, fonts, radius } from "../theme";
import useLiveRefresh from "../live/useLiveRefresh";
import { toast } from "../utils/toast";

const PAGE_SIZE = 20;

const SORTS = [
  { value: "stock-asc", label: "Stock: Low to High" },
  { value: "stock-desc", label: "Stock: High to Low" },
  { value: "name-asc", label: "Name: A to Z" },
  { value: "name-desc", label: "Name: Z to A" },
  { value: "category-asc", label: "Category: A to Z" },
  { value: "category-desc", label: "Category: Z to A" },
];

const money = (n) => `₹${Number(n || 0).toLocaleString("en-IN")}`;

const StockRow = memo(function StockRow({ item, onAdjust, onPrice }) {
  const low = item.stock > 0 && item.stock <= item.threshold;
  return (
    <View style={s.item}>
      <View style={{ flexDirection: "row", gap: 12 }}>
        <View style={s.thumb}>
          {item.mainImage ? <Image source={{ uri: item.mainImage }} style={{ height: "100%", width: "100%" }} contentFit="cover" /> : <Box size={24} color={colors.slate600} />}
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.itemName} numberOfLines={2}>{item.name}</Text>
          <Text style={s.code} numberOfLines={1}>Product Code: {item.sku || "N/A"}</Text>
          {item.headerId?.name || item.categoryId?.name ? (
            <View style={s.catChip}>
              <Text style={s.catChipText} numberOfLines={1}>{item.headerId?.name || item.categoryId?.name}</Text>
            </View>
          ) : null}
        </View>
      </View>
      <View style={s.itemMid}>
        <View>
          <Text style={[s.units, item.stock === 0 ? { color: colors.slate400 } : low ? { color: "#D97706" } : null]}>{item.stock} units</Text>
          {Array.isArray(item.variants) && item.variants.length > 0 ? <Text style={s.small}>{item.variants.length} variants</Text> : null}
          {low ? <Text style={s.lowTag}>Low Stock</Text> : null}
        </View>
        <VariantBadge variant={item.status === "In Stock" ? "success" : item.status === "Low Stock" ? "warning" : "error"} label={item.status} textStyle={s.badgeText} />
        <View style={{ alignItems: "flex-end" }}>
          <Text style={s.price}>{money(item.price)}</Text>
          {Number(item.mrp) > Number(item.price) ? <Text style={s.mrp}>{money(item.mrp)}</Text> : null}
        </View>
      </View>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Pressable onPress={() => onAdjust(item)} style={[s.rowBtn, { backgroundColor: colors.slate100 }]}>
          <Text style={[s.rowBtnText, { color: colors.slate600 }]}>Stock</Text>
        </Pressable>
        <Pressable onPress={() => onPrice(item)} style={[s.rowBtn, { backgroundColor: colors.slate900 }]}>
          <Text style={[s.rowBtnText, { color: colors.white }]}>Price</Text>
        </Pressable>
      </View>
    </View>
  );
});

export default function StockManagement() {
  const router = useRouter();
  const [activeView, setActiveView] = useState("inventory"); // 'inventory' | 'history'
  const [searchTerm, setSearchTerm] = useState("");
  const [filterStatus, setFilterStatus] = useState("All");
  const [sortBy, setSortBy] = useState("stock-asc");
  const [headerCategories, setHeaderCategories] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [inventory, setInventory] = useState([]);
  const [history, setHistory] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedItem, setSelectedItem] = useState(null); // product in the stock popup
  const [priceItem, setPriceItem] = useState(null); // product whose prices are being changed
  const [priceDraft, setPriceDraft] = useState({});
  const [isSavingPrice, setIsSavingPrice] = useState(false);
  const [liveStocks, setLiveStocks] = useState({});
  const [stockSaveState, setStockSaveState] = useState(""); // '', 'saving', 'saved'
  const liveRef = useRef({}); // latest number per row
  const savedRef = useRef({}); // last stock the server confirmed per row
  const timersRef = useRef({}); // short wait so many quick taps become ONE save
  const queueRef = useRef(Promise.resolve()); // saves run one after another
  const [page, setPage] = useState(1);

  const fetchHeaders = useCallback(() => {
    (async () => {
      try {
        let res = await sellerApi.getCategoryTree({ catalogType: "all" });
        let list = res.data?.results || res.data?.result || [];
        if (!Array.isArray(list) || list.length === 0) {
          res = await sellerApi.getCategories({ type: "header" });
          list = res.data?.results || res.data?.result || [];
        }
        if (Array.isArray(list)) setHeaderCategories(list.filter((h) => h.slug !== "all" && String(h.name || "").trim().toLowerCase() !== "all"));
      } catch {
        // the category filter is optional
      }
    })();
  }, []);
  useEffect(() => {
    fetchHeaders();
  }, [fetchHeaders]);

  const fetchInventory = useCallback(async (silent = false) => {
    if (!silent) setIsLoading(true);
    try {
      const params = { page: 1, limit: 500 };
      const res = await sellerApi.getProducts(params);
      if (!res.data.success) return;
      const payload = res.data.result || {};
      let rawProducts = Array.isArray(payload.items) ? payload.items : res.data.results || [];
      const totalPages = Number(payload.totalPages || 1);
      // more than 500 products: fetch the next pages too (up to 2000 products)
      if (totalPages > 1) {
        const more = [];
        for (let p = 2; p <= Math.min(totalPages, 4); p++) more.push(p);
        const extra = await Promise.allSettled(more.map((p) => sellerApi.getProducts({ ...params, page: p })));
        extra.forEach((r) => {
          if (r.status === "fulfilled" && r.value.data?.success) {
            const items = Array.isArray(r.value.data.result?.items) ? r.value.data.result.items : r.value.data.results || [];
            rawProducts = rawProducts.concat(items);
          }
        });
      }
      const safe = Array.isArray(rawProducts) ? rawProducts : [];
      setInventory(
        safe.map((p) => {
          const price = Number(p.salePrice || p.price || p.variants?.[0]?.salePrice || p.variants?.[0]?.price || 0);
          // with variants the real stock is the sum of the variants (never negative)
          const hasVariants = Array.isArray(p.variants) && p.variants.length > 0;
          const stock = hasVariants ? p.variants.reduce((sum, v) => sum + Math.max(0, Number(v.stock || 0)), 0) : Math.max(0, Number(p.stock || 0));
          return {
            ...p,
            id: p._id || p.id,
            stock,
            price,
            mrp: Number(p.price || 0),
            threshold: p.lowStockAlert || 5,
            status: stock === 0 ? "Out of Stock" : stock <= (p.lowStockAlert || 5) ? "Low Stock" : "In Stock",
          };
        }),
      );
    } catch {
      if (!silent) toast.error("Failed to load inventory");
    } finally {
      if (!silent) setIsLoading(false);
    }
  }, []);

  const fetchHistory = useCallback(async (silent = false) => {
    if (!silent) setIsLoading(true);
    try {
      const res = await sellerApi.getStockHistory();
      if (res.data.success) setHistory(res.data.results || res.data.result || []);
    } catch {
      if (!silent) toast.error("Failed to load stock history");
    } finally {
      if (!silent) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeView === "inventory") fetchInventory();
    else fetchHistory();
  }, [activeView, fetchInventory, fetchHistory]);
  // sold, restocked or changed by the admin: new numbers, the list stays where it is
  useLiveRefresh(
    () => {
      fetchHeaders();
      if (activeView === "inventory") fetchInventory(true);
      else fetchHistory(true);
    },
    { topics: ["catalog", "activity"] },
  );

  const stats = useMemo(
    () => [
      { label: "Total Inventory", value: inventory.reduce((a, i) => a + i.stock, 0), Icon: Box, fg: colors.brand600, bg: colors.brand50, status: "All" },
      { label: "Low Stock Items", value: inventory.filter((i) => i.stock > 0 && i.stock <= i.threshold).length, Icon: AlertTriangle, fg: "#D97706", bg: "#FFFBEB", status: "Low Stock" },
      { label: "Out of Stock", value: inventory.filter((i) => i.stock === 0).length, Icon: PackageX, fg: colors.rose600, bg: "#FFF1F2", status: "Out of Stock" },
      { label: "Stock Valuation", value: money(inventory.reduce((a, i) => a + i.stock * i.price, 0)), Icon: ArrowUpDown, fg: colors.brand600, bg: colors.brand50, status: "In Stock" },
    ],
    [inventory],
  );

  const filteredInventory = useMemo(() => {
    const term = searchTerm.toLowerCase().trim();
    const selectedHeader = headerCategories.find((h) => String(h._id || h.id) === String(selectedCategory));
    const childCategoryIds = new Set((selectedHeader?.children || []).map((c) => String(c._id || c.id)));
    const selectedHeaderName = selectedHeader?.name?.toLowerCase().trim();
    return inventory
      .filter((item) => {
        const matchesSearch = !term || String(item.name || "").toLowerCase().includes(term) || (item.sku || "").toString().toLowerCase().includes(term);
        let matchesStatus = true;
        if (filterStatus === "In Stock") matchesStatus = item.stock > 0;
        else if (filterStatus === "Low Stock") matchesStatus = item.stock > 0 && item.stock <= item.threshold;
        else if (filterStatus === "Out of Stock") matchesStatus = item.stock === 0;
        let matchesCategory = true;
        if (selectedCategory !== "all") {
          const itemHeaderId = String(item.headerId?._id || item.headerId || item.headerCategoryId?._id || item.headerCategoryId || "");
          const itemCategoryId = String(item.categoryId?._id || item.categoryId || "");
          const itemHeaderName = String(item.headerId?.name || "").toLowerCase().trim();
          matchesCategory = itemHeaderId === String(selectedCategory) || childCategoryIds.has(itemCategoryId) || (Boolean(selectedHeaderName) && itemHeaderName === selectedHeaderName);
        }
        return matchesSearch && matchesStatus && matchesCategory;
      })
      .sort((a, b) => {
        const catA = a.headerId?.name || a.categoryId?.name || "";
        const catB = b.headerId?.name || b.categoryId?.name || "";
        if (sortBy === "stock-asc") return (a.stock ?? 0) - (b.stock ?? 0);
        if (sortBy === "stock-desc") return (b.stock ?? 0) - (a.stock ?? 0);
        if (sortBy === "name-asc") return (a.name || "").localeCompare(b.name || "");
        if (sortBy === "name-desc") return (b.name || "").localeCompare(a.name || "");
        if (sortBy === "category-asc") return catA.localeCompare(catB);
        if (sortBy === "category-desc") return catB.localeCompare(catA);
        return 0;
      });
  }, [inventory, searchTerm, filterStatus, sortBy, selectedCategory, headerCategories]);

  // ---------- stock popup: one line per variant (or one for the product itself) ----------
  const stockRows = (() => {
    if (!selectedItem) return [];
    const vs = Array.isArray(selectedItem.variants) ? selectedItem.variants : [];
    if (vs.length > 0) return vs.map((v) => ({ key: String(v._id), label: v.name, current: Number(v.stock || 0), variant: v }));
    return [{ key: "main", label: selectedItem.name, current: Number(selectedItem.stock || 0), variant: null }];
  })();
  const rkOf = (row) => `${selectedItem?.id}:${row.key}`;
  const rowValue = (row) => (liveStocks[rkOf(row)] === undefined ? row.current : liveStocks[rkOf(row)]);

  // show the new number in the list straight away (no waiting for the server)
  const applyToInventory = (productId, row, delta, n) =>
    setInventory((prev) =>
      prev.map((it) => {
        if (it.id !== productId) return it;
        const stock = Math.max(0, Number(it.stock || 0) + delta);
        const variants = row.variant && Array.isArray(it.variants) ? it.variants.map((v) => (String(v._id) === row.key ? { ...v, stock: n } : v)) : it.variants;
        const status = stock === 0 ? "Out of Stock" : stock <= (it.threshold || 5) ? "Low Stock" : "In Stock";
        return { ...it, stock, variants, status };
      }),
    );

  // send what changed to the server (one call per row, one after another; a failed save is rolled back, never retried)
  const flushRow = (rk) => {
    const entry = timersRef.current[rk];
    if (!entry) return;
    clearTimeout(entry.t);
    delete timersRef.current[rk];
    const { row, productId } = entry;
    queueRef.current = queueRef.current
      .then(async () => {
        const target = liveRef.current[rk];
        const saved = savedRef.current[rk];
        const diff = target - saved;
        if (!diff) return;
        setStockSaveState("saving");
        try {
          await sellerApi.adjustStock({
            productId,
            ...(row.variant ? { variantId: row.variant._id, variantSku: row.variant.sku } : {}),
            type: diff > 0 ? "Restock" : "Correction",
            quantity: Math.abs(diff),
          });
          savedRef.current[rk] = target;
        } catch (error) {
          toast.error(`${row.label}: ${apiErrorMessage(error, "Failed to update stock")}`);
          liveRef.current[rk] = saved; // put the old number back
          setLiveStocks({ ...liveRef.current });
          applyToInventory(productId, row, saved - target, saved);
        }
      })
      .then(() => {
        if (Object.keys(timersRef.current).length === 0) {
          setStockSaveState("saved");
          fetchInventory(true);
        }
      });
  };

  const setRowValue = (row, value, waitMs = 450) => {
    const n = Math.max(0, parseInt(value, 10) || 0);
    const rk = rkOf(row);
    const prev = liveRef.current[rk] ?? row.current;
    if (n === prev) return;
    liveRef.current[rk] = n;
    setLiveStocks({ ...liveRef.current });
    applyToInventory(selectedItem.id, row, n - prev, n);
    setStockSaveState("saving");
    if (timersRef.current[rk]) clearTimeout(timersRef.current[rk].t);
    timersRef.current[rk] = { t: setTimeout(() => flushRow(rk), waitMs), row, productId: selectedItem.id };
  };

  const closeAdjustModal = () => {
    Object.keys(timersRef.current).forEach(flushRow); // save anything still waiting
    setSelectedItem(null);
  };

  const openAdjustModal = useCallback((item) => {
    const vs = Array.isArray(item.variants) ? item.variants : [];
    const rows = vs.length > 0 ? vs.map((v) => [`${item.id}:${String(v._id)}`, Number(v.stock || 0)]) : [[`${item.id}:main`, Number(item.stock || 0)]];
    rows.forEach(([rk, n]) => {
      liveRef.current[rk] = n;
      savedRef.current[rk] = n;
    });
    setLiveStocks({ ...liveRef.current });
    setStockSaveState("");
    setSelectedItem(item);
  }, []);

  // ---------- price popup: actual price (MRP) + selling price, one line per variant ----------
  const priceRows = (() => {
    if (!priceItem) return [];
    const vs = Array.isArray(priceItem.variants) ? priceItem.variants : [];
    const mk = (key, label, mrp, sale, variant) => {
      const m = Number(mrp || 0);
      const sp = Number(sale || 0);
      return { key, label, variant, mrp: m, selling: sp > 0 && sp < m ? sp : m };
    };
    if (vs.length > 0) return vs.map((v) => mk(String(v._id), v.name, v.price, v.salePrice, v));
    return [mk("main", priceItem.name, priceItem.mrp ?? priceItem.price, priceItem.salePrice, null)];
  })();
  const draftOf = (row) => priceDraft[row.key] || { price: String(row.mrp), sale: String(row.selling) };
  const setDraft = (row, patch) => setPriceDraft((prev) => ({ ...prev, [row.key]: { ...draftOf(row), ...patch } }));
  const rowCheck = (row) => {
    const d = draftOf(row);
    const price = Number(d.price);
    const sale = String(d.sale).trim() === "" ? price : Number(d.sale);
    if (!(Number.isFinite(price) && price > 0)) return "Actual price must be more than ₹0";
    if (!(Number.isFinite(sale) && sale > 0)) return "Selling price must be more than ₹0";
    if (sale > price) return "Selling price cannot be more than the actual price";
    return "";
  };
  const rowChanged = (row) => {
    const d = draftOf(row);
    const sale = String(d.sale).trim() === "" ? Number(d.price) : Number(d.sale);
    return Number(d.price) !== row.mrp || sale !== row.selling;
  };
  const changedPriceRows = priceRows.filter(rowChanged);
  const priceError = priceRows.map((r) => (rowChanged(r) ? rowCheck(r) : "")).find(Boolean) || "";

  const openPriceModal = useCallback((item) => {
    setPriceDraft({});
    setPriceItem(item);
  }, []);

  const handleSavePrice = async () => {
    if (changedPriceRows.length === 0 || priceError || isSavingPrice) return;
    setIsSavingPrice(true);
    try {
      const toSend = changedPriceRows.map((row) => {
        const d = draftOf(row);
        const price = Number(d.price);
        const sale = String(d.sale).trim() === "" ? price : Number(d.sale);
        return { row, price, salePrice: sale };
      });
      const body =
        priceItem.variants?.length > 0
          ? { variants: toSend.map((x) => ({ variantId: x.row.key, price: x.price, salePrice: x.salePrice })) }
          : { price: toSend[0].price, salePrice: toSend[0].salePrice };
      const res = await sellerApi.updatePrices(priceItem.id, body);
      const saved = res.data?.result || {};
      // show the new prices in the list at once
      setInventory((prev) =>
        prev.map((it) => {
          if (it.id !== priceItem.id) return it;
          const byId = new Map((saved.variants || []).map((v) => [String(v._id), v]));
          const variants = Array.isArray(it.variants)
            ? it.variants.map((v) => (byId.has(String(v._id)) ? { ...v, price: byId.get(String(v._id)).price, salePrice: byId.get(String(v._id)).salePrice } : v))
            : it.variants;
          const sale = Number(saved.salePrice || 0);
          return { ...it, variants, mrp: Number(saved.price || 0), salePrice: sale, price: sale > 0 ? sale : Number(saved.price || 0) };
        }),
      );
      toast.success("Price updated");
      setPriceItem(null);
      fetchInventory(true);
    } catch (error) {
      toast.error(apiErrorMessage(error, "Failed to update price"));
    } finally {
      setIsSavingPrice(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(filteredInventory.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = useMemo(() => filteredInventory.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE), [filteredInventory, safePage]);

  const categoryOptions = useMemo(() => [{ value: "all", label: "All Categories" }, ...headerCategories.map((c) => ({ value: String(c._id || c.id), label: c.name }))], [headerCategories]);

  if (isLoading && inventory.length === 0 && history.length === 0) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.page }}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={{ marginTop: 12, fontFamily: fonts.black, fontSize: 12, color: colors.slate600 }}>LOADING STOCK DATA...</Text>
      </View>
    );
  }

  const logDate = (log) =>
    log.date
      ? `${log.date.split("-").reverse().join("/")} • ${log.time || ""}`
      : `${new Date(log.createdAt).toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric" })} • ${new Date(log.createdAt).toLocaleTimeString()}`;

  const refresh = () => (activeView === "inventory" ? fetchInventory(true) : fetchHistory(true));

  return (
    <Page title="Stock & Pricing" subtitle="Change the stock and the price of your products, and track movements." onRefresh={refresh}>
      <View style={s.switcher}>
        {[
          { v: "inventory", label: "Inventory", Icon: Box },
          { v: "history", label: "Movement Log", Icon: ClipboardList },
        ].map(({ v, label, Icon }) => (
          <Pressable key={v} onPress={() => setActiveView(v)} style={[s.switchBtn, activeView === v && s.switchOn]}>
            <Icon size={16} color={activeView === v ? colors.slate900 : colors.slate600} />
            <Text style={[s.switchText, activeView === v && { color: colors.slate900 }]}>{label}</Text>
          </Pressable>
        ))}
      </View>

      {activeView === "inventory" ? (
        <>
          <View style={s.statGrid}>
            {stats.map(({ label, value, Icon, fg, bg, status }) => (
              <Pressable key={label} onPress={() => { setFilterStatus(status); setPage(1); }} style={s.stat}>
                <View style={[s.statIcon, { backgroundColor: bg }]}>
                  <Icon size={20} color={fg} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.statLabel} numberOfLines={1}>{label}</Text>
                  <Text style={s.statValue} numberOfLines={1}>{value}</Text>
                </View>
              </Pressable>
            ))}
          </View>

          <View style={s.panel}>
            <View style={{ padding: 12, gap: 10, backgroundColor: "rgba(248,250,252,0.3)" }}>
              <SearchBox value={searchTerm} onChangeText={(t) => { setSearchTerm(t); setPage(1); }} placeholder="Search by product name or SKU..." />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.filterTabs} style={{ flexGrow: 0 }}>
                {["All", "In Stock", "Low Stock", "Out of Stock"].map((status) => (
                  <Pressable key={status} onPress={() => { setFilterStatus(status); setPage(1); }} style={[s.filterBtn, filterStatus === status && s.filterOn]}>
                    <Text style={[s.filterText, filterStatus === status && { color: colors.slate900 }]}>{status}</Text>
                  </Pressable>
                ))}
              </ScrollView>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <SelectField style={{ flex: 1 }} value={selectedCategory} options={categoryOptions} onChange={(v) => { setSelectedCategory(v); setPage(1); }} label="Filter by Header Category" />
                <SelectField style={{ flex: 1 }} value={sortBy} options={SORTS} onChange={(v) => { setSortBy(v); setPage(1); }} label="Sort by" />
              </View>
              <Button title="ADD NEW PRODUCT" icon={Plus} onPress={() => router.push("/products/add")} />
            </View>
            <View style={{ padding: 12, gap: 12 }}>
              {filteredInventory.length === 0 ? (
                <Text style={s.none}>No products found for this filter.</Text>
              ) : (
                pageItems.map((item) => <StockRow key={item.id} item={item} onAdjust={openAdjustModal} onPrice={openPriceModal} />)
              )}
            </View>
          </View>
          <Pagination page={safePage} totalPages={totalPages} total={filteredInventory.length} onPageChange={setPage} loading={isLoading} />
        </>
      ) : (
        <View style={s.panel}>
          <View style={{ padding: 16, borderBottomWidth: 1, borderBottomColor: colors.slate50 }}>
            <Text style={{ fontFamily: fonts.black, fontSize: 16, color: colors.slate900 }}>Inventory Movement Log</Text>
            <Text style={{ fontFamily: fonts.medium, fontSize: 13, color: colors.slate600 }}>Audit trail for all stock adjustments and sales.</Text>
          </View>
          {history.length === 0 ? (
            <Text style={s.none}>No history found</Text>
          ) : (
            history.map((log, i) => {
              const restock = log.type === "Restock";
              const sale = log.type === "Sale";
              const tone = restock || sale ? { bg: colors.brand50, fg: colors.brand600, bd: colors.brand100 } : { bg: "#FFF1F2", fg: colors.rose600, bd: "#FFE4E6" };
              return (
                <View key={log.id || log._id || i} style={s.log}>
                  <View style={[s.logIcon, { backgroundColor: tone.bg }]}>{restock ? <Plus size={22} color={tone.fg} /> : sale ? <Box size={22} color={tone.fg} /> : <Minus size={22} color={tone.fg} />}</View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={s.logName} numberOfLines={2}>{log.productName || log.product?.name || "Unknown Product"}</Text>
                    <View style={[s.logBadge, { backgroundColor: tone.bd }]}>
                      <Text style={[s.logBadgeText, { color: tone.fg }]}>{String(log.type || "").toUpperCase()}</Text>
                    </View>
                    {log.variant ? <Text style={s.logVariant}>Variant: {log.variant}</Text> : null}
                    <Text style={s.logNote}>Note: {log.note || "N/A"}</Text>
                  </View>
                  <View style={{ alignItems: "flex-end" }}>
                    <Text style={[s.logQty, { color: Number(log.quantity) > 0 ? colors.brand600 : colors.rose600 }]}>{Number(log.quantity) > 0 ? `+${Math.abs(Number(log.quantity))}` : log.quantity}</Text>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 }}>
                      <CalendarDays size={12} color={colors.slate600} />
                      <Text style={s.logDate}>{logDate(log)}</Text>
                    </View>
                  </View>
                </View>
              );
            })
          )}
        </View>
      )}

      {/* adjust stock */}
      <Sheet visible={!!selectedItem} onClose={closeAdjustModal} title="Adjust Inventory">
        {selectedItem ? (
          <>
            <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ padding: 16, paddingTop: 0, gap: 8 }} keyboardShouldPersistTaps="handled">
              <Text style={{ fontFamily: fonts.black, fontSize: 14, color: colors.slate900, marginBottom: 6 }}>{selectedItem.name}</Text>
              {stockRows.map((row) => {
                const value = rowValue(row);
                const changed = value !== row.current;
                return (
                  <View key={row.key} style={[s.stockRow, changed ? { borderColor: colors.slate900, backgroundColor: colors.slate50 } : null]}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={{ fontFamily: fonts.black, fontSize: 14, color: colors.slate900 }} numberOfLines={1}>{row.label}</Text>
                      <Text style={{ fontFamily: fonts.bold, fontSize: 11, color: colors.slate600 }}>{`${changed ? "Was " : ""}${row.current} ${row.current === 1 ? "unit" : "units"}`}</Text>
                    </View>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                      <Pressable disabled={value <= 0} onPress={() => setRowValue(row, value - 1)} style={[s.step, { backgroundColor: "#FFF1F2" }, value <= 0 && { opacity: 0.3 }]} accessibilityLabel={`Minus ${row.label}`}>
                        <Text style={[s.stepText, { color: colors.rose600 }]}>−</Text>
                      </Pressable>
                      <TextInput
                        keyboardType="number-pad"
                        value={String(value)}
                        onChangeText={(t) => setRowValue(row, t.replace(/[^0-9]/g, ""), 900)}
                        onBlur={() => flushRow(rkOf(row))}
                        selectTextOnFocus
                        style={s.stockInput}
                      />
                      <Pressable onPress={() => setRowValue(row, value + 1)} style={[s.step, { backgroundColor: "#ECFDF5" }]} accessibilityLabel={`Plus ${row.label}`}>
                        <Text style={[s.stepText, { color: colors.emerald600 }]}>+</Text>
                      </Pressable>
                    </View>
                  </View>
                );
              })}
            </ScrollView>
            <View style={s.foot}>
              <Text style={[s.footText, stockSaveState === "saved" && { color: "#047857" }]}>{stockSaveState === "saving" ? "Saving..." : stockSaveState === "saved" ? "✓ Saved" : "Tap + or − to change stock"}</Text>
              <Button title="DONE" variant="dark" onPress={closeAdjustModal} style={{ paddingHorizontal: 24 }} />
            </View>
          </>
        ) : null}
      </Sheet>

      {/* change price */}
      <Sheet visible={!!priceItem} onClose={() => setPriceItem(null)} title="Change Price">
        {priceItem ? (
          <>
            <ScrollView style={{ maxHeight: 440 }} contentContainerStyle={{ padding: 16, paddingTop: 0, gap: 10 }} keyboardShouldPersistTaps="handled">
              <Text style={{ fontFamily: fonts.black, fontSize: 14, color: colors.slate900 }}>{priceItem.name}</Text>
              {priceRows.map((row) => {
                const d = draftOf(row);
                const err = rowChanged(row) ? rowCheck(row) : "";
                const sale = String(d.sale).trim() === "" ? Number(d.price) : Number(d.sale);
                const off = Number(d.price) > 0 && sale > 0 && sale < Number(d.price) ? Math.round(((Number(d.price) - sale) / Number(d.price)) * 100) : 0;
                return (
                  <View key={row.key} style={[s.priceRow, err ? { borderColor: "#FB7185", backgroundColor: "rgba(255,241,242,0.4)" } : rowChanged(row) ? { borderColor: colors.slate900, backgroundColor: colors.slate50 } : null]}>
                    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8, marginBottom: 8 }}>
                      <Text style={{ flex: 1, fontFamily: fonts.black, fontSize: 14, color: colors.slate900 }} numberOfLines={1}>{row.label}</Text>
                      {off > 0 ? <Text style={{ fontFamily: fonts.black, fontSize: 11, color: "#047857" }}>↓{off}% off</Text> : null}
                    </View>
                    <View style={{ flexDirection: "row", gap: 12 }}>
                      <View style={{ flex: 1 }}>
                        <Text style={s.priceLabel}>Actual price (MRP)</Text>
                        <View style={s.priceBox}>
                          <Text style={s.rupee}>₹</Text>
                          <TextInput keyboardType="decimal-pad" value={d.price} onChangeText={(t) => setDraft(row, { price: t.replace(/[^0-9.]/g, "") })} style={s.priceInput} />
                        </View>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={s.priceLabel}>Selling price</Text>
                        <View style={s.priceBox}>
                          <Text style={s.rupee}>₹</Text>
                          <TextInput keyboardType="decimal-pad" value={d.sale} onChangeText={(t) => setDraft(row, { sale: t.replace(/[^0-9.]/g, "") })} style={s.priceInput} />
                        </View>
                      </View>
                    </View>
                    {err ? <Text style={{ fontFamily: fonts.bold, fontSize: 11, color: colors.rose600, marginTop: 8 }}>{err}</Text> : null}
                  </View>
                );
              })}
            </ScrollView>
            <View style={s.foot}>
              <Button title="CANCEL" variant="outline" style={{ flex: 1 }} onPress={() => setPriceItem(null)} />
              <Button title={isSavingPrice ? "SAVING..." : "SAVE PRICE"} variant="success" style={{ flex: 1 }} loading={isSavingPrice} disabled={changedPriceRows.length === 0 || Boolean(priceError)} onPress={handleSavePrice} />
            </View>
          </>
        ) : null}
      </Sheet>
    </Page>
  );
}

const s = StyleSheet.create({
  switcher: { flexDirection: "row", backgroundColor: colors.slate100, padding: 4, borderRadius: 16, borderWidth: 1, borderColor: colors.slate200, alignSelf: "flex-start" },
  switchBtn: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12 },
  switchOn: { backgroundColor: colors.white, shadowColor: "#000", shadowOpacity: 0.08, shadowRadius: 3, elevation: 1 },
  switchText: { fontFamily: fonts.bold, fontSize: 12, color: colors.slate600 },
  statGrid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  stat: { width: "48%", flexGrow: 1, flexDirection: "row", alignItems: "center", gap: 10, padding: 12, borderRadius: radius.xl, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.slate100 },
  statIcon: { height: 40, width: 40, borderRadius: radius.xl, alignItems: "center", justifyContent: "center" },
  statLabel: { fontFamily: fonts.bold, fontSize: 10, color: colors.slate600, textTransform: "uppercase", letterSpacing: 1 },
  statValue: { fontFamily: fonts.black, fontSize: 18, color: colors.slate900 },
  panel: { backgroundColor: colors.white, borderRadius: 24, borderWidth: 1, borderColor: colors.slate100, overflow: "hidden" },
  filterTabs: { backgroundColor: colors.slate100, padding: 4, borderRadius: 16, borderWidth: 1, borderColor: colors.slate200, gap: 2 },
  filterBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12 },
  filterOn: { backgroundColor: colors.white, shadowColor: "#000", shadowOpacity: 0.1, shadowRadius: 3, elevation: 2 },
  filterText: { fontFamily: fonts.bold, fontSize: 11, color: colors.slate600 },
  none: { textAlign: "center", paddingVertical: 40, fontFamily: fonts.black, fontSize: 12, color: colors.slate600, textTransform: "uppercase", letterSpacing: 1.5 },
  item: { padding: 12, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.slate100, backgroundColor: colors.white, gap: 12 },
  thumb: { height: 48, width: 48, borderRadius: radius.lg, backgroundColor: colors.slate100, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  itemName: { fontFamily: fonts.black, fontSize: 14, color: colors.slate900 },
  code: { fontFamily: fonts.bold, fontSize: 10, color: colors.slate600, textTransform: "uppercase", letterSpacing: 1, marginTop: 2 },
  catChip: { alignSelf: "flex-start", marginTop: 4, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, backgroundColor: colors.slate100, borderWidth: 1, borderColor: colors.slate200 },
  catChipText: { fontFamily: fonts.bold, fontSize: 9, color: colors.slate600 },
  itemMid: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  units: { fontFamily: fonts.black, fontSize: 14, color: colors.slate900 },
  small: { fontFamily: fonts.bold, fontSize: 9, color: colors.slate500, marginTop: 2 },
  lowTag: { fontFamily: fonts.bold, fontSize: 9, color: "#D97706", backgroundColor: "#FFFBEB", paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, alignSelf: "flex-start", marginTop: 2, overflow: "hidden" },
  badgeText: { fontFamily: fonts.black, fontSize: 9, textTransform: "uppercase", letterSpacing: 1 },
  price: { fontFamily: fonts.black, fontSize: 14, color: colors.slate900 },
  mrp: { fontFamily: fonts.bold, fontSize: 10, color: colors.slate500, textDecorationLine: "line-through" },
  rowBtn: { flex: 1, height: 40, borderRadius: radius.lg, alignItems: "center", justifyContent: "center" },
  rowBtnText: { fontFamily: fonts.bold, fontSize: 12 },
  log: { flexDirection: "row", gap: 12, padding: 16, borderBottomWidth: 1, borderBottomColor: colors.slate50 },
  logIcon: { height: 48, width: 48, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  logName: { fontFamily: fonts.black, fontSize: 14, color: colors.slate900 },
  logBadge: { alignSelf: "flex-start", marginTop: 4, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 6 },
  logBadgeText: { fontFamily: fonts.bold, fontSize: 9 },
  logVariant: { fontFamily: fonts.bold, fontSize: 11, color: colors.slate900, marginTop: 4 },
  logNote: { fontFamily: fonts.semibold, fontSize: 11, color: colors.slate600, marginTop: 4 },
  logQty: { fontFamily: fonts.black, fontSize: 18 },
  logDate: { fontFamily: fonts.bold, fontSize: 10, color: colors.slate600 },
  stockRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderRadius: radius.lg, borderWidth: 2, borderColor: colors.slate200, backgroundColor: colors.white },
  step: { height: 40, width: 40, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  stepText: { fontFamily: fonts.black, fontSize: 22, lineHeight: 26 },
  stockInput: { height: 40, width: 64, textAlign: "center", fontFamily: fonts.black, fontSize: 16, color: colors.slate900, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.slate200, borderRadius: radius.md, padding: 0 },
  foot: { flexDirection: "row", alignItems: "center", gap: 12, padding: 16, backgroundColor: colors.slate50, borderTopWidth: 1, borderTopColor: colors.slate100 },
  footText: { flex: 1, fontFamily: fonts.bold, fontSize: 12, color: colors.slate600 },
  priceRow: { padding: 12, borderRadius: radius.lg, borderWidth: 2, borderColor: colors.slate200, backgroundColor: colors.white },
  priceLabel: { fontFamily: fonts.black, fontSize: 10, color: colors.slate600, textTransform: "uppercase", letterSpacing: 0.8 },
  priceBox: { flexDirection: "row", alignItems: "center", height: 46, marginTop: 4, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.slate200, borderRadius: radius.md, paddingHorizontal: 8 },
  rupee: { fontFamily: fonts.black, fontSize: 14, color: colors.slate600, includeFontPadding: false },
  // no extra top/bottom padding of the phone: the number sits in the middle of the box (it was pushed up and looked cut)
  priceInput: { flex: 1, height: 44, paddingHorizontal: 4, paddingVertical: 0, includeFontPadding: false, textAlignVertical: "center", fontFamily: fonts.black, fontSize: 16, color: colors.slate900 },
});
