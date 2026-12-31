import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import TextInput from "../components/TextInput";
import { useLocalSearchParams, useRouter } from "../navigation/router";
import { Image } from "../components/Img";
import { Archive, Box, CheckCircle2, Filter, Pencil, Plus, Trash2, AlertCircle, Check } from "lucide-react-native";
import { sellerApi } from "../api/sellerApi";
import { apiErrorMessage } from "../api/client";
import Page from "../components/Page";
import { Pagination, SearchBox } from "../components/extras";
import { Button, Dialog, SelectField, Sheet, VariantBadge } from "../components/ui";
import { colors, fonts, radius } from "../theme";
import useLiveRefresh from "../live/useLiveRefresh";
import { applyCloudinaryTransform } from "../utils/imageUtils";
import { draftReasonLabel } from "../utils/draftReason";
import { toast } from "../utils/toast";

const PAGE_SIZE = 20;

const SORTS = [
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "name-asc", label: "Name A-Z" },
  { value: "name-desc", label: "Name Z-A" },
  { value: "price-asc", label: "Price Low-High" },
  { value: "price-desc", label: "Price High-Low" },
  { value: "stock-asc", label: "Stock Low-High" },
  { value: "stock-desc", label: "Stock High-Low" },
];

const STATUSES = ["All", "Active", "Low Stock", "Out of Stock"].map((v) => ({ value: v, label: v }));

const makeSku = (name, index = 1) => {
  const prefix = String(name || "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5) || "item";
  return `${prefix}-${String(index).padStart(3, "0")}`;
};
const displaySku = (product) => product.sku || (Array.isArray(product.variants) && product.variants.length > 0 && product.variants[0]?.sku) || makeSku(product.name, 1);
const lowThreshold = (product) => {
  const parsed = Number(product?.lowStockAlert);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 5;
};

const StatusBadge = memo(function StatusBadge({ status, stock, draftReasons, hiddenByAdmin }) {
  if (hiddenByAdmin) return <VariantBadge variant="gray" label="Hidden by admin" />;
  if (Array.isArray(draftReasons) && draftReasons.length > 0) {
    return (
      <View style={s.draft}>
        <Text style={s.draftText}>Draft: {draftReasons.map(draftReasonLabel).join(", ")}</Text>
      </View>
    );
  }
  if (stock === 0) return <VariantBadge variant="error" label="Out of Stock" />;
  if (status === "active") return <VariantBadge variant="success" label="Active" />;
  return <VariantBadge variant="gray" label="Inactive" />;
});

const ProductRow = memo(function ProductRow({ p, onEdit, onDelete, onViewVariants, isSelected, onToggleSelect }) {
  const mainImg = p.mainImage || p.variants?.[0]?.images?.[0] || p.image;
  const img = useMemo(() => (mainImg ? applyCloudinaryTransform(mainImg, "f_auto,q_auto,w_100,h_100,c_fill") : null), [mainImg]);
  const id = p._id || p.id;
  return (
    <View style={[s.item, isSelected && { borderColor: colors.brand500, backgroundColor: colors.brand50 }]}>
      <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
        <Pressable onPress={() => onToggleSelect(id)} hitSlop={8} style={[s.check, isSelected && { backgroundColor: colors.brand600, borderColor: colors.brand600 }]} accessibilityRole="checkbox" accessibilityState={{ checked: !!isSelected }}>
          {isSelected ? <Check size={14} color={colors.white} /> : null}
        </Pressable>
        <View style={s.thumb}>{img ? <Image source={{ uri: img }} style={{ height: "100%", width: "100%" }} contentFit="cover" /> : <Box size={24} color={colors.slate400} />}</View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.name} numberOfLines={2}>{p.name}</Text>
          <Text style={s.sku} numberOfLines={1}>Product Code: {displaySku(p)}</Text>
        </View>
      </View>
      <View style={s.metaRow}>
        <View style={s.headerChip}>
          <Text style={s.headerChipText} numberOfLines={1}>{p.headerId?.name || "N/A"}</Text>
        </View>
        <Text style={s.cat} numberOfLines={1}>
          {p.categoryId?.name || "N/A"} › {p.subcategoryId?.name || "N/A"}
        </Text>
      </View>
      <View style={s.footRow}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1, flexWrap: "wrap" }}>
          <StatusBadge status={p.status} stock={p.stock} draftReasons={p.draftReasons} hiddenByAdmin={p.hiddenByAdmin} />
          {p.variants?.length > 0 ? (
            <Pressable onPress={() => onViewVariants(p)}>
              <VariantBadge variant="primary" label={`${p.variants.length} VARIANTS`} textStyle={{ fontFamily: fonts.bold }} />
            </Pressable>
          ) : (
            <Text style={s.none}>No variants</Text>
          )}
        </View>
        <View style={{ flexDirection: "row", gap: 4 }}>
          <Pressable onPress={() => onEdit(p)} style={s.iconBtn} accessibilityLabel="Edit product">
            <Pencil size={18} color={colors.slate600} />
          </Pressable>
          <Pressable onPress={() => onDelete(p)} style={s.iconBtn} accessibilityLabel="Delete product">
            <Trash2 size={18} color={colors.rose600} />
          </Pressable>
        </View>
      </View>
    </View>
  );
});

