import React, { useState, useMemo, useEffect, useCallback } from 'react';
import Card from '@shared/components/ui/Card';
import Badge from '@shared/components/ui/Badge';
import { adminApi } from '../services/adminApi';
import BrandPicker from '@shared/components/BrandPicker';
import { formTypeOfHeader } from '@shared/utils/productTemplates';
import { toast } from 'sonner';
import {
    HiOutlinePlus,
    HiOutlineCube,
    HiOutlineMagnifyingGlass,
    HiOutlineFunnel,
    HiOutlineTrash,
    HiOutlinePencilSquare,
    HiOutlinePhoto,
    HiOutlineArchiveBox,
    HiOutlineTag,
    HiOutlineArrowPath,
    HiOutlineXMark,
    HiOutlineChevronRight,
    HiChevronDown,
    HiOutlineCheckCircle,
    HiOutlineExclamationCircle,
    HiOutlineFolderOpen,
    HiOutlineSwatch,
    HiOutlineSquaresPlus
} from 'react-icons/hi2';
import { HiOutlinePhotograph } from 'react-icons/hi';
import Modal from '@shared/components/ui/Modal';
import Pagination from '@shared/components/ui/Pagination';
import { cn } from '@/lib/utils';
import { motion, AnimatePresence } from 'framer-motion';
import { applyCloudinaryTransform } from '@/core/utils/imageUtils';
import VariantMatrixEditor from '@shared/components/VariantMatrixEditor';
import { matrixSubmitParts, optionsStateFromProduct } from '@shared/utils/variantMatrix';
import { checkVariantNumbers } from "@shared/utils/productNumbers";
import ParcelSizeFields from "@shared/components/ParcelSizeFields";
import { confirmParcelNumbers, validateParcel } from "@shared/utils/parcel";

const StatusBadge = React.memo(function StatusBadge({ status, stock, lowStockAlert }) {
    if (stock === 0) return <Badge variant="error" className="text-[10px] px-1.5 py-0">Out of Stock</Badge>;
    const threshold = Number(lowStockAlert) > 0 ? Number(lowStockAlert) : 5;
    if (stock <= threshold) return <Badge variant="warning" className="text-[10px] px-1.5 py-0">Low Stock</Badge>;
    if (status === 'active') return <Badge variant="success" className="text-[10px] px-1.5 py-0">Active</Badge>;
    return <Badge variant="gray" className="text-[10px] px-1.5 py-0">Draft</Badge>;
});

