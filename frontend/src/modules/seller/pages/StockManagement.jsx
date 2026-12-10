import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import Card from '@shared/components/ui/Card';
import Button from '@shared/components/ui/Button';
import Badge from '@shared/components/ui/Badge';
import Input from '@shared/components/ui/Input';
import Pagination from '@shared/components/ui/Pagination';
import {
    HiOutlineCube,
    HiOutlineExclamationTriangle,
    HiOutlineArchiveBoxXMark,
    HiOutlineArrowsUpDown,
    HiOutlineMagnifyingGlass,
    HiOutlineFunnel,
    HiOutlinePlus,
    HiOutlineMinus,
    HiOutlineArrowPath,
    HiOutlineClipboardDocumentList,
    HiOutlineXMark,
    HiOutlineCheck,
    HiOutlineChevronDown,
    HiOutlineCalendarDays
} from 'react-icons/hi2';
import { motion, AnimatePresence } from 'framer-motion';
import { cn } from '@/lib/utils';
import { BlurFade } from '@/components/ui/blur-fade';
import { MagicCard } from '@/components/ui/magic-card';
import { sellerApi } from '../services/sellerApi';
import { toast } from 'sonner';

const StockTableRow = React.memo(function StockTableRow({ item, onAdjust, onPrice }) {
    return (
        <tr className="group hover:bg-slate-50/80 transition-colors cursor-default">
            <td className="px-6 py-5">
                <div className="flex items-center gap-4 group">
                    <div className="h-12 w-12 rounded-lg bg-slate-100 flex items-center justify-center text-slate-600 group-hover:scale-105 transition-transform overflow-hidden shrink-0">
                        {item.mainImage ? (
                            <img 
                                src={item.mainImage} 
                                alt={item.name} 
                                loading="lazy"
                                decoding="async"
                                className="h-full w-full object-cover transform-gpu" 
                                onError={(e) => { e.currentTarget.style.display = 'none'; }}
                            />
                        ) : (
                            <HiOutlineCube className="h-6 w-6" />
                        )}
                    </div>
                    <div className="min-w-0">
                        <h4 className="text-sm font-black text-slate-900 group-hover:text-primary transition-colors truncate">
                            {item.name}
                        </h4>
                        <div className="flex items-center gap-2 mt-0.5">
                            <p className="text-[10px] text-slate-600 font-bold uppercase tracking-widest truncate">
                                Product Code: {item.sku || 'N/A'}
                            </p>
                            {(item.headerId?.name || item.categoryId?.name) && (
                                <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 shrink-0">
                                    {item.headerId?.name || item.categoryId?.name}
                                </span>
                            )}
                        </div>
                    </div>
                </div>
            </td>
            <td className="px-6 py-5">
                <div className="flex items-center gap-2">
                    <div className="flex flex-col">
                        <span
                            className={cn(
                                "text-sm font-black",
                                item.stock === 0 ? "text-slate-400" : (item.stock <= item.threshold ? "text-amber-600" : "text-slate-900")
                            )}
                        >
                            {item.stock} units
                        </span>
                        {Array.isArray(item.variants) && item.variants.length > 0 && (
                            <span className="text-[9px] font-bold text-slate-500 mt-0.5">{item.variants.length} variants</span>
                        )}
                        {item.stock > 0 && item.stock <= item.threshold && (
                            <span className="text-[9px] font-bold text-amber-600 bg-amber-50 px-1.5 py-0.5 rounded w-fit mt-0.5">
                                Low Stock
                            </span>
                        )}
                    </div>
                </div>
            </td>
            <td className="px-6 py-5">
                <Badge
                    variant={item.status === 'In Stock' ? 'success' : item.status === 'Low Stock' ? 'warning' : 'destructive'}
                    className="text-[9px] font-black uppercase tracking-widest px-2.5 py-1 rounded-lg"
                >
                    {item.status}
                </Badge>
            </td>
            <td className="px-6 py-5">
                <p className="text-sm font-black text-slate-900" data-testid="row-price">₹{Number(item.price || 0).toLocaleString()}</p>
                {Number(item.mrp) > Number(item.price) && (
                    <p className="text-[10px] font-bold text-slate-500 line-through" data-testid="row-mrp">₹{Number(item.mrp).toLocaleString()}</p>
                )}
            </td>
            <td className="px-6 py-5 text-right">
                <div className="flex items-center justify-end gap-2">
                    <button
                        data-testid="row-stock-btn"
                        onClick={() => onAdjust(item)}
                        className="px-3 py-2 rounded-lg bg-slate-100 text-slate-600 text-xs font-bold hover:bg-slate-200 transition-colors"
                    >
                        Stock
                    </button>
                    <button
                        data-testid="row-price-btn"
                        onClick={() => onPrice(item)}
                        className="px-3 py-2 rounded-lg bg-slate-900 text-white text-xs font-bold hover:bg-slate-700 transition-colors"
                    >
                        Price
                    </button>
                </div>
            </td>
        </tr>
    );
});