export default function ProductManagement() {
  const router = useRouter();
  const { q: qParam } = useLocalSearchParams();
  const qFromUrl = Array.isArray(qParam) ? qParam[0] : qParam || "";

  const [products, setProducts] = useState([]);
  const [dbCategories, setDbCategories] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [summaryStats, setSummaryStats] = useState(null);

  const [searchTerm, setSearchTerm] = useState(qFromUrl);
  const [debouncedSearch, setDebouncedSearch] = useState(qFromUrl);
  useEffect(() => {
    setSearchTerm(qFromUrl);
  }, [qFromUrl]);
  useEffect(() => {
    const h = setTimeout(() => setDebouncedSearch(searchTerm), 350);
    return () => clearTimeout(h);
  }, [searchTerm]);

  const [filterHeader, setFilterHeader] = useState("all"); // header category (Mobile, Electronics, ...)
  const [filterMain, setFilterMain] = useState("all"); // main category of that header
  const filterCategory = filterMain !== "all" ? filterMain : filterHeader; // what the server is asked for
  const [filterStatus, setFilterStatus] = useState("All");
  const [sortBy, setSortBy] = useState("newest");
  const [priceMin, setPriceMin] = useState("");
  const [priceMax, setPriceMax] = useState("");
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [selectedProductIds, setSelectedProductIds] = useState([]);
  const [isBulkDeleteOpen, setIsBulkDeleteOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [itemToDelete, setItemToDelete] = useState(null);
  const [viewingVariants, setViewingVariants] = useState(null);
  const reqId = useRef(0);

  const fetchProducts = useCallback(
    async (requestedPage = 1, quiet = false) => {
      const mine = ++reqId.current; // only the newest request may change the list
      if (!quiet) setIsLoading(true);
      try {
        const params = { page: requestedPage, limit: PAGE_SIZE, sort: sortBy };
        if (debouncedSearch && debouncedSearch.trim()) params.search = debouncedSearch.trim();
        if (filterCategory && filterCategory !== "all") params.category = filterCategory;
        if (filterStatus === "Active") params.status = "active";
        else if (filterStatus === "Low Stock") params.stockStatus = "low";
        else if (filterStatus === "Out of Stock") params.stockStatus = "out";
        if (priceMin !== "" && !isNaN(Number(priceMin))) params.minPrice = Number(priceMin);
        if (priceMax !== "" && !isNaN(Number(priceMax))) params.maxPrice = Number(priceMax);
        const res = await sellerApi.getProducts(params);
        if (mine !== reqId.current) return;
        if (res.data.success) {
          const payload = res.data.result || {};
          const raw = Array.isArray(payload.items) ? payload.items : res.data.results || [];
          const safe = Array.isArray(raw) ? raw : [];
          setProducts(safe);
          setTotal(typeof payload.total === "number" ? payload.total : safe.length);
          setSummaryStats(
            payload.summary && typeof payload.summary === "object"
              ? { total: Number(payload.summary.total) || 0, active: Number(payload.summary.active) || 0, lowStock: Number(payload.summary.lowStock) || 0, outOfStock: Number(payload.summary.outOfStock) || 0 }
              : null,
          );
          setPage(typeof payload.page === "number" ? payload.page : requestedPage);
        }
      } catch {
        if (mine === reqId.current && !quiet) toast.error("Failed to fetch products");
      } finally {
        if (mine === reqId.current) setIsLoading(false);
      }
    },
    [debouncedSearch, filterCategory, filterStatus, sortBy, priceMin, priceMax],
  );

  const fetchCategories = useCallback(async () => {
    try {
      const res = await sellerApi.getCategoryTree();
      if (res.data.success) setDbCategories((res.data.results || res.data.result || []).filter((h) => h.slug !== "all" && String(h.name || "").trim().toLowerCase() !== "all"));
    } catch {
      // the category filter is optional
    }
  }, []);
  useEffect(() => {
    fetchCategories();
  }, [fetchCategories]);
  // approved / hidden by the admin, sold, or a new category: the same page again, without a spinner
  useLiveRefresh(() => {
    fetchCategories();
    fetchProducts(page, true);
  });

  useEffect(() => {
    fetchProducts(1);
  }, [fetchProducts]);

  const stats = useMemo(
    () => ({
      total: summaryStats?.total ?? total,
      lowStock: summaryStats?.lowStock ?? products.filter((p) => p.stock > 0 && p.stock <= lowThreshold(p)).length,
      outOfStock: summaryStats?.outOfStock ?? products.filter((p) => p.stock === 0).length,
      active: summaryStats?.active ?? products.filter((p) => p.status === "active").length,
    }),
    [products, summaryStats, total],
  );

  const handleEdit = useCallback(
    (p) => {
      const id = p?._id || p?.id;
      if (id) router.push(`/products/${id}`);
    },
    [router],
  );
  const handleDelete = useCallback((p) => setItemToDelete(p), []);
  const handleViewVariants = useCallback((p) => setViewingVariants(p), []);
  const toggleSelect = useCallback((id) => setSelectedProductIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id])), []);
  const allIds = useMemo(() => products.map((p) => p._id || p.id).filter(Boolean), [products]);
  const allSelected = allIds.length > 0 && selectedProductIds.length === allIds.length;

  const handleBulkDelete = async () => {
    if (!selectedProductIds.length || isDeleting) return;
    try {
      setIsDeleting(true);
      const res = await sellerApi.bulkDeleteProducts(selectedProductIds);
      toast.success(res?.data?.message || `${selectedProductIds.length} products deleted successfully`);
      setSelectedProductIds([]);
      setIsBulkDeleteOpen(false);
      fetchProducts(page);
    } catch (error) {
      toast.error(apiErrorMessage(error, "Failed to delete selected products"));
    } finally {
      setIsDeleting(false);
    }
  };

  const confirmDelete = async () => {
    const item = itemToDelete;
    if (!item || isDeleting) return;
    setIsDeleting(true);
    try {
      await sellerApi.deleteProduct(item._id || item.id);
      toast.success("Product deleted successfully");
      setItemToDelete(null);
      fetchProducts(page);
    } catch {
      toast.error("Failed to delete product");
    } finally {
      setIsDeleting(false);
    }
  };

  // 1st dropdown: the header categories only. 2nd dropdown (only after a header is chosen): the main categories of that header.
  const headerOptions = useMemo(
    () => [{ value: "all", label: "All Categories" }, ...dbCategories.map((h) => ({ value: String(h._id || h.id), label: h.name }))],
    [dbCategories],
  );
  const mainOptions = useMemo(() => {
    const h = dbCategories.find((x) => String(x._id || x.id) === filterHeader);
    if (!h) return [];
    return [{ value: "all", label: `All ${h.name}` }, ...(h.children || []).map((c) => ({ value: String(c._id || c.id), label: c.name }))];
  }, [dbCategories, filterHeader]);
  const changeHeader = (v) => {
    setFilterHeader(v);
    setFilterMain("all");
  };

  const totalPages = Math.ceil(total / PAGE_SIZE) || 1;
  const cards = [
    { label: "All Items", val: stats.total, Icon: Box, fg: colors.brand600, bg: colors.brand50, status: "All" },
    { label: "Active Items", val: stats.active, Icon: CheckCircle2, fg: colors.brand600, bg: colors.brand50, status: "Active" },
    { label: "Low Stock", val: stats.lowStock, Icon: AlertCircle, fg: "#D97706", bg: "#FFFBEB", status: "Low Stock" },
    { label: "Out of Stock", val: stats.outOfStock, Icon: Archive, fg: colors.rose600, bg: "#FFF1F2", status: "Out of Stock" },
  ];
  const filtersActive = filterStatus !== "All" || priceMin !== "" || priceMax !== "";

  return (
    <Page title="Product List" subtitle="Track your items, prices, and how many are left in stock." onRefresh={() => fetchProducts(page)}>
      <View style={{ gap: 10 }}>
        <Button title="Add New Product" icon={Plus} variant="dark" onPress={() => router.push("/products/add")} />
      </View>

      <View style={s.statGrid}>
        {cards.map(({ label, val, Icon, fg, bg, status }) => (
          <Pressable key={label} onPress={() => setFilterStatus(status)} style={[s.stat, filterStatus === status && { borderColor: colors.brand500, borderWidth: 2 }]}>
            <View style={[s.statIcon, { backgroundColor: bg }]}>
              <Icon size={20} color={fg} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.statLabel} numberOfLines={1}>{label}</Text>
              <Text style={s.statVal}>{val}</Text>
            </View>
          </Pressable>
        ))}
      </View>

      <View style={s.tools}>
        <SearchBox value={searchTerm} onChangeText={setSearchTerm} placeholder="Search by name, SKU or slug..." />
        <SelectField value={filterHeader} options={headerOptions} onChange={changeHeader} label="Category" />
        {filterHeader !== "all" && mainOptions.length > 1 ? (
          <SelectField value={filterMain} options={mainOptions} onChange={setFilterMain} label="Main category" />
        ) : null}
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Pressable onPress={() => setIsFilterOpen(true)} style={[s.filterBtn, filtersActive && { borderColor: colors.brand500 }]}>
            <Filter size={16} color={colors.slate600} />
            <Text style={s.filterBtnText}>Filters</Text>
          </Pressable>
          <SelectField style={{ flex: 1 }} value={sortBy} options={SORTS} onChange={setSortBy} label="Sort by" />
        </View>
      </View>

      {selectedProductIds.length > 0 ? (
        <View style={s.bulkBar}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <View style={s.countBadge}>
              <Text style={s.countText}>{selectedProductIds.length}</Text>
            </View>
            <Text style={s.bulkText}>
              {selectedProductIds.length} product{selectedProductIds.length > 1 ? "s" : ""} selected out of {products.length}
            </Text>
          </View>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Button title="Deselect All" variant="outline" small onPress={() => setSelectedProductIds([])} />
            <Button title={`Delete Selected (${selectedProductIds.length})`} variant="danger" small icon={Trash2} onPress={() => setIsBulkDeleteOpen(true)} />
          </View>
        </View>
      ) : null}

      <View style={s.panel}>
        {products.length > 0 ? (
          <Pressable onPress={() => setSelectedProductIds(allSelected ? [] : allIds)} style={s.selectAll}>
            <View style={[s.check, allSelected && { backgroundColor: colors.brand600, borderColor: colors.brand600 }]}>{allSelected ? <Check size={14} color={colors.white} /> : null}</View>
            <Text style={s.selectAllText}>Select all products</Text>
          </Pressable>
        ) : null}
        <View style={{ padding: 12, gap: 12 }}>
          {isLoading ? (
            <View style={s.empty}>
              <ActivityIndicator size="large" color={colors.brand600} />
              <Text style={s.emptyText}>Loading products...</Text>
            </View>
          ) : products.length === 0 ? (
            <View style={s.empty}>
              <Box size={32} color={colors.slate400} />
              <Text style={s.emptyText}>No products found matching your search or filters.</Text>
            </View>
          ) : (
            products.map((p) => (
              <ProductRow key={p._id || p.id} p={p} isSelected={selectedProductIds.includes(p._id || p.id)} onToggleSelect={toggleSelect} onEdit={handleEdit} onDelete={handleDelete} onViewVariants={handleViewVariants} />
            ))
          )}
        </View>
      </View>

      <Pagination page={page} totalPages={totalPages} total={total} onPageChange={(p) => fetchProducts(p)} loading={isLoading} />


      {/* filters */}
      <Sheet visible={isFilterOpen} onClose={() => setIsFilterOpen(false)} title="Filters">
        <View style={{ padding: 16, paddingTop: 0, gap: 14 }}>
          <View style={{ gap: 6 }}>
            <Text style={s.fLabel}>Status</Text>
            <SelectField value={filterStatus} options={STATUSES} onChange={setFilterStatus} label="Status" />
          </View>
          <View style={{ flexDirection: "row", gap: 10 }}>
            <View style={{ flex: 1, gap: 6 }}>
              <Text style={s.fLabel}>Min Price</Text>
              <TextInput value={priceMin} onChangeText={(t) => setPriceMin(t.replace(/[^0-9.]/g, ""))} keyboardType="decimal-pad" placeholder="e.g. 100" placeholderTextColor={colors.slate400} style={s.fInput} />
            </View>
            <View style={{ flex: 1, gap: 6 }}>
              <Text style={s.fLabel}>Max Price</Text>
              <TextInput value={priceMax} onChangeText={(t) => setPriceMax(t.replace(/[^0-9.]/g, ""))} keyboardType="decimal-pad" placeholder="e.g. 1000" placeholderTextColor={colors.slate400} style={s.fInput} />
            </View>
          </View>
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Button
              title="Clear"
              variant="outline"
              style={{ flex: 1 }}
              onPress={() => {
                setFilterHeader("all");
                setFilterMain("all");
                setFilterStatus("All");
                setPriceMin("");
                setPriceMax("");
                setSearchTerm("");
                router.setParams({ q: "" });
              }}
            />
            <Button title="Done" variant="dark" style={{ flex: 1 }} onPress={() => setIsFilterOpen(false)} />
          </View>
        </View>
      </Sheet>

      {/* variants */}
      <Sheet visible={!!viewingVariants} onClose={() => setViewingVariants(null)} title="Product Variants Details">
        {viewingVariants ? (
          <ScrollView style={{ maxHeight: 520 }} contentContainerStyle={{ padding: 16, paddingTop: 0, gap: 12 }}>
            <View style={s.vHead}>
              <View style={s.vThumb}>
                {viewingVariants.mainImage || viewingVariants.galleryImages?.[0] || viewingVariants.image ? (
                  <Image source={{ uri: viewingVariants.mainImage || viewingVariants.galleryImages?.[0] || viewingVariants.image }} style={{ height: "100%", width: "100%" }} contentFit="cover" />
                ) : (
                  <Box size={32} color={colors.slate300} />
                )}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.vName}>{viewingVariants.name}</Text>
                <Text style={s.vSku}>{viewingVariants.categoryId?.name || "Category"}  ·  Master SKU: {viewingVariants.sku || viewingVariants._id?.slice(-6).toUpperCase() || "N/A"}</Text>
              </View>
            </View>
            {viewingVariants.variants?.map((v, idx) => (
              <View key={idx} style={s.vRow}>
                <View style={{ flex: 1 }}>
                  <Text style={s.vSpec}>{v.name}</Text>
                  <Text style={s.vSmall}>Variation {idx + 1}</Text>
                  <Text style={s.vSkuChip}>{v.sku || "N/A"}</Text>
                </View>
                <View style={{ alignItems: "flex-end", gap: 4 }}>
                  <Text style={[s.vPrice, v.salePrice > 0 && { color: colors.slate600, textDecorationLine: "line-through" }]}>₹{v.price}</Text>
                  {v.salePrice > 0 ? <Text style={[s.vPrice, { color: colors.brand600 }]}>₹{v.salePrice}</Text> : null}
                  <VariantBadge variant={v.stock === 0 ? "error" : v.stock <= 10 ? "warning" : "success"} label={v.stock === 0 ? "OUT OF STOCK" : `${v.stock} UNITS`} textStyle={{ fontFamily: fonts.black }} />
                </View>
              </View>
            ))}
            <Button title="CLOSE VIEWER" variant="dark" onPress={() => setViewingVariants(null)} />
          </ScrollView>
        ) : null}
      </Sheet>

      {/* delete one */}
      <Dialog
        visible={!!itemToDelete}
        title="Are you absolutely sure?"
        message={`This action cannot be undone. This will permanently remove ${itemToDelete?.name || "this product"} from the catalog.`}
        onClose={() => !isDeleting && setItemToDelete(null)}
        actions={
          <View style={{ flexDirection: "row", gap: 8, flex: 1 }}>
            <Button title="Cancel" variant="soft" style={{ flex: 1 }} disabled={isDeleting} onPress={() => setItemToDelete(null)} />
            <Button title="Delete product" variant="danger" style={{ flex: 1 }} loading={isDeleting} onPress={confirmDelete} />
          </View>
        }
      />

      {/* delete many */}
      <Dialog
        visible={isBulkDeleteOpen}
        title={`Delete ${selectedProductIds.length} Selected Products?`}
        message="Safety Protection Active: Products with no past orders will be permanently deleted. Products associated with past customer orders will be archived and hidden to preserve customer order receipts and invoices."
        onClose={() => !isDeleting && setIsBulkDeleteOpen(false)}
        actions={
          <View style={{ flexDirection: "row", gap: 8, flex: 1 }}>
            <Button title="Cancel" variant="soft" style={{ flex: 1 }} disabled={isDeleting} onPress={() => setIsBulkDeleteOpen(false)} />
            <Button title={isDeleting ? "Deleting..." : `Delete ${selectedProductIds.length} Products`} variant="danger" style={{ flex: 1.4 }} loading={isDeleting} onPress={handleBulkDelete} />
          </View>
        }
      />
    </Page>
  );
}