const ProductTableRow = React.memo(function ProductTableRow({ p, onEdit, onDelete, onViewVariants, isSelected, onToggleSelect }) {
    const mainImg = p.mainImage || p.variants?.[0]?.images?.[0] || p.images?.[0];
    const transformedImg = useMemo(() => {
        return mainImg ? applyCloudinaryTransform(mainImg, 'f_auto,q_auto,w_90,h_90,c_fill') : null;
    }, [mainImg]);

    return (
        <tr className="group transition-colors hover:bg-slate-50/60">
            {/* Checkbox Column */}
            <td className="w-12 px-4 py-5 text-center align-middle">
                <input
                    type="checkbox"
                    checked={Boolean(isSelected)}
                    onChange={() => onToggleSelect(p._id || p.id)}
                    className="h-4 w-4 rounded border-slate-300 text-primary focus:ring-primary/20 cursor-pointer accent-primary"
                />
            </td>
            {/* Product Column */}
            <td className="px-6 py-5 align-middle">
                <div className="flex items-center gap-3 min-w-0">
                    <div className="h-11 w-11 shrink-0 rounded-xl overflow-hidden bg-slate-100 ring-1 ring-slate-200 shadow-sm flex items-center justify-center">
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
                            <HiOutlineCube className="h-5 w-5 text-slate-400" />
                        )}
                    </div>
                    <div className="min-w-0">
                        <p className="truncate text-[13px] font-semibold leading-5 text-slate-900" title={p.name}>{p.name}</p>
                        <div className="flex items-center gap-1.5 mt-0.5">
                            <p className="truncate text-[10px] font-medium uppercase tracking-widest text-slate-400" title={p.unit}>{p.unit}</p>
                            {p.isFeatured && (
                                <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-50 text-amber-700 ring-1 ring-amber-200">Featured</span>
                            )}
                            {p.isTopDeal && (
                                <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-bold bg-rose-50 text-rose-700 ring-1 ring-rose-200">Top Deal</span>
                            )}
                            {p.deliveryMode === 'quick_only' && (
                                <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-50 text-amber-700 ring-1 ring-amber-200">⚡ Quick Only</span>
                            )}
                            {p.deliveryMode === 'both' && (
                                <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200">🔄 Both</span>
                            )}
                        </div>
                    </div>
                </div>
            </td>

            {/* Seller Column */}
            <td className="px-6 py-5 align-middle">
                <div className="flex items-center gap-2 min-w-0">
                    <div className="h-2.5 w-2.5 shrink-0 rounded-full bg-brand-500 shadow-[0_0_0_4px_rgba(59,130,246,0.12)]" />
                    <span className="truncate text-[13px] font-medium text-slate-700" title={p.sellerId?.shopName || 'Admin'}>
                        {p.sellerId?.shopName || 'Admin'}
                    </span>
                </div>
            </td>

            {/* Variant Column */}
            <td
                className="px-6 py-5 cursor-pointer align-middle transition-colors group/variant hover:bg-purple-50/60"
                onClick={(e) => {
                    e.stopPropagation();
                    onViewVariants(p);
                }}
            >
                {p.variants && p.variants.length > 0 ? (
                    <div className="inline-flex items-center gap-1.5 rounded-full bg-purple-50 px-2.5 py-1 text-purple-700 ring-1 ring-purple-100 transition-transform group-hover/variant:-translate-y-0.5">
                        <HiOutlineSwatch className="h-3.5 w-3.5 shrink-0 text-purple-500" />
                        <span className="text-[12px] font-medium whitespace-nowrap">
                            {p.variants.length} Variant{p.variants.length > 1 ? 's' : ''}
                        </span>
                    </div>
                ) : (
                    <span className="text-[12px] font-medium text-slate-400">No variants</span>
                )}
            </td>

            {/* Category Column */}
            <td className="px-6 py-5 align-middle">
                <span
                    className="inline-block max-w-full rounded-full bg-slate-100 px-3 py-1 text-[12px] font-medium text-slate-700 ring-1 ring-slate-200 truncate"
                    title={p.categoryId?.name || 'N/A'}
                >
                    {p.categoryId?.name || 'N/A'}
                </span>
            </td>

            {/* Subcategory Column */}
            <td className="px-6 py-5 align-middle">
                <span
                    className="inline-block max-w-full rounded-full bg-slate-50 px-3 py-1 text-[12px] font-medium text-slate-600 ring-1 ring-slate-100 truncate"
                    title={p.subcategoryId?.name || 'N/A'}
                >
                    {p.subcategoryId?.name || 'N/A'}
                </span>
            </td>

            {/* Status Column */}
            <td className="px-4 py-5 text-center align-middle whitespace-nowrap">
                <div className="flex flex-col items-center justify-center">
                    <StatusBadge status={p.status} stock={p.stock} lowStockAlert={p.lowStockAlert} />
                </div>
            </td>

            {/* Actions Column */}
            <td className="px-4 py-5 text-center align-middle">
                <div className="flex items-center justify-center gap-2">
                    <button
                        onClick={() => onEdit(p)}
                        className="flex h-9 w-9 shrink-0 items-center justify-center hover:bg-white hover:text-primary rounded-xl transition-all text-slate-400 shadow-sm ring-1 ring-slate-100"
                        title="Edit product"
                    >
                        <HiOutlinePencilSquare className="h-4 w-4" />
                    </button>
                    <button
                        onClick={() => onDelete(p)}
                        className="flex h-9 w-9 shrink-0 items-center justify-center hover:bg-rose-50 hover:text-rose-600 rounded-xl transition-all text-slate-400 shadow-sm ring-1 ring-slate-100"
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
    const [products, setProducts] = useState([]);
    const productsList = useMemo(() => Array.isArray(products) ? products : [], [products]);
    const [summaryStats, setSummaryStats] = useState(null);
    const [categories, setCategories] = useState([]); // All categories for dropdowns
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(25);
    const [total, setTotal] = useState(0);
    const [isLoading, setIsLoading] = useState(true);
    const [isSaving, setIsSaving] = useState(false);

    const [searchTerm, setSearchTerm] = useState('');
    const [filterCategory, setFilterCategory] = useState('all');
    const [filterStatus, setFilterStatus] = useState('all'); // Added filterStatus
    const [sortBy, setSortBy] = useState('newest');

    const [isProductModalOpen, setIsProductModalOpen] = useState(false);
    const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
    const [selectedProductIds, setSelectedProductIds] = useState([]);
    const [isBulkDeleteModalOpen, setIsBulkDeleteModalOpen] = useState(false);
    const [isDeleting, setIsDeleting] = useState(false);
    const [itemToDelete, setItemToDelete] = useState(null);
    const [editingItem, setEditingItem] = useState(null);
    const [modalTab, setModalTab] = useState('general');

    const [formData, setFormData] = useState({
        name: '',
        slug: '',
        sku: '',
        description: '',
        price: '',
        salePrice: '',
        stock: '',
        lowStockAlert: 5,
        unit: 'packet',
        header: '',
        categoryId: '',
        subcategoryId: '',
        status: 'active',
        isFeatured: false,
        isTopDeal: false,
        deliveryMode: 'inherit',
        tags: '',
        weight: '',
        length: '',
        breadth: '',
        height: '',
        brand: '',
        brandId: '',
        shelfLife: '',
        countryOfOrigin: '',
        fssaiLicense: '',
        isReturnable: true,
        returnPolicyNote: '',
        mainImage: null,
        galleryImages: [],
        dynamicAttributes: [],
        useOptions: false,
        variantOptions: [],
        variants: [
            { id: Date.now(), name: 'Default', price: '', salePrice: '', stock: '', sku: '' }
        ]
    });

    const [viewingVariants, setViewingVariants] = useState(null);
    const [isVariantsViewModalOpen, setIsVariantsViewModalOpen] = useState(false);
    const [variantImageFiles, setVariantImageFiles] = useState({});
    const [groupFiles, setGroupFiles] = useState({}); // new photos per colour (Size/Color options)
    const [brandList, setBrandList] = useState([]);
    useEffect(() => {
        if (!isProductModalOpen || !formData.header) {
            setBrandList([]);
            return undefined;
        }
        let alive = true;
        adminApi
            .getPublicBrands(formData.header)
            .then((res) => {
                if (alive) setBrandList(Array.isArray(res.data?.results) ? res.data.results : []);
            })
            .catch(() => {
                if (alive) setBrandList([]);
            });
        return () => {
            alive = false;
        };
    }, [isProductModalOpen, formData.header]);
    const [categoryAttributes, setCategoryAttributes] = useState([]);
    const [isLoadingAttributes, setIsLoadingAttributes] = useState(false);

    useEffect(() => {
        const activeCatId = formData.subcategoryId || formData.categoryId || formData.header;
        if (!activeCatId) {
            setCategoryAttributes([]);
            return;
        }

        let isMounted = true;
        setIsLoadingAttributes(true);
        adminApi.getCategoryAttributes(activeCatId)
            .then((res) => {
                if (isMounted && res.data?.success) {
                    const attrs = res.data.results || res.data.result || [];
                    setCategoryAttributes(attrs);

                    setFormData((prev) => {
                        const existingList = prev.dynamicAttributes || [];
                        const merged = attrs.map((attr) => {
                            const found = existingList.find(
                                (e) => String(e.attributeId) === String(attr._id) || (e.name && e.name.toLowerCase() === attr.name.toLowerCase())
                            );
                            return {
                                attributeId: attr._id,
                                name: attr.name,
                                value: found ? found.value : '',
                                isRequired: attr.isRequired,
                                inputType: attr.inputType,
                                options: attr.options || [],
                                inheritedFrom: attr.inheritedFrom,
                            };
                        });
                        return { ...prev, dynamicAttributes: merged };
                    });
                }
            })
            .catch((err) => {
                console.error("Failed to load category attributes", err);
            })
            .finally(() => {
                if (isMounted) setIsLoadingAttributes(false);
            });

        return () => { isMounted = false; };
    }, [formData.subcategoryId, formData.categoryId, formData.header]);

    const fetchCategories = async () => {
        try {
            const response = await adminApi.getCategoryTree();
            if (response.data.success) {
                const list = (response.data.results || response.data.result || [])
                    .filter(h => h.slug !== 'all' && String(h.name || '').trim().toLowerCase() !== 'all');
                setCategories(list);
            }
        } catch (error) {
            console.error('Failed to fetch categories');
        }
    };

    const fetchProducts = async (requestedPage = 1) => {
        setIsLoading(true);
        try {
            const params = { page: requestedPage, limit: pageSize };
            if (searchTerm) params.search = searchTerm;
            if (filterCategory !== 'all') {
                const isHeader = categories.some(h => String(h._id || h.id) === String(filterCategory));
                if (isHeader) {
                    params.headerId = filterCategory;
                } else {
                    params.category = filterCategory;
                }
            }
            if (filterStatus !== 'all') params.status = filterStatus;
            if (sortBy) params.sort = sortBy;

            const response = await adminApi.getProductModerationList(params);
            if (response.data.success) {
                const payload = response.data.result || {};
                const list = Array.isArray(payload.items) ? payload.items : (response.data.results || []);
                setProducts(list);
                setTotal(typeof payload.total === 'number' ? payload.total : list.length);
                setPage(typeof payload.page === 'number' ? payload.page : requestedPage);
                if (payload.summary && typeof payload.summary === 'object') {
                    setSummaryStats({
                        total: Number(payload.summary.total) || 0,
                        active: Number(payload.summary.active) || 0,
                        lowStock: Number(payload.summary.lowStock) || 0,
                        outOfStock: Number(payload.summary.outOfStock) || 0,
                    });
                }
            }
        } catch (error) {
            toast.error('Failed to fetch products');
        } finally {
            setIsLoading(false);
        }
    };

    useEffect(() => {
        fetchCategories();
    }, []);

    useEffect(() => {
        const timer = setTimeout(() => {
            fetchProducts(1);
        }, 500); // Debounce search
        return () => clearTimeout(timer);
    }, [searchTerm, filterCategory, filterStatus, sortBy, pageSize]);

    const handleSave = async () => {
        if (!editingItem) {
            return toast.error('Only product editing is allowed for admins');
        }

        const selectedHeader = categories.find((h) => String(h._id || h.id) === String(formData.header));
        const selectedCategory = selectedHeader?.children?.find((c) => String(c._id || c.id) === String(formData.categoryId));
        const availableSubcategories = selectedCategory?.children || [];

        if (!formData.name || !formData.header || !formData.categoryId) {
            return toast.error('Please fill all required fields, including categories');
        }
        if (formTypeOfHeader(selectedHeader) === 'mobile' && !formData.brandId) {
            return toast.error('Please choose the brand of this mobile from the list.');
        }

        // Parcel weight + box size are mandatory for a public product (the courier needs them).
        // An old live product keeps whatever it had if the admin does not touch the parcel section;
        // a draft going public, or any parcel number that is changed, must be complete and sensible.
        const parcelKeys = ['weight', 'length', 'breadth', 'height'];
        const parcelFilled = parcelKeys.some((k) => String(formData[k] ?? '').trim() !== '');
        const parcelSameAsSaved = parcelKeys.every((k) => String(formData[k] ?? '') === String(editingItem[k] ?? ''));
        const staysLiveAsBefore = editingItem.status === 'active' && formData.status === 'active';
        const parcelMayStayAsIs = (!parcelFilled && formData.status !== 'active') || (staysLiveAsBefore && parcelSameAsSaved);
        if (!parcelMayStayAsIs) {
            const parcelError = validateParcel(formData);
            if (parcelError) {
                setModalTab('general');
                return toast.error(parcelError);
            }
            if (!confirmParcelNumbers(formData)) {
                setModalTab('general');
                return;
            }
        }

        const vm = matrixSubmitParts(formData, groupFiles);
        if (vm.error) {
            return toast.error(vm.error);
        }
        const firstVariant = (formData.variants && formData.variants.length > 0) ? formData.variants[0] : null;
        if (!formData.useOptions) {
            if (!firstVariant) return toast.error("Main variant must have price and stock");
            const numbersError = formData.variants.map((v, i) => checkVariantNumbers(v, i === 0 ? "" : v.name || `Variant ${i + 1}`)).find(Boolean);
            if (numbersError) return toast.error(numbersError);
        }

        const invalidVariant = formData.useOptions ? null : formData.variants?.find((v) => v.salePrice && Number(v.salePrice) > Number(v.price));
        if (invalidVariant) {
            return toast.error(`Sale Price cannot be greater than Price for variant: ${invalidVariant.name || 'Main Variant'}`);
        }

        setIsSaving(true);
        try {
            const data = new FormData();
            data.append('name', formData.name);
            data.append('slug', formData.slug);
            data.append('sku', formData.sku);
            data.append('description', formData.description);
            
            // Map top-level price/stock from first variant
            data.append('price', String(firstVariant.price));
            data.append('salePrice', String(firstVariant.salePrice || 0));
            data.append('stock', String(firstVariant.stock));
            data.append('lowStockAlert', String(Number(formData.lowStockAlert) || 5));
            data.append('unit', formData.unit);
            if (formData.header) data.append('headerId', formData.header);
            if (formData.categoryId) data.append('categoryId', formData.categoryId);
            if (formData.subcategoryId) data.append('subcategoryId', formData.subcategoryId);
            data.append('status', formData.status);
            data.append('isFeatured', String(formData.isFeatured));
            data.append('isTopDeal', String(formData.isTopDeal));
            data.append('deliveryMode', formData.deliveryMode || 'inherit');
            data.append('brand', formData.brand);
            data.append('brandId', formData.brandId || '');
            data.append('weight', formData.weight);
            for (const k of ['length', 'breadth', 'height']) {
                if (String(formData[k] ?? '').trim() !== '') data.append(k, formData[k]);
            }
            data.append('tags', formData.tags);
            data.append('shelfLife', formData.shelfLife);
            data.append('countryOfOrigin', formData.countryOfOrigin);
            data.append('fssaiLicense', formData.fssaiLicense);
            data.append('isReturnable', String(formData.isReturnable ?? true));
            data.append('returnPolicyNote', formData.returnPolicyNote || '');
            data.append('variants', JSON.stringify(vm.variants));
            data.append('variantOptions', vm.optionsJson);
            // Highlights
            const cleanedHighlights = (formData.highlights || [])
                .filter((h) => h && ((typeof h.label === "string" && h.label.trim().length > 0) || (typeof h.icon === "string" && h.icon.trim().length > 0)))
                .map((h) => ({
                    icon: typeof h.icon === "string" ? h.icon.trim() : "",
                    label: typeof h.label === "string" ? h.label.trim() : "",
                }));
            data.append("highlights", JSON.stringify(cleanedHighlights));

            // Specifications
            const cleanedSpecs = (formData.specifications || [])
                .filter((s) => s && (String(s.key || "").trim() || String(s.value || "").trim()))
                .map((s) => ({
                    key: String(s.key || "").trim(),
                    value: String(s.value || "").trim(),
                }));
            data.append("specifications", JSON.stringify(cleanedSpecs));

            // Dynamic Attributes
            if (Array.isArray(formData.dynamicAttributes)) {
                for (const attr of formData.dynamicAttributes) {
                    if (attr.isRequired && (!attr.value || !String(attr.value).trim())) {
                        toast.error(`Attribute "${attr.name}" is required for this category!`);
                        setModalTab('specifications');
                        setIsSaving(false);
                        return;
                    }
                }
                const cleanedDynamicAttrs = formData.dynamicAttributes
                    .filter((a) => a && a.value && String(a.value).trim())
                    .map((a) => ({
                        attributeId: a.attributeId || null,
                        name: String(a.name || '').trim(),
                        value: String(a.value || '').trim(),
                    }));
                data.append("dynamicAttributes", JSON.stringify(cleanedDynamicAttrs));
            }

            if (formData.mainImage) {
                if (formData.mainImage instanceof File) {
                    data.append('mainImage', formData.mainImage);
                } else if (typeof formData.mainImage === 'string') {
                    data.append('mainImage', formData.mainImage);
                }
            }
            if (Array.isArray(formData.galleryImages)) {
                const stringUrls = formData.galleryImages.filter(img => typeof img === 'string');
                if (stringUrls.length > 0) {
                    data.append('galleryImages', JSON.stringify(stringUrls));
                }
            }

            // Append variant image files
            vm.files.forEach(({ field, file }) => data.append(field, file));
            Object.keys(formData.useOptions ? {} : variantImageFiles).forEach((vIndex) => {
                const filesArray = variantImageFiles[vIndex];
                if (Array.isArray(filesArray)) {
                    filesArray.forEach((file, imgIndex) => {
                        if (file) {
                            data.append(`variantImage_${vIndex}_${imgIndex}`, file);
                        }
                    });
                } else if (filesArray instanceof File || (filesArray && typeof filesArray === 'object' && filesArray.name)) {
                    data.append(`variantImage_${vIndex}_0`, filesArray);
                }
            });

            await adminApi.updateProduct(editingItem._id, data);
            toast.success('Product updated successfully');
            setIsProductModalOpen(false);
            fetchProducts(page);
        } catch (error) {
            toast.error(error.response?.data?.message || 'Failed to save product');
        } finally {
            setIsSaving(false);
        }
    };

    const handleToggleSelectProduct = useCallback((id) => {
        setSelectedProductIds((prev) =>
            prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
        );
    }, []);

    const handleToggleSelectAll = useCallback(() => {
        if (selectedProductIds.length === productsList.length && productsList.length > 0) {
            setSelectedProductIds([]);
        } else {
            setSelectedProductIds(productsList.map((p) => p._id || p.id).filter(Boolean));
        }
    }, [productsList, selectedProductIds.length]);

    const handleBulkDelete = async () => {
        if (!selectedProductIds.length) return;
        try {
            setIsDeleting(true);
            const res = await adminApi.bulkDeleteProducts(selectedProductIds);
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

    const confirmDelete = async () => {
        try {
            const res = await adminApi.deleteProduct(itemToDelete._id);
            toast.success(res?.data?.message || 'Product deleted successfully');
            setIsDeleteModalOpen(false);
            setSelectedProductIds(prev => prev.filter(id => id !== itemToDelete._id));
            fetchProducts(page);
        } catch (error) {
            toast.error(error.response?.data?.message || 'Failed to delete product');
        }
    };





    const openModal = (item = null) => {
        let rawHL = item?.highlights || [];
        if (typeof rawHL === "string") {
            try { rawHL = JSON.parse(rawHL); } catch (e) { rawHL = []; }
        }
        if (!Array.isArray(rawHL)) rawHL = [];
        const freshHighlights = [0, 1, 2, 3].map((i) => {
            const h = rawHL[i];
            if (!h) return { icon: "", label: "" };
            if (typeof h === "string") return { icon: "", label: h };
            return { icon: h.icon || h.id || "", label: h.label || h.name || h.title || "" };
        });

        if (item) {
            setFormData({
                name: item.name || '',
                slug: item.slug || '',
                sku: item.sku || '',
                description: item.description || '',
                price: item.price || '',
                salePrice: item.salePrice || item.discountPrice || '',
                stock: item.stock || '',
                lowStockAlert: item.lowStockAlert || 5,
                unit: item.unit || 'packet',
                header: item.headerId?._id || item.headerId || '',
                categoryId: item.categoryId?._id || item.categoryId || '',
                subcategoryId: item.subcategoryId?._id || item.subcategoryId || '',
                status: item.status || 'active',
                isFeatured: item.isFeatured || false,
                isTopDeal: item.isTopDeal || false,
                deliveryMode: item.deliveryMode || 'inherit',
                tags: Array.isArray(item.tags) ? item.tags.join(', ') : (item.tags || ''),
                weight: item.weight || '',
                length: item.length || '',
                breadth: item.breadth || '',
                height: item.height || '',
                brand: item.brand || '',
                brandId: item.brandId ? String(item.brandId._id || item.brandId) : '',
                shelfLife: item.shelfLife || '',
                countryOfOrigin: item.countryOfOrigin || '',
                fssaiLicense: item.fssaiLicense || '',
                isReturnable: item.isReturnable !== undefined ? item.isReturnable : true,
                returnPolicyNote: item.returnPolicyNote || '',
                mainImage: item.mainImage || null,
                galleryImages: item.galleryImages || item.images || [],
                highlights: freshHighlights,
                specifications: Array.isArray(item.specifications) ? item.specifications.map(s => ({ key: s?.key || '', value: s?.value || '' })) : [],
                dynamicAttributes: Array.isArray(item.dynamicAttributes) ? item.dynamicAttributes.map(a => ({ attributeId: a.attributeId?._id || a.attributeId || null, name: a.name || '', value: a.value || '' })) : [],
                ...optionsStateFromProduct(item),
                variants: (item.variants && item.variants.length > 0) ? item.variants.map((v, vi) => ({ ...v, id: v._id || `${Date.now()}-${vi}` })) : [
                    {
                        id: Date.now(),
                        name: 'Default',
                        price: item.price || '',
                        salePrice: item.salePrice || item.discountPrice || '',
                        stock: item.stock || '',
                        sku: item.sku || ''
                    }
                ]
            });
            setEditingItem(item);
        } else {
            setFormData({
                name: '', slug: '', sku: '', description: '', price: '',
                salePrice: '', stock: '', lowStockAlert: 5, unit: 'packet',
                header: '', categoryId: '', subcategoryId: '', status: 'active',
                isFeatured: false, isTopDeal: false, deliveryMode: 'inherit', tags: '', weight: '', length: '', breadth: '', height: '', brand: '', brandId: '',
                shelfLife: '', countryOfOrigin: '', fssaiLicense: '',
                isReturnable: true, returnPolicyNote: '',
                mainImage: null, galleryImages: [],
                highlights: [0, 1, 2, 3].map(() => ({ icon: "", label: "" })),
                specifications: [],
                dynamicAttributes: [],
                useOptions: false,
                variantOptions: [],
                variants: [
                    { id: Date.now(), name: 'Default', price: '', salePrice: '', stock: '', sku: '' }
                ]
            });
            setEditingItem(null);
        }
        setVariantImageFiles({});
        setGroupFiles({});
        setModalTab('general');
        setIsProductModalOpen(true);
    };

    const stats = useMemo(() => ({
        total: summaryStats?.total ?? total,
        active: summaryStats?.active ?? productsList.filter(p => p.status === 'active').length,
        lowStock: summaryStats?.lowStock ?? productsList.filter(p => p.stock > 0 && p.stock <= (Number(p.lowStockAlert) || 5)).length,
        outOfStock: summaryStats?.outOfStock ?? productsList.filter(p => p.stock === 0).length,
    }), [summaryStats, total, productsList]);

    const handleEdit = useCallback((p) => {
        openModal(p);
    }, []);

    const handleDelete = useCallback((p) => {
        setItemToDelete(p);
        setIsDeleteModalOpen(true);
    }, []);

    const handleViewVariants = useCallback((p) => {
        setViewingVariants(p);
        setIsVariantsViewModalOpen(true);
    }, []);



    return (
        <div className="ds-section-spacing animate-in fade-in slide-in-from-bottom-2 duration-700 pb-16">
            {/* Page Header */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div>
                    <h1 className="ds-h1 flex items-center gap-2">
                        Product List
                        <Badge variant="primary" className="text-[9px] px-1.5 py-0 font-bold tracking-wider uppercase">Live</Badge>
                    </h1>
                    <p className="ds-description mt-0.5">Track your items, prices, and how many are left in stock.</p>
                </div>
            </div>

            {/* Quick Stats */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                    { label: 'All Items', val: stats.total, icon: HiOutlineCube, color: 'text-brand-600', bg: 'bg-brand-50' },
                    { label: 'Active Items', val: stats.active, icon: HiOutlineCheckCircle, color: 'text-brand-600', bg: 'bg-brand-50' },
                    { label: 'Low Stock', val: stats.lowStock, icon: HiOutlineExclamationCircle, color: 'text-amber-600', bg: 'bg-amber-50' },
                    { label: 'Out of Stock', val: stats.outOfStock, icon: HiOutlineArchiveBox, color: 'text-rose-600', bg: 'bg-rose-50' }
                ].map((stat, i) => (
                    <Card key={i} className="border-none shadow-sm ring-1 ring-slate-100 p-4 relative overflow-hidden group">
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
                            onChange={(e) => setSearchTerm(e.target.value)}
                            placeholder="Search by name, SKU or slug..."
                            className="w-full pl-10 pr-4 py-2.5 bg-slate-100/50 border-none rounded-xl text-xs font-semibold text-slate-700 placeholder:text-slate-400 focus:ring-2 focus:ring-primary/5 transition-all outline-none"
                        />
                    </div>
                    <div className="flex flex-wrap sm:flex-nowrap gap-2 shrink-0 w-full lg:w-auto">
                        <div className="relative flex-1 sm:flex-none">
                            <select
                                value={filterCategory}
                                onChange={(e) => setFilterCategory(e.target.value)}
                                className="w-full sm:w-auto pl-3.5 pr-9 py-2.5 bg-white ring-1 ring-slate-200 rounded-xl text-xs font-bold text-slate-700 focus:ring-2 focus:ring-primary/20 outline-none appearance-none cursor-pointer"
                            >
                                <option value="all">All Categories</option>
                                {categories
                                    .filter(h => h.slug !== 'all' && String(h.name || '').trim().toLowerCase() !== 'all')
                                    .map(h => (
                                        <optgroup key={h._id} label={h.name}>
                                            <option value={h._id}>All {h.name}</option>
                                            {(h.children || []).map(c => (
                                                <option key={c._id} value={c._id}>{c.name}</option>
                                            ))}
                                        </optgroup>
                                    ))}
                            </select>
                            <HiChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
                        </div>
                        <div className="relative flex-1 sm:flex-none">
                            <select
                                value={filterStatus}
                                onChange={(e) => setFilterStatus(e.target.value)}
                                className="w-full sm:w-auto pl-3.5 pr-9 py-2.5 bg-white ring-1 ring-slate-200 rounded-xl text-xs font-bold text-slate-700 focus:ring-2 focus:ring-primary/20 outline-none appearance-none cursor-pointer"
                            >
                                <option value="all">Select Status</option>
                                <option value="active">Active</option>
                                <option value="inactive">Inactive</option>
                            </select>
                            <HiChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
                        </div>
                        <div className="relative flex-1 sm:flex-none">
                            <select
                                value={sortBy}
                                onChange={(e) => setSortBy(e.target.value)}
                                className="w-full sm:w-auto pl-3.5 pr-9 py-2.5 bg-white ring-1 ring-slate-200 rounded-xl text-xs font-bold text-slate-700 focus:ring-2 focus:ring-primary/20 outline-none appearance-none cursor-pointer"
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
                            {selectedProductIds.length} product{selectedProductIds.length > 1 ? "s" : ""} selected out of {productsList.length}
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
                    <table className="w-full min-w-[1180px] table-fixed text-left border-collapse">
                        <colgroup>
                            <col className="w-[4%]" />
                            <col className="w-[24%]" />
                            <col className="w-[12%]" />
                            <col className="w-[11%]" />
                            <col className="w-[12%]" />
                            <col className="w-[13%]" />
                            <col className="w-[10%]" />
                            <col className="w-[14%]" />
                        </colgroup>
                        <thead>
                            <tr className="bg-slate-50/90 backdrop-blur-sm sticky top-0 z-10 border-b border-slate-100">
                                <th className="w-12 px-4 py-3 text-center">
                                    <input
                                        type="checkbox"
                                        checked={productsList.length > 0 && selectedProductIds.length === productsList.length}
                                        ref={(el) => {
                                            if (el) {
                                                el.indeterminate = selectedProductIds.length > 0 && selectedProductIds.length < productsList.length;
                                            }
                                        }}
                                        onChange={handleToggleSelectAll}
                                        className="h-4 w-4 rounded border-slate-300 text-primary focus:ring-primary/20 cursor-pointer accent-primary"
                                        title="Select all products"
                                    />
                                </th>
                                <th className="px-6 py-3 text-left text-[10px] font-medium text-slate-500 uppercase tracking-[0.18em]">Product</th>
                                <th className="px-6 py-3 text-left text-[10px] font-medium text-slate-500 uppercase tracking-[0.18em]">Seller</th>
                                <th className="px-6 py-3 text-left text-[10px] font-medium text-slate-500 uppercase tracking-[0.18em]">Variant</th>
                                <th className="px-6 py-3 text-left text-[10px] font-medium text-slate-500 uppercase tracking-[0.18em]">Category</th>
                                <th className="px-6 py-3 text-left text-[10px] font-medium text-slate-500 uppercase tracking-[0.18em]">Subcategory</th>
                                <th className="px-4 py-3 text-center text-[10px] font-medium text-slate-500 uppercase tracking-[0.18em] whitespace-nowrap">Status</th>
                                <th className="px-4 py-3 text-center text-[10px] font-medium text-slate-500 uppercase tracking-[0.18em] whitespace-nowrap">Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-50">
                            {isLoading ? (
                                <tr>
                                    <td colSpan={8} className="px-6 py-20 text-center">
                                        <div className="flex flex-col items-center gap-3">
                                            <HiOutlineArrowPath className="h-8 w-8 text-primary animate-spin" />
                                            <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">Loading Products...</p>
                                        </div>
                                    </td>
                                </tr>
                            ) : productsList.length === 0 ? (
                                <tr>
                                    <td colSpan={8} className="px-6 py-20 text-center text-slate-400 font-bold text-xs uppercase tracking-widest">No products found</td>
                                </tr>
                            ) : (
                                productsList.map((p) => (
                                    <ProductTableRow
                                        key={p._id || p.id}
                                        p={p}
                                        isSelected={selectedProductIds.includes(p._id || p.id)}
                                        onToggleSelect={handleToggleSelectProduct}
                                        onEdit={handleEdit}
                                        onDelete={handleDelete}
                                        onViewVariants={handleViewVariants}
                                    />
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
                <div className="px-6 py-3 border-t border-slate-100">
                    <Pagination
                        page={page}
                        totalPages={Math.ceil(total / pageSize) || 1}
                        total={total}
                        pageSize={pageSize}
                        onPageChange={(p) => fetchProducts(p)}
                        onPageSizeChange={(newSize) => {
                            setPageSize(newSize);
                            setPage(1);
                        }}
                        loading={isLoading}
                        className=""
                    />
                </div>
            </Card>

            {/* Super Detailed Modal */}
            <AnimatePresence>
                {isProductModalOpen && (
                    <div
                        className="fixed inset-0 z-[2000] flex items-center justify-center p-4 lg:p-12 overflow-hidden overscroll-contain touch-pan-y"
                        onWheelCapture={(e) => e.stopPropagation()}
                    >
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            className="fixed inset-0 bg-slate-900/40 backdrop-blur-md"
                            onClick={() => setIsProductModalOpen(false)}
                        />
                        <motion.div
                            initial={{ opacity: 0, scale: 0.95, y: 10 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.95, y: 10 }}
                            className="w-full max-w-5xl relative z-10 bg-white rounded-xl shadow-2xl overflow-hidden flex flex-col"
                        >
                            {/* Modal Header */}
                            <div className="flex items-center justify-between p-6 border-b border-slate-100">
                                <div className="flex items-center space-x-3">
                                    <div className="h-10 w-10 bg-slate-900 text-white rounded-xl flex items-center justify-center">
                                        <HiOutlineCube className="h-5 w-5" />
                                    </div>
                                    <div>
                                        <h3 className="admin-h3">
                                            Edit Product
                                        </h3>
                                        <div className="flex items-center space-x-2 mt-0.5">
                                            <Badge variant="primary" className="text-[7px] font-bold uppercase tracking-widest px-1">SYSTEM</Badge>
                                            <HiOutlineChevronRight className="h-2.5 w-2.5 text-slate-300" />
                                            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{formData.sku || 'PENDING SKU'}</span>
                                        </div>
                                    </div>
                                </div>
                                <button onClick={() => setIsProductModalOpen(false)} className="p-2 hover:bg-slate-100 rounded-full transition-colors text-slate-400">
                                    <HiOutlineXMark className="h-5 w-5" />
                                </button>
                            </div>

                            <div className="flex flex-col lg:flex-row flex-1 min-h-0 min-h-[400px] max-h-[calc(100vh-200px)] overflow-hidden">
                                {/* Modal Sidebar Tabs */}
                                <div className="lg:w-1/4 bg-slate-50/50 border-r border-slate-100 p-4 space-y-1 overflow-y-auto overscroll-contain scrollbar-hide min-h-0">
                                    {[
                                        { id: 'general', label: 'General Info', icon: HiOutlineTag },
                                        { id: 'variants', label: 'Item Variants', icon: HiOutlineSwatch },
                                        { id: 'category', label: 'Groups', icon: HiOutlineFolderOpen },
                                        { id: 'media', label: 'Photos', icon: HiOutlinePhoto },
                                        { id: 'specifications', label: 'More Details', icon: HiOutlineCube }
                                    ].map((tab) => (
                                        <button
                                            key={tab.id}
                                            onClick={() => setModalTab(tab.id)}
                                            className={cn(
                                                "w-full flex items-center space-x-3 px-4 py-3 rounded-xl text-xs font-bold transition-all",
                                                modalTab === tab.id
                                                    ? "bg-white text-primary shadow-sm ring-1 ring-slate-100"
                                                    : "text-slate-500 hover:bg-slate-100"
                                            )}
                                        >
                                            <tab.icon className="h-4 w-4" />
                                            <span>{tab.label}</span>
                                        </button>
                                    ))}

                                    <div className="pt-8 px-4">
                                        <div className="p-4 bg-brand-50 rounded-2xl border border-brand-100">
                                            <p className="text-[9px] font-bold text-brand-600 uppercase tracking-widest mb-1">Status</p>
                                            <select
                                                value={formData.status}
                                                onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                                                className="w-full bg-transparent border-none text-xs font-bold text-brand-700 outline-none p-0 cursor-pointer"
                                            >
                                                <option value="active">PUBLISHED</option>
                                                <option value="inactive">DRAFT</option>
                                            </select>
                                        </div>
                                    </div>
                                </div>

                                {/* Modal Content Area */}
                                <div className="flex-1 p-4 overflow-y-auto overscroll-contain touch-pan-y min-h-0">
                                    {modalTab === 'general' && (
                                        <div className="ds-section-spacing animate-in fade-in slide-in-from-right-2 duration-300">
                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                                <div className="space-y-1.5 flex flex-col">
                                                    <label className="text-[9px] font-bold text-slate-400 uppercase tracking-widest ml-1">Product Title</label>
                                                    <input
                                                        value={formData.name}
                                                        onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                                        className="w-full px-4 py-2.5 bg-slate-100 border-none rounded-xl text-sm font-semibold outline-none ring-primary/5 focus:ring-2"
                                                        placeholder="e.g. Premium Basmati Rice"
                                                    />
                                                </div>
                                                <div className="space-y-1.5 flex flex-col">
                                                    <label className="text-[9px] font-bold text-slate-400 uppercase tracking-widest ml-1">Web Address</label>
                                                    <div className="flex items-center bg-slate-50 rounded-xl px-4 py-2.5">
                                                        <span className="text-[10px] text-slate-400 font-bold mr-1">/product/</span>
                                                        <input
                                                            value={formData.slug}
                                                            onChange={(e) => setFormData({ ...formData, slug: e.target.value })}
                                                            className="flex-1 bg-transparent border-none text-sm text-slate-500 font-semibold outline-none"
                                                            placeholder="premium-basmati-rice"
                                                        />
                                                    </div>
                                                </div>
                                            </div>
                                            <div className="space-y-1.5 flex flex-col">
                                                <label className="text-[9px] font-bold text-slate-400 uppercase tracking-widest ml-1">About this item</label>
                                                <textarea
                                                    value={formData.description}
                                                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                                                    onWheel={(e) => e.stopPropagation()}
                                                    onTouchMove={(e) => e.stopPropagation()}
                                                    className="w-full px-4 py-3 bg-slate-100 border-none rounded-2xl text-sm font-semibold min-h-[160px] max-h-[260px] outline-none resize-none overflow-y-auto custom-scrollbar"
                                                    placeholder="Describe the item here..."
                                                />
                                            </div>
                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                                <div className="space-y-1.5 flex flex-col">
                                                    <label className="text-[9px] font-bold text-slate-400 uppercase tracking-widest ml-1">Brand</label>
                                                    <BrandPicker
                                                        brands={brandList}
                                                        brandId={formData.brandId}
                                                        brandText={formData.brandId ? '' : formData.brand}
                                                        onChange={({ brandId, brand }) => setFormData((prev) => ({ ...prev, brandId: brandId || '', brand: brand || '' }))}
                                                        mustPickFromList={formTypeOfHeader(categories.find((h) => String(h._id || h.id) === String(formData.header))) === 'mobile'}
                                                    />
                                                </div>
                                                <div className="space-y-1.5 flex flex-col">
                                                    <label className="text-[9px] font-bold text-slate-400 uppercase tracking-widest ml-1">Product Code</label>
                                                    <input
                                                        value={formData.sku}
                                                        onChange={(e) => setFormData({ ...formData, sku: e.target.value })}
                                                        className="w-full px-4 py-2.5 bg-slate-100 border-none rounded-xl text-sm font-mono font-bold outline-none ring-primary/5 focus:ring-2"
                                                        placeholder="AUTO-GENERATED"
                                                    />
                                                </div>
                                            </div>
                                            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mt-6">
                                                <div className="space-y-1.5 flex flex-col">
                                                    <label className="text-[9px] font-bold text-slate-400 uppercase tracking-widest ml-1">Shelf Life</label>
                                                    <input
                                                        value={formData.shelfLife}
                                                        onChange={(e) => setFormData({ ...formData, shelfLife: e.target.value })}
                                                        className="w-full px-4 py-2.5 bg-slate-100 border-none rounded-xl text-sm font-semibold outline-none ring-primary/5 focus:ring-2"
                                                        placeholder="e.g. 3 Days"
                                                    />
                                                </div>
                                                <div className="space-y-1.5 flex flex-col">
                                                    <label className="text-[9px] font-bold text-slate-400 uppercase tracking-widest ml-1">Country of Origin</label>
                                                    <input
                                                        value={formData.countryOfOrigin}
                                                        onChange={(e) => setFormData({ ...formData, countryOfOrigin: e.target.value })}
                                                        className="w-full px-4 py-2.5 bg-slate-100 border-none rounded-xl text-sm font-semibold outline-none ring-primary/5 focus:ring-2"
                                                        placeholder="e.g. India"
                                                    />
                                                </div>
                                                <div className="space-y-1.5 flex flex-col">
                                                    <label className="text-[9px] font-bold text-slate-400 uppercase tracking-widest ml-1">FSSAI License</label>
                                                    <input
                                                        value={formData.fssaiLicense}
                                                        onChange={(e) => setFormData({ ...formData, fssaiLicense: e.target.value })}
                                                        className="w-full px-4 py-2.5 bg-slate-100 border-none rounded-xl text-sm font-semibold outline-none ring-primary/5 focus:ring-2"
                                                        placeholder="e.g. 100123..."
                                                    />
                                                </div>
                                            </div>

                                            {/* Parcel weight + box size (what the courier needs) */}
                                            <div className="mt-6">
                                                <ParcelSizeFields formData={formData} setFormData={setFormData} />
                                            </div>

                                            {/* Return Policy & Non-Returnable Flag */}
                                            <div className="bg-slate-50/90 p-5 rounded-2xl border border-slate-200/90 space-y-3 mt-6">
                                                <div>
                                                    <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                                                        Return Policy Configuration (रिटर्न पॉलिसी)
                                                    </h4>
                                                    <p className="text-[11px] text-slate-500 font-medium mt-0.5">
                                                        Perishable (दूध, फल, ब्रेड) या Hygiene items के लिए रिटर्न बंद करें।
                                                    </p>
                                                </div>

                                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                                    <div className="space-y-1.5 flex flex-col">
                                                        <label className="text-[9px] font-bold text-slate-400 uppercase tracking-widest ml-1">Is Returnable?</label>
                                                        <select
                                                            value={formData.isReturnable ? "true" : "false"}
                                                            onChange={(e) => setFormData({ ...formData, isReturnable: e.target.value === "true" })}
                                                            className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-xs font-semibold outline-none ring-primary/5 focus:ring-2"
                                                        >
                                                            <option value="true">✅ Yes (Returnable)</option>
                                                            <option value="false">❌ No (Non-Returnable)</option>
                                                        </select>
                                                    </div>

                                                    <div className="space-y-1.5 flex flex-col">
                                                        <label className="text-[9px] font-bold text-slate-400 uppercase tracking-widest ml-1">Policy Note</label>
                                                        <input
                                                            value={formData.returnPolicyNote}
                                                            onChange={(e) => setFormData({ ...formData, returnPolicyNote: e.target.value })}
                                                            className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-xs font-semibold outline-none ring-primary/5 focus:ring-2"
                                                            placeholder="e.g. Non-returnable grocery"
                                                        />
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    )}

                                    {modalTab === 'category' && (
                                        <div className="ds-section-spacing animate-in fade-in slide-in-from-right-2 duration-300">
                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                                <div className="space-y-1.5 flex flex-col">
                                                    <label className="text-[9px] font-bold text-slate-400 uppercase tracking-widest ml-1">Main Group (Header) <span className="text-rose-500">*</span></label>
                                                    <select
                                                        value={formData.header}
                                                        onChange={(e) => setFormData({ ...formData, header: e.target.value, categoryId: '', subcategoryId: '' })}
                                                        className="w-full px-4 py-2.5 bg-slate-100 border-none rounded-xl text-sm font-bold outline-none cursor-pointer"
                                                    >
                                                        <option value="">Select Main Group</option>
                                                        {categories
                                                            .filter(h => h.slug !== 'all' && String(h.name || '').trim().toLowerCase() !== 'all')
                                                            .map(h => <option key={h._id} value={h._id}>{h.name}</option>)}
                                                    </select>
                                                </div>
                                                <div className="space-y-1.5 flex flex-col">
                                                    <label className="text-[9px] font-bold text-slate-400 uppercase tracking-widest ml-1">Specific Category <span className="text-rose-500">*</span></label>
                                                    <select
                                                        value={formData.categoryId}
                                                        onChange={(e) => setFormData({ ...formData, categoryId: e.target.value, subcategoryId: '' })}
                                                        disabled={!formData.header}
                                                        className="w-full px-4 py-2.5 bg-slate-100 border-none rounded-xl text-sm font-bold outline-none cursor-pointer disabled:opacity-50"
                                                    >
                                                        <option value="">Select Category</option>
                                                        {categories.find(h => String(h._id || h.id) === String(formData.header))?.children?.map(c => (
                                                            <option key={c._id || c.id} value={c._id || c.id}>{c.name}</option>
                                                        ))}
                                                    </select>
                                                </div>
                                            </div>
                                            <div className="space-y-1.5 flex flex-col">
                                             <div className="space-y-1.5 flex flex-col">
                                                 <label className="text-[9px] font-bold text-slate-400 uppercase tracking-widest ml-1">
                                                     Sub-Category {(() => {
                                                         const hObj = categories.find((h) => String(h._id || h.id) === String(formData.header));
                                                         const cObj = hObj?.children?.find((c) => String(c._id || c.id) === String(formData.categoryId));
                                                         const subList = cObj?.children || [];
                                                         return subList.length > 0 ? (
                                                             <span className="text-rose-500">*</span>
                                                         ) : (
                                                             <span className="text-slate-400 font-normal lowercase">(Optional - None available)</span>
                                                         );
                                                     })()}
                                                 </label>
                                                 <select
                                                     value={formData.subcategoryId}
                                                     onChange={(e) => setFormData({ ...formData, subcategoryId: e.target.value })}
                                                     disabled={!formData.categoryId}
                                                     className="w-full px-4 py-2.5 bg-slate-100 border-none rounded-xl text-sm font-bold outline-none cursor-pointer disabled:opacity-50"
                                                 >
                                                     {(() => {
                                                         const hObj = categories.find((h) => String(h._id || h.id) === String(formData.header));
                                                         const cObj = hObj?.children?.find((c) => String(c._id || c.id) === String(formData.categoryId));
                                                         const subList = cObj?.children || [];
                                                         if (!formData.categoryId) return <option value="">Select Category First</option>;
                                                         if (subList.length === 0) return <option value="">No Sub-Category for this Category</option>;
                                                         return (
                                                             <>
                                                                 <option value="">Select Sub-Category</option>
                                                                 {subList.map((sc) => (
                                                                     <option key={sc._id || sc.id} value={sc._id || sc.id}>
                                                                         {sc.name}
                                                                     </option>
                                                                 ))}
                                                             </>
                                                         );
                                                     })()}
                                                 </select>
                                             </div></div>

                                             {/* Delivery Fulfillment Mode Override */}
                                             <div className="space-y-1.5 flex flex-col p-4 rounded-xl bg-slate-50 border border-slate-200">
                                                 <label className="text-[10px] font-bold text-slate-700 uppercase tracking-wider flex items-center justify-between">
                                                     <span>Delivery Mode Override</span>
                                                     <span className="text-[9px] text-brand-600 font-semibold bg-brand-50 px-2 py-0.5 rounded border border-brand-200 uppercase">Hybrid Rules Engine</span>
                                                 </label>
                                                 <select
                                                     value={formData.deliveryMode || 'inherit'}
                                                     onChange={(e) => setFormData({ ...formData, deliveryMode: e.target.value })}
                                                     className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-bold outline-none cursor-pointer"
                                                 >
                                                     <option value="inherit">📁 Follow Category Default (Inherit)</option>
                                                     <option value="quick_only">⚡ Quick Delivery Only (Local Pincodes - 15 Mins)</option>
                                                     <option value="both">🔄 Both (Local 15 Mins + Shiprocket Pan-India)</option>
                                                 </select>
                                                 <p className="text-[11px] text-slate-500">
                                                     &apos;Follow Category&apos; parent category ki delivery setting use karega. Doodh/Sabzi jaise items ko &apos;Quick Delivery Only&apos; aur Electronics/Fashion ko &apos;Both&apos; set kar sakte hain.
                                                 </p>
                                             </div>
                                        </div>
                                    )}

                                    {modalTab === 'variants' && formData.useOptions && (
                                        <div className="space-y-6 animate-in fade-in slide-in-from-right-2 duration-300">
                                            <VariantMatrixEditor
                                                key={editingItem?._id || 'new'}
                                                axes={formData.variantOptions}
                                                variants={formData.variants}
                                                groupFiles={groupFiles}
                                                setGroupFiles={setGroupFiles}
                                                onChange={({ variantOptions, variants }) => setFormData((prev) => ({ ...prev, variantOptions, variants }))}
                                                onSwitchToSimple={() => setFormData((prev) => ({ ...prev, useOptions: false, variantOptions: [] }))}
                                            />
                                        </div>
                                    )}

                                    {modalTab === 'variants' && !formData.useOptions && (
                                        <div className="space-y-6 animate-in fade-in slide-in-from-right-2 duration-300">
                                            <div className="flex items-center justify-between">
                                                <div>
                                                    <h4 className="text-sm font-bold text-slate-900">Product Variants</h4>
                                                    <button
                                                        type="button"
                                                        data-testid="use-options-btn"
                                                        onClick={() => setFormData((prev) => ({ ...prev, useOptions: true, variantOptions: [] }))}
                                                        className="mt-1 text-[11px] font-bold text-primary underline"
                                                    >
                                                        Product has Size / Color options? Use options instead
                                                    </button>
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() => setFormData({ ...formData, variants: [...formData.variants, { id: Date.now(), name: '', price: '', salePrice: '', stock: '', sku: '' }] })}
                                                    className="rounded-xl bg-rose-50 px-4 py-2 text-[10px] font-bold uppercase tracking-widest text-rose-600 transition-colors hover:bg-rose-100"
                                                >
                                                    + ADD
                                                </button>
                                            </div>
                                            <div className="space-y-3">
                                                {formData.variants.map((v, i) => (
                                                    <div key={v.id} className="rounded-3xl border border-slate-100 bg-slate-50/80 p-4 shadow-sm">
                                                        <div className="grid grid-cols-1 gap-4 md:grid-cols-6">
                                                            <div className="space-y-1.5">
                                                                <label className="ml-1 text-[8px] font-bold uppercase tracking-widest text-slate-400">Variant Name</label>
                                                                <input
                                                                    value={v.name}
                                                                    onChange={e => {
                                                                        const news = [...formData.variants];
                                                                        news[i].name = e.target.value;
                                                                        setFormData({ ...formData, variants: news });
                                                                    }}
                                                                    placeholder="500g"
                                                                    className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm outline-none ring-0 focus:border-primary/40 focus:ring-2 focus:ring-primary/10"
                                                                />
                                                            </div>
                                                            <div className="space-y-1.5 flex flex-col items-start justify-end h-full">
                                                                <label className="text-[8px] font-bold uppercase tracking-widest text-slate-400 mb-1 w-full text-left ml-1">
                                                                    Image <span className="lowercase font-normal tracking-normal text-slate-400">(800 × 800 px)</span>
                                                                </label>
                                                                <div className="relative h-11 w-full max-w-[4rem] shrink-0 rounded-xl border-2 border-dashed border-slate-200 bg-white hover:border-primary/50 overflow-hidden cursor-pointer flex items-center justify-center transition-colors">
                                                                    {variantImageFiles[i] ? (
                                                                        <img src={URL.createObjectURL(variantImageFiles[i])} alt="" className="h-full w-full object-cover" />
                                                                    ) : (v.images && v.images[0]) || v.image ? (
                                                                        <img src={(v.images && v.images[0]) || v.image} alt="" className="h-full w-full object-cover" />
                                                                    ) : (
                                                                        <HiOutlinePhotograph className="h-4 w-4 text-slate-300" />
                                                                    )}
                                                                    <input
                                                                        type="file"
                                                                        accept="image/*"
                                                                        className="absolute inset-0 opacity-0 cursor-pointer"
                                                                        onChange={e => {
                                                                            if (e.target.files?.[0]) {
                                                                                setVariantImageFiles({ ...variantImageFiles, [i]: e.target.files[0] });
                                                                            }
                                                                        }}
                                                                    />
                                                                </div>
                                                            </div>
                                                            <div className="space-y-1.5">
                                                                <label className="ml-1 text-[8px] font-bold uppercase tracking-widest text-slate-400">Price</label>
                                                                <input
                                                                    type="number"
                                                                    value={v.price}
                                                                    onChange={e => {
                                                                        const news = [...formData.variants];
                                                                        news[i].price = e.target.value;
                                                                        setFormData({ ...formData, variants: news });
                                                                    }}
                                                                    placeholder="200"
                                                                    className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm outline-none ring-0 focus:border-primary/40 focus:ring-2 focus:ring-primary/10"
                                                                />
                                                            </div>
                                                            <div className="space-y-1.5">
                                                                <label className="ml-1 text-[8px] font-bold uppercase tracking-widest text-brand-500">Sale Price</label>
                                                                <input
                                                                    type="number"
                                                                    value={v.salePrice}
                                                                    onChange={e => {
                                                                        const news = [...formData.variants];
                                                                        news[i].salePrice = e.target.value;
                                                                        setFormData({ ...formData, variants: news });
                                                                    }}
                                                                    placeholder="150"
                                                                    className="w-full rounded-xl border border-brand-200 bg-brand-50/60 px-4 py-2.5 text-sm outline-none ring-0 focus:border-brand-300 focus:ring-2 focus:ring-brand-100"
                                                                />
                                                            </div>
                                                            <div className="space-y-1.5">
                                                                <label className="ml-1 text-[8px] font-bold uppercase tracking-widest text-slate-400">Stock</label>
                                                                <input
                                                                    type="number"
                                                                    value={v.stock}
                                                                    onChange={e => {
                                                                        const news = [...formData.variants];
                                                                        news[i].stock = e.target.value;
                                                                        setFormData({ ...formData, variants: news });
                                                                    }}
                                                                    placeholder="50"
                                                                    className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm outline-none ring-0 focus:border-primary/40 focus:ring-2 focus:ring-primary/10"
                                                                />
                                                            </div>
                                                            <div className="space-y-1.5">
                                                                <label className="ml-1 text-[8px] font-bold uppercase tracking-widest text-slate-400">SKU</label>
                                                                <div className="flex items-start gap-2">
                                                                    <input
                                                                        value={v.sku}
                                                                        onChange={e => {
                                                                            const news = [...formData.variants];
                                                                            news[i].sku = e.target.value;
                                                                            setFormData({ ...formData, variants: news });
                                                                        }}
                                                                        placeholder="mango-001"
                                                                        className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm outline-none ring-0 focus:border-primary/40 focus:ring-2 focus:ring-primary/10"
                                                                    />
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => {
                                                                            const newImageFiles = { ...variantImageFiles };
                                                                            delete newImageFiles[i];
                                                                            setVariantImageFiles(newImageFiles);
                                                                            setFormData({ ...formData, variants: formData.variants.filter((_, idx) => idx !== i) });
                                                                        }}
                                                                        className="mt-0.5 rounded-xl p-2 text-rose-500 transition-colors hover:bg-rose-50"
                                                                        aria-label="Delete variant"
                                                                    >
                                                                        <HiOutlineTrash className="h-4 w-4" />
                                                                    </button>
                                                                </div>
                                                            </div>
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}

                                    {modalTab === 'media' && (
                                        <div className="ds-section-spacing animate-in fade-in slide-in-from-right-2 duration-300">
                                            <div className="space-y-6">
                                                <div>
                                                    <h4 className="text-sm font-bold text-slate-900 mb-1">Product Images</h4>
                                                    <p className="text-xs text-slate-500 font-medium">
                                                        Upload or paste the main product image and gallery images.
                                                    </p>
                                                </div>

                                                {/* Main Product Image Section */}
                                                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200/80 space-y-3">
                                                    <label className="text-[10px] font-extrabold uppercase text-slate-500 tracking-wider block">
                                                        Main Product Image URL / File
                                                    </label>
                                                    <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center">
                                                        <div className="h-28 w-28 shrink-0 rounded-2xl border-2 border-dashed border-slate-200 bg-white overflow-hidden flex items-center justify-center relative p-1 shadow-sm">
                                                            {formData.mainImage ? (
                                                                <img
                                                                    src={typeof formData.mainImage === 'string' ? formData.mainImage : URL.createObjectURL(formData.mainImage)}
                                                                    alt="Main Product"
                                                                    className="w-full h-full object-contain"
                                                                />
                                                            ) : (
                                                                <div className="text-center p-2 text-slate-400">
                                                                    <HiOutlinePhotograph className="h-8 w-8 mx-auto text-slate-300" />
                                                                    <span className="text-[9px] font-bold">No Image</span>
                                                                </div>
                                                            )}
                                                        </div>
                                                        <div className="flex-1 space-y-2 w-full">
                                                            <input
                                                                type="text"
                                                                value={typeof formData.mainImage === 'string' ? formData.mainImage : ''}
                                                                onChange={(e) => setFormData({ ...formData, mainImage: e.target.value })}
                                                                placeholder="Paste image URL (https://...)"
                                                                className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-xs font-semibold outline-none focus:ring-2 focus:ring-primary/10"
                                                            />
                                                            <div className="relative">
                                                                <input
                                                                    type="file"
                                                                    accept="image/*"
                                                                    onChange={(e) => {
                                                                        if (e.target.files?.[0]) {
                                                                            setFormData({ ...formData, mainImage: e.target.files[0] });
                                                                        }
                                                                    }}
                                                                    className="text-xs text-slate-500 file:mr-3 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-slate-900 file:text-white hover:file:bg-slate-800 cursor-pointer"
                                                                />
                                                            </div>
                                                        </div>
                                                    </div>
                                                </div>

                                                {/* Gallery Images Section */}
                                                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200/80 space-y-3">
                                                    <label className="text-[10px] font-extrabold uppercase text-slate-500 tracking-wider block">
                                                        Gallery Images
                                                    </label>
                                                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                                                        {(formData.galleryImages || []).map((imgUrl, idx) => (
                                                            <div key={idx} className="relative h-24 rounded-xl border border-slate-200 bg-white overflow-hidden p-1 group">
                                                                <img
                                                                    src={typeof imgUrl === 'string' ? imgUrl : URL.createObjectURL(imgUrl)}
                                                                    alt={`Gallery ${idx + 1}`}
                                                                    className="w-full h-full object-contain"
                                                                />
                                                                <button
                                                                    type="button"
                                                                    onClick={() => {
                                                                        const nextG = formData.galleryImages.filter((_, i) => i !== idx);
                                                                        setFormData({ ...formData, galleryImages: nextG });
                                                                    }}
                                                                    className="absolute top-1 right-1 p-1 bg-red-500 text-white rounded-full opacity-0 group-hover:opacity-100 transition-opacity"
                                                                >
                                                                    <HiOutlineXMark className="h-3.5 w-3.5" />
                                                                </button>
                                                            </div>
                                                        ))}
                                                    </div>
                                                    <div className="pt-2">
                                                        <input
                                                            type="text"
                                                            placeholder="Add gallery image URL (press enter to add)"
                                                            onKeyDown={(e) => {
                                                                if (e.key === 'Enter' && e.target.value.trim()) {
                                                                    e.preventDefault();
                                                                    setFormData({
                                                                        ...formData,
                                                                        galleryImages: [...(formData.galleryImages || []), e.target.value.trim()]
                                                                    });
                                                                    e.target.value = '';
                                                                }
                                                            }}
                                                            className="w-full px-4 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold outline-none"
                                                        />
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    )}

                                    {modalTab === 'specifications' && (
                                        <div className="space-y-6 animate-in fade-in slide-in-from-right-2 duration-300">
                                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
                                                <div>
                                                    <h3 className="text-sm font-bold text-slate-800">More Details</h3>
                                                    <p className="text-xs text-slate-400 mt-0.5">
                                                        Add custom fields according to the product (e.g., Brand, Model Name, Quantity, Shelf Life, etc.)
                                                    </p>
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setFormData((prev) => ({
                                                            ...prev,
                                                            specifications: [...(prev.specifications || []), { key: '', value: '' }],
                                                        }));
                                                    }}
                                                    className="inline-flex items-center gap-1.5 px-3 py-2 bg-primary text-white rounded-lg text-xs font-bold shadow-sm hover:bg-primary/90 transition-all self-start"
                                                >
                                                    <HiOutlinePlus className="w-4 h-4" />
                                                    <span>Add Field</span>
                                                </button>
                                            </div>

                                            {/* Category Mapped Attributes */}
                                            <div className="bg-amber-50/60 border border-amber-200/70 rounded-2xl p-5 space-y-4">
                                                <div className="flex items-center justify-between">
                                                    <div>
                                                        <div className="flex items-center gap-2">
                                                            <span className="text-xs font-bold text-amber-900 uppercase tracking-wider">
                                                                Category Mapped Attributes
                                                            </span>
                                                            <span className="px-2 py-0.5 bg-amber-200/80 text-amber-900 text-[10px] font-extrabold rounded-full">
                                                                Dynamic (EAV)
                                                            </span>
                                                        </div>
                                                        <p className="text-[11px] text-amber-700/90 mt-0.5">
                                                            Fields auto-suggested based on the selected Category / Sub-Category.
                                                        </p>
                                                    </div>
                                                    {isLoadingAttributes && (
                                                        <div className="flex items-center gap-1.5 text-xs text-amber-700 font-semibold">
                                                            <div className="w-3.5 h-3.5 border-2 border-amber-600 border-t-transparent rounded-full animate-spin" />
                                                            <span>Loading...</span>
                                                        </div>
                                                    )}
                                                </div>

                                                {categoryAttributes.length === 0 && !isLoadingAttributes ? (
                                                    <div className="py-3 px-4 bg-white/80 rounded-xl border border-amber-100 text-xs text-amber-800">
                                                        No specific mandatory attributes mapped for this category yet. You can add custom fields below.
                                                    </div>
                                                ) : (
                                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                                        {(formData.dynamicAttributes || []).map((attr, idx) => (
                                                            <div key={attr.attributeId || idx} className="bg-white p-3.5 rounded-xl border border-amber-200/60 shadow-sm space-y-1.5">
                                                                <div className="flex items-center justify-between">
                                                                    <label className="text-xs font-bold text-slate-800 flex items-center gap-1">
                                                                        {attr.name}
                                                                        {attr.isRequired && <span className="text-rose-500 font-black">*</span>}
                                                                    </label>
                                                                    <span className="text-[10px] font-medium text-slate-400">
                                                                        {attr.inheritedFrom ? `(${attr.inheritedFrom})` : ''}
                                                                        {attr.isRequired ? ' (Required)' : ' (Optional)'}
                                                                    </span>
                                                                </div>

                                                                {attr.inputType === 'dropdown' && attr.options?.length > 0 ? (
                                                                    <select
                                                                        value={attr.value || ''}
                                                                        onChange={(e) => {
                                                                            const updated = [...formData.dynamicAttributes];
                                                                            updated[idx] = { ...updated[idx], value: e.target.value };
                                                                            setFormData({ ...formData, dynamicAttributes: updated });
                                                                        }}
                                                                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold outline-none focus:border-amber-500 focus:bg-white"
                                                                    >
                                                                        <option value="">Select {attr.name}...</option>
                                                                        {attr.options.map((opt) => (
                                                                            <option key={opt} value={opt}>{opt}</option>
                                                                        ))}
                                                                    </select>
                                                                ) : (
                                                                    <input
                                                                        type={attr.inputType === 'number' ? 'number' : 'text'}
                                                                        value={attr.value || ''}
                                                                        placeholder={`Enter ${attr.name}...`}
                                                                        onChange={(e) => {
                                                                            const updated = [...formData.dynamicAttributes];
                                                                            updated[idx] = { ...updated[idx], value: e.target.value };
                                                                            setFormData({ ...formData, dynamicAttributes: updated });
                                                                        }}
                                                                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold outline-none focus:border-amber-500 focus:bg-white"
                                                                    />
                                                                )}
                                                            </div>
                                                        ))}
                                                    </div>
                                                )}
                                            </div>

                                            {/* Quick suggestion tags */}
                                            <div>
                                                <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block mb-2">
                                                    Quick Add Suggestions:
                                                </label>
                                                <div className="flex flex-wrap gap-1.5">
                                                    {[
                                                        "Brand", "Model Name", "Type", "Quantity", "Pack Of",
                                                        "Tea Form", "Container Type", "Maximum Shelf Life", "FSSAI Number",
                                                        "Usage Instructions", "Nutrient Content", "Ingredients", "Additives",
                                                        "Net Quantity", "Country of Origin", "Weight"
                                                    ].map((suggestedKey) => {
                                                        const alreadyExists = (formData.specifications || []).some(
                                                            (s) => String(s.key || '').trim().toLowerCase() === suggestedKey.toLowerCase()
                                                        );
                                                        return (
                                                            <button
                                                                key={suggestedKey}
                                                                type="button"
                                                                disabled={alreadyExists}
                                                                onClick={() => {
                                                                    setFormData((prev) => ({
                                                                        ...prev,
                                                                        specifications: [
                                                                            ...(prev.specifications || []),
                                                                            { key: suggestedKey, value: '' },
                                                                        ],
                                                                    }));
                                                                }}
                                                                className={cn(
                                                                    "px-2.5 py-1 rounded-md text-xs font-medium transition-all border",
                                                                    alreadyExists
                                                                        ? "bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed opacity-60"
                                                                        : "bg-slate-50 hover:bg-primary/10 hover:border-primary/30 text-slate-700 border-slate-200"
                                                                )}
                                                            >
                                                                + {suggestedKey}
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                            </div>

                                            {/* Dynamic Specifications List */}
                                            <div className="space-y-3">
                                                {(!formData.specifications || formData.specifications.length === 0) ? (
                                                    <div className="p-8 border-2 border-dashed border-slate-200 rounded-xl text-center space-y-3">
                                                        <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center mx-auto text-slate-400">
                                                            <HiOutlineCube className="w-5 h-5" />
                                                        </div>
                                                        <div>
                                                            <p className="text-xs font-bold text-slate-700">No specifications added yet</p>
                                                            <p className="text-[11px] text-slate-400 mt-0.5">
                                                                Click &apos;Add Field&apos; above or select any quick suggestion to add specification attributes.
                                                            </p>
                                                        </div>
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                setFormData((prev) => ({
                                                                    ...prev,
                                                                    specifications: [{ key: '', value: '' }],
                                                                }));
                                                            }}
                                                            className="px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-lg transition-all"
                                                        >
                                                            Add First Specification
                                                        </button>
                                                    </div>
                                                ) : (
                                                    formData.specifications.map((spec, index) => (
                                                        <div
                                                            key={index}
                                                            className="flex items-center gap-3 p-3 bg-slate-50/70 border border-slate-200/80 rounded-xl hover:border-slate-300 transition-all"
                                                        >
                                                            <div className="flex-1">
                                                                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                                                                    Field Name / Title
                                                                </label>
                                                                <input
                                                                    type="text"
                                                                    value={spec.key}
                                                                    onChange={(e) => {
                                                                        const next = [...(formData.specifications || [])];
                                                                        next[index] = { ...next[index], key: e.target.value };
                                                                        setFormData({ ...formData, specifications: next });
                                                                    }}
                                                                    placeholder="e.g. Brand, Model Name, Type"
                                                                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 placeholder-slate-400 outline-none focus:ring-2 focus:ring-primary/10"
                                                                />
                                                            </div>

                                                            <div className="flex-[1.5]">
                                                                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                                                                    Value
                                                                </label>
                                                                <input
                                                                    type="text"
                                                                    value={spec.value}
                                                                    onChange={(e) => {
                                                                        const next = [...(formData.specifications || [])];
                                                                        next[index] = { ...next[index], value: e.target.value };
                                                                        setFormData({ ...formData, specifications: next });
                                                                    }}
                                                                    placeholder="e.g. Tata Tea Premium, 1.5 kg, Pouch"
                                                                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 placeholder-slate-400 outline-none focus:ring-2 focus:ring-primary/10"
                                                                />
                                                            </div>

                                                            <div className="pt-4">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => {
                                                                        const next = (formData.specifications || []).filter((_, i) => i !== index);
                                                                        setFormData({ ...formData, specifications: next });
                                                                    }}
                                                                    className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-all"
                                                                    title="Remove field"
                                                                >
                                                                    <HiOutlineTrash className="w-4 h-4" />
                                                                </button>
                                                            </div>
                                                        </div>
                                                    ))
                                                )}
                                            </div>
                                        </div>
                                    )}


                                </div>
                            </div>

                            {/* Modal Footer */}
                            <div className="p-6 border-t border-slate-100 bg-slate-50/50 flex items-center justify-end gap-3">
                                <button
                                    onClick={() => setIsProductModalOpen(false)}
                                    className="px-6 py-2.5 rounded-xl text-xs font-bold text-slate-400 hover:bg-slate-100"
                                >
                                    CLOSE
                                </button>
                                <button
                                    onClick={handleSave}
                                    disabled={isSaving}
                                    className="bg-slate-900 text-white px-10 py-2.5 rounded-xl text-xs font-bold shadow-xl hover:-translate-y-0.5 transition-all disabled:opacity-50"
                                >
                                    {isSaving ? 'SAVING...' : 'SAVE CHANGES'}
                                </button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>



            {/* Delete Confirmation Modal */}
            <Modal
                isOpen={isDeleteModalOpen}
                onClose={() => setIsDeleteModalOpen(false)}
                title="Confirm Deletion"
                size="sm"
                footer={
                    <>
                        <button
                            onClick={() => setIsDeleteModalOpen(false)}
                            className="px-4 py-2 text-xs font-bold text-slate-500 hover:text-slate-700 transition-colors"
                        >
                            CANCEL
                        </button>
                        <button
                            onClick={confirmDelete}
                            className="px-6 py-2 bg-rose-600 text-white rounded-xl text-xs font-bold shadow-lg shadow-rose-100 hover:bg-rose-700 transition-all active:scale-95"
                        >
                            DELETE PRODUCT
                        </button>
                    </>
                }
            >
                <div className="flex flex-col items-center text-center py-4">
                    <div className="h-16 w-16 bg-rose-50 rounded-full flex items-center justify-center mb-4">
                        <HiOutlineExclamationCircle className="h-10 w-10 text-rose-500" />
                    </div>
                    <h3 className="text-lg font-black text-slate-900 mb-2 uppercase tracking-tight">Delete Product?</h3>
                    <p className="text-sm text-slate-500 font-medium">
                        Are you sure you want to delete <span className="font-bold text-slate-900">&quot;{itemToDelete?.name}&quot;</span>?
                        This action cannot be undone.
                    </p>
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
                            className="px-4 py-2 text-xs font-bold text-slate-500 hover:text-slate-700 transition-colors disabled:opacity-50"
                        >
                            CANCEL
                        </button>
                        <button
                            type="button"
                            disabled={isDeleting}
                            onClick={handleBulkDelete}
                            className="flex items-center gap-2 px-6 py-2 bg-rose-600 text-white rounded-xl text-xs font-bold shadow-lg shadow-rose-100 hover:bg-rose-700 transition-all active:scale-95 disabled:opacity-50"
                        >
                            {isDeleting ? (
                                <>
                                    <HiOutlineArrowPath className="h-4 w-4 animate-spin" />
                                    <span>DELETING...</span>
                                </>
                            ) : (
                                <span>DELETE {selectedProductIds.length} PRODUCTS</span>
                            )}
                        </button>
                    </div>
                }
            >
                <div className="flex flex-col items-center text-center py-4 space-y-4">
                    <div className="h-16 w-16 bg-rose-50 rounded-full flex items-center justify-center text-rose-500">
                        <HiOutlineExclamationCircle className="h-10 w-10 text-rose-500" />
                    </div>
                    <div className="space-y-2 max-w-md">
                        <h3 className="text-lg font-black text-slate-900 uppercase tracking-tight">
                            Delete {selectedProductIds.length} Selected Products?
                        </h3>
                        <p className="text-sm text-slate-500 font-medium">
                            Are you sure you want to delete these <span className="font-bold text-slate-900">{selectedProductIds.length}</span> products from the platform?
                        </p>
                        <div className="bg-amber-50 border border-amber-200/80 rounded-xl p-3.5 text-left mt-2">
                            <p className="text-xs text-amber-900 leading-relaxed font-medium">
                                🛡️ <strong>Safety Protection Active:</strong> Products with no past orders will be permanently removed. Products associated with past customer orders will be archived and hidden to preserve customer order receipts and invoices.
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
                footer={null}
            >
                <div className="py-2">
                    <div className="flex items-center gap-4 mb-6 p-4 bg-slate-50 rounded-2xl border border-slate-100">
                        <div className="h-16 w-16 bg-white rounded-xl shadow-sm overflow-hidden flex items-center justify-center border border-slate-100">
                            {viewingVariants?.mainImage || viewingVariants?.images?.[0] || viewingVariants?.galleryImages?.[0] ? (
                                <img src={viewingVariants.mainImage || viewingVariants.images?.[0] || viewingVariants.galleryImages?.[0]} alt="" className="h-full w-full object-cover" />
                            ) : (
                                <HiOutlineCube className="h-8 w-8 text-slate-200" />
                            )}
                        </div>
                        <div>
                            <h3 className="text-lg font-black text-slate-900 leading-tight">{viewingVariants?.name}</h3>
                            <div className="flex items-center gap-2 mt-1">
                                <Badge variant="primary" className="text-[8px] font-bold uppercase tracking-widest px-1.5 py-0.5">{viewingVariants?.categoryId?.name || 'Category'}</Badge>
                                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Master SKU: {viewingVariants?.sku || viewingVariants?._id?.slice(-6).toUpperCase() || 'N/A'}</span>
                            </div>
                        </div>
                    </div>

                    <div className="overflow-hidden rounded-2xl border border-slate-100 shadow-sm bg-white">
                        <table className="w-full text-left">
                            <thead>
                                <tr className="bg-slate-50/50 border-b border-slate-100">
                                    <th className="px-6 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Variant Specification</th>
                                    <th className="px-6 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest text-center">Unit Price</th>
                                    <th className="px-6 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest text-center">Available Stock</th>
                                    <th className="px-6 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest text-right">Variant SKU</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-50">
                                {viewingVariants?.variants?.map((v, idx) => (
                                    <tr key={idx} className="hover:bg-slate-50/30 transition-all cursor-default">
                                        <td className="px-6 py-4">
                                            <div className="flex flex-col">
                                                <span className="text-xs font-black text-slate-700 group-hover:text-primary transition-colors">{v.name}</span>
                                                <span className="text-[9px] text-slate-400 font-bold uppercase tracking-widest mt-0.5">Variation {idx + 1}</span>
                                            </div>
                                        </td>
                                        <td className="px-6 py-4 text-center">
                                            <div className="flex flex-col items-center">
                                                <span className={cn("text-xs font-bold", v.salePrice > 0 ? "text-slate-400 line-through scale-90" : "text-slate-900")}>₹{v.price}</span>
                                                {v.salePrice > 0 && <span className="text-xs font-bold text-brand-600">₹{v.salePrice}</span>}
                                            </div>
                                        </td>
                                        <td className="px-6 py-4 text-center">
                                            <Badge variant={v.stock === 0 ? "rose" : v.stock <= 10 ? "amber" : "emerald"} className="text-[10px] font-black uppercase tracking-widest px-2 shadow-sm">
                                                {v.stock === 0 ? 'OUT OF STOCK' : `${v.stock} UNITS`}
                                            </Badge>
                                        </td>
                                        <td className="px-6 py-4 text-right">
                                            <span className="text-[10px] font-bold text-slate-400 font-mono tracking-tighter uppercase bg-slate-100 px-2 py-1 rounded-lg">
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

        </div>
    );
};

export default ProductManagement;

