// Comprehensive Order Management System
import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { useParams, useNavigate, useSearchParams, Navigate } from 'react-router-dom';
import {
    ORDER_VIEWS,
    orderGroupTitle,
    resolveOrdersView,
    legacyOrderRedirect,
} from '@shared/utils/adminOrderViews';
import Card from '@shared/components/ui/Card';
import Badge from '@shared/components/ui/Badge';
import Pagination from '@shared/components/ui/Pagination';
import { adminApi } from '../services/adminApi';
import {
    Search,
    Filter,
    Truck,
    Eye,
    Download,
    Calendar,
    ArrowUpRight,
    Package,
    IndianRupee,
    ChevronDown,
    ShoppingBag,
    Clock,
    CheckCircle2,
    RotateCcw
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useToast } from '@shared/components/ui/Toast';
import { motion, AnimatePresence } from 'framer-motion';
import {
    getLegacyStatusFromOrder,
    getStatusOptions,
    adminRouteMatchesOrder,
} from '@/shared/utils/orderStatus';
import { onOrderStatusUpdate } from '@/core/services/orderSocket';
import { createSocketTokenReader } from '@core/utils/authStorage';
import { STORAGE_KEYS } from '@core/utils/storage';
import { keepAdvanceFlag } from '@/shared/utils/codAdvance';

