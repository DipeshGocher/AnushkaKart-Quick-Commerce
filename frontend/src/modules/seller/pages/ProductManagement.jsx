import React, { useState, useMemo, useRef, useCallback } from "react";
import Card from "@shared/components/ui/Card";
import Badge from "@shared/components/ui/Badge";
import {
  HiOutlinePlus,
  HiOutlineCube,
  HiOutlineMagnifyingGlass,
  HiOutlineFunnel,
  HiOutlineTrash,
  HiOutlinePencilSquare,
  HiOutlineArchiveBox,
  HiOutlineArrowPath,
  HiChevronDown,
  HiOutlineCheckCircle,
  HiOutlineExclamationCircle,
} from "react-icons/hi2";
import Modal from "@shared/components/ui/Modal";
import { cn } from "@/lib/utils";
import { useNavigate, useSearchParams } from "react-router-dom";
import { sellerApi } from "../services/sellerApi";
import { toast } from "sonner";
import Pagination from "@shared/components/ui/Pagination";
import BulkUploadModal from "../components/BulkUploadModal";
import { draftReasonLabel } from "@shared/utils/bulkReport";
import { applyCloudinaryTransform } from "@/core/utils/imageUtils";

const SellerStatusBadge = React.memo(function SellerStatusBadge({ status, stock, draftReasons }) {
  if (Array.isArray(draftReasons) && draftReasons.length > 0) {
    return (
      <span className="inline-block rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800" data-testid="draft-badge" title="Hidden from customers until complete">
        Draft: {draftReasons.map(draftReasonLabel).join(", ")}
      </span>
    );
  }
  if (stock === 0) return <Badge variant="rose" className="text-[10px] px-2 py-0.5">Out of Stock</Badge>;
  if (status === "active") return <Badge variant="success" className="text-[10px] px-2 py-0.5">Active</Badge>;
  return <Badge variant="gray" className="text-[10px] px-2 py-0.5">Inactive</Badge>;
});

const SellerProductTableRow = React.memo(function SellerProductTableRow({ p, onEdit, onDelete, onViewVariants, skuText, isSelected, onToggleSelect }) {
  const mainImg = p.mainImage || p.variants?.[0]?.images?.[0] || p.image;
  const transformedImg = useMemo(() => {
    return mainImg ? applyCloudinaryTransform(mainImg, 'f_auto,q_auto,w_100,h_100,c_fill') : null;
  }, [mainImg]);

  return (
    <tr className="hover:bg-gray-50/50 transition-colors group border-b border-gray-100 last:border-b-0">
      <td className="w-12 px-4 py-4 text-center">
        <input
          type="checkbox"
          checked={Boolean(isSelected)}
          onChange={() => onToggleSelect(p._id || p.id)}
          className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500/20 cursor-pointer accent-brand-600"
        />
      </td>
      <td className="px-6 py-4">
        <div className="flex items-center gap-4">
          <div className="h-14 w-14 shrink-0 rounded-lg overflow-hidden bg-slate-100 ring-1 ring-slate-200 flex items-center justify-center">
            {transformedImg ? (
              <img
                src={transformedImg}
                alt={p.name}
                loading="lazy"
                decoding="async"
                className="h-full w-full object-cover transform-gpu"
                onError={(e) => { e.currentTarget.style.display = 'none'; }}
              />
            ) : (
              <HiOutlineCube className="h-6 w-6 text-slate-400" />
            )}
          </div>
          <div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <p className="text-sm font-medium text-slate-900">
                {p.name}
              </p>
            </div>
          </div>
        </div>
      </td>
      <td className="px-6 py-4">
        <span className="text-sm font-medium text-slate-900">
          {skuText}
        </span>
      </td>
      <td className="px-6 py-4 text-left">
        <div className="flex flex-col">
          <span className="text-xs font-medium text-slate-900 uppercase tracking-tight bg-slate-100 px-3 py-0.5 rounded-full w-fit">
            {p.headerId?.name || "N/A"}
          </span>
        </div>
      </td>
      <td className="px-6 py-4">
        <span className="text-sm font-medium text-slate-900">
          {p.categoryId?.name || "N/A"}
        </span>
      </td>
      <td className="px-6 py-4">
        <span className="text-sm font-medium text-slate-900">
          {p.subcategoryId?.name || "N/A"}
        </span>
      </td>
      <td className="px-6 py-4 text-center">
        {p.variants?.length > 0 ? (
          <div
            onClick={(e) => {
              e.stopPropagation();
              onViewVariants(p);
            }}
            className="flex flex-col items-center cursor-pointer hover:bg-slate-50 p-1.5 rounded-xl transition-all active:scale-95 group"
          >
            <Badge
              variant="indigo"
              className="text-xs font-medium px-3 py-0.5 group-hover:shadow-sm transition-all"
            >
              {p.variants.length} VARIANTS
            </Badge>
          </div>
        ) : (
          <span className="text-xs font-medium text-slate-400 bg-slate-50 border border-slate-100 px-2 py-1 rounded italic">
            None
          </span>
        )}
      </td>
      <td className="px-6 py-4 text-center">
        <div className="flex flex-col items-center justify-center">
          <SellerStatusBadge status={p.status} stock={p.stock} draftReasons={p.draftReasons} />
        </div>
      </td>
      <td className="px-6 py-4 text-right">
        <div className="flex items-center justify-end space-x-2">
          <button
            onClick={() => onEdit(p)}
            className="p-1 hover:text-brand-600 rounded-lg transition-all text-slate-500"
            title="Edit product"
          >
            <HiOutlinePencilSquare className="h-4 w-4" />
          </button>
          <button
            onClick={() => onDelete(p)}
            className="p-1 hover:text-rose-600 rounded-lg transition-all text-slate-500"
            title="Delete product"
          >
            <HiOutlineTrash className="h-4 w-4" />
          </button>
        </div>
      </td>
    </tr>
  );
});