const StockManagement = () => {
    const navigate = useNavigate();
    const [activeView, setActiveView] = useState('inventory'); // 'inventory' or 'history'
    const [searchTerm, setSearchTerm] = useState('');
    const [filterStatus, setFilterStatus] = useState('All');
    const [sortBy, setSortBy] = useState('stock-asc');
    const [headerCategories, setHeaderCategories] = useState([]);
    const [selectedCategory, setSelectedCategory] = useState('all');
    const [inventory, setInventory] = useState([]);
    const [history, setHistory] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isAdjustModalOpen, setIsAdjustModalOpen] = useState(false);
    const [selectedItem, setSelectedItem] = useState(null);
    const [priceItem, setPriceItem] = useState(null);       // the product whose prices are being changed
    const [priceDraft, setPriceDraft] = useState({});       // typed values per row: { price, sale }
    const [isSavingPrice, setIsSavingPrice] = useState(false);
    const [liveStocks, setLiveStocks] = useState({});   // the number shown for each row (changes the moment you tap)
    const [stockSaveState, setStockSaveState] = useState('');   // '', 'saving', 'saved'
    const liveRef = useRef({});      // latest number per row
    const savedRef = useRef({});     // last stock the server confirmed per row
    const timersRef = useRef({});    // short wait so many quick taps become ONE save
    const queueRef = useRef(Promise.resolve());   // saves run one after another

    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(20);

    const fetchCategories = async () => {
        try {
            let res = await sellerApi.getCategoryTree({ catalogType: 'all' });
            let list = res.data?.results || res.data?.result || [];
            if (!Array.isArray(list) || list.length === 0) {
                res = await sellerApi.getCategories({ type: 'header' });
                list = res.data?.results || res.data?.result || [];
            }
            if (Array.isArray(list)) {
                const filtered = list.filter(
                    (h) => h.slug !== 'all' && String(h.name || '').trim().toLowerCase() !== 'all'
                );
                setHeaderCategories(filtered);
            }
        } catch (error) {
            console.error("Failed to load header categories:", error);
        }
    };

    useEffect(() => {
        fetchCategories();
    }, []);

    const fetchInventory = async (silent = false, stockStatus) => {
        if (!silent) setIsLoading(true);
        try {
            const params = { page: 1, limit: 500 };
            if (stockStatus === 'in') params.stockStatus = 'in';
            if (stockStatus === 'out') params.stockStatus = 'out';

            const res = await sellerApi.getProducts(params);
            if (!res.data.success) return;

            const payload = res.data.result || {};
            let rawProducts = Array.isArray(payload.items)
                ? payload.items
                : (res.data.results || []);

            const totalPages = Number(payload.totalPages || 1);

            // If there are more items beyond 500, fetch remaining pages in parallel (up to 2000 items max)
            if (totalPages > 1) {
                const remainingPageNumbers = [];
                for (let p = 2; p <= Math.min(totalPages, 4); p++) {
                    remainingPageNumbers.push(p);
                }
                const additionalResults = await Promise.allSettled(
                    remainingPageNumbers.map(p => sellerApi.getProducts({ ...params, page: p }))
                );
                additionalResults.forEach(r => {
                    if (r.status === 'fulfilled' && r.value.data?.success) {
                        const moreItems = Array.isArray(r.value.data.result?.items)
                            ? r.value.data.result.items
                            : (r.value.data.results || []);
                        rawProducts = rawProducts.concat(moreItems);
                    }
                });
            }

            const safeProducts = Array.isArray(rawProducts) ? rawProducts : [];

            setInventory(
                safeProducts.map(p => {
                    const price = Number(p.salePrice || p.price || (p.variants?.[0]?.salePrice || p.variants?.[0]?.price) || 0);
                    // with variants the real stock is the sum of the variants (never negative)
                    const hasVariants = Array.isArray(p.variants) && p.variants.length > 0;
                    const stock = hasVariants
                        ? p.variants.reduce((sum, v) => sum + Math.max(0, Number(v.stock || 0)), 0)
                        : Math.max(0, Number(p.stock || 0));
                    return {
                        ...p,
                        id: p._id || p.id,
                        stock,
                        price,
                        mrp: Number(p.price || 0),
                        threshold: p.lowStockAlert || 5,
                        status:
                            stock === 0
                                ? 'Out of Stock'
                                : (stock <= (p.lowStockAlert || 5) ? 'Low Stock' : 'In Stock')
                    };
                })
            );
        } catch (error) {
            toast.error("Failed to load inventory");
        } finally {
            if (!silent) setIsLoading(false);
        }
    };

    const fetchHistory = async (silent = false) => {
        if (!silent) setIsLoading(true);
        try {
            const res = await sellerApi.getStockHistory();
            if (res.data.success) {
                setHistory(res.data.results || res.data.result || []);
            }
        } catch (error) {
            toast.error("Failed to load stock history");
        } finally {
            if (!silent) setIsLoading(false);
        }
    };

    useEffect(() => {
        if (activeView === 'inventory') {
            fetchInventory();
        } else {
            fetchHistory();
        }
    }, [activeView]);

    const stats = useMemo(() => [
        { label: 'Total Inventory', value: inventory.reduce((acc, item) => acc + item.stock, 0), icon: HiOutlineCube, color: 'text-brand-600', bg: 'bg-brand-50', status: 'All' },
        { label: 'Low Stock Items', value: inventory.filter(i => i.stock > 0 && i.stock <= i.threshold).length, icon: HiOutlineExclamationTriangle, color: 'text-amber-600', bg: 'bg-amber-50', status: 'Low Stock' },
        { label: 'Out of Stock', value: inventory.filter(i => i.stock === 0).length, icon: HiOutlineArchiveBoxXMark, color: 'text-rose-600', bg: 'bg-rose-50', status: 'Out of Stock' },
        { label: 'Stock Valuation', value: `₹${inventory.reduce((acc, item) => acc + (item.stock * item.price), 0).toLocaleString()}`, icon: HiOutlineArrowsUpDown, color: 'text-brand-600', bg: 'bg-brand-50', status: 'In Stock' }
    ], [inventory]);

    const filteredInventory = useMemo(() => {
        const term = searchTerm.toLowerCase().trim();
        const selectedHeader = headerCategories.find(
            (h) => String(h._id || h.id) === String(selectedCategory)
        );
        const childCategoryIds = new Set(
            (selectedHeader?.children || []).map((c) => String(c._id || c.id))
        );
        const selectedHeaderName = selectedHeader?.name?.toLowerCase().trim();

        return inventory.filter(item => {
            const matchesSearch =
                !term ||
                item.name.toLowerCase().includes(term) ||
                (item.sku || '').toString().toLowerCase().includes(term);

            let matchesStatus = true;
            if (filterStatus === 'In Stock') matchesStatus = item.stock > 0;
            else if (filterStatus === 'Low Stock') matchesStatus = item.stock > 0 && item.stock <= item.threshold;
            else if (filterStatus === 'Out of Stock') matchesStatus = item.stock === 0;

            let matchesCategory = true;
            if (selectedCategory !== 'all') {
                const itemHeaderId = String(item.headerId?._id || item.headerId || item.headerCategoryId?._id || item.headerCategoryId || '');
                const itemCategoryId = String(item.categoryId?._id || item.categoryId || '');
                const itemHeaderName = String(item.headerId?.name || '').toLowerCase().trim();

                matchesCategory =
                    itemHeaderId === String(selectedCategory) ||
                    childCategoryIds.has(itemCategoryId) ||
                    (Boolean(selectedHeaderName) && itemHeaderName === selectedHeaderName);
            }

            return matchesSearch && matchesStatus && matchesCategory;
        }).sort((a, b) => {
            if (sortBy === 'stock-asc') return (a.stock ?? 0) - (b.stock ?? 0);
            if (sortBy === 'stock-desc') return (b.stock ?? 0) - (a.stock ?? 0);
            if (sortBy === 'name-asc') return (a.name || '').localeCompare(b.name || '');
            if (sortBy === 'name-desc') return (b.name || '').localeCompare(a.name || '');
            if (sortBy === 'category-asc') {
                const catA = a.headerId?.name || a.categoryId?.name || '';
                const catB = b.headerId?.name || b.categoryId?.name || '';
                return catA.localeCompare(catB);
            }
            if (sortBy === 'category-desc') {
                const catA = a.headerId?.name || a.categoryId?.name || '';
                const catB = b.headerId?.name || b.categoryId?.name || '';
                return catB.localeCompare(catA);
            }
            return 0;
        });
    }, [inventory, searchTerm, filterStatus, sortBy, selectedCategory, headerCategories]);

    // One line per variant (or one line for the product itself when it has no variants)
    const stockRows = (() => {
        if (!selectedItem) return [];
        const vs = Array.isArray(selectedItem.variants) ? selectedItem.variants : [];
        if (vs.length > 0) {
            return vs.map((v) => ({ key: String(v._id), label: v.name, current: Number(v.stock || 0), variant: v }));
        }
        return [{ key: 'main', label: selectedItem.name, current: Number(selectedItem.stock || 0), variant: null }];
    })();
    const rkOf = (row) => `${selectedItem?.id}:${row.key}`;
    const rowValue = (row) => (liveStocks[rkOf(row)] === undefined ? row.current : liveStocks[rkOf(row)]);

    // show the new number in the table straight away (no waiting for the server)
    const applyToInventory = (productId, row, delta, n) =>
        setInventory((prev) => prev.map((it) => {
            if (it.id !== productId) return it;
            const stock = Math.max(0, Number(it.stock || 0) + delta);
            const variants = row.variant && Array.isArray(it.variants)
                ? it.variants.map((v) => (String(v._id) === row.key ? { ...v, stock: n } : v))
                : it.variants;
            const status = stock === 0 ? 'Out of Stock' : (stock <= (it.threshold || 5) ? 'Low Stock' : 'In Stock');
            return { ...it, stock, variants, status };
        }));

    // send what changed to the server (one call per row, one after another)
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
                setStockSaveState('saving');
                try {
                    await sellerApi.adjustStock({
                        productId,
                        ...(row.variant ? { variantId: row.variant._id, variantSku: row.variant.sku } : {}),
                        type: diff > 0 ? 'Restock' : 'Correction',
                        quantity: Math.abs(diff),
                    });
                    savedRef.current[rk] = target;
                } catch (error) {
                    toast.error(`${row.label}: ${error.response?.data?.message || 'Failed to update stock'}`);
                    liveRef.current[rk] = saved;          // put the old number back
                    setLiveStocks({ ...liveRef.current });
                    applyToInventory(productId, row, saved - target, saved);
                }
            })
            .then(() => {
                if (Object.keys(timersRef.current).length === 0) {
                    setStockSaveState('saved');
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
        setStockSaveState('saving');
        if (timersRef.current[rk]) clearTimeout(timersRef.current[rk].t);
        timersRef.current[rk] = { t: setTimeout(() => flushRow(rk), waitMs), row, productId: selectedItem.id };
    };

    const closeAdjustModal = () => {
        Object.keys(timersRef.current).forEach(flushRow);   // save anything still waiting
        setIsAdjustModalOpen(false);
    };

    // ---------- Price popup: actual price (MRP) + selling price, one line per variant ----------
    const priceRows = (() => {
        if (!priceItem) return [];
        const vs = Array.isArray(priceItem.variants) ? priceItem.variants : [];
        const mk = (key, label, mrp, sale, variant) => {
            const m = Number(mrp || 0);
            const sp = Number(sale || 0);
            return { key, label, variant, mrp: m, selling: sp > 0 && sp < m ? sp : m };
        };
        if (vs.length > 0) return vs.map((v) => mk(String(v._id), v.name, v.price, v.salePrice, v));
        return [mk('main', priceItem.name, priceItem.mrp ?? priceItem.price, priceItem.salePrice, null)];
    })();
    const draftOf = (row) => priceDraft[row.key] || { price: String(row.mrp), sale: String(row.selling) };
    const setDraft = (row, patch) => setPriceDraft((prev) => ({ ...prev, [row.key]: { ...draftOf(row), ...patch } }));
    const rowCheck = (row) => {
        const d = draftOf(row);
        const price = Number(d.price);
        const sale = String(d.sale).trim() === '' ? price : Number(d.sale);
        if (!(Number.isFinite(price) && price > 0)) return 'Actual price must be more than ₹0';
        if (!(Number.isFinite(sale) && sale > 0)) return 'Selling price must be more than ₹0';
        if (sale > price) return 'Selling price cannot be more than the actual price';
        return '';
    };
    const rowChanged = (row) => {
        const d = draftOf(row);
        const sale = String(d.sale).trim() === '' ? Number(d.price) : Number(d.sale);
        return Number(d.price) !== row.mrp || sale !== row.selling;
    };
    const changedPriceRows = priceRows.filter(rowChanged);
    const priceError = priceRows.map((r) => (rowChanged(r) ? rowCheck(r) : '')).find(Boolean) || '';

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
                const sale = String(d.sale).trim() === '' ? price : Number(d.sale);
                return { row, price, salePrice: sale };
            });
            const body = priceItem.variants?.length > 0
                ? { variants: toSend.map((x) => ({ variantId: x.row.key, price: x.price, salePrice: x.salePrice })) }
                : { price: toSend[0].price, salePrice: toSend[0].salePrice };
            const res = await sellerApi.updatePrices(priceItem.id, body);
            const saved = res.data?.result || {};
            // show the new prices in the table at once
            setInventory((prev) => prev.map((it) => {
                if (it.id !== priceItem.id) return it;
                const byId = new Map((saved.variants || []).map((v) => [String(v._id), v]));
                const variants = Array.isArray(it.variants)
                    ? it.variants.map((v) => (byId.has(String(v._id)) ? { ...v, price: byId.get(String(v._id)).price, salePrice: byId.get(String(v._id)).salePrice } : v))
                    : it.variants;
                const sale = Number(saved.salePrice || 0);
                return { ...it, variants, mrp: Number(saved.price || 0), salePrice: sale, price: sale > 0 ? sale : Number(saved.price || 0) };
            }));
            toast.success('Price updated');
            setPriceItem(null);
            fetchInventory(true);
        } catch (error) {
            toast.error(error.response?.data?.message || 'Failed to update price');
        } finally {
            setIsSavingPrice(false);
        }
    };

    const openAdjustModal = useCallback((item) => {
        const vs = Array.isArray(item.variants) ? item.variants : [];
        const rows = vs.length > 0
            ? vs.map((v) => [`${item.id}:${String(v._id)}`, Number(v.stock || 0)])
            : [[`${item.id}:main`, Number(item.stock || 0)]];
        rows.forEach(([rk, n]) => { liveRef.current[rk] = n; savedRef.current[rk] = n; });
        setLiveStocks({ ...liveRef.current });
        setStockSaveState('');
        setSelectedItem(item);
        setIsAdjustModalOpen(true);
    }, []);

    if (isLoading && inventory.length === 0 && history.length === 0) {
        return <div className="flex items-center justify-center h-screen font-black text-slate-600">LOADING STOCK DATA...</div>;
    }

    return (
        <div className="space-y-6 pb-16">
            <BlurFade delay={0.1}>
                {/* Header */}
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div>
                        <h1 className="text-2xl font-black text-slate-900 flex items-center gap-2">
                            Stock & Pricing
                            <Badge variant="warning" className="text-[9px] px-1.5 py-0 font-bold tracking-wider uppercase bg-amber-100 text-amber-700">
                                Inventory Control
                            </Badge>
                        </h1>
                        <p className="text-slate-600 text-sm mt-0.5 font-medium">
                            Change the stock and the price of your products, and track movements.
                        </p>
                    </div>
                    {/* View Switcher: Inventory vs Movement Log */}
                    <div className="flex bg-slate-100 p-1 rounded-2xl border border-slate-200 shadow-sm shrink-0">
                        <button
                            type="button"
                            onClick={() => setActiveView('inventory')}
                            className={cn(
                                "flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all",
                                activeView === 'inventory'
                                    ? "bg-white text-slate-900 shadow-sm"
                                    : "text-slate-600 hover:text-slate-800"
                            )}
                        >
                            <HiOutlineCube className="h-4 w-4" />
                            <span>Inventory</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveView('history')}
                            className={cn(
                                "flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all",
                                activeView === 'history'
                                    ? "bg-white text-slate-900 shadow-sm"
                                    : "text-slate-600 hover:text-slate-800"
                            )}
                        >
                            <HiOutlineClipboardDocumentList className="h-4 w-4" />
                            <span>Movement Log</span>
                        </button>
                    </div>
                </div>
            </BlurFade>

            {activeView === 'inventory' ? (
                <>
                    {/* Quick Stats */}
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                        {stats.map((stat, i) => (
                            <BlurFade key={i} delay={0.1 + (i * 0.05)}>
                                <div onClick={() => setFilterStatus(stat.status)} className="cursor-pointer">
                                    <MagicCard
                                        className="border-none shadow-sm ring-1 ring-slate-100 p-0 overflow-hidden group bg-white"
                                        gradientColor="#f8fafc"
                                    >
                                        <div className="flex items-center gap-3 p-4 relative z-10">
                                            <div className={cn("h-10 w-10 rounded-xl flex items-center justify-center transition-transform group-hover:scale-110 duration-300 shadow-sm", stat.bg, stat.color)}>
                                                <stat.icon className="h-5 w-5" />
                                            </div>
                                            <div>
                                                <p className="text-[10px] sm:text-xs font-bold text-slate-600 uppercase tracking-widest">{stat.label}</p>
                                                <h4 className="text-xl font-black text-slate-900 tracking-tight">{stat.value}</h4>
                                            </div>
                                        </div>
                                    </MagicCard>
                                </div>
                            </BlurFade>
                        ))}
                    </div>

                    <BlurFade delay={0.3}>
                        <Card className="border-none shadow-xl shadow-slate-200/50 overflow-hidden rounded-3xl">
                            {/* Toolbox */}
                            <div className="p-4 border-b border-slate-50 flex flex-col md:flex-row gap-4 items-center justify-between bg-slate-50/30">
                                <div className="flex flex-col md:flex-row flex-wrap gap-3 items-center w-full">
                                    <div className="relative w-full md:w-72">
                                        <HiOutlineMagnifyingGlass className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-600" />
                                        <Input
                                            placeholder="Search by product name or SKU..."
                                            className="pl-10 pr-4 py-2.5 rounded-2xl border-none ring-1 ring-slate-200 bg-white focus:ring-2 focus:ring-primary/20 transition-all text-xs font-semibold"
                                            value={searchTerm}
                                            onChange={(e) => setSearchTerm(e.target.value)}
                                        />
                                    </div>
                                    <div className="flex bg-slate-100 p-1 rounded-2xl border border-slate-200 shadow-sm overflow-x-auto">
                                        {['All', 'In Stock', 'Low Stock', 'Out of Stock'].map((status) => (
                                            <button
                                                key={status}
                                                onClick={() => {
                                                    setFilterStatus(status);
                                                    setPage(1);
                                                }}
                                                className={cn(
                                                    "px-3 py-1.5 rounded-xl text-[11px] font-bold transition-all whitespace-nowrap",
                                                    filterStatus === status
                                                        ? "bg-white text-slate-900 shadow-md"
                                                        : "text-slate-600 hover:text-slate-700"
                                                )}
                                            >
                                                {status}
                                            </button>
                                        ))}
                                    </div>
                                    {/* Dynamic Header Categories Dropdown */}
                                    <div className="relative shrink-0">
                                        <select
                                            value={selectedCategory}
                                            onChange={(e) => {
                                                setSelectedCategory(e.target.value);
                                                setPage(1);
                                            }}
                                            className="pl-3.5 pr-8 py-2 bg-white ring-1 ring-slate-200 rounded-2xl text-xs font-bold text-slate-700 outline-none focus:ring-2 focus:ring-primary/20 transition-all appearance-none cursor-pointer max-w-[180px] sm:max-w-[220px] truncate"
                                            title="Filter by Header Category"
                                        >
                                            <option value="all">All Categories</option>
                                            {headerCategories.map((cat) => (
                                                <option key={cat._id || cat.id} value={cat._id || cat.id}>
                                                    {cat.name}
                                                </option>
                                            ))}
                                        </select>
                                        <HiOutlineChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
                                    </div>
                                    {/* Sort Dropdown */}
                                    <div className="relative shrink-0">
                                        <select
                                            value={sortBy}
                                            onChange={(e) => {
                                                setSortBy(e.target.value);
                                                setPage(1);
                                            }}
                                            className="pl-3.5 pr-8 py-2 bg-white ring-1 ring-slate-200 rounded-2xl text-xs font-bold text-slate-700 outline-none focus:ring-2 focus:ring-primary/20 transition-all appearance-none cursor-pointer"
                                        >
                                            <option value="stock-asc">Stock: Low to High</option>
                                            <option value="stock-desc">Stock: High to Low</option>
                                            <option value="name-asc">Name: A to Z</option>
                                            <option value="name-desc">Name: Z to A</option>
                                            <option value="category-asc">Category: A to Z</option>
                                            <option value="category-desc">Category: Z to A</option>
                                        </select>
                                        <HiOutlineChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
                                    </div>
                                </div>
                                <div className="flex items-center gap-2">
                                    <Button
                                        onClick={() => navigate('/seller/products/add')}
                                        className="rounded-xl px-4 py-2 text-[10px] font-bold shadow-lg shadow-primary/20"
                                    >
                                        <HiOutlinePlus className="h-4 w-4 mr-2" />
                                        ADD NEW PRODUCT
                                    </Button>
                                </div>
                            </div>

                            {/* Stock Table */}
                            <div className="overflow-x-auto">
                                <table className="w-full text-left">
                                    <thead>
                                        <tr className="bg-slate-50/90 backdrop-blur-sm sticky top-0 z-10 border-b border-slate-100">
                                            <th className="px-6 py-4 text-xs font-black text-slate-600 uppercase tracking-widest">Product Information</th>
                                            <th className="px-6 py-4 text-xs font-black text-slate-600 uppercase tracking-widest">Inventory Capacity</th>
                                            <th className="px-6 py-4 text-xs font-black text-slate-600 uppercase tracking-widest">Stock Health</th>
                                            <th className="px-6 py-4 text-xs font-black text-slate-600 uppercase tracking-widest">Price</th>
                                            <th className="px-6 py-4 text-xs font-black text-slate-600 uppercase tracking-widest text-right whitespace-nowrap">Actions</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-50">
                                        {filteredInventory.length === 0 ? (
                                            <tr>
                                                <td
                                                    colSpan={5}
                                                    className="px-6 py-10 text-center text-slate-600 text-xs font-black tracking-widest uppercase"
                                                >
                                                    No products found for this filter.
                                                </td>
                                            </tr>
                                        ) : (
                                            filteredInventory
                                                .slice((page - 1) * pageSize, page * pageSize)
                                                .map((item) => (
                                                    <StockTableRow
                                                        key={item.id}
                                                        item={item}
                                                        onAdjust={openAdjustModal}
                                                        onPrice={openPriceModal}
                                                    />
                                                ))
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </Card>
                    </BlurFade>

                    <div className="mt-4">
                        <Pagination
                            page={page}
                            totalPages={Math.ceil(filteredInventory.length / pageSize) || 1}
                            total={filteredInventory.length}
                            pageSize={pageSize}
                            onPageChange={(p) => setPage(p)}
                            onPageSizeChange={(newSize) => {
                                setPageSize(newSize);
                                setPage(1);
                            }}
                            loading={isLoading}
                        />
                    </div>
                </>
            ) : (
                /* History View */
                <BlurFade delay={0.2}>
                    <Card className="border-none shadow-xl shadow-slate-200/50 rounded-3xl p-0 overflow-hidden">
                        <div className="p-6 border-b border-slate-50 flex items-center justify-between bg-slate-50/20">
                            <div>
                                <h3 className="text-base font-black text-slate-900">Inventory Movement Log</h3>
                                <p className="text-sm text-slate-600 font-medium">Audit trail for all stock adjustments and sales.</p>
                            </div>
                        </div>
                        <div className="divide-y divide-slate-50">
                            {history.length === 0 ? (
                                <div className="p-10 text-center text-slate-600 font-black uppercase tracking-widest">No history found</div>
                            ) : history.map((log) => (
                                <div key={log.id || log._id} className="p-6 hover:bg-slate-50/50 transition-colors flex items-center justify-between group">
                                    <div className="flex items-center gap-5">
                                        <div className={cn(
                                            "h-12 w-12 rounded-2xl flex items-center justify-center shadow-sm",
                                            log.type === 'Restock' ? "bg-brand-50 text-brand-600" :
                                                log.type === 'Sale' ? "bg-brand-50 text-brand-600" : "bg-rose-50 text-rose-600"
                                        )}>
                                            {log.type === 'Restock' ? <HiOutlinePlus className="h-6 w-6" /> :
                                                log.type === 'Sale' ? <HiOutlineCube className="h-6 w-6" /> : <HiOutlineMinus className="h-6 w-6" />}
                                        </div>
                                        <div>
                                            <div className="flex items-center gap-2">
                                                <h4 className="text-sm font-black text-slate-900">{log.productName || log.product?.name || 'Unknown Product'}</h4>
                                                <Badge className={cn(
                                                    "text-[9px] font-bold px-1.5 py-0",
                                                    log.type === 'Restock' ? "bg-brand-100 text-brand-700" :
                                                        log.type === 'Sale' ? "bg-brand-100 text-brand-700" : "bg-rose-100 text-rose-700"
                                                )}>
                                                    {String(log.type || '').toUpperCase()}
                                                </Badge>
                                            </div>
                                            {log.variant && (
                                                <p className="text-[11px] text-slate-900 font-bold mt-1" data-testid="log-variant">Variant: {log.variant}</p>
                                            )}
                                            <p className="text-[11px] text-slate-600 font-semibold mt-1">Note: {log.note || 'N/A'}</p>
                                        </div>
                                    </div>
                                    <div className="text-right">
                                        <div className={cn(
                                            "text-lg font-black tracking-tight mb-0.5",
                                            Number(log.quantity) > 0 ? "text-brand-600" : "text-rose-600"
                                        )}>
                                            {Number(log.quantity) > 0 ? `+${Math.abs(Number(log.quantity))}` : log.quantity}
                                        </div>
                                        <div className="flex items-center justify-end gap-1.5 text-[10px] font-bold text-slate-600">
                                            <HiOutlineCalendarDays className="h-3.5 w-3.5" />
                                            {log.date ? `${log.date.split('-').reverse().join('/')} • ${log.time || ''}` : `${new Date(log.createdAt).toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' })} • ${new Date(log.createdAt).toLocaleTimeString()}`}
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </Card>
                </BlurFade>
            )}

            {/* Advanced Adjustment Modal */}
            <AnimatePresence>
                {isAdjustModalOpen && selectedItem && (
                    <div className="fixed inset-0 z-[2000] flex items-center justify-center p-4">
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm"
                            onClick={closeAdjustModal}
                        />
                        <motion.div
                            initial={{ opacity: 0, scale: 0.95, y: 10 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.95, y: 10 }}
                            className="w-full max-w-md relative z-10 bg-white rounded-3xl shadow-2xl overflow-hidden"
                        >
                            <div className="p-6 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between">
                                <div className="flex items-center gap-3">
                                    <div className="h-10 w-10 bg-slate-900 text-white rounded-xl flex items-center justify-center shadow-lg shadow-slate-900/20">
                                        <HiOutlineArrowsUpDown className="h-5 w-5" />
                                    </div>
                                    <div>
                                        <h3 className="text-base font-black text-slate-900">Adjust Inventory</h3>
                                        <p className="text-[10px] font-bold text-slate-600 uppercase tracking-widest leading-none mt-1">Update product stock</p>
                                    </div>
                                </div>
                                <button onClick={closeAdjustModal} className="p-2 hover:bg-slate-200 rounded-full transition-colors text-slate-600">
                                    <HiOutlineXMark className="h-5 w-5" />
                                </button>
                            </div>

                            <div className="p-6">
                                <h4 className="text-sm font-black text-slate-900 mb-4">{selectedItem.name}</h4>
                                <div className="space-y-2 max-h-[55vh] overflow-y-auto pr-1" data-testid="stock-variant-picker">
                                    {stockRows.map((row) => {
                                        const value = rowValue(row);
                                        const changed = value !== row.current;
                                        return (
                                            <div
                                                key={row.key}
                                                data-testid={`stock-row-${row.label}`}
                                                className={cn(
                                                    "flex items-center justify-between gap-3 px-4 py-3 rounded-xl border-2 transition-colors",
                                                    changed ? "border-slate-900 bg-slate-50" : "border-slate-200 bg-white"
                                                )}
                                            >
                                                <div className="min-w-0">
                                                    <p className="text-sm font-black text-slate-900 truncate">{row.label}</p>
                                                    <p className="text-[11px] font-bold text-slate-600">
                                                        {`${changed ? "Was " : ""}${row.current} ${row.current === 1 ? "unit" : "units"}`}
                                                    </p>
                                                </div>
                                                <div className="flex items-center gap-1 shrink-0">
                                                    <button
                                                        type="button"
                                                        aria-label={`Minus ${row.label}`}
                                                        data-testid={`stock-minus-${row.label}`}
                                                        disabled={value <= 0}
                                                        onClick={() => setRowValue(row, value - 1)}
                                                        className="h-9 w-9 rounded-lg bg-rose-50 text-rose-600 text-xl font-black flex items-center justify-center disabled:opacity-30"
                                                    >
                                                        −
                                                    </button>
                                                    <input
                                                        type="number"
                                                        min="0"
                                                        data-testid={`stock-input-${row.label}`}
                                                        value={value}
                                                        onChange={(e) => setRowValue(row, e.target.value, 900)}
                                                        onBlur={() => flushRow(rkOf(row))}
                                                        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                                                        className="h-9 w-16 text-center text-base font-black text-slate-900 bg-white border border-slate-200 rounded-lg outline-none focus:border-slate-900"
                                                    />
                                                    <button
                                                        type="button"
                                                        aria-label={`Plus ${row.label}`}
                                                        data-testid={`stock-plus-${row.label}`}
                                                        onClick={() => setRowValue(row, value + 1)}
                                                        className="h-9 w-9 rounded-lg bg-emerald-50 text-emerald-600 text-xl font-black flex items-center justify-center"
                                                    >
                                                        +
                                                    </button>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>

                            <div className="p-6 bg-slate-50 border-t border-slate-100 flex items-center gap-3">
                                <p
                                    data-testid="stock-status"
                                    data-state={stockSaveState}
                                    className={cn(
                                        "flex-1 text-xs font-bold",
                                        stockSaveState === 'saved' ? "text-emerald-700" : "text-slate-600"
                                    )}
                                >
                                    {stockSaveState === 'saving' ? 'Saving...' : stockSaveState === 'saved' ? '✓ Saved' : 'Tap + or − to change stock'}
                                </p>
                                <Button
                                    data-testid="stock-done"
                                    onClick={closeAdjustModal}
                                    className="px-8 py-4 text-xs font-bold rounded-2xl bg-slate-900 hover:bg-slate-800 text-white"
                                >
                                    DONE
                                </Button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {/* Price popup */}
            <AnimatePresence>
                {priceItem && (
                    <div className="fixed inset-0 z-[2000] flex items-center justify-center p-4">
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm"
                            onClick={() => setPriceItem(null)}
                        />
                        <motion.div
                            initial={{ opacity: 0, scale: 0.95, y: 10 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.95, y: 10 }}
                            className="w-full max-w-md relative z-10 bg-white rounded-3xl shadow-2xl overflow-hidden"
                            data-testid="price-modal"
                        >
                            <div className="p-6 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between">
                                <div>
                                    <h3 className="text-base font-black text-slate-900">Change Price</h3>
                                    <p className="text-[10px] font-bold text-slate-600 uppercase tracking-widest leading-none mt-1">Actual price and selling price</p>
                                </div>
                                <button onClick={() => setPriceItem(null)} className="p-2 hover:bg-slate-200 rounded-full transition-colors text-slate-600">
                                    <HiOutlineXMark className="h-5 w-5" />
                                </button>
                            </div>

                            <div className="p-6">
                                <h4 className="text-sm font-black text-slate-900 mb-4">{priceItem.name}</h4>
                                <div className="space-y-3 max-h-[55vh] overflow-y-auto pr-1">
                                    {priceRows.map((row) => {
                                        const d = draftOf(row);
                                        const err = rowChanged(row) ? rowCheck(row) : '';
                                        const sale = String(d.sale).trim() === '' ? Number(d.price) : Number(d.sale);
                                        const off = Number(d.price) > 0 && sale > 0 && sale < Number(d.price)
                                            ? Math.round(((Number(d.price) - sale) / Number(d.price)) * 100)
                                            : 0;
                                        return (
                                            <div
                                                key={row.key}
                                                data-testid={`price-row-${row.label}`}
                                                className={cn(
                                                    "px-4 py-3 rounded-xl border-2 transition-colors",
                                                    err ? "border-rose-400 bg-rose-50/40" : rowChanged(row) ? "border-slate-900 bg-slate-50" : "border-slate-200 bg-white"
                                                )}
                                            >
                                                <div className="flex items-center justify-between gap-2 mb-2">
                                                    <p className="text-sm font-black text-slate-900 truncate">{row.label}</p>
                                                    {off > 0 && <span className="text-[11px] font-black text-emerald-700 shrink-0">↓{off}% off</span>}
                                                </div>
                                                <div className="grid grid-cols-2 gap-3">
                                                    <label className="block">
                                                        <span className="text-[10px] font-black text-slate-600 uppercase tracking-widest">Actual price (MRP)</span>
                                                        <div className="mt-1 flex items-center bg-white border border-slate-200 rounded-lg px-2 focus-within:border-slate-900">
                                                            <span className="text-sm font-black text-slate-600">₹</span>
                                                            <input
                                                                type="number"
                                                                min="0"
                                                                data-testid={`price-mrp-${row.label}`}
                                                                value={d.price}
                                                                onChange={(e) => setDraft(row, { price: e.target.value })}
                                                                className="w-full h-9 px-1 text-base font-black text-slate-900 bg-transparent outline-none"
                                                            />
                                                        </div>
                                                    </label>
                                                    <label className="block">
                                                        <span className="text-[10px] font-black text-slate-600 uppercase tracking-widest">Selling price</span>
                                                        <div className="mt-1 flex items-center bg-white border border-slate-200 rounded-lg px-2 focus-within:border-slate-900">
                                                            <span className="text-sm font-black text-slate-600">₹</span>
                                                            <input
                                                                type="number"
                                                                min="0"
                                                                data-testid={`price-sell-${row.label}`}
                                                                value={d.sale}
                                                                onChange={(e) => setDraft(row, { sale: e.target.value })}
                                                                className="w-full h-9 px-1 text-base font-black text-slate-900 bg-transparent outline-none"
                                                            />
                                                        </div>
                                                    </label>
                                                </div>
                                                {err && <p className="text-[11px] font-bold text-rose-600 mt-2" data-testid="price-error">{err}</p>}
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>

                            <div className="p-6 bg-slate-50 border-t border-slate-100 flex gap-3">
                                <Button
                                    onClick={() => setPriceItem(null)}
                                    variant="outline"
                                    className="flex-1 py-4 text-xs font-bold rounded-2xl bg-white"
                                >
                                    CANCEL
                                </Button>
                                <Button
                                    data-testid="price-save"
                                    onClick={handleSavePrice}
                                    disabled={changedPriceRows.length === 0 || Boolean(priceError) || isSavingPrice}
                                    className="flex-1 py-4 text-xs font-bold rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-40"
                                >
                                    {isSavingPrice ? 'SAVING...' : 'SAVE PRICE'}
                                </Button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </div>
    );
};

export default StockManagement;