const s = StyleSheet.create({
  statGrid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  stat: { width: "48%", flexGrow: 1, flexDirection: "row", alignItems: "center", gap: 10, padding: 14, borderRadius: radius.xl, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.slate100 },
  statIcon: { height: 40, width: 40, borderRadius: radius.xl, alignItems: "center", justifyContent: "center" },
  statLabel: { fontFamily: fonts.bold, fontSize: 10, color: colors.slate600, textTransform: "uppercase", letterSpacing: 1 },
  statVal: { fontFamily: fonts.black, fontSize: 20, color: colors.slate900 },
  tools: { gap: 10, padding: 12, backgroundColor: "rgba(255,255,255,0.6)", borderRadius: radius.xl, borderWidth: 1, borderColor: colors.slate100 },
  filterBtn: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, minHeight: 50, borderRadius: radius.lg, borderWidth: 2, borderColor: colors.slate200, backgroundColor: colors.white },
  filterBtnText: { fontFamily: fonts.bold, fontSize: 12, color: colors.slate600 },
  bulkBar: { gap: 10, padding: 14, backgroundColor: "rgba(255,251,235,0.9)", borderRadius: radius.xl, borderWidth: 1, borderColor: "#FDE68A" },
  countBadge: { minWidth: 24, height: 24, paddingHorizontal: 8, borderRadius: 12, backgroundColor: "#D97706", alignItems: "center", justifyContent: "center" },
  countText: { fontFamily: fonts.bold, fontSize: 12, color: colors.white },
  bulkText: { flex: 1, fontFamily: fonts.semibold, fontSize: 13, color: colors.slate800 },
  panel: { backgroundColor: colors.white, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.slate100, overflow: "hidden" },
  selectAll: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingVertical: 12, backgroundColor: "rgba(248,250,252,0.9)", borderBottomWidth: 1, borderBottomColor: colors.slate100 },
  selectAllText: { fontFamily: fonts.semibold, fontSize: 12, color: colors.slate600 },
  check: { height: 22, width: 22, borderRadius: 6, borderWidth: 2, borderColor: colors.slate300, alignItems: "center", justifyContent: "center", backgroundColor: colors.white },
  item: { padding: 12, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.slate100, backgroundColor: colors.white, gap: 10 },
  thumb: { height: 56, width: 56, borderRadius: radius.lg, overflow: "hidden", backgroundColor: colors.slate100, borderWidth: 1, borderColor: colors.slate200, alignItems: "center", justifyContent: "center" },
  name: { fontFamily: fonts.medium, fontSize: 14, color: colors.slate900 },
  sku: { fontFamily: fonts.medium, fontSize: 11, color: colors.slate500, marginTop: 2 },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  headerChip: { maxWidth: "45%", backgroundColor: colors.slate100, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 2 },
  headerChipText: { fontFamily: fonts.medium, fontSize: 11, color: colors.slate900, textTransform: "uppercase" },
  cat: { flex: 1, fontFamily: fonts.medium, fontSize: 12, color: colors.slate700 },
  footRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  none: { fontFamily: fonts.medium, fontSize: 11, fontStyle: "italic", color: colors.slate400 },
  iconBtn: { padding: 8 },
  draft: { backgroundColor: "#FEF3C7", borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  draftText: { fontFamily: fonts.bold, fontSize: 10, color: "#92400E" },
  empty: { alignItems: "center", gap: 8, paddingVertical: 40 },
  emptyText: { fontFamily: fonts.medium, fontSize: 14, color: colors.slate500, textAlign: "center" },
  fLabel: { fontFamily: fonts.semibold, fontSize: 11, color: colors.slate600, textTransform: "uppercase", letterSpacing: 1.5 },
  fInput: { height: 46, borderWidth: 1, borderColor: colors.slate200, borderRadius: radius.lg, paddingHorizontal: 12, fontFamily: fonts.semibold, fontSize: 14, color: colors.slate700, backgroundColor: colors.white },
  vHead: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, backgroundColor: colors.slate50, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.slate100 },
  vThumb: { height: 64, width: 64, borderRadius: radius.lg, overflow: "hidden", backgroundColor: colors.white, borderWidth: 1, borderColor: colors.slate100, alignItems: "center", justifyContent: "center" },
  vName: { fontFamily: fonts.black, fontSize: 16, color: colors.slate900 },
  vSku: { fontFamily: fonts.bold, fontSize: 11, color: colors.slate600, marginTop: 2 },
  vRow: { flexDirection: "row", gap: 12, padding: 14, backgroundColor: colors.white, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.slate100 },
  vSpec: { fontFamily: fonts.black, fontSize: 13, color: colors.slate700 },
  vSmall: { fontFamily: fonts.bold, fontSize: 9, color: colors.slate600, textTransform: "uppercase", letterSpacing: 1, marginTop: 2 },
  vSkuChip: { alignSelf: "flex-start", marginTop: 6, fontFamily: fonts.bold, fontSize: 10, color: colors.slate600, backgroundColor: colors.slate100, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, overflow: "hidden" },
  vPrice: { fontFamily: fonts.bold, fontSize: 13, color: colors.slate900 },
});
