import React, { useState, useMemo, useEffect, useCallback } from 'react';
import Card from '@shared/components/ui/Card';
import Badge from '@shared/components/ui/Badge';
import { adminApi } from '../services/adminApi';
import { toast } from 'sonner';
import {
    HiOutlineCube,
    HiOutlineMagnifyingGlass,
    HiOutlineArchiveBox,
    HiOutlineArrowPath,
    HiChevronDown,
    HiOutlineCheckCircle,
    HiOutlineExclamationCircle,
    HiOutlineSwatch,
    HiOutlineEye,
    HiOutlineEyeSlash
} from 'react-icons/hi2';
import Modal from '@shared/components/ui/Modal';
import Pagination from '@shared/components/ui/Pagination';
import { cn } from '@/lib/utils';
import { applyCloudinaryTransform } from '@/core/utils/imageUtils';

const StatusBadge = React.memo(function StatusBadge({ status, stock, lowStockAlert, hidden }) {
    if (hidden) return <Badge variant="gray" className="text-[10px] px-1.5 py-0">Hidden</Badge>;
    if (stock === 0) return <Badge variant="error" className="text-[10px] px-1.5 py-0">Out of Stock</Badge>;
    const threshold = Number(lowStockAlert) > 0 ? Number(lowStockAlert) : 5;
    if (stock <= threshold) return <Badge variant="warning" className="text-[10px] px-1.5 py-0">Low Stock</Badge>;
    if (status === 'active') return <Badge variant="success" className="text-[10px] px-1.5 py-0">Active</Badge>;
    return <Badge variant="gray" className="text-[10px] px-1.5 py-0">Draft</Badge>;
});

const ProductTableRow = React.memo(function ProductTableRow({ p, onToggleHidden, isBusy, onViewVariants }) {
    const mainImg = p.mainImage || p.variants?.[0]?.images?.[0] || p.images?.[0];
    const transformedImg = useMemo(() => {
        return mainImg ? applyCloudinaryTransform(mainImg, 'f_auto,q_auto,w_90,h_90,c_fill') : null;
    }, [mainImg]);

    return (
        <tr className="group transition-colors hover:bg-slate-50/60">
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
                    <StatusBadge status={p.status} stock={p.stock} lowStockAlert={p.lowStockAlert} hidden={p.hiddenByAdmin} />
                </div>
            </td>

            {/* Actions Column: the admin can only Hide / Show (a product belongs to its seller) */}
            <td className="px-4 py-5 text-center align-middle">
                {p.hiddenByAdmin ? (
                    <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onToggleHidden(p, false)}
                        data-testid={`show-${p._id || p.id}`}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3.5 py-2 text-[12px] font-bold text-emerald-700 ring-1 ring-emerald-200 transition-all hover:bg-emerald-100 disabled:opacity-60"
                        title="Show this product to customers again"
                    >
                        <HiOutlineEye className="h-4 w-4" /> {isBusy ? 'Please wait...' : 'Show'}
                    </button>
                ) : p.status === 'active' ? (
                    <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onToggleHidden(p, true)}
                        data-testid={`hide-${p._id || p.id}`}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 px-3.5 py-2 text-[12px] font-bold text-slate-700 ring-1 ring-slate-200 transition-all hover:bg-slate-200 disabled:opacity-60"
                        title="Hide this product from customers"
                    >
                        <HiOutlineEyeSlash className="h-4 w-4" /> {isBusy ? 'Please wait...' : 'Hide'}
                    </button>
                ) : (
                    <span className="text-[11px] font-semibold text-slate-400" title="The seller has not made this product live yet">Not live</span>
                )}
            </td>
        </tr>
    );
});

const ProductManagement = () => {
    const [products, setProducts] = useState([]);
    const productsList = useMemo(() => Array.isArray(products) ? products : [], [products]);
    const [summaryStats, setSummaryStats] = useState(null);
    const [categories, setCategories] = useState([]); // All categories for the filter
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(25);
    const [total, setTotal] = useState(0);
    const [isLoading, setIsLoading] = useState(true);
    const [busyId, setBusyId] = useState(null);

    const [searchTerm, setSearchTerm] = useState('');
    const [filterCategory, setFilterCategory] = useState('all');
    const [filterStatus, setFilterStatus] = useState('all');
    const [sortBy, setSortBy] = useState('newest');

    const [viewingVariants, setViewingVariants] = useState(null);
    const [isVariantsViewModalOpen, setIsVariantsViewModalOpen] = useState(false);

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

    // Hide = customers can not see or buy it; Show = back on sale. The product itself is never changed.
    const handleToggleHidden = async (p, hidden) => {
        const id = p._id || p.id;
        setBusyId(id);
        try {
            const res = await adminApi.setProductHidden(id, hidden);
            toast.success(res?.data?.message || (hidden ? 'Product hidden' : 'Product is visible again'));
            const next = res?.data?.result || {};
            setProducts((prev) => prev.map((x) => ((x._id || x.id) === id ? { ...x, status: next.status ?? (hidden ? 'inactive' : x.status), hiddenByAdmin: Boolean(next.hiddenByAdmin ?? hidden) } : x)));
            fetchProducts(page);
        } catch (error) {
            toast.error(error.response?.data?.message || 'Could not change this product. Please try again.');
        } finally {
            setBusyId(null);
        }
    };

    const stats = useMemo(() => ({
        total: summaryStats?.total ?? total,
        active: summaryStats?.active ?? productsList.filter(p => p.status === 'active').length,
        lowStock: summaryStats?.lowStock ?? productsList.filter(p => p.stock > 0 && p.stock <= (Number(p.lowStockAlert) || 5)).length,
        outOfStock: summaryStats?.outOfStock ?? productsList.filter(p => p.stock === 0).length,
    }), [summaryStats, total, productsList]);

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


            {/* Product Table */}
            <Card className="border-none shadow-xl ring-1 ring-slate-100 overflow-hidden rounded-xl">
                <div className="overflow-x-auto">
                    <table className="w-full min-w-[1100px] table-fixed text-left border-collapse">
                        <colgroup>
                            <col className="w-[26%]" />
                            <col className="w-[13%]" />
                            <col className="w-[11%]" />
                            <col className="w-[13%]" />
                            <col className="w-[13%]" />
                            <col className="w-[10%]" />
                            <col className="w-[14%]" />
                        </colgroup>
                        <thead>
                            <tr className="bg-slate-50/90 backdrop-blur-sm sticky top-0 z-10 border-b border-slate-100">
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
                                    <td colSpan={7} className="px-6 py-20 text-center">
                                        <div className="flex flex-col items-center gap-3">
                                            <HiOutlineArrowPath className="h-8 w-8 text-primary animate-spin" />
                                            <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">Loading Products...</p>
                                        </div>
                                    </td>
                                </tr>
                            ) : productsList.length === 0 ? (
                                <tr>
                                    <td colSpan={7} className="px-6 py-20 text-center text-slate-400 font-bold text-xs uppercase tracking-widest">No products found</td>
                                </tr>
                            ) : (
                                productsList.map((p) => (
                                    <ProductTableRow
                                        key={p._id || p.id}
                                        p={p}
                                        onToggleHidden={handleToggleHidden}
                                        isBusy={busyId === (p._id || p.id)}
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