const getReturnDisplayInfo = (returnStatus) => {
    switch (String(returnStatus || '').toLowerCase()) {
        case 'returned':
            return { label: 'Returned', style: 'bg-purple-50 text-purple-700 border-purple-200' };
        case 'refund_completed':
            return { label: 'Refunded', style: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
        case 'return_requested':
            return { label: 'Return Requested', style: 'bg-amber-50 text-amber-700 border-amber-200' };
        case 'return_approved':
            return { label: 'Return Approved', style: 'bg-blue-50 text-blue-700 border-blue-200' };
        case 'return_pickup_assigned':
            return { label: 'Pickup Assigned', style: 'bg-indigo-50 text-indigo-700 border-indigo-200' };
        case 'return_in_transit':
            return { label: 'Return In Transit', style: 'bg-indigo-50 text-indigo-700 border-indigo-200' };
        case 'return_drop_pending':
            return { label: 'Drop Pending', style: 'bg-indigo-50 text-indigo-700 border-indigo-200' };
        case 'qc_passed':
            return { label: 'QC Passed', style: 'bg-teal-50 text-teal-700 border-teal-200' };
        case 'qc_failed':
            return { label: 'QC Failed', style: 'bg-rose-50 text-rose-700 border-rose-200' };
        case 'return_rejected':
            return { label: 'Return Rejected', style: 'bg-rose-50 text-rose-700 border-rose-200' };
        default:
            return { label: 'Returned', style: 'bg-purple-50 text-purple-700 border-purple-200' };
    }
};

const getStatusStyles = (status) => {
    switch (String(status || '').toLowerCase()) {
        case 'pending': return 'bg-amber-100 text-amber-600 border-amber-200';
        case 'confirmed': return 'bg-brand-100 text-brand-600 border-brand-200';
        case 'packed': return 'bg-brand-100 text-brand-600 border-brand-200';
        case 'out_for_delivery': return 'bg-purple-100 text-purple-600 border-purple-200';
        case 'delivered': return 'bg-brand-100 text-brand-600 border-brand-200';
        case 'cancelled': return 'bg-rose-100 text-rose-600 border-rose-200';
        case 'returned': return 'bg-purple-50 text-purple-700 border-purple-200';
        default: return 'bg-gray-100 text-gray-600 border-gray-200';
    }
};

const AdminOrderTableRow = React.memo(function AdminOrderTableRow({
    order,
    status,
    onNavigate,
    onStatusUpdate,
    onApproveUpi,
    onRejectUpi,
}) {
    const hasReturn = Boolean(order.returnStatus && order.returnStatus !== 'none');
    const returnInfo = hasReturn ? getReturnDisplayInfo(order.returnStatus) : null;

    return (
        <tr className="group hover:bg-slate-50/30 transition-colors cursor-pointer" onClick={() => onNavigate(order.id)}>
            <td className="px-4 py-5">
                <div className="flex items-center gap-4">
                    <div className="p-3 bg-slate-50 rounded-2xl group-hover:bg-white group-hover:shadow-sm transition-all text-slate-400 group-hover:text-fuchsia-500 font-bold text-xs shrink-0">
                        <Package className="h-5 w-5" />
                    </div>
                    <div>
                        <h4 className="text-sm font-black text-slate-900 flex items-center gap-2">
                            #{order.id}
                            {order.fulfillmentType === 'SHIPROCKET' ? (
                                <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                                    Shiprocket
                                </span>
                            ) : (
                                <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                                    Local
                                </span>
                            )}
                            {order.escalated && (
                                <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 border border-rose-300 animate-pulse">
                                    ⚠️ Rider Needed
                                </span>
                            )}
                            <ArrowUpRight className="h-3 w-3 opacity-0 group-hover:opacity-100 transition-all text-slate-400" />
                        </h4>
                        <div className="flex items-center gap-2 mt-1">
                            <Badge variant="outline" className="text-[9px] font-bold border-slate-200 text-slate-400 py-0.5">
                                {order.items} {order.items > 1 ? 'Items' : 'Item'}
                            </Badge>
                            <span className="text-[10px] font-bold text-slate-300">•</span>
                            <span className="text-[10px] font-bold text-slate-400">{order.date}</span>
                        </div>
                    </div>
                </div>
            </td>
            <td className="px-4 py-5">
                <div className="flex items-center gap-2">
                    <div className="h-2 w-2 rounded-full bg-brand-500 shrink-0" />
                    <span className="text-xs font-black text-slate-700 truncate">{order.customer}</span>
                </div>
            </td>
            <td className="px-4 py-5">
                <div className="flex items-center gap-2">
                    <div className="h-2 w-2 rounded-full bg-brand-500 shrink-0" />
                    <span className="text-xs font-black text-slate-700 truncate">{order.seller}</span>
                </div>
            </td>
            <td className="px-4 py-5" onClick={(e) => e.stopPropagation()}>
                <div className="relative inline-block w-40">
                    {hasReturn ? (
                        <div
                            className={cn(
                                "w-full text-[10px] px-3 py-2 rounded-xl font-black uppercase tracking-wider border text-center shadow-xs flex items-center justify-center gap-1.5 cursor-default select-none",
                                returnInfo.style
                            )}
                        >
                            <RotateCcw className="h-3 w-3 shrink-0" />
                            <span className="truncate">{returnInfo.label}</span>
                        </div>
                    ) : (
                        <>
                            {(() => {
                                // Same dropdown rules as seller/admin detail (shared helper), so panels never disagree.
                                const options = order.status === 'returned'
                                    ? [{ value: 'returned', label: 'Returned' }]
                                    : getStatusOptions(order, 'admin');
                                const locked = options.length <= 1;
                                return (
                                    <select
                                        value={order.status}
                                        disabled={locked}
                                        onChange={(e) => {
                                            const picked = options.find((o) => o.value === e.target.value);
                                            onStatusUpdate(order._id, e.target.value, picked?.overrideReasonRequired);
                                        }}
                                        className={cn(
                                            "w-full text-[10px] pl-3 pr-8 py-2 rounded-xl font-black uppercase tracking-wider border appearance-none transition-all outline-none shadow-sm",
                                            locked ? "cursor-default opacity-80" : "cursor-pointer focus:ring-2 focus:ring-offset-1",
                                            getStatusStyles(order.status)
                                        )}
                                    >
                                        {options.map((opt) => (
                                            <option key={opt.value} value={opt.value}>{opt.label}</option>
                                        ))}
                                    </select>
                                );
                            })()}
                            <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 pointer-events-none opacity-50" />
                        </>
                    )}
                </div>
            </td>
            <td className="px-4 py-5 text-right font-black text-slate-900 text-sm">
                <div className="flex flex-col items-end gap-1">
                    <span>₹{order.amount.toLocaleString()}</span>
                    <span className="text-[10px] font-bold text-slate-400">{order.payment}</span>
                    {order.paymentMode === 'UPI_QR' && (
                        order.utrNumber ? (
                            <span className="font-mono bg-blue-50 text-blue-700 px-2 py-0.5 rounded text-[10px] font-bold border border-blue-200" title={`Submitted: ${order.utrSubmittedAt || ''}`}>
                                UTR: {order.utrNumber}
                            </span>
                        ) : (
                            <span className="bg-amber-50 text-amber-700 px-2 py-0.5 rounded text-[10px] font-medium border border-amber-200">
                                Awaiting UTR
                            </span>
                        )
                    )}
                    {order.paymentStatus === 'REJECTED' && (
                        <span className="bg-rose-50 text-rose-700 px-2 py-0.5 rounded text-[9px] font-bold border border-rose-200">
                            Payment Rejected
                        </span>
                    )}
                </div>
            </td>
            <td className="px-4 py-5 text-right" onClick={(e) => e.stopPropagation()}>
                <div className="flex items-center justify-end gap-2">
                    {status === 'upi-pending' && order.paymentMode === 'UPI_QR' && (order.paymentStatus === 'AWAITING_VERIFICATION' || order.paymentStatus === 'CREATED') && (
                        <>
                            <button
                                onClick={() => onApproveUpi(order._id, order.id, order.amount, order.utrNumber)}
                                className="flex items-center gap-1.5 px-3 py-2 bg-emerald-600 text-white rounded-xl text-[10px] font-black uppercase tracking-wider hover:bg-emerald-700 transition-all shadow-md shadow-emerald-100"
                                title="Approve UPI Payment & Confirm Order"
                            >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                APPROVE
                            </button>
                            <button
                                onClick={() => onRejectUpi(order._id, order.id)}
                                className="flex items-center gap-1 px-2.5 py-2 bg-rose-50 text-rose-600 rounded-xl text-[10px] font-black uppercase tracking-wider hover:bg-rose-100 transition-all border border-rose-200"
                                title="Reject Payment"
                            >
                                REJECT
                            </button>
                        </>
                    )}
                    {status === 'upi-pending' && order.paymentMode === 'UPI_QR' && order.paymentStatus === 'REJECTED' && (
                        <button
                            onClick={() => onApproveUpi(order._id, order.id, order.amount, order.utrNumber)}
                            className="flex items-center gap-1.5 px-3 py-2 bg-blue-600 text-white rounded-xl text-[10px] font-black uppercase tracking-wider hover:bg-blue-700 transition-all shadow-sm"
                            title="Re-Approve & Mark as Paid"
                        >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            RE-APPROVE
                        </button>
                    )}
                    {status === 'processed' && order.status === 'confirmed' && (
                        <button
                            onClick={() => onStatusUpdate(order._id, 'packed')}
                            className="flex items-center gap-2 px-4 py-2 bg-black text-primary-foreground rounded-xl text-[9px] font-black uppercase tracking-widest hover:bg-brand-700 transition-all shadow-lg shadow-brand-100"
                        >
                            <Package className="h-3.5 w-3.5" />
                            MARK PACKED
                        </button>
                    )}
                    {status === 'processed' && order.status === 'packed' && (
                        <button
                            onClick={() => onStatusUpdate(order._id, 'out_for_delivery')}
                            className="flex items-center gap-2 px-4 py-2 bg-purple-600 text-white rounded-xl text-[9px] font-black uppercase tracking-widest hover:bg-purple-700 transition-all shadow-lg shadow-purple-100"
                        >
                            <Truck className="h-3.5 w-3.5" />
                            {order.fulfillmentType === 'SHIPROCKET' ? 'HANDOVER COURIER' : 'DISPATCH'}
                        </button>
                    )}
                    <button
                        onClick={() => onNavigate(order.id)}
                        className="p-2.5 bg-slate-50 text-slate-400 hover:text-fuchsia-600 hover:bg-fuchsia-100 rounded-xl transition-all"
                        title="View Details"
                    >
                        <Eye className="h-4 w-4" />
                    </button>
                </div>
            </td>
        </tr>
    );
});

/**
 * Two pages only: Active Orders and Completed Orders. The pills under the title narrow the list.
 * Old URLs (/admin/orders/pending, /delivered, ...) redirect to the matching group + pill.
 */
const OrdersList = () => {
    const { status: segment = 'active' } = useParams();
    const redirect = legacyOrderRedirect(segment);
    if (redirect) return <Navigate to={redirect} replace />;
    return <OrdersListPage group={segment} />;
};

const OrdersListPage = ({ group: groupParam }) => {
    const [searchParams, setSearchParams] = useSearchParams();
    // `status` is the filter the rest of this page (and the server) already understands:
    // the group ("active" / "completed") or one pill inside it ("pending", "delivered", ...).
    const { group, status } = resolveOrdersView(groupParam, searchParams.get('view'));
    const navigate = useNavigate();
    const { showToast } = useToast();
    const [searchTerm, setSearchTerm] = useState('');
    const [dateRange, setDateRange] = useState('All Time');
    const [orders, setOrders] = useState([]);
    const [summary, setSummary] = useState({
        totalOrders: 0,
        totalAmount: 0,
        pending: 0,
        confirmed: 0,
        packed: 0,
        outForDelivery: 0,
        delivered: 0,
        cancelled: 0,
        returned: 0,
        activeOrders: 0,
        upiPending: 0,
    });
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(25);
    const [sortBy, setSortBy] = useState('newest');
    const [total, setTotal] = useState(0);
    const [isLoading, setIsLoading] = useState(true);
    const [isExporting, setIsExporting] = useState(false);
    const [isDateMenuOpen, setIsDateMenuOpen] = useState(false);

    const handleCSVExport = () => {
        setIsExporting(true);
        try {
            const headers = ["Order ID", "Customer", "Seller", "Status", "Amount", "Date", "Payment"];
            const rows = orders.map(o => [
                o.id,
                o.customer,
                o.seller,
                o.status.toUpperCase(),
                `₹${o.amount}`,
                o.date,
                o.payment
            ]);

            const csvContent = [headers, ...rows].map(e => e.join(",")).join("\n");
            const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.setAttribute("href", url);
            link.setAttribute("download", `orders_${status}_${new Date().toISOString().split('T')[0]}.csv`);
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            showToast("CSV Exported successfully", "success");
        } catch (error) {
            showToast("Export failed", "error");
        } finally {
            setIsExporting(false);
        }
    };

    const fetchOrders = async (requestedPage = 1) => {
        setIsLoading(true);
        try {
            const params = { page: requestedPage, limit: pageSize };
            params.status = status;
            if (searchTerm.trim()) params.search = searchTerm.trim();
            if (sortBy) params.sort = sortBy;
            if (dateRange !== 'All Time') {
                params.dateFilter = dateRange.toLowerCase().replace(/ /g, '_');
            }
            const response = await adminApi.getOrders(params);
            if (response.data.success) {
                const payload = response.data.result || {};
                const dbOrders = Array.isArray(payload.items) ? payload.items : (response.data.results || []);
                const formatted = dbOrders.map(o => ({
                    id: o.orderId || 'UNSET',
                    _id: o._id,
                    customer: o.customer?.name || 'Unknown',
                    seller: o.seller?.shopName || 'Unknown',
                    items: o.items?.length || 0,
                    amount: o.pricing?.total || 0,
                    status: (o.status === 'returned' || (o.returnStatus && o.returnStatus !== 'none' && ['returned', 'refund_completed', 'qc_passed'].includes(o.returnStatus))) ? 'returned' : getLegacyStatusFromOrder(o),
                    workflowStatus: o.workflowStatus,
                    workflowVersion: o.workflowVersion,
                    pickupReadyAt: o.pickupReadyAt,
                    returnStatus: o.returnStatus,
                    paymentMode: o.paymentMode,
                    paymentStatus: o.paymentStatus,
                    codAdvance: o.codAdvance,
                    pricing: o.pricing,
                    utrNumber: o.utrNumber,
                    utrSubmittedAt: o.utrSubmittedAt ? new Date(o.utrSubmittedAt).toLocaleString('en-IN') : null,
                    paymentRejectedReason: o.paymentRejectedReason,
                    date: new Date(o.createdAt).toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' }),
                    payment: o.paymentMode === 'UPI_QR' ? 'UPI QR' : (o.paymentMode === 'COD' || o.payment?.method === 'cod') ? 'COD' : 'Online',
                    fulfillmentType: o.fulfillmentType || 'LOCAL',
                    shiprocket: o.shiprocket || null,
                    escalated: Boolean(o.deliverySearchMeta?.escalated),
                }));
                setOrders(formatted);
                setSummary({
                    totalOrders: Number(payload.summary?.totalOrders || payload.total || formatted.length || 0),
                    totalAmount: Number(payload.summary?.totalAmount || 0),
                    pending: Number(payload.summary?.pending || 0),
                    confirmed: Number(payload.summary?.confirmed || 0),
                    packed: Number(payload.summary?.packed || 0),
                    outForDelivery: Number(payload.summary?.outForDelivery || 0),
                    delivered: Number(payload.summary?.delivered || 0),
                    cancelled: Number(payload.summary?.cancelled || 0),
                    returned: Number(payload.summary?.returned || 0),
                    activeOrders: Number(payload.summary?.activeOrders || 0),
                    upiPending: Number(payload.summary?.upiPending || 0),
                });
                if (typeof payload.total === 'number') {
                    setTotal(payload.total);
                } else {
                    setTotal(formatted.length);
                }
                if (typeof payload.page === 'number') {
                    setPage(payload.page);
                } else {
                    setPage(requestedPage);
                }
            }
        } catch (error) {
            console.error("Fetch orders error:", error);
            const msg = error.response?.data?.message || (error.message?.includes('Network') ? 'Unable to reach server. Please check backend.' : 'Failed to load orders');
            showToast(msg, "error");
        } finally {
            setIsLoading(false);
        }
    };

    const handleNavigate = useCallback((orderId) => {
        navigate(`/admin/orders/view/${orderId}`);
    }, [navigate]);

    const handleStatusUpdate = useCallback(async (orderId, newStatus, overrideReasonRequired = false) => {
        try {
            const payload = { status: newStatus };
            if (overrideReasonRequired) {
                // Local deliveries are completed by the rider (customer OTP). Admin can force it, knowingly.
                const reason = window.prompt('The rider normally completes this step with the customer OTP.\nWhy are you overriding it?');
                if (!reason || !reason.trim()) return; // controlled <select> snaps back to the real status
                payload.overrideReason = reason.trim();
            }
            if (newStatus === "cancelled") {
                const row = orders.find((o) => o.id === orderId || o._id === orderId);
                Object.assign(payload, keepAdvanceFlag(row));
            }
            await adminApi.updateOrderStatus(orderId, payload);
            showToast(`Order status updated to ${newStatus}`, "success");
            fetchOrders(); // Refresh table
        } catch (error) {
            console.error("Failed to update status:", error);
            showToast(error.response?.data?.message || error.message || "Failed to update status", "error");
        }
    }, [fetchOrders, showToast, orders]);

    const handleApproveUpi = useCallback(async (orderMongoId, publicOrderId, amount, utr) => {
        try {
            await adminApi.approveUpiPayment(orderMongoId || publicOrderId, { utrNumber: utr });
            showToast(`Order #${publicOrderId} payment approved and confirmed! (₹${amount})`, "success");
            fetchOrders(page);
        } catch (error) {
            console.error("Failed to approve UPI payment:", error);
            showToast(error.response?.data?.message || "Failed to approve payment", "error");
        }
    }, [fetchOrders, page, showToast]);

    const handleRejectUpi = useCallback(async (orderMongoId, publicOrderId) => {
        const reason = window.prompt("Enter rejection reason (e.g. UTR not found in bank statement, amount mismatch):", "UTR not found in bank statement");
        if (reason === null) return;
        try {
            await adminApi.rejectUpiPayment(orderMongoId || publicOrderId, { reason });
            showToast(`Order #${publicOrderId} payment marked as rejected`, "info");
            fetchOrders(page);
        } catch (error) {
            console.error("Failed to reject UPI payment:", error);
            showToast(error.response?.data?.message || "Failed to reject payment", "error");
        }
    }, [fetchOrders, page, showToast]);

    useEffect(() => {
        const timer = setTimeout(() => {
            fetchOrders(1);
        }, 500);
        return () => clearTimeout(timer);
    }, [pageSize, status, searchTerm, dateRange, sortBy]);

    useEffect(() => {
        const getToken = createSocketTokenReader(STORAGE_KEYS.AUTH_ADMIN);
        const off = onOrderStatusUpdate(getToken, () => {
            fetchOrders(page);
        });
        return () => off();
    }, [page, fetchOrders]);

    const safeOrders = useMemo(
        () => (Array.isArray(orders) ? orders : []),
        [orders]
    );

    // Every number here is counted from the real orders. (They used to include made-up figures such as
    // "18m prep time" and "98.2% delivery rate".)
    const stats = useMemo(() => {
        const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;
        if (group === 'completed') {
            return [
                { label: 'Delivered Order Value', value: inr(summary.totalAmount), icon: IndianRupee, color: 'emerald' },
                { label: 'Delivered', value: summary.delivered, icon: CheckCircle2, color: 'blue' },
                { label: 'Cancelled', value: summary.cancelled, icon: Package, color: 'amber' },
                { label: 'Returns', value: summary.returned, icon: RotateCcw, color: 'fuchsia' },
            ];
        }
        return [
            { label: 'Active Orders', value: summary.activeOrders, icon: ShoppingBag, color: 'blue' },
            { label: 'New (waiting for seller)', value: summary.pending, icon: Clock, color: 'amber' },
            { label: 'Being prepared', value: (summary.confirmed || 0) + (summary.packed || 0), icon: Package, color: 'fuchsia' },
            { label: 'On the way', value: summary.outForDelivery, icon: Truck, color: 'emerald' },
        ];
    }, [summary, group]);

    const filteredOrders = useMemo(() => {
        return safeOrders.filter(order => {
            const safeLower = (value) => String(value || '').toLowerCase();
            const query = safeLower(searchTerm);
            const matchesSearch =
                safeLower(order.id).includes(query) ||
                safeLower(order.customer).includes(query) ||
                safeLower(order.seller).includes(query);

            const matchesStatus = adminRouteMatchesOrder(status, order);

            return matchesSearch && matchesStatus;
        });
    }, [safeOrders, searchTerm, status]);

    const handleExport = () => {
        if (safeOrders.length === 0) {
            showToast('No data to export', 'warning');
            return;
        }

        const headers = ['Order ID', 'Date', 'Customer', 'Seller', 'Items', 'Amount', 'Status', 'Payment'];
        const csvContent = [
            headers.join(','),
            ...safeOrders.map(o => [
                String(o.id || ''),
                String(o.date || '').replace(/,/g, ''),
                String(o.customer || '').replace(/,/g, ''),
                String(o.seller || '').replace(/,/g, ''),
                o.items,
                o.amount,
                o.status,
                o.payment
            ].join(','))
        ].join('\n');

        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const link = document.createElement('a');
        const url = URL.createObjectURL(blob);
        link.setAttribute('href', url);
        link.setAttribute('download', `anushka-orders-${status}-${new Date().toISOString().split('T')[0]}.csv`);
        link.style.visibility = 'hidden';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);

        showToast('Order ledger exported successfully', 'success');
    };

    const pageTitle = orderGroupTitle(group);
    const views = ORDER_VIEWS[group];
    // Numbers on the pills that need the admin's attention
    const pillCount = (id) => (id === 'upi-pending' ? summary.upiPending : id === 'pending' ? summary.pending : 0);

    return (
        <div className="ds-section-spacing animate-in fade-in slide-in-from-bottom-4 duration-700 pb-12">
            {/* Header Section */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 px-1">
                <div>
                    <h1 className="ds-h1 flex items-center gap-3">
                        {pageTitle}
                        <div className="p-2 bg-fuchsia-100 rounded-xl">
                            <ShoppingBag className="h-5 w-5 text-fuchsia-600" />
                        </div>
                    </h1>
                    <p className="ds-description mt-1">
                        {group === 'completed'
                            ? 'Delivered and cancelled orders. Orders with a return are in Returns.'
                            : 'Orders that are still in progress. Orders with a return are in Returns.'}
                    </p>
                </div>
                <div className="flex items-center gap-3">
                    <button
                        onClick={handleExport}
                        className="flex items-center gap-2 px-5 py-3 bg-white ring-1 ring-slate-200 text-slate-700 rounded-2xl text-xs font-bold hover:bg-slate-50 transition-all shadow-sm"
                    >
                        <Download className="h-4 w-4 text-brand-500" />
                        EXPORT
                    </button>
                    <div className="h-10 w-px bg-slate-200 mx-1 hidden lg:block" />
                    <div className="relative">
                        <button
                            onClick={() => setIsDateMenuOpen(!isDateMenuOpen)}
                            className="flex items-center gap-2 px-5 py-3 bg-white ring-1 ring-slate-200 text-slate-700 rounded-2xl text-xs font-bold hover:bg-slate-50 transition-all shadow-sm active:scale-95"
                        >
                            <Calendar className="h-4 w-4 text-brand-500" />
                            {dateRange}
                        </button>

                        <AnimatePresence>
                            {isDateMenuOpen && (
                                <>
                                    <div className="fixed inset-0 z-10" onClick={() => setIsDateMenuOpen(false)} />
                                    <motion.div
                                        initial={{ opacity: 0, y: 10, scale: 0.95 }}
                                        animate={{ opacity: 1, y: 0, scale: 1 }}
                                        exit={{ opacity: 0, y: 10, scale: 0.95 }}
                                        className="absolute right-0 mt-2 w-48 bg-white rounded-2xl shadow-2xl ring-1 ring-slate-100 p-2 z-20"
                                    >
                                        {['All Time', 'Today', 'Yesterday', 'Last 7 Days', 'This Month'].map((range) => (
                                            <button
                                                key={range}
                                                onClick={() => {
                                                    setDateRange(range);
                                                    setIsDateMenuOpen(false);
                                                }}
                                                className={cn(
                                                    "w-full text-left px-4 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all",
                                                    dateRange === range ? "bg-brand-50 text-brand-600" : "text-slate-500 hover:bg-slate-50"
                                                )}
                                            >
                                                {range}
                                            </button>
                                        ))}
                                    </motion.div>
                                </>
                            )}
                        </AnimatePresence>
                    </div>
                </div>
            </div>

            {/* Stats Overview */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                {stats.map((stat, i) => (
                    <Card key={i} className="p-5 border-none shadow-sm ring-1 ring-slate-100 bg-white group hover:ring-fuchsia-200 transition-all text-left">
                        <div className="flex items-center justify-between mb-4">
                            <div className={cn("p-2 rounded-xl", `bg-${stat.color}-50`)}>
                                <stat.icon className={cn("h-5 w-5", `text-${stat.color}-600`)} />
                            </div>
                            {stat.trend && (
                                <Badge variant="success" className="bg-brand-50 text-brand-600 border-none font-bold text-[10px]">
                                    {stat.trend}
                                </Badge>
                            )}
                        </div>
                        <div>
                            <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">{stat.label}</p>
                            <h3 className="text-2xl font-black text-slate-900">{stat.value}</h3>
                        </div>
                    </Card>
                ))}
            </div>

            {/* Pills: narrow this page (same page, just a filter) */}
            <nav data-testid="order-pills" className="flex flex-wrap items-center gap-2 px-1" aria-label="Order filters">
                {views.map((v) => {
                    const selected = status === v.id;
                    const count = pillCount(v.id);
                    return (
                        <button
                            key={v.id}
                            type="button"
                            data-testid={`order-pill-${v.id}`}
                            onClick={() => {
                                const next = new URLSearchParams(searchParams);
                                if (v.id === group) next.delete('view'); else next.set('view', v.id);
                                setSearchParams(next, { replace: true });
                                setPage(1);
                            }}
                            className={cn(
                                'px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2',
                                selected ? 'bg-fuchsia-600 text-white shadow-md shadow-fuchsia-100' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
                            )}
                        >
                            {v.label}
                            {count > 0 && (
                                <span className={cn('min-w-5 h-5 px-1.5 rounded-full text-[10px] font-black flex items-center justify-center', selected ? 'bg-white text-fuchsia-700' : 'bg-rose-500 text-white')}>
                                    {count}
                                </span>
                            )}
                        </button>
                    );
                })}
            </nav>

            {/* Orders Table Section */}
            <Card className="border-none shadow-2xl ring-1 ring-slate-100/50 bg-white rounded-xl overflow-hidden">
                <div className="p-6 border-b border-slate-50 flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="relative group flex-1 max-w-md">
                        <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-300 group-focus-within:text-fuchsia-500 transition-colors" />
                        <input
                            type="text"
                            placeholder="Search by Order ID, Customer, or Shop..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="w-full pl-11 pr-4 py-3 bg-slate-50 border-none rounded-2xl text-xs font-semibold outline-none focus:ring-2 focus:ring-fuchsia-500/10 transition-all"
                        />
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                        <div className="relative">
                            <select
                                value={sortBy}
                                onChange={(e) => setSortBy(e.target.value)}
                                className="pl-4 pr-9 py-2.5 bg-slate-50 border-none rounded-xl text-xs font-bold text-slate-700 outline-none focus:ring-2 focus:ring-fuchsia-500/10 transition-all appearance-none cursor-pointer"
                            >
                                <option value="newest">Newest first</option>
                                <option value="oldest">Oldest first</option>
                                <option value="amount-desc">Amount: High-Low</option>
                                <option value="amount-asc">Amount: Low-High</option>
                            </select>
                            <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
                        </div>
                        {status === 'processed' && (
                            <button
                                onClick={handleCSVExport}
                                disabled={isExporting}
                                className="flex items-center gap-2 px-4 py-2.5 bg-fuchsia-600 text-white rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-fuchsia-700 transition-all shadow-lg shadow-fuchsia-100 disabled:opacity-50"
                            >
                                <Download className={cn("h-3.5 w-3.5", isExporting && "animate-bounce")} />
                                {isExporting ? 'Exporting...' : 'Export CSV'}
                            </button>
                        )}
                    </div>
                </div>

                <div className="overflow-x-auto">
                    <table className="w-full text-left">
                        <thead>
                            <tr className="bg-slate-50/90 backdrop-blur-sm sticky top-0 z-10">
                                <th className="px-4 py-5 text-[10px] font-black text-slate-400 uppercase tracking-widest">Order Details</th>
                                <th className="px-4 py-5 text-[10px] font-black text-slate-400 uppercase tracking-widest">Customer</th>
                                <th className="px-4 py-5 text-[10px] font-black text-slate-400 uppercase tracking-widest">Seller</th>
                                <th className="px-4 py-5 text-[10px] font-black text-slate-400 uppercase tracking-widest">Status</th>
                                <th className="px-4 py-5 text-[10px] font-black text-slate-400 uppercase tracking-widest text-right">Amount</th>
                                <th className="px-4 py-5 text-[10px] font-black text-slate-400 uppercase tracking-widest text-right">Action</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-50">
                            {isLoading ? (
                                <tr>
                                    <td colSpan="6" className="px-4 py-20 text-center">
                                        <div className="flex justify-center flex-col items-center gap-2">
                                            <div className="h-8 w-8 border-4 border-fuchsia-600 border-t-transparent rounded-full animate-spin"></div>
                                            <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">Loading Orders...</p>
                                        </div>
                                    </td>
                                </tr>
                            ) : filteredOrders.length > 0 ? (
                                filteredOrders.map((order) => (
                                    <AdminOrderTableRow
                                        key={order.id}
                                        order={order}
                                        status={status}
                                        onNavigate={handleNavigate}
                                        onStatusUpdate={handleStatusUpdate}
                                        onApproveUpi={handleApproveUpi}
                                        onRejectUpi={handleRejectUpi}
                                    />
                                ))
                            ) : (
                                <tr>
                                    <td colSpan="6" className="px-4 py-20 text-center">
                                        <div className="flex flex-col items-center gap-4">
                                            <div className="h-20 w-20 bg-slate-50 rounded-full flex items-center justify-center">
                                                <Search className="h-10 w-10 text-slate-200" />
                                            </div>
                                            <div>
                                                <h4 className="text-lg font-black text-slate-300 uppercase tracking-tight">No Orders Found</h4>
                                                <p className="text-sm font-bold text-slate-300 mt-1">We couldn&apos;t find any orders matching your search.</p>
                                            </div>
                                        </div>
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>

                <div className="p-4 border-t border-slate-50">
                    <Pagination
                        page={page}
                        totalPages={Math.ceil(total / pageSize) || 1}
                        total={total}
                        pageSize={pageSize}
                        onPageChange={(p) => fetchOrders(p)}
                        onPageSizeChange={(newSize) => {
                            setPageSize(newSize);
                            setPage(1);
                        }}
                        loading={isLoading}
                    />
                </div>
            </Card>
        </div>
    );
};

export default OrdersList;
