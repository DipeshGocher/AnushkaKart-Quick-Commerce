import React, { useState, useEffect, useRef } from "react";
import Card from "@shared/components/ui/Card";
import Badge from "@shared/components/ui/Badge";
import {
  Plus,
  Search,
  Edit,
  Trash2,
  X,
  Upload,
  Image as ImageIcon,
  ChevronUp,
  ChevronDown,
  ChevronsUpDown,
  CheckSquare,
  ArrowUpAZ,
  ArrowDownAZ,
  Filter,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { adminApi } from "../../services/adminApi";
import { toast } from "sonner";
import { applyCloudinaryTransform } from "@/core/utils/imageUtils";
import IconSelector from "@shared/components/IconSelector";
import CategoryIcon from "@shared/components/CategoryIcon";
import Pagination from "@shared/components/ui/Pagination";
import { getFontAwesomeIconId } from "@shared/constants/fontAwesomeCategoryIcons";
import TrustBadgesManager from "../../components/categories/TrustBadgesManager";
import BulkCategoryUploadModal from "../../components/categories/BulkCategoryUploadModal";
import { FormCard, FieldLabel, ChoiceCard, SwitchRow, inputClass } from "../../components/categories/CategoryFormParts";
import { invalidateCache } from "@core/api/dedupe";

const broadcastCategoryUpdate = () => {
  invalidateCache("/categories");
  invalidateCache("/admin/categories");
  invalidateCache("/products");
  invalidateCache("/experience");
  try {
    localStorage.removeItem("anushkakart:home_cache:v6");
    localStorage.removeItem("anushkakart:home_cache:v7");
    localStorage.removeItem("anushkakart:home_cache:v8");
    localStorage.setItem("anushkakart:cms_version", String(Date.now()));
    window.dispatchEvent(new CustomEvent("anushkakart:cms_updated"));
    if (typeof BroadcastChannel !== "undefined") {
      const bc = new BroadcastChannel("anushkakart_cms");
      bc.postMessage({ type: "cms_updated" });
      bc.close();
    }
  } catch (_) {}
};

const makeSlug = (value) =>
  String(value || "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^\w-]+/g, "")
    .replace(/-+/g, "-");

const isAllCategory = (cat) => {
  if (!cat) return false;
  const slug = String(cat.slug || "").toLowerCase().trim();
  const name = String(cat.name || "").toLowerCase().trim();
  return slug === "all" || name === "all";
};

const DEFAULT_HEADER_COLOR = "linear-gradient(180deg, #0A24AC 0%, #3023C0 45%, #681FD6 100%)";

const PRESET_HEADER_COLORS = [
  {
    name: "Flipkart Blue -> Purple (Default)",
    value: "linear-gradient(180deg, #0A24AC 0%, #3023C0 45%, #681FD6 100%)",
  },
  {
    name: "Deep Royal Blue",
    value: "#0A24AC",
  },
  {
    name: "Violet Blue",
    value: "#3023C0",
  },
  {
    name: "Vibrant Purple",
    value: "#681FD6",
  },
  {
    name: "Zepto Dark Pink",
    value: "#D82F76",
  },
  {
    name: "Blinkit Yellow",
    value: "#F7C325",
  },
  {
    name: "Dark Navy",
    value: "#0F172A",
  },
  {
    name: "Emerald Green",
    value: "#059669",
  },
];

// Sort indicator component
const SortIndicator = ({ field, sortField, sortDir }) => {
  if (sortField !== field)
    return <ChevronsUpDown className="w-3.5 h-3.5 opacity-30" />;
  return sortDir === "asc" ? (
    <ChevronUp className="w-3.5 h-3.5 text-brand-600" />
  ) : (
    <ChevronDown className="w-3.5 h-3.5 text-brand-600" />
  );
};

const HeaderCategories = () => {
  const [categories, setCategories] = useState([]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [total, setTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [isIconSelectorOpen, setIsIconSelectorOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const [selectedItems, setSelectedItems] = useState([]);
  const [isBulkDeleting, setIsBulkDeleting] = useState(false);

  // Sort state
  const [sortField, setSortField] = useState("sortOrder");
  const [sortDir, setSortDir] = useState("asc");
  const [statusFilter, setStatusFilter] = useState("");

  // Image state
  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const imageInputRef = useRef(null);

  const [formData, setFormData] = useState({
    name: "",
    slug: "",
    description: "",
    status: "active",
    type: "header",
    parentId: null,
    iconId: "",
    adminCommission: "",
    handlingFees: "",
    sortOrder: 0,
    headerColor: DEFAULT_HEADER_COLOR,
    headerFontColor: "#FFFFFF",
    headerIconColor: "#FFFFFF",
    trustBadges: [],
    deliveryMode: "both",
    financeEnabled: false,
    productFormType: "standard",
  });

  useEffect(() => {
    const timer = setTimeout(() => fetchCategories(1), 400);
    return () => clearTimeout(timer);
  }, [searchTerm, pageSize, sortField, sortDir, statusFilter]);

  const fetchCategories = async (requestedPage = 1) => {
    setIsLoading(true);
    try {
      const params = {
        type: "header",
        catalogType: "all",
        page: requestedPage,
        limit: pageSize,
      };
      if (searchTerm) params.search = searchTerm;
      const res = await adminApi.getCategories(params);
      if (res.data.success) {
        const payload = res.data.result || {};
        const list = Array.isArray(payload.items) ? payload.items : [];
        const allCats = res.data.results || [];
        let headers =
          list.length > 0 ? list : allCats.filter((c) => c.type === "header");

        if (statusFilter) {
          headers = headers.filter((c) => c.status === statusFilter);
        }

        // Client-side sort
        headers = applySortLocally(headers);

        setCategories(headers);
        setTotal(
          typeof payload.total === "number" ? payload.total : headers.length
        );
        setPage(
          typeof payload.page === "number" ? payload.page : requestedPage
        );
      }
    } catch (error) {
      toast.error("Failed to fetch header categories");
    } finally {
      setIsLoading(false);
    }
  };

  const applySortLocally = (list) => {
    return [...list].sort((a, b) => {
      let valA, valB;
      if (sortField === "name") {
        valA = (a.name || "").toLowerCase();
        valB = (b.name || "").toLowerCase();
        return sortDir === "asc"
          ? valA.localeCompare(valB)
          : valB.localeCompare(valA);
      }
      if (sortField === "status") {
        valA = a.status || "";
        valB = b.status || "";
        return sortDir === "asc"
          ? valA.localeCompare(valB)
          : valB.localeCompare(valA);
      }
      // default: sortOrder
      valA = a.sortOrder || 0;
      valB = b.sortOrder || 0;
      return sortDir === "asc" ? valA - valB : valB - valA;
    });
  };

  const handleSort = (field) => {
    if (sortField === field) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDir("asc");
    }
  };

  const handleSelectAll = (e) => {
    if (e.target.checked) {
      const selectable = categories.filter((c) => !isAllCategory(c));
      setSelectedItems(selectable.map((c) => c._id || c.id));
    } else {
      setSelectedItems([]);
    }
  };

  const handleSelect = (id) => {
    const cat = categories.find((c) => (c._id || c.id) === id);
    if (isAllCategory(cat)) return;
    setSelectedItems((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleBulkDelete = async () => {
    const safeItems = selectedItems.filter((id) => {
      const cat = categories.find((c) => (c._id || c.id) === id);
      return !isAllCategory(cat);
    });
    if (safeItems.length === 0) return;
    if (
      !window.confirm(
        `Delete ${safeItems.length} selected header categor${safeItems.length === 1 ? "y" : "ies"}? This cannot be undone.`
      )
    )
      return;

    setIsBulkDeleting(true);
    let successCount = 0;
    let failCount = 0;
    for (const id of safeItems) {
      try {
        await adminApi.deleteCategory(id);
        successCount++;
      } catch {
        failCount++;
      }
    }
    setIsBulkDeleting(false);
    setSelectedItems([]);

    if (successCount > 0)
      toast.success(`Deleted ${successCount} categor${successCount === 1 ? "y" : "ies"} successfully`);
    if (failCount > 0) toast.error(`Failed to delete ${failCount} categor${failCount === 1 ? "y" : "ies"}`);
    fetchCategories(1);
  };

  const handleImageChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
  };

  const clearImage = () => {
    setImageFile(null);
    setImagePreview(null);
    if (imageInputRef.current) imageInputRef.current.value = "";
  };

  const handleSave = async () => {
    if (!formData.name) {
      toast.error("Please enter the category name.");
      return;
    }

    setIsSaving(true);
    try {
      const dataToSend = new FormData();
      const payload = { ...formData };
      payload.headerIconColor = "#FFFFFF";
      payload.headerFontColor = "#FFFFFF";
      if (isAllCategory(editingItem)) {
        payload.slug = "all";
        payload.status = "active";
        payload.sortOrder = 0;
        payload.headerColor = formData.headerColor || DEFAULT_HEADER_COLOR;
      }
      if (payload.handlingFees !== undefined && payload.handlingFees !== "") {
        payload.handlingFeeValue = payload.handlingFees;
      }
      Object.keys(payload).forEach((key) => {
        if (key === "trustBadges") {
          dataToSend.append("trustBadges", JSON.stringify(payload.trustBadges || []));
        } else if (payload[key] !== null && payload[key] !== undefined) {
          dataToSend.append(key, payload[key]);
        }
      });
      if (imageFile) {
        dataToSend.append("image", imageFile);
      } else if (!imagePreview && editingItem?.image) {
        dataToSend.append("image", "");
      }

      if (editingItem) {
        await adminApi.updateCategory(editingItem._id || editingItem.id, dataToSend);
        toast.success("Header category updated successfully");
        // Optimistically update local state immediately so edit modal / table reflect instantly
        setCategories((prev) =>
          prev.map((c) =>
            (c._id || c.id) === (editingItem._id || editingItem.id)
              ? {
                  ...c,
                  ...payload,
                  handlingFees: Number(payload.handlingFees || 0),
                  handlingFeeValue: Number(payload.handlingFees || 0),
                  adminCommission: Number(payload.adminCommission || 0),
                  adminCommissionValue: Number(payload.adminCommission || 0),
                }
              : c
          )
        );
      } else {
        await adminApi.createCategory(dataToSend);
        toast.success("Header category created successfully");
      }

      broadcastCategoryUpdate();
      setIsAddModalOpen(false);
      fetchCategories(page);
    } catch (error) {
      toast.error(error?.response?.data?.message || "Failed to save category");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    if (isAllCategory(deleteTarget)) {
      toast.error('"All" category cannot be deleted');
      setIsDeleteModalOpen(false);
      setDeleteTarget(null);
      return;
    }
    try {
      await adminApi.deleteCategory(deleteTarget._id || deleteTarget.id);
      toast.success("Header category deleted");
      broadcastCategoryUpdate();
      setIsDeleteModalOpen(false);
      setDeleteTarget(null);
      fetchCategories(page);
    } catch (error) {
      toast.error(error?.response?.data?.message || "Failed to delete category");
    }
  };

  const openAddModal = () => {
    setEditingItem(null);
    setImageFile(null);
    setImagePreview(null);
    setFormData({
      name: "",
      slug: "",
      description: "",
      status: "active",
      type: "header",
      catalogType: "grocery",
      parentId: null,
      iconId: "",
      adminCommission: "",
      handlingFees: "",
      sortOrder: 0,
      headerColor: DEFAULT_HEADER_COLOR,
      headerFontColor: "#FFFFFF",
      headerIconColor: "#FFFFFF",
      trustBadges: [],
      deliveryMode: "both",
      financeEnabled: false,
      productFormType: "standard",
    });
    setIsAddModalOpen(true);
  };

  const openEditModal = (item) => {
    setEditingItem(item);
    setImageFile(null);
    // Show existing image as preview
    const existingImg = item.image?.url || item.image || null;
    setImagePreview(existingImg);
    setFormData({
      name: item.name || "",
      slug: item.slug || "",
      description: item.description || "",
      status: item.status || "active",
      type: "header",
      catalogType: item.catalogType || "grocery",
      parentId: item.parentId || null,
      iconId: !item.iconId
        ? ""
        : String(item.iconId).startsWith("fa6svg:")
          ? item.iconId
          : getFontAwesomeIconId(item.iconId, item.name),
      adminCommission: item.adminCommission ?? item.adminCommissionValue ?? "",
      handlingFees: item.handlingFees ?? item.handlingFeeValue ?? "",
      sortOrder: item.sortOrder || 0,
      headerColor: item.headerColor || DEFAULT_HEADER_COLOR,
      headerFontColor: item.headerFontColor || "#FFFFFF",
      headerIconColor: item.headerIconColor || "#FFFFFF",
      trustBadges: Array.isArray(item.trustBadges) ? item.trustBadges : [],
      deliveryMode: item.deliveryMode || "both",
      financeEnabled: item.financeEnabled === true,
      productFormType: item.productFormType === "mobile" ? "mobile" : "standard",
    });
    setIsAddModalOpen(true);
  };

  const selectableCategories = categories.filter((c) => !isAllCategory(c));
  const allSelected =
    selectableCategories.length > 0 &&
    selectedItems.length === selectableCategories.length;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Header Categories</h1>
          <p className="text-gray-500 mt-1">
            Manage top-level categories shown in the site header
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={() => setBulkOpen(true)}
            data-testid="open-bulk-category"
            className="flex items-center gap-2 bg-white text-gray-800 border border-gray-300 px-4 py-2 rounded-lg hover:bg-gray-50 transition-colors font-medium"
          >
            Bulk Upload (Excel)
          </button>
          <button
            onClick={openAddModal}
            className="flex items-center gap-2 bg-black text-white px-4 py-2 rounded-lg hover:bg-gray-800 transition-colors font-medium"
          >
            <Plus className="w-5 h-5" />
            Add Header Category
          </button>
        </div>
      </div>
      <BulkCategoryUploadModal isOpen={bulkOpen} onClose={() => setBulkOpen(false)} onSaved={() => fetchCategories(1)} />

      <Card className="border-none shadow-sm">
        {/* Toolbar */}
        <div className="p-4 border-b border-gray-100 flex flex-wrap gap-3 items-center">
          {/* Bulk delete */}
          {selectedItems.length > 0 && (
            <button
              onClick={handleBulkDelete}
              disabled={isBulkDeleting}
              className="flex items-center gap-2 px-4 py-2 bg-red-50 text-red-600 rounded-xl hover:bg-red-100 transition-colors text-sm font-medium disabled:opacity-50"
            >
              <Trash2 className="w-4 h-4" />
              {isBulkDeleting
                ? "Deleting..."
                : `Delete Selected (${selectedItems.length})`}
            </button>
          )}

          {/* Search */}
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-5 h-5" />
            <input
              type="text"
              placeholder="Search header categories..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2 rounded-lg border border-gray-200 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
            />
          </div>

          {/* Filters & Sorting Dropdowns */}
          <div className="flex items-center gap-2.5 ml-auto flex-wrap">
            {/* Status Filter */}
            <div className="relative min-w-[130px]">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-full pl-3 pr-8 py-2 rounded-lg border border-gray-200 text-xs font-semibold text-gray-700 bg-white focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 cursor-pointer appearance-none shadow-sm"
              >
                <option value="">Select Status</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
              <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
            </div>

            {/* Sort Dropdown */}
            <div className="relative min-w-[170px]">
              <select
                value={`${sortField}-${sortDir}`}
                onChange={(e) => {
                  const [f, d] = e.target.value.split("-");
                  setSortField(f);
                  setSortDir(d);
                }}
                className="w-full pl-3 pr-8 py-2 rounded-lg border border-gray-200 text-xs font-semibold text-gray-700 bg-white focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 cursor-pointer appearance-none shadow-sm"
              >
                <option value="sortOrder-asc">Sort Order (Default)</option>
                <option value="sortOrder-desc">Sort Order (High to Low)</option>
                <option value="name-asc">Name (A–Z)</option>
                <option value="name-desc">Name (Z–A)</option>
                <option value="status-asc">Status (Active first)</option>
                <option value="status-desc">Status (Inactive first)</option>
              </select>
              <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
            </div>
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-gray-50 border-b border-gray-100">
              <tr>
                <th className="w-12 py-3 px-4 text-left">
                  <input
                    type="checkbox"
                    className="rounded border-gray-300 text-brand-600 focus:ring-brand-500 cursor-pointer"
                    checked={allSelected}
                    onChange={handleSelectAll}
                  />
                </th>
                <th className="text-left py-3 px-4 text-xs font-semibold text-gray-500 uppercase tracking-wider w-16">
                  Icon
                </th>
                <th className="text-left py-3 px-4 text-xs font-semibold text-gray-500 uppercase tracking-wider w-20">
                  Image
                </th>
                <th
                  className="text-left py-3 px-4 text-xs font-semibold text-gray-500 uppercase tracking-wider cursor-pointer select-none hover:text-gray-700"
                  onClick={() => handleSort("name")}
                >
                  <div className="flex items-center gap-1">
                    Name
                    <SortIndicator field="name" sortField={sortField} sortDir={sortDir} />
                  </div>
                </th>
                <th className="text-left py-3 px-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">
                  Slug
                </th>
                <th
                  className="text-left py-3 px-4 text-xs font-semibold text-gray-500 uppercase tracking-wider cursor-pointer select-none hover:text-gray-700"
                  onClick={() => handleSort("sortOrder")}
                >
                  <div className="flex items-center gap-1">
                    Order
                    <SortIndicator field="sortOrder" sortField={sortField} sortDir={sortDir} />
                  </div>
                </th>
                <th
                  className="text-left py-3 px-4 text-xs font-semibold text-gray-500 uppercase tracking-wider cursor-pointer select-none hover:text-gray-700"
                  onClick={() => handleSort("status")}
                >
                  <div className="flex items-center gap-1">
                    Status
                    <SortIndicator field="status" sortField={sortField} sortDir={sortDir} />
                  </div>
                </th>
                <th className="text-left py-3 px-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">
                  Delivery Mode
                </th>
                <th className="text-right py-3 px-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {isLoading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td className="py-3 px-4">
                      <div className="w-4 h-4 rounded bg-gray-200" />
                    </td>
                    <td className="py-3 px-4">
                      <div className="w-10 h-10 rounded-lg bg-gray-200" />
                    </td>
                    <td className="py-3 px-4">
                      <div className="w-12 h-12 rounded-lg bg-gray-200" />
                    </td>
                    <td className="py-3 px-4">
                      <div className="h-4 bg-gray-200 rounded w-32" />
                    </td>
                    <td className="py-3 px-4">
                      <div className="h-4 bg-gray-200 rounded w-24" />
                    </td>
                    <td className="py-3 px-4">
                      <div className="h-4 bg-gray-200 rounded w-8" />
                    </td>
                    <td className="py-3 px-4">
                      <div className="h-5 bg-gray-200 rounded-full w-16" />
                    </td>
                    <td className="py-3 px-4" />
                  </tr>
                ))
              ) : categories.length === 0 ? (
                <tr>
                  <td colSpan="9" className="text-center py-12 text-gray-400">
                    <div className="flex flex-col items-center gap-2">
                      <CheckSquare className="w-10 h-10 opacity-20" />
                      <p>No header categories found</p>
                    </div>
                  </td>
                </tr>
              ) : (
                categories.map((cat) => {
                  const catId = cat._id || cat.id;
                  const isSelected = selectedItems.includes(catId);
                  const imgUrl = cat.image?.url || cat.image || null;

                  return (
                    <tr
                      key={catId}
                      className={`transition-colors ${isSelected ? "bg-brand-50/50" : "hover:bg-gray-50/50"}`}
                    >
                      <td className="py-3 px-4">
                        {!isAllCategory(cat) ? (
                          <input
                            type="checkbox"
                            className="rounded border-gray-300 text-brand-600 focus:ring-brand-500 cursor-pointer"
                            checked={isSelected}
                            onChange={() => handleSelect(catId)}
                          />
                        ) : null}
                      </td>
                      {/* Icon */}
                      <td className="py-3 px-4">
                        <div
                          className="w-10 h-10 rounded-lg overflow-hidden flex items-center justify-center border border-slate-700/20 shadow-sm"
                          style={{ background: (categories.find((c) => isAllCategory(c))?.headerColor) || cat.headerColor || DEFAULT_HEADER_COLOR }}
                        >
                          <CategoryIcon
                            iconId={cat.iconId}
                            imageUrl={null}
                            alt={cat.name}
                            className="h-5 w-5 text-white"
                            style={{ color: "#ffffff" }}
                            fallbackClassName="w-5 h-5 text-white"
                          />
                        </div>
                      </td>
                      {/* Image */}
                      <td className="py-3 px-4">
                        <div className="w-12 h-12 rounded-lg bg-gray-100 overflow-hidden flex items-center justify-center border border-gray-200">
                          {imgUrl ? (
                            <img
                              src={applyCloudinaryTransform(imgUrl, "f_auto,q_auto,w_90,h_90,c_fill")}
                              alt={cat.name}
                              loading="lazy"
                              decoding="async"
                              className="w-full h-full object-cover transform-gpu"
                              onError={(e) => {
                                e.target.style.display = "none";
                                e.target.nextSibling.style.display = "flex";
                              }}
                            />
                          ) : null}
                          <div
                            className={`items-center justify-center w-full h-full ${imgUrl ? "hidden" : "flex"}`}
                          >
                            <ImageIcon className="w-5 h-5 text-gray-300" />
                          </div>
                        </div>
                      </td>
                      {/* Name */}
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-gray-900">{cat.name}</span>
                          {isAllCategory(cat) && (
                            <span className="text-[10px] bg-slate-100 text-slate-500 font-semibold px-2 py-0.5 rounded-full border border-slate-200">
                              System
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-gray-500 text-sm">{cat.slug}</td>
                      <td className="py-3 px-4 text-gray-600 font-mono text-sm">
                        {cat.sortOrder || 0}
                      </td>
                      <td className="py-3 px-4">
                        <Badge variant={cat.status === "active" ? "success" : "warning"}>
                          {cat.status}
                        </Badge>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold ${
                            cat.deliveryMode === "quick_only"
                              ? "bg-amber-100 text-amber-800 border border-amber-300"
                              : "bg-emerald-100 text-emerald-800 border border-emerald-300"
                          }`}
                        >
                          {cat.deliveryMode === "quick_only" ? "⚡ Quick Only" : "🔄 Both (Hybrid)"}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => openEditModal(cat)}
                            className="p-1.5 text-gray-400 hover:text-brand-600 hover:bg-brand-50 rounded-lg transition-colors"
                            title="Edit"
                          >
                            <Edit className="w-4 h-4" />
                          </button>
                          {!isAllCategory(cat) && (
                            <button
                              onClick={() => {
                                setDeleteTarget(cat);
                                setIsDeleteModalOpen(true);
                              }}
                              className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                              title="Delete"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="px-4 py-3 border-t border-gray-100">
          <Pagination
            page={page}
            totalPages={Math.ceil(total / pageSize) || 1}
            total={total}
            pageSize={pageSize}
            onPageChange={(p) => fetchCategories(p)}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
            loading={isLoading}
          />
        </div>
      </Card>

      {/* ── Add/Edit Modal ── */}
      <AnimatePresence>
        {isAddModalOpen && (
          <div className="fixed inset-0 z-[2000] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-2xl shadow-xl w-full max-w-xl max-h-[92vh] flex flex-col overflow-hidden my-auto"
            >
              {/* Modal Header */}
              <div className="p-6 border-b border-gray-100 flex justify-between items-center shrink-0">
                <h2 className="text-lg font-bold text-gray-900">
                  {editingItem
                    ? isAllCategory(editingItem)
                      ? 'Edit "All" Category'
                      : "Edit Header Category"
                    : "Add Header Category"}
                </h2>
                <button
                  onClick={() => setIsAddModalOpen(false)}
                  className="text-gray-400 hover:text-gray-600 hover:bg-gray-100 p-1 rounded-lg"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Modal Body */}
              <div
                className="p-5 sm:p-6 space-y-4 overflow-y-auto flex-1 min-h-0 overscroll-contain touch-pan-y bg-gray-50"
                tabIndex={0}
                onWheel={(e) => e.stopPropagation()}
                onTouchMove={(e) => e.stopPropagation()}
              >
                {/* Basic details: name, icon, picture */}
                <FormCard
                  title="Basic details"
                  hint={
                    isAllCategory(editingItem)
                      ? 'This is the "All" tab on the home page.'
                      : "This is how the category looks to your customers."
                  }
                >
                  <div>
                    <FieldLabel required>Category name</FieldLabel>
                    <input
                      type="text"
                      value={formData.name}
                      onChange={(e) => {
                        const newName = e.target.value;
                        setFormData({
                          ...formData,
                          name: newName,
                          slug: isAllCategory(editingItem) ? "all" : makeSlug(newName),
                        });
                      }}
                      className={inputClass}
                      placeholder="e.g. Mobiles, Grocery, Fashion"
                    />
                    {!isAllCategory(editingItem) && formData.slug && (
                      <p className="text-xs text-gray-400 mt-1.5">Page link (made automatically): /{formData.slug}</p>
                    )}
                  </div>

                  <div>
                    <FieldLabel hint="Optional. Shown in white on the top menu. You can leave it empty.">
                      Icon
                    </FieldLabel>
                    <div className="flex items-center gap-3">
                      <div
                        className="flex h-14 w-14 items-center justify-center rounded-full border border-black/10 shadow-sm shrink-0"
                        style={{ background: formData.headerColor || DEFAULT_HEADER_COLOR }}
                      >
                        <CategoryIcon
                          iconId={formData.iconId}
                          alt={formData.name}
                          className="h-7 w-7 text-white"
                          style={{ color: "#ffffff" }}
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => setIsIconSelectorOpen(true)}
                        className="rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-sm font-bold text-gray-800 hover:bg-gray-50 transition-colors cursor-pointer"
                      >
                        {formData.iconId ? "Change icon" : "Choose an icon"}
                      </button>
                      {formData.iconId ? (
                        <button
                          type="button"
                          onClick={() => setFormData({ ...formData, iconId: "" })}
                          className="rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm font-semibold text-gray-500 hover:bg-gray-50 transition-colors cursor-pointer"
                        >
                          Remove icon
                        </button>
                      ) : null}
                    </div>
                  </div>

                  <div>
                    <FieldLabel
                      hint={
                        isAllCategory(editingItem)
                          ? 'Shown in the "For You" section of the categories page.'
                          : "Shown on the categories page and in the side menu."
                      }
                    >
                      Picture (optional)
                    </FieldLabel>
                    <div className="flex items-center gap-3">
                      <div className="w-20 h-20 rounded-xl border-2 border-dashed border-gray-200 bg-gray-50 overflow-hidden flex items-center justify-center shrink-0">
                        {imagePreview ? (
                          <img src={imagePreview} alt="preview" className="w-full h-full object-cover" />
                        ) : (
                          <ImageIcon className="w-7 h-7 text-gray-300" />
                        )}
                      </div>
                      <div className="flex-1 space-y-1.5">
                        <input
                          ref={imageInputRef}
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={handleImageChange}
                        />
                        <button
                          type="button"
                          onClick={() => imageInputRef.current?.click()}
                          className="flex items-center gap-2 w-full justify-center px-4 py-2.5 border border-gray-300 rounded-xl text-sm font-bold text-gray-700 hover:bg-gray-50 transition-colors"
                        >
                          <Upload className="w-4 h-4" />
                          {imagePreview ? "Change picture" : "Upload a picture"}
                        </button>
                        {imagePreview && (
                          <button
                            type="button"
                            onClick={clearImage}
                            className="flex items-center gap-1.5 w-full justify-center px-4 py-1.5 text-sm text-red-500 hover:text-red-700 transition-colors"
                          >
                            <X className="w-3.5 h-3.5" /> Remove picture
                          </button>
                        )}
                        <p className="text-xs text-gray-400">PNG, JPG or WebP, up to 5 MB.</p>
                      </div>
                    </div>
                  </div>
                </FormCard>

                {/* Header Background Color - ONLY for "All" Home Page Category */}
                {isAllCategory(editingItem) && (
                  <div className="space-y-3 p-4 rounded-xl bg-slate-50 border border-slate-200">
                    <label className="text-sm font-semibold text-gray-800 flex items-center justify-between">
                      <span>Header Background Color & Gradient</span>
                      <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                        Storewide Header Color
                      </span>
                    </label>
                    <p className="text-xs text-gray-500">
                      Choose a preset, pick a color, or paste any custom CSS gradient/hex. White icons and logo card will look stunning on top.
                    </p>

                    {/* Quick Presets */}
                    <div className="space-y-1.5">
                      <span className="text-xs font-semibold text-gray-700">Popular Presets:</span>
                      <div className="flex flex-wrap gap-2">
                        {PRESET_HEADER_COLORS.map((preset) => (
                          <button
                            key={preset.name}
                            type="button"
                            onClick={() => setFormData({ ...formData, headerColor: preset.value })}
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border flex items-center gap-1.5 transition-all cursor-pointer ${
                              formData.headerColor === preset.value
                                ? "ring-2 ring-blue-500 border-transparent bg-white shadow-xs font-bold"
                                : "border-gray-300 hover:border-gray-400 bg-white"
                            }`}
                          >
                            <span
                              className="w-3.5 h-3.5 rounded-full border border-black/10 shrink-0"
                              style={{ background: preset.value }}
                            />
                            <span>{preset.name}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Custom Hex / Gradient Input */}
                    <div className="flex items-center gap-3 pt-1">
                      <input
                        type="color"
                        value={formData.headerColor?.startsWith("#") ? formData.headerColor : "#0A24AC"}
                        onChange={(e) =>
                          setFormData({ ...formData, headerColor: e.target.value })
                        }
                        className="w-11 h-11 rounded-xl border border-gray-300 cursor-pointer bg-transparent p-0 overflow-hidden shrink-0 shadow-sm"
                        title="Pick Solid Color"
                      />
                      <input
                        type="text"
                        value={formData.headerColor || ""}
                        onChange={(e) =>
                          setFormData({ ...formData, headerColor: e.target.value })
                        }
                        className="flex-1 px-3 py-2 rounded-lg border border-gray-300 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                        placeholder="e.g., linear-gradient(180deg, #0A24AC 0%, #3023C0 45%, #681FD6 100%) or #0A24AC"
                      />
                    </div>

                    {/* Live Header Preview */}
                    <div className="pt-1">
                      <span className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider block mb-1">Live Header Preview</span>
                      <div
                        className="w-full h-12 rounded-xl p-2.5 flex items-center justify-between shadow-xs border border-white/20 transition-all"
                        style={{ background: formData.headerColor || DEFAULT_HEADER_COLOR }}
                      >
                        <div className="bg-white rounded-lg px-2 py-0.5 text-[10px] font-black text-slate-800 shadow-2xs">
                          LOGO
                        </div>
                        <div className="bg-white rounded-full px-3 py-1 text-[10px] text-slate-700 font-medium">
                          Search Products...
                        </div>
                        <span className="text-white text-xs font-bold">White Tabs</span>
                      </div>
                    </div>
                  </div>
                )}

                {!isAllCategory(editingItem) && (
                  <>
                    {/* Visibility and order */}
                    <FormCard title="Show on the website">
                      <SwitchRow
                        checked={formData.status !== "inactive"}
                        onChange={(on) => setFormData({ ...formData, status: on ? "active" : "inactive" })}
                        title="Show this category to customers"
                        description="Switch OFF to hide it from the website without deleting it."
                      />
                      <div>
                        <FieldLabel hint="Smaller number comes first. 1 is the first category, 2 is the next, and so on.">
                          Position in the menu
                        </FieldLabel>
                        <input
                          type="number"
                          value={formData.sortOrder}
                          onChange={(e) =>
                            setFormData({ ...formData, sortOrder: parseInt(e.target.value) || 0 })
                          }
                          className={`${inputClass} max-w-[140px]`}
                          min="0"
                        />
                      </div>
                    </FormCard>

                    {/* Delivery */}
                    <FormCard title="Delivery" hint="How should products in this category reach the customer?">
                      <div className="space-y-2.5">
                        <ChoiceCard
                          emoji="⚡"
                          selected={formData.deliveryMode === "quick_only"}
                          onClick={() => setFormData({ ...formData, deliveryMode: "quick_only" })}
                          title="Fast local delivery only"
                          description="Delivered by your own riders in about 15 minutes, only inside your local delivery area. Customers outside the area cannot order these. Good for milk, vegetables and other fresh items."
                        />
                        <ChoiceCard
                          emoji="🚚"
                          selected={(formData.deliveryMode || "both") === "both"}
                          onClick={() => setFormData({ ...formData, deliveryMode: "both" })}
                          title="Local delivery + courier to everywhere"
                          description="Your own riders deliver inside the local area. For everywhere else, a courier (Shiprocket) delivers and the customer pays the shipping. Good for mobiles, clothes and gadgets."
                        />
                      </div>
                    </FormCard>

                    {/* EMI / Finance */}
                    <FormCard title="EMI (pay in installments)">
                      <SwitchRow
                        checked={formData.financeEnabled === true}
                        onChange={(on) => setFormData({ ...formData, financeEnabled: on })}
                        title="Allow EMI on this category"
                        description='Customers see a "Buy on EMI" button on the product page. Turn this ON for Mobiles. Interest and file charges are set under Finance (EMI) → EMI Settings.'
                      />
                    </FormCard>

                    {/* Product form */}
                    <FormCard title="Add Product form" hint="What does the seller fill when adding a product in this category?">
                      <div className="space-y-2.5">
                        <ChoiceCard
                          emoji="📝"
                          selected={formData.productFormType !== "mobile"}
                          onClick={() => setFormData({ ...formData, productFormType: "standard" })}
                          title="Normal form"
                          description="The usual product form. Good for clothes, grocery, home items and everything else."
                        />
                        <ChoiceCard
                          emoji="📱"
                          selected={formData.productFormType === "mobile"}
                          onClick={() => setFormData({ ...formData, productFormType: "mobile" })}
                          title="Mobile form"
                          description="For mobile phones: brand from your list, RAM / Storage / Color with selling price and actual price (MRP), key details like display, camera and battery, and New or Refurbished."
                        />
                      </div>
                    </FormCard>

                    {/* Charges */}
                    <FormCard title="Charges" hint="Leave these as 0 if you do not charge anything extra.">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <FieldLabel hint="The share of each sale that you keep from the seller.">
                            Our commission (%)
                          </FieldLabel>
                          <input
                            type="number"
                            value={formData.adminCommission}
                            onChange={(e) => setFormData({ ...formData, adminCommission: e.target.value })}
                            className={inputClass}
                            placeholder="0"
                            min="0"
                            max="100"
                          />
                        </div>
                        <div>
                          <FieldLabel hint="An extra charge added to the customer's bill for each order.">
                            Handling charge (₹)
                          </FieldLabel>
                          <input
                            type="number"
                            value={formData.handlingFees}
                            onChange={(e) => setFormData({ ...formData, handlingFees: e.target.value })}
                            className={inputClass}
                            placeholder="0"
                            min="0"
                          />
                        </div>
                      </div>
                    </FormCard>

                    {/* Trust badges */}
                    <TrustBadgesManager
                      value={formData.trustBadges || []}
                      onChange={(newBadges) => setFormData({ ...formData, trustBadges: newBadges })}
                      maxBadges={3}
                    />
                  </>
                )}
              </div>

              {/* Modal Footer */}
              <div className="p-5 border-t border-gray-100 flex justify-end gap-3 bg-gray-50 shrink-0">
                <button
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2 text-gray-600 hover:text-gray-800 font-medium hover:bg-gray-100 rounded-lg transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={handleSave}
                  disabled={isSaving}
                  className="px-5 py-2 bg-black text-white rounded-lg hover:bg-gray-800 font-medium disabled:opacity-50 flex items-center gap-2 transition-colors"
                >
                  {isSaving && (
                    <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  )}
                  {editingItem ? "Update Category" : "Create Category"}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ── Icon Selector Modal ── */}
      <AnimatePresence>
        {isIconSelectorOpen && (
          <IconSelector
            selectedIcon={formData.iconId}
            catalogType={formData.catalogType}
            onSelect={(iconId) => {
              setFormData({ ...formData, iconId });
              setIsIconSelectorOpen(false);
            }}
            onClose={() => setIsIconSelectorOpen(false)}
          />
        )}
      </AnimatePresence>

      {/* ── Delete Confirmation Modal ── */}
      <AnimatePresence>
        {isDeleteModalOpen && (
          <div className="fixed inset-0 z-[2000] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-xl shadow-xl w-full max-w-sm overflow-hidden"
            >
              <div className="p-6 text-center">
                <div className="w-12 h-12 rounded-full bg-red-100 text-red-600 flex items-center justify-center mx-auto mb-4">
                  <Trash2 className="w-6 h-6" />
                </div>
                <h3 className="text-lg font-bold text-gray-900 mb-2">
                  Delete Category?
                </h3>
                <p className="text-gray-500 text-sm mb-6">
                  Are you sure you want to delete{" "}
                  <span className="font-semibold text-gray-900">
                    {deleteTarget?.name}
                  </span>
                  ? This action cannot be undone.
                </p>
                <div className="flex gap-3 justify-center">
                  <button
                    onClick={() => setIsDeleteModalOpen(false)}
                    className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg font-medium transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleDelete}
                    className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 font-medium transition-colors"
                  >
                    Delete
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default HeaderCategories;