const ProductManagement = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const qFromUrl = searchParams.get("q") || "";

  const [products, setProducts] = useState([]);
  const [dbCategories, setDbCategories] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [total, setTotal] = useState(0);
  const [summaryStats, setSummaryStats] = useState(null);

  const [searchTerm, setSearchTerm] = useState(qFromUrl);
  const [debouncedSearch, setDebouncedSearch] = useState(qFromUrl || "");

  React.useEffect(() => {
    if (qFromUrl !== searchTerm) setSearchTerm(qFromUrl);
  }, [qFromUrl]);

  React.useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(searchTerm);
    }, 350);
    return () => clearTimeout(handler);
  }, [searchTerm]);

  const [filterHeader, setFilterHeader] = useState("all"); // header category (Mobile, Electronics, ...)
  const [filterMain, setFilterMain] = useState("all"); // main category of that header
  const filterCategory = filterMain !== "all" ? filterMain : filterHeader; // what the server is asked for
  const [filterStatus, setFilterStatus] = useState("All");
  const [sortBy, setSortBy] = useState("newest");
  const [priceMin, setPriceMin] = useState("");
  const [priceMax, setPriceMax] = useState("");
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const filterDropdownRef = useRef(null);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [selectedProductIds, setSelectedProductIds] = useState([]);
  const [isBulkDeleteModalOpen, setIsBulkDeleteModalOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [itemToDelete, setItemToDelete] = useState(null);
  const [viewingVariants, setViewingVariants] = useState(null);
  const [isVariantsViewModalOpen, setIsVariantsViewModalOpen] = useState(false);
  const [isBulkOpen, setIsBulkOpen] = useState(false);

  const fetchProducts = async (requestedPage = 1) => {
    setIsLoading(true);
    try {
      const params = {
        page: requestedPage,
        limit: pageSize,
        sort: sortBy,
      };

      if (debouncedSearch && debouncedSearch.trim()) {
        params.search = debouncedSearch.trim();
      }

      if (filterCategory && filterCategory !== "all") {
        params.category = filterCategory;
      }

      if (filterStatus === "Active") {
        params.status = "active";
      } else if (filterStatus === "Low Stock") {
        params.stockStatus = "low";
      } else if (filterStatus === "Out of Stock") {
        params.stockStatus = "out";
      }

      if (priceMin !== "" && !isNaN(Number(priceMin))) {
        params.minPrice = Number(priceMin);
      }
      if (priceMax !== "" && !isNaN(Number(priceMax))) {
        params.maxPrice = Number(priceMax);
      }

      const res = await sellerApi.getProducts(params);
      if (res.data.success) {
        // Backend returns handleResponse(..., { items, page, limit, total, totalPages })
        const payload = res.data.result || {};
        const rawProducts = Array.isArray(payload.items)
          ? payload.items
          : (res.data.results || []);
        const safe = Array.isArray(rawProducts) ? rawProducts : [];
        setProducts(safe);
        if (typeof payload.total === "number") {
          setTotal(payload.total);
        } else {
          setTotal(safe.length);
        }
        if (payload.summary && typeof payload.summary === "object") {
          setSummaryStats({
            total: Number(payload.summary.total) || 0,
            active: Number(payload.summary.active) || 0,
            lowStock: Number(payload.summary.lowStock) || 0,
            outOfStock: Number(payload.summary.outOfStock) || 0,
          });
        } else {
          setSummaryStats(null);
        }
        if (typeof payload.page === "number") {
          setPage(payload.page);
        } else {
          setPage(requestedPage);
        }
      }
    } catch (error) {
      toast.error("Failed to fetch products");
    } finally {
      setIsLoading(false);
    }
  };

  const fetchCategories = async () => {
    try {
      const res = await sellerApi.getCategoryTree();
      if (res.data.success) {
        const list = (res.data.results || res.data.result || [])
          .filter((h) => h.slug !== "all" && String(h.name || "").trim().toLowerCase() !== "all");
        setDbCategories(list);
      }
    } catch (error) {
      // fail silently
    }
  };

  React.useEffect(() => {
    fetchCategories();
  }, []);

  const categories = dbCategories;

  const makeSku = (name, index = 1) => {
    const prefix = String(name || "")
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "")
      .slice(0, 5) || "item";
    return `${prefix}-${String(index).padStart(3, "0")}`;
  };

  const displaySku = (product) =>
    product.sku ||
    (Array.isArray(product.variants) && product.variants.length > 0 && product.variants[0]?.sku) ||
    makeSku(product.name, 1);

  const resolveLowStockThreshold = (product) => {
    const parsed = Number(product?.lowStockAlert);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 5;
  };

  // Close filter dropdown on outside click
  React.useEffect(() => {
    if (!isFilterOpen) return;
    const handleClickOutside = (event) => {
      if (
        filterDropdownRef.current &&
        !filterDropdownRef.current.contains(event.target)
      ) {
        setIsFilterOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isFilterOpen]);

  React.useEffect(() => {
    fetchProducts(1);
  }, [debouncedSearch, filterCategory, filterStatus, sortBy, pageSize, priceMin, priceMax]);

  const safeProducts = useMemo(
    () => (Array.isArray(products) ? products : []),
    [products]
  );

  const filteredProducts = safeProducts;

  const stats = useMemo(
    () => ({
      total:
        summaryStats?.total ??
        (typeof total === "number" ? total : safeProducts.length),
      lowStock:
        summaryStats?.lowStock ??
        safeProducts.filter((p) => p.stock > 0 && p.stock <= resolveLowStockThreshold(p)).length,
      outOfStock:
        summaryStats?.outOfStock ??
        safeProducts.filter((p) => p.stock === 0).length,
      active:
        summaryStats?.active ??
        safeProducts.filter((p) => p.status === "active").length,
    }),
    [safeProducts, summaryStats, total],
  );

  // editing uses the same step-by-step form as adding a product
  const handleEdit = useCallback((p) => {
    const id = p?._id || p?.id;
    if (id) navigate(`/seller/products/${id}/edit`);
  }, [navigate]);

  const handleDelete = useCallback((p) => {
    handleDeleteClick(p);
  }, []);

  const handleViewVariants = useCallback((p) => {
    setViewingVariants(p);
    setIsVariantsViewModalOpen(true);
  }, []);

  const exportProducts = () => {
    console.log("Exporting products...");
    alert("Exporting " + safeProducts.length + " products as CSV (Simulation)");
  };

  const handleToggleSelectProduct = useCallback((id) => {
    setSelectedProductIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }, []);

  const handleToggleSelectAll = useCallback(() => {
    if (selectedProductIds.length === filteredProducts.length && filteredProducts.length > 0) {
      setSelectedProductIds([]);
    } else {
      setSelectedProductIds(filteredProducts.map((p) => p._id || p.id).filter(Boolean));
    }
  }, [filteredProducts, selectedProductIds.length]);

  const handleBulkDelete = async () => {
    if (!selectedProductIds.length) return;
    try {
      setIsDeleting(true);
      const res = await sellerApi.bulkDeleteProducts(selectedProductIds);
      const msg = res?.data?.message || `${selectedProductIds.length} products deleted successfully`;
      toast.success(msg);
      setSelectedProductIds([]);
      setIsBulkDeleteModalOpen(false);
      fetchProducts(page);
    } catch (error) {
      console.error("Bulk delete error:", error);
      toast.error(error.response?.data?.message || "Failed to delete selected products");
    } finally {
      setIsDeleting(false);
    }
  };

  const handleDeleteClick = (product) => {
    setItemToDelete(product);
    setIsDeleteModalOpen(true);
  };

  const confirmDelete = async () => {
    try {
      await sellerApi.deleteProduct(itemToDelete._id || itemToDelete.id);
      toast.success("Product deleted successfully");
      setIsDeleteModalOpen(false);
      setItemToDelete(null);
      fetchProducts();
    } catch (error) {
      toast.error("Failed to delete product");
    }
  };

  return (
    <div className="space-y-6 pb-16">
      <BulkUploadModal isOpen={isBulkOpen} onClose={() => setIsBulkOpen(false)} onSaved={() => fetchProducts(1)} />

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-800 flex items-center gap-2">
            Product List
            <Badge
              variant="primary"
              className="text-[9px] px-1.5 py-0 font-bold tracking-wider uppercase">
              Live
            </Badge>
          </h1>
          <p className="text-gray-500 mt-1">
            Track your items, prices, and how many are left in stock.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            data-testid="bulk-upload-btn"
            onClick={() => setIsBulkOpen(true)}
            className="flex items-center gap-2 border border-slate-300 bg-white text-slate-800 px-4 py-2 rounded-xl hover:bg-slate-50 transition-colors">
            Bulk Upload (Excel)
          </button>
          <button
            onClick={() => navigate("/seller/products/add")}
            className="flex items-center gap-2 bg-black text-primary-foreground px-4 py-2 rounded-xl hover:bg-slate-800 transition-colors">
            <HiOutlinePlus className="h-5 w-5" />
            Add New Product
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            label: "All Items",
            val: stats.total,
            icon: HiOutlineCube,
            color: "text-brand-600",
            bg: "bg-brand-50",
            status: "All",
          },
          {
            label: "Active Items",
            val: stats.active,
            icon: HiOutlineCheckCircle,
            color: "text-brand-600",
            bg: "bg-brand-50",
            status: "Active",
          },
          {
            label: "Low Stock",
            val: stats.lowStock,
            icon: HiOutlineExclamationCircle,
            color: "text-amber-600",
            bg: "bg-amber-50",
            status: "Low Stock",
          },
          {
            label: "Out of Stock",
            val: stats.outOfStock,
            icon: HiOutlineArchiveBox,
            color: "text-rose-600",
            bg: "bg-rose-50",
            status: "Out of Stock",
          },
        ].map((stat, i) => (
          <Card
            key={i}
            className={cn(
              "border-none shadow-sm ring-1 ring-slate-100 p-4 relative overflow-hidden group cursor-pointer",
              filterStatus === stat.status && "ring-2 ring-brand-500",
            )}
            onClick={() => setFilterStatus(stat.status)}
          >
            <div className="flex items-center gap-3">
              <div className={cn("h-10 w-10 rounded-xl flex items-center justify-center transition-transform group-hover:scale-110 duration-300", stat.bg, stat.color)}>
                <stat.icon className="h-5 w-5" />
              </div>
              <div>
                <p className="ds-label">{stat.label}</p>
                <h4 className="ds-stat-medium">{stat.val}</h4>
              </div>
            </div>
          </Card>
        ))}
      </div>

      {/* Toolbox */}

      <Card className="border-none shadow-sm ring-1 ring-slate-100 p-3 bg-white/60 backdrop-blur-xl">
        <div className="flex flex-col lg:flex-row gap-3 items-center">
          <div className="relative flex-1 group w-full">
            <HiOutlineMagnifyingGlass className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 group-focus-within:text-primary transition-all" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => {
                const value = e.target.value;
                setSearchTerm(value);
                const next = new URLSearchParams(searchParams);
                if (value) next.set("q", value);
                else next.delete("q");
                setSearchParams(next);
              }}
              placeholder="Search by name, SKU or slug..."
              className="w-full pl-10 pr-4 py-2.5 bg-slate-100/50 border-none rounded-xl text-xs font-semibold text-slate-700 placeholder:text-slate-400 focus:ring-2 focus:ring-primary/5 transition-all outline-none"
            />
          </div>
          <div className="grid grid-cols-2 sm:flex sm:flex-nowrap gap-2 shrink-0 w-full lg:w-auto">
            <div className="relative col-span-2 sm:col-auto sm:flex-none">
              <select
                value={filterHeader}
                onChange={(e) => { setFilterHeader(e.target.value); setFilterMain("all"); }}
                data-testid="filter-header"
                className="w-full sm:w-auto pl-3.5 pr-9 py-2.5 bg-white ring-1 ring-slate-200 rounded-xl text-xs font-bold text-slate-700 focus:ring-2 focus:ring-primary/20 outline-none appearance-none cursor-pointer truncate"
              >
                <option value="all">All Categories</option>
                {categories.map((h) => (
                  <option key={h._id || h.id} value={h._id || h.id}>
                    {h.name}
                  </option>
                ))}
              </select>
              <HiChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
            </div>
            {filterHeader !== "all" && (categories.find((h) => String(h._id || h.id) === filterHeader)?.children || []).length > 0 && (
              <div className="relative col-span-2 sm:col-auto sm:flex-none">
                <select
                  value={filterMain}
                  onChange={(e) => setFilterMain(e.target.value)}
                  data-testid="filter-main"
                  className="w-full sm:w-auto pl-3.5 pr-9 py-2.5 bg-white ring-1 ring-slate-200 rounded-xl text-xs font-bold text-slate-700 focus:ring-2 focus:ring-primary/20 outline-none appearance-none cursor-pointer truncate"
                >
                  <option value="all">All {categories.find((h) => String(h._id || h.id) === filterHeader)?.name}</option>
                  {(categories.find((h) => String(h._id || h.id) === filterHeader)?.children || []).map((c) => (
                    <option key={c._id || c.id} value={c._id || c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <HiChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
              </div>
            )}

            <button
              onClick={() => setIsFilterOpen((prev) => !prev)}
              className="flex items-center justify-center space-x-2 px-4 py-2.5 bg-white ring-1 ring-slate-200 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-50 transition-all cursor-pointer"
            >
              <HiOutlineFunnel className="h-4 w-4 shrink-0" />
              <span>Filters</span>
            </button>

            <div className="relative sm:flex-none">
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="w-full sm:w-auto pl-3.5 pr-9 py-2.5 bg-white ring-1 ring-slate-200 rounded-xl text-xs font-bold text-slate-700 focus:ring-2 focus:ring-primary/20 outline-none appearance-none cursor-pointer truncate"
              >
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
                <option value="name-asc">Name A-Z</option>
                <option value="name-desc">Name Z-A</option>
                <option value="price-asc">Price Low-High</option>
                <option value="price-desc">Price High-Low</option>
                <option value="stock-asc">Stock Low-High</option>
                <option value="stock-desc">Stock High-Low</option>
              </select>
              <HiChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
            </div>
          </div>
        </div>
      </Card>


      {/* Bulk Action Bar */}
      {selectedProductIds.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-amber-50/90 border border-amber-200 rounded-xl px-5 py-3 mb-4 shadow-sm animate-in fade-in slide-in-from-top-2">
          <div className="flex items-center gap-3">
            <span className="flex items-center justify-center h-6 min-w-6 px-2 text-xs font-bold bg-amber-600 text-white rounded-full">
              {selectedProductIds.length}
            </span>
            <span className="text-sm font-semibold text-slate-800">
              {selectedProductIds.length} product{selectedProductIds.length > 1 ? "s" : ""} selected out of {filteredProducts.length}
            </span>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setSelectedProductIds([])}
              className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors shadow-xs"
            >
              Deselect All
            </button>
            <button
              type="button"
              onClick={() => setIsBulkDeleteModalOpen(true)}
              className="flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg shadow-sm transition-all active:scale-95"
            >
              <HiOutlineTrash className="h-4 w-4" />
              <span>Delete Selected ({selectedProductIds.length})</span>
            </button>
          </div>
        </div>
      )}

      {/* Product Table */}
      <Card className="border-none shadow-xl ring-1 ring-slate-100 overflow-hidden rounded-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/90 backdrop-blur-sm sticky top-0 z-10 border-b border-slate-100">
                <th className="w-12 px-4 py-3 text-center">
                  <input
                    type="checkbox"
                    checked={filteredProducts.length > 0 && selectedProductIds.length === filteredProducts.length}
                    ref={(el) => {
                      if (el) {
                        el.indeterminate = selectedProductIds.length > 0 && selectedProductIds.length < filteredProducts.length;
                      }
                    }}
                    onChange={handleToggleSelectAll}
                    className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500/20 cursor-pointer accent-brand-600"
                    title="Select all products"
                  />
                </th>
                <th className="px-6 py-3 text-left text-[10px] font-semibold text-gray-600 uppercase tracking-wider">
                  Product
                </th>
                <th className="px-6 py-3 text-left text-[10px] font-semibold text-gray-600 uppercase tracking-wider">
                  Product Code
                </th>
                <th className="px-6 py-3 text-left text-[10px] font-semibold text-gray-600 uppercase tracking-wider">
                  Header
                </th>
                <th className="px-6 py-3 text-left text-[10px] font-semibold text-gray-600 uppercase tracking-wider">
                  Category
                </th>
                <th className="px-6 py-3 text-left text-[10px] font-semibold text-gray-600 uppercase tracking-wider">
                  Subcategory
                </th>
                <th className="px-6 py-3 text-center text-[10px] font-semibold text-gray-600 uppercase tracking-wider">
                  Variant
                </th>
                <th className="px-6 py-3 text-center text-[10px] font-semibold text-gray-600 uppercase tracking-wider">
                  Status
                </th>
                <th className="px-6 py-3 text-right text-[10px] font-semibold text-gray-600 uppercase tracking-wider">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td colSpan="9" className="px-6 py-12 text-center text-slate-500">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <HiOutlineArrowPath className="h-6 w-6 animate-spin text-brand-600" />
                      <span className="text-sm font-medium">Loading products...</span>
                    </div>
                  </td>
                </tr>
              ) : filteredProducts.length === 0 ? (
                <tr>
                  <td colSpan="9" className="px-6 py-12 text-center text-slate-500">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <HiOutlineCube className="h-8 w-8 text-slate-400" />
                      <span className="text-sm font-medium">No products found matching your search or filters.</span>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredProducts.map((p) => (
                  <SellerProductTableRow
                    key={p._id || p.id}
                    p={p}
                    isSelected={selectedProductIds.includes(p._id || p.id)}
                    onToggleSelect={handleToggleSelectProduct}
                    onEdit={handleEdit}
                    onDelete={handleDelete}
                    onViewVariants={handleViewVariants}
                    skuText={displaySku(p)}
                  />
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>


      {isFilterOpen && (
        <div
          ref={filterDropdownRef}
          className="absolute z-[9999] right-36 top-[350px] w-64 rounded-xl border border-slate-200 bg-white shadow-xl p-4 space-y-3"
        >
          <div>
            <p className="text-[11px] font-semibold text-slate-600 uppercase tracking-[0.18em] mb-1">
              Status
            </p>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 focus:ring-2 focus:ring-primary/10 outline-none bg-white"
            >
              <option value="All">All</option>
              <option value="Active">Active</option>
              <option value="Low Stock">Low Stock</option>
              <option value="Out of Stock">Out of Stock</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <p className="text-[11px] font-semibold text-slate-600 uppercase tracking-[0.18em] mb-1">
                Min Price
              </p>
              <input
                type="number"
                value={priceMin}
                onChange={(e) => setPriceMin(e.target.value)}
                placeholder="e.g. 100"
                className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 focus:ring-2 focus:ring-primary/10 outline-none bg-white"
              />
            </div>
            <div>
              <p className="text-[11px] font-semibold text-slate-600 uppercase tracking-[0.18em] mb-1">
                Max Price
              </p>
              <input
                type="number"
                value={priceMax}
                onChange={(e) => setPriceMax(e.target.value)}
                placeholder="e.g. 1000"
                className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 focus:ring-2 focus:ring-primary/10 outline-none bg-white"
              />
            </div>
          </div>
          <div className="flex items-center justify-between pt-1">
            <button
              type="button"
              onClick={() => {
                setFilterHeader("all");
                setFilterMain("all");
                setFilterStatus("All");
                setPriceMin("");
                setPriceMax("");
                setSearchTerm("");
                setSearchParams({});
              }}
              className="text-[11px] font-bold text-slate-600 hover:text-slate-700"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={() => setIsFilterOpen(false)}
              className="px-3 py-1.5 text-[11px] font-semibold rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
            >
              Done
            </button>
          </div>
        </div>
      )}

      <div className="mt-4">
        <Pagination
          page={page}
          totalPages={Math.ceil(total / pageSize) || 1}
          total={total}
          pageSize={pageSize}
          onPageChange={(p) => fetchProducts(p)}
          onPageSizeChange={(newSize) => {
            setPageSize(newSize);
            setPage(1);
            fetchProducts(1);
          }}
          loading={isLoading}
        />
      </div>

      {/* Delete Modal */}
      <Modal
        isOpen={isDeleteModalOpen}
        onClose={() => setIsDeleteModalOpen(false)}
        title="Confirm Deletion"
        size="sm"
        footer={
          <div className="flex gap-4 justify-end w-full">
            <button
              onClick={() => setIsDeleteModalOpen(false)}
              className="px-4 py-2 text-sm font-semibold text-slate-600 hover:text-slate-700 transition-colors">
              Cancel
            </button>
            <button
              onClick={confirmDelete}
              className="px-6 py-2.5 bg-rose-600 text-white rounded-xl text-sm font-semibold shadow-lg shadow-rose-100 hover:bg-rose-700 transition-all active:scale-95">
              Delete product
            </button>
          </div>
        }>
        <div className="px-6 py-6 flex flex-col items-center text-center space-y-5">
          <div className="h-18 w-18 md:h-20 md:w-20 bg-rose-50 rounded-full flex items-center justify-center text-rose-500">
            <HiOutlineTrash className="h-9 w-9 md:h-10 md:w-10" />
          </div>
          <div className="space-y-2 max-w-md">
            <h4 className="text-lg font-semibold text-slate-900">
              Are you absolutely sure?
            </h4>
            <p className="text-sm text-slate-600 leading-relaxed">
              This action cannot be undone. This will permanently remove{" "}
              <span className="font-semibold text-slate-900">
                {itemToDelete?.name}
              </span>{" "}
              from the catalog.
            </p>
          </div>
        </div>
      </Modal>

      {/* Bulk Delete Modal */}
      <Modal
        isOpen={isBulkDeleteModalOpen}
        onClose={() => !isDeleting && setIsBulkDeleteModalOpen(false)}
        title="Confirm Bulk Deletion"
        size="sm"
        footer={
          <div className="flex gap-4 justify-end w-full">
            <button
              type="button"
              disabled={isDeleting}
              onClick={() => setIsBulkDeleteModalOpen(false)}
              className="px-4 py-2 text-sm font-semibold text-slate-600 hover:text-slate-700 transition-colors disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isDeleting}
              onClick={handleBulkDelete}
              className="flex items-center gap-2 px-6 py-2.5 bg-rose-600 text-white rounded-xl text-sm font-semibold shadow-lg shadow-rose-100 hover:bg-rose-700 transition-all active:scale-95 disabled:opacity-50"
            >
              {isDeleting ? (
                <>
                  <HiOutlineArrowPath className="h-4 w-4 animate-spin" />
                  <span>Deleting...</span>
                </>
              ) : (
                <span>Delete {selectedProductIds.length} Products</span>
              )}
            </button>
          </div>
        }
      >
        <div className="px-6 py-6 flex flex-col items-center text-center space-y-5">
          <div className="h-18 w-18 md:h-20 md:w-20 bg-rose-50 rounded-full flex items-center justify-center text-rose-500">
            <HiOutlineTrash className="h-9 w-9 md:h-10 md:w-10" />
          </div>
          <div className="space-y-2 max-w-md">
            <h4 className="text-lg font-semibold text-slate-900">
              Delete {selectedProductIds.length} Selected Products?
            </h4>
            <p className="text-sm text-slate-600 leading-relaxed">
              Are you sure you want to delete these <span className="font-semibold text-slate-900">{selectedProductIds.length}</span> products?
            </p>
            <div className="bg-amber-50 border border-amber-200/80 rounded-xl p-3.5 text-left">
              <p className="text-xs text-amber-900 leading-relaxed font-medium">
                🛡️ <strong>Safety Protection Active:</strong> Products with no past orders will be permanently deleted. Products associated with past customer orders will be archived and hidden to preserve customer order receipts and invoices.
              </p>
            </div>
          </div>
        </div>
      </Modal>

      {/* Viewing Variants Modal */}
      <Modal
        isOpen={isVariantsViewModalOpen}
        onClose={() => setIsVariantsViewModalOpen(false)}
        title="Product Variants Details"
        size="lg"
      >
        <div className="py-2">
          <div className="flex items-center gap-4 mb-6 p-4 bg-slate-50 rounded-2xl border border-slate-100">
            <div className="h-16 w-16 bg-white rounded-xl shadow-sm overflow-hidden flex items-center justify-center border border-slate-100">
              {viewingVariants?.mainImage || viewingVariants?.galleryImages?.[0] || viewingVariants?.image ? (
                <img src={viewingVariants.mainImage || viewingVariants.galleryImages?.[0] || viewingVariants.image} alt="" className="h-full w-full object-cover" />
              ) : (
                <HiOutlineCube className="h-8 w-8 text-slate-200" />
              )}
            </div>
            <div>
              <h3 className="text-lg font-black text-slate-900 leading-tight">{viewingVariants?.name}</h3>
              <div className="flex items-center gap-2 mt-1">
                <Badge variant="primary" className="text-[8px] font-bold uppercase tracking-widest px-1.5 py-0.5">{viewingVariants?.categoryId?.name || 'Category'}</Badge>
                <span className="text-xs font-bold text-slate-600 uppercase tracking-widest">Master SKU: {viewingVariants?.sku || viewingVariants?._id?.slice(-6).toUpperCase() || 'N/A'}</span>
              </div>
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-100 shadow-sm bg-white">
            <table className="w-full text-left">
              <thead>
                <tr className="bg-slate-50/50 border-b border-slate-100">
                  <th className="px-6 py-4 text-[10px] font-black text-slate-600 uppercase tracking-widest">Variant Specification</th>
                  <th className="px-6 py-4 text-[10px] font-black text-slate-600 uppercase tracking-widest text-center">Unit Price</th>
                  <th className="px-6 py-4 text-[10px] font-black text-slate-600 uppercase tracking-widest text-center">Available Stock</th>
                  <th className="px-6 py-4 text-[10px] font-black text-slate-600 uppercase tracking-widest text-right">Variant SKU</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {viewingVariants?.variants?.map((v, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/30 transition-all cursor-default">
                    <td className="px-6 py-4">
                      <div className="flex flex-col">
                        <span className="text-xs font-black text-slate-700 group-hover:text-primary transition-colors">{v.name}</span>
                        <span className="text-[9px] text-slate-600 font-bold uppercase tracking-widest mt-0.5">Variation {idx + 1}</span>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-center">
                      <div className="flex flex-col items-center">
                        <span className={cn("text-xs font-bold", v.salePrice > 0 ? "text-slate-600 line-through scale-90" : "text-slate-900")}>₹{v.price}</span>
                        {v.salePrice > 0 && <span className="text-xs font-bold text-brand-600">₹{v.salePrice}</span>}
                      </div>
                    </td>
                    <td className="px-6 py-4 text-center">
                      <Badge variant={v.stock === 0 ? "rose" : v.stock <= 10 ? "amber" : "emerald"} className="text-[10px] font-black uppercase tracking-widest px-2 shadow-sm">
                        {v.stock === 0 ? 'OUT OF STOCK' : `${v.stock} UNITS`}
                      </Badge>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <span className="text-[10px] font-bold text-slate-600 font-mono tracking-tighter uppercase bg-slate-100 px-2 py-1 rounded-lg">
                        {v.sku || 'N/A'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-8 flex justify-end">
            <button
              onClick={() => setIsVariantsViewModalOpen(false)}
              className="bg-slate-900 text-white px-8 py-3 rounded-2xl text-[10px] font-black uppercase tracking-widest shadow-xl hover:-translate-y-0.5 transition-all active:scale-95"
            >
              CLOSE VIEWER
            </button>
          </div>
        </div>
      </Modal>
    </div >
  );
};

export default ProductManagement;
