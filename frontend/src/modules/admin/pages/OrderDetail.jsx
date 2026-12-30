import { useState, useEffect, useRef } from 'react';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { useSettings } from '@core/context/SettingsContext';
import { useParams, useNavigate } from 'react-router-dom';
import Card from '@shared/components/ui/Card';
import Badge from '@shared/components/ui/Badge';
import AdminLiveTrackingSection from '../components/orders/AdminLiveTrackingSection';
import OrderMoneySplit from '../components/orders/OrderMoneySplit';
import { joinAddressParts } from '../utils/orderMoney';
import AdminOrderOutcomeSection from '../components/orders/AdminOrderOutcomeSection';
import AdminShiprocketTrackingSection from '../components/orders/AdminShiprocketTrackingSection';
import { adminApi } from '../services/adminApi';
import { adminShippingApi } from '../services/api/shippingApi';
import { adminDeliveryApi } from '../services/api/deliveryApi';
import { adminOrdersApi } from '../services/api/ordersApi';
import {
    joinOrderRoom,
    leaveOrderRoom,
    onOrderStatusUpdate,
} from '@/core/services/orderSocket';
import { createSocketTokenReader } from '@core/utils/authStorage';
import { STORAGE_KEYS } from '@core/utils/storage';
import { getStatusOptions } from '@/shared/utils/orderStatus';
import { getCourierBookingView, isAwaitingConfirmation } from '@/shared/utils/courierBooking';
import { returnGroupOfOrder } from '@/shared/utils/adminOrderViews';
import {
    ChevronLeft,
    Box,
    Truck,
    Bike,
    User,
    Calendar,
    Clock,
    Printer,
    Mail,
    Phone,
    CreditCard,
    AlertCircle,
    Package,
    Navigation,
    Store,
    Info,
    MapPin,
    RotateCcw,
    Check,
    CheckCircle2,
    QrCode,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useToast } from '@shared/components/ui/Toast';

const money = (n) =>
    `₹${(Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

// Every charge that is really part of the total, so rows always add up to it.
const priceRows = (p = {}) =>
    [
        ['Subtotal', p.subtotal, 1],
        ['Delivery Fee', p.deliveryFee, 1],
        ['Platform Fee', p.platformFee, 1],
        ['GST', p.gst, 1],
        ['Tip', p.tip, 1],
        ['Discount', p.discount, -1],
    ].filter(([label, v]) => label === 'Subtotal' || Number(v) > 0);

// the same city / state / pincode is not written twice when the street address already contains it
const addressText = joinAddressParts;

const PAYMENT_MODE_LABEL = { COD: 'Cash on Delivery', CASH: 'Cash on Delivery', UPI_QR: 'UPI QR Code', ONLINE: 'Online (Razorpay)', WALLET: 'Wallet' };
const PAYMENT_STATUS_LABEL = {
    PAID: 'Paid', CASH_COLLECTED: 'Cash collected', PENDING: 'Pending', CREATED: 'Awaiting payment',
    AWAITING_VERIFICATION: 'Awaiting verification', REJECTED: 'Rejected', FAILED: 'Failed',
    REFUNDED: 'Refunded', COD_PENDING: 'Pay on delivery', completed: 'Paid',
};
import { COD_ADVANCE_STATUS_LABEL, getCodAdvance, keepAdvanceFlag } from "@/shared/utils/codAdvance";
const paymentModeLabel = (o) => PAYMENT_MODE_LABEL[o.paymentMode] || PAYMENT_MODE_LABEL[String(o.payment?.method || '').toUpperCase()] || o.paymentMode || o.payment?.method || '—';
const paymentStatusLabel = (o) => {
    const s = o.paymentStatus || o.payment?.status || 'PENDING';
    return PAYMENT_STATUS_LABEL[s] || String(s).replace(/_/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase());
};

const OrderDetail = () => {
    const { orderId } = useParams();
    const navigate = useNavigate();
    const { showToast } = useToast();
    const { settings } = useSettings();
    const [order, setOrder] = useState(null);
    const [isLoading, setIsLoading] = useState(true);
    const invoiceRef = useRef(null);

    // Shiprocket fulfillment action states
    const [isProcessingShiprocket, setIsProcessingShiprocket] = useState(false);
    const [courierCodAmount, setCourierCodAmount] = useState("");
    const [isReceivingCod, setIsReceivingCod] = useState(false);
    const [isFetchingLabel, setIsFetchingLabel] = useState(false);
    const [isManualStatusModalOpen, setIsManualStatusModalOpen] = useState(false);
    const [manualStatusData, setManualStatusData] = useState({
        status: 'IN_TRANSIT',
        remarks: '',
        location: '',
    });
    const [isSubmittingManualStatus, setIsSubmittingManualStatus] = useState(false);

    // Manual Rider Assignment states (Auto-Escalation resolution)
    const [isAssignRiderModalOpen, setIsAssignRiderModalOpen] = useState(false);
    const [availableRiders, setAvailableRiders] = useState([]);
    const [isLoadingRiders, setIsLoadingRiders] = useState(false);
    const [selectedRiderId, setSelectedRiderId] = useState('');
    const [isAssigningRider, setIsAssigningRider] = useState(false);

    const handleOpenAssignRiderModal = async () => {
        setIsAssignRiderModalOpen(true);
        setIsLoadingRiders(true);
        try {
            const res = await adminDeliveryApi.getDeliveryPartners({ verified: 'true', limit: 100 });
            const items = res.data?.data?.items || res.data?.result?.items || res.data?.items || [];
            setAvailableRiders(items);
            if (items.length > 0 && !selectedRiderId) {
                setSelectedRiderId(items[0]._id);
            }
        } catch (err) {
            showToast(err.response?.data?.message || "Failed to fetch delivery partners", "error");
        } finally {
            setIsLoadingRiders(false);
        }
    };

    const handleAssignRiderSubmit = async (e) => {
        e.preventDefault();
        if (!selectedRiderId) {
            showToast("Please select a delivery partner", "error");
            return;
        }
        try {
            setIsAssigningRider(true);
            const targetId = order._id || order.orderId;
            const res = await adminOrdersApi.updateOrderStatus(targetId, {
                deliveryBoyId: selectedRiderId,
            });
            if (res.data?.success) {
                showToast(res.data.message || "Delivery partner assigned successfully", "success");
                setIsAssignRiderModalOpen(false);
                fetchDetail();
            }
        } catch (err) {
            showToast(err.response?.data?.message || "Failed to assign delivery partner", "error");
        } finally {
            setIsAssigningRider(false);
        }
    };

    const handleProcessShiprocket = async () => {
        try {
            setIsProcessingShiprocket(true);
            // One call re-runs every courier step still missing (shipment, AWB, pickup, label).
            const res = await adminShippingApi.fulfillShiprocketOrder(orderId);
            if (res.data?.success) {
                const result = res.data.result || {};
                const reason = result.errors?.awb || result.errors?.pickup || result.errors?.label;
                showToast(
                    result.complete || !reason ? (res.data.message || "Courier booking updated") : `Courier booking is not finished: ${reason}`,
                    result.complete ? "success" : "warning",
                );
                fetchDetail();
            }
        } catch (error) {
            showToast(error.response?.data?.message || "Failed to book the courier", "error");
        } finally {
            setIsProcessingShiprocket(false);
        }
    };

    // The courier (Shiprocket) paid the cash of a COD order into the bank: record it so the admin wallet gets it.
    const handleReceiveCourierCod = async (pending) => {
        const amount = courierCodAmount === "" ? pending : Number(courierCodAmount);
        if (!(amount > 0) || amount > pending) {
            showToast(`Enter an amount between ₹1 and ₹${pending}`, "error");
            return;
        }
        try {
            setIsReceivingCod(true);
            const res = await adminShippingApi.receiveCourierCod(orderId, { amount });
            if (res.data?.success) {
                showToast(`₹${amount} received from the courier`, "success");
                setCourierCodAmount("");
                fetchDetail();
            }
        } catch (error) {
            showToast(error.response?.data?.message || "Could not record the courier cash", "error");
        } finally {
            setIsReceivingCod(false);
        }
    };

    const handleDownloadLabel = async () => {
        try {
            setIsFetchingLabel(true);
            const res = await adminShippingApi.getShiprocketLabel(orderId);
            if (res.data?.success && res.data.result?.labelUrl) {
                window.open(res.data.result.labelUrl, "_blank");
                showToast("Opening shipping label", "success");
            } else {
                showToast("Label URL not available yet", "error");
            }
        } catch (error) {
            showToast(error.response?.data?.message || "Failed to generate label", "error");
        } finally {
            setIsFetchingLabel(false);
        }
    };

    const handleSubmitManualStatus = async (e) => {
        e.preventDefault();
        try {
            setIsSubmittingManualStatus(true);
            const res = await adminShippingApi.updateShiprocketManualStatus(orderId, manualStatusData);
            if (res.data?.success) {
                showToast(res.data.message || "Shiprocket status updated", "success");
                setIsManualStatusModalOpen(false);
                fetchDetail();
            }
        } catch (error) {
            showToast(error.response?.data?.message || "Failed to update status", "error");
        } finally {
            setIsSubmittingManualStatus(false);
        }
    };

    const fetchDetail = async () => {
        setIsLoading(true);
        try {
            const response = await adminApi.getOrderDetails(orderId);
            if (response.data.success) {
                setOrder(response.data.result);
            }
        } catch (error) {
            showToast("Failed to load order details", "error");
        } finally {
            setIsLoading(false);
        }
    };

    const handleStatusUpdate = async (newStatus, overrideReasonRequired = false) => {
        try {
            const payload = { status: newStatus };
            if (overrideReasonRequired) {
                // Local deliveries are completed by the rider (customer OTP). Admin can force it, knowingly.
                const reason = window.prompt('The rider normally completes this step with the customer OTP.\nWhy are you overriding it?');
                if (!reason || !reason.trim()) return; // controlled <select> snaps back to the real status
                payload.overrideReason = reason.trim();
            }
            if (newStatus === "cancelled") Object.assign(payload, keepAdvanceFlag(order));
            await adminApi.updateOrderStatus(orderId, payload);
            showToast(`Order status updated to ${newStatus}`, "success");
            fetchDetail(); // Refresh data
        } catch (error) {
            console.error("Failed to update status:", error);
            showToast(error.response?.data?.message || error.message || "Failed to update status", "error");
        }
    };

    const handleApproveUpi = async () => {
        try {
            const targetId = order._id || orderId;
            await adminApi.approveUpiPayment(targetId, { utrNumber: order.utrNumber });
            showToast(`Order #${order.orderId || orderId} UPI payment verified & approved!`, "success");
            fetchDetail();
        } catch (error) {
            console.error("Failed to approve UPI payment:", error);
            showToast(error.response?.data?.message || "Failed to approve payment", "error");
        }
    };

    const handleRejectUpi = async () => {
        const reason = window.prompt("Enter rejection reason (e.g. UTR not found in bank statement, amount mismatch):", "UTR not found in bank statement");
        if (reason === null) return;
        try {
            const targetId = order._id || orderId;
            await adminApi.rejectUpiPayment(targetId, { reason });
            showToast(`Order #${order.orderId || orderId} payment rejected`, "info");
            fetchDetail();
        } catch (error) {
            console.error("Failed to reject UPI payment:", error);
            showToast(error.response?.data?.message || "Failed to reject payment", "error");
        }
    };

    useEffect(() => {
        if (!orderId) return;
        fetchDetail();

        const getToken = createSocketTokenReader(STORAGE_KEYS.AUTH_ADMIN);
        joinOrderRoom(orderId, getToken);

        const offStatus = onOrderStatusUpdate(getToken, (payload) => {
            const pId = String(payload?.orderId || "").toUpperCase();
            const oId = String(orderId || "").toUpperCase();
            if (pId === oId || pId.endsWith(oId) || oId.endsWith(pId)) {
                setOrder((prev) => {
                    if (!prev) return prev;
                    return {
                        ...prev,
                        ...(payload.status && { status: payload.status }),
                        ...(payload.workflowStatus && { workflowStatus: payload.workflowStatus }),
                        ...(payload.shiprocket && {
                            shiprocket: {
                                ...(prev.shiprocket || {}),
                                ...payload.shiprocket,
                            },
                        }),
                    };
                });
                fetchDetail();
            }
        });

        return () => {
            offStatus();
            leaveOrderRoom(orderId, getToken);
        };
    }, [orderId]);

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
        switch (status.toLowerCase()) {
            case 'pending': return 'bg-amber-100 text-amber-600 border-amber-200';
            case 'confirmed': return 'bg-brand-100 text-brand-600 border-brand-200';
            case 'packed': return 'bg-brand-100 text-brand-600 border-brand-200';
            case 'out_for_delivery': return 'bg-purple-100 text-purple-600 border-purple-200';
            case 'delivered': return 'bg-brand-100 text-brand-600 border-brand-200';
            case 'cancelled': return 'bg-rose-100 text-rose-600 border-rose-200';
            case 'returned': return 'bg-purple-50 text-purple-700 border-purple-200';
            default: return 'bg-slate-100 text-slate-600 border-slate-200';
        }
    };

    const copyToClipboard = (text, label) => {
        if (!text) return;
        navigator.clipboard.writeText(text);
        showToast(`${label} copied to internal clipboard`, 'success');
    };

    const handlePrintInvoice = async () => {
        const element = invoiceRef.current;
        if (!element) return;
        
        showToast("Generating PDF Invoice...", "info");
        
        try {
            const canvas = await html2canvas(element, {
                scale: 2,
                useCORS: true,
                logging: false,
                allowTaint: true,
                backgroundColor: "#ffffff",
                onclone: (clonedDoc) => {
                    // Forcefully remove any elements or styles that might use oklch
                    // html2canvas crashes when it encounters oklch color functions in stylesheets
                    const styleSheets = clonedDoc.styleSheets;
                    for (let i = 0; i < styleSheets.length; i++) {
                        try {
                            const rules = styleSheets[i].cssRules || styleSheets[i].rules;
                            for (let j = rules.length - 1; j >= 0; j--) {
                                if (rules[j].cssText && rules[j].cssText.includes('oklch')) {
                                    styleSheets[i].deleteRule(j);
                                }
                            }
                        } catch (e) {
                            // Skip cross-origin stylesheets that we can't access
                        }
                    }
                    
                    // Also explicitly reset root variables just in case
                    const style = clonedDoc.createElement('style');
                    style.innerHTML = `
                        :root {
                            --primary: var(--primary) !important;
                            --secondary: #64748b !important;
                            --background: #ffffff !important;
                            --foreground: #0f172a !important;
                        }
                    `;
                    clonedDoc.head.appendChild(style);
                }
            });
            const imgData = canvas.toDataURL('image/png');
            const pdf = new jsPDF('p', 'mm', 'a4');
            const pdfWidth = pdf.internal.pageSize.getWidth();
            const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
            
            pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, pdfHeight);
            pdf.save(`Invoice_${order.orderId}.pdf`);
            showToast("Invoice downloaded successfully", "success");
        } catch (error) {
            console.error("PDF generation failed:", error);
            showToast("Failed to generate PDF", "error");
        }
    };

    if (isLoading) {
        return (
            <div className="min-h-[400px] flex flex-col items-center justify-center gap-4">
                <div className="h-12 w-12 border-4 border-fuchsia-600 border-t-transparent rounded-full animate-spin"></div>
                <p className="text-xs font-black text-slate-400 uppercase tracking-[4px]">Accessing Intelligence...</p>
            </div>
        );
    }

    if (!order) {
        return (
            <div className="min-h-[400px] flex flex-col items-center justify-center gap-4 text-center p-8">
                <AlertCircle className="h-16 w-16 text-rose-200" />
                <h2 className="text-xl font-black text-slate-900 uppercase">Order Node Not Found</h2>
                <button onClick={() => navigate(-1)} className="ds-btn ds-btn-md bg-slate-900 text-white mt-4">Return to List</button>
            </div>
        );
    }

    return (
        <div className="ds-section-spacing animate-in fade-in slide-in-from-bottom-4 duration-700 pb-12">
            {/* Control Bar */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 px-1">
                <div className="flex items-center gap-4">
                    <button
                        onClick={() => navigate(-1)}
                        className="p-3 bg-white ring-1 ring-slate-200 rounded-2xl hover:bg-slate-50 transition-all text-slate-400 group"
                    >
                        <ChevronLeft className="h-5 w-5 group-hover:-translate-x-1 transition-transform" />
                    </button>
                    <div>
                        <div className="flex items-center gap-3">
                            <h1 className="text-2xl font-black text-slate-900 uppercase tracking-tight">Order #{order.orderId}</h1>
                            {order.returnStatus && order.returnStatus !== 'none' ? (
                                // A return lives on the Returns pages: this badge opens it there.
                                <button
                                    type="button"
                                    data-testid="open-in-returns"
                                    title="Open in Returns"
                                    onClick={() => navigate(`/admin/returns/${returnGroupOfOrder(order)}`)}
                                    className={cn(
                                        "px-3 py-1.5 rounded-xl font-black uppercase tracking-widest border shadow-xs flex items-center gap-1.5 cursor-pointer select-none text-[10px] hover:brightness-95",
                                        getReturnDisplayInfo(order.returnStatus).style
                                    )}
                                >
                                    <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                                    <span>{getReturnDisplayInfo(order.returnStatus).label}</span>
                                    <span className="normal-case tracking-normal font-bold opacity-70">· view in Returns →</span>
                                </button>
                            ) : (
                                <div className="relative inline-block w-44">
                                {(() => {
                                    // Same dropdown rules as the orders list and seller panel (shared helper).
                                    const options = getStatusOptions(order, 'admin');
                                    const locked = options.length <= 1;
                                    return (
                                        <select
                                            value={options[0].value}
                                            disabled={locked}
                                            onChange={(e) => {
                                                const picked = options.find((o) => o.value === e.target.value);
                                                handleStatusUpdate(e.target.value, picked?.overrideReasonRequired);
                                            }}
                                            className={cn(
                                                "w-full text-[10px] pl-3 pr-8 py-1.5 rounded-xl font-black uppercase tracking-widest border appearance-none transition-all outline-none shadow-sm",
                                                locked ? "cursor-default opacity-80" : "cursor-pointer focus:ring-2 focus:ring-offset-1",
                                                getStatusStyles(options[0].value)
                                            )}
                                        >
                                            {options.map((opt) => (
                                                <option key={opt.value} value={opt.value}>{opt.label}</option>
                                            ))}
                                        </select>
                                    );
                                })()}
                                <Info className="absolute right-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 pointer-events-none opacity-60" />
                            </div>
                        )}
                        </div>
                        <p className="text-[11px] font-bold text-slate-400 mt-1 uppercase tracking-widest flex items-center gap-2">
                            <Calendar className="h-3.5 w-3.5" />
                            {new Date(order.createdAt).toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' })} • <Clock className="h-3.5 w-3.5 ml-1" /> {new Date(order.createdAt).toLocaleTimeString()}
                        </p>
                    </div>
                </div>
                <div className="flex items-center gap-3">
                    <button 
                        onClick={handlePrintInvoice}
                        className="flex items-center gap-2 px-5 py-3 bg-white ring-1 ring-slate-200 text-slate-700 rounded-2xl text-[10px] font-black uppercase tracking-widest hover:bg-slate-50 transition-all shadow-sm"
                    >
                        <Printer className="h-4 w-4 text-slate-400" />
                        Print Invoice
                    </button>
                </div>

            </div>

            {/* ── Tracking Pipeline Section (Shiprocket vs Local In-House) ── */}
            {['delivered', 'cancelled'].includes(String(order.status || '').toLowerCase()) ? (
                <AdminOrderOutcomeSection order={order} />
            ) : order.fulfillmentType === "SHIPROCKET" ? (
                <AdminShiprocketTrackingSection orderId={orderId} order={order} />
            ) : (
                <AdminLiveTrackingSection orderId={orderId} order={order} />
            )}

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Left Column */}
                <div className="lg:col-span-2 space-y-6">
                    {/* Items Section */}
                    <Card className="border-none shadow-xl ring-1 ring-slate-100 bg-white rounded-xl overflow-hidden">
                        <div className="p-6 border-b border-slate-50 bg-slate-50/30 flex items-center justify-between">
                            <h3 className="text-sm font-black text-slate-900 uppercase tracking-widest flex items-center gap-3">
                                <Box className="h-4 w-4 text-brand-500" />
                                Items in Order
                            </h3>
                            <Badge className="bg-brand-50 text-brand-700 border-none text-[9px] font-black">{order.items.length} ITEMS</Badge>
                        </div>
                        <div className="p-0 overflow-x-auto">
                            <table className="w-full text-left border-collapse">
                                <thead>
                                    <tr className="bg-slate-50/50">
                                        <th className="px-6 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Product Node</th>
                                        <th className="px-6 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest text-center">Unit Price</th>
                                        <th className="px-6 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest text-center">Qty</th>
                                        <th className="px-6 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest text-right">Aggregate</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-50">
                                    {order.items.map((item) => (
                                        <tr key={item._id} className="group hover:bg-slate-50/30 transition-all">
                                            <td className="px-6 py-5">
                                                <div className="flex items-center gap-4">
                                                    <div className="h-14 w-14 bg-slate-50 rounded-2xl flex items-center justify-center ds-h1 shadow-inner border border-slate-100 group-hover:scale-110 transition-transform overflow-hidden">
                                                        {item.image ? (
                                                            <img src={item.image} alt="" className="w-full h-full object-cover" />
                                                        ) : (
                                                            <Package className="h-6 w-6 text-slate-200" />
                                                        )}
                                                    </div>
                                                    <div>
                                                        <h4 className="text-sm font-black text-slate-900">{item.name}</h4>
                                                        {item.variantName && <p className="text-xs font-bold text-brand-600 mt-0.5" data-testid="order-item-variant">{item.variantName}</p>}
                                                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-1">ID: {item.product?._id || item.product}</p>
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="px-6 py-5 text-center text-sm font-bold text-slate-600">₹{item.price}</td>
                                            <td className="px-6 py-5 text-center">
                                                <span className="bg-slate-100 px-3 py-1 rounded-lg text-xs font-black text-slate-700">x{item.quantity}</span>
                                            </td>
                                            <td className="px-6 py-5 text-right text-sm font-black text-slate-900">₹{item.price * item.quantity}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        {/* Kit Add-On Items */}
                        {order.kitAddons && order.kitAddons.length > 0 && (
                            <div className="px-6 py-4 bg-brand-50/50 border-t border-brand-100">
                                <h4 className="text-[10px] font-black text-brand-600 uppercase tracking-widest mb-3 flex items-center gap-2">
                                    <Package className="h-3.5 w-3.5" />
                                    Kit Add-On Items
                                </h4>
                                <div className="space-y-2">
                                    {order.kitAddons.map((addon, idx) => (
                                        <div key={idx} className="flex items-center gap-3 bg-white rounded-xl p-3 border border-brand-100">
                                            <div className="h-10 w-10 rounded-lg overflow-hidden flex-shrink-0 border border-brand-100 bg-brand-50">
                                                {addon.image ? (
                                                    <img src={addon.image} alt={addon.name} className="w-full h-full object-cover" />
                                                ) : (
                                                    <div className="w-full h-full flex items-center justify-center">
                                                        <Package className="h-4 w-4 text-brand-300" />
                                                    </div>
                                                )}
                                            </div>
                                            <div className="flex-1 min-w-0">
                                                <span className="text-sm font-black text-slate-900">{addon.name}</span>
                                                <span className="text-xs font-medium text-slate-400 ml-2">{addon.unit}</span>
                                            </div>
                                            <span className="bg-brand-100 px-2.5 py-1 rounded-lg text-xs font-black text-brand-700">×{addon.quantity}</span>
                                            <span className="text-sm font-black text-slate-900 min-w-[60px] text-right">₹{addon.subtotal || addon.quantity * addon.price}</span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                        <div className="p-4 bg-slate-50/50 flex flex-col items-end gap-3 text-right">
                            {priceRows(order.pricing).map(([label, v, sign]) => (
                                <div key={label} className="flex items-center justify-between w-full max-w-[240px]">
                                    <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{label}</span>
                                    <span className={`text-sm font-bold ${sign < 0 ? 'text-emerald-600' : 'text-slate-700'}`}>
                                        {sign < 0 ? '− ' : ''}{money(v)}
                                    </span>
                                </div>
                            ))}
                            <div className="h-px w-full max-w-[240px] bg-slate-200 my-2" />
                            <div className="flex items-center justify-between w-full max-w-[240px]">
                                <span className="text-xs font-black text-slate-900 uppercase tracking-tight">Total Payable</span>
                                <span className="text-2xl font-black text-fuchsia-600">{money(order.pricing?.total)}</span>
                            </div>
                        </div>
                    </Card>

                    {/* Who gets what: customer, seller, platform */}
                    <OrderMoneySplit order={order} />

                    {/* Shop Details */}
                    <Card className="border-none shadow-xl ring-1 ring-slate-100 bg-white rounded-2xl p-6">
                        <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-6 flex items-center gap-2">
                            <Store className="h-4 w-4" />
                            Shop Information
                        </h4>
                        <div className="flex items-center gap-4">
                            <div className="h-16 w-16 bg-brand-50 rounded-2xl flex items-center justify-center ds-h2 font-black text-brand-600 uppercase">
                                {order.seller?.shopName?.[0] || 'S'}
                            </div>
                            <div className="text-left">
                                <h3 className="text-lg font-black text-slate-900 leading-tight">{order.seller?.shopName || 'Unknown Shop'}</h3>
                                {order.seller?.name && (
                                    <p className="text-[10px] font-bold text-slate-400 mt-1 uppercase tracking-widest">Owner: {order.seller.name}</p>
                                )}
                                {order.seller?.phone && (
                                    <p className="text-[10px] font-bold text-slate-400 mt-1">{order.seller.phone}</p>
                                )}
                            </div>
                        </div>
                    </Card>

                    {/* Logistical Nodes */}
                    <Card className="border-none shadow-xl ring-1 ring-slate-100 bg-white rounded-xl p-6">
                        <h3 className="text-sm font-black text-slate-900 uppercase tracking-widest mb-8 flex items-center gap-3">
                            <Navigation className="h-4 w-4 text-brand-500" />
                            Order Status
                        </h3>
                        <div className="space-y-6 relative ml-4">
                            <div className="absolute top-0 bottom-0 left-[7.5px] w-0.5 bg-slate-100" />
                            <div className="flex gap-6 relative">
                                <div className="h-4 w-4 rounded-full ring-4 ring-white z-10 mt-1 bg-brand-500 shadow-lg shadow-brand-200" />
                                <div className="flex-1 pb-4">
                                    <div className="flex items-center justify-between mb-1">
                                        <h4 className="text-xs font-black uppercase tracking-tight text-slate-900">
                                            {String(order.status || '').replace(/_/g, ' ')}
                                        </h4>
                                    </div>
                                    {(order.deliveredAt || order.updatedAt) && (
                                        <p className="text-[11px] font-bold text-slate-400 leading-relaxed">
                                            {order.status === 'delivered' && order.deliveredAt ? 'Delivered on ' : 'Last updated '}
                                            {new Date(order.deliveredAt && order.status === 'delivered' ? order.deliveredAt : order.updatedAt).toLocaleString('en-IN')}
                                        </p>
                                    )}
                                </div>
                            </div>
                        </div>
                    </Card>
                </div>

                {/* Right Column */}
                <div className="space-y-6">
                    {/* Customer Node */}
                    <Card className="border-none shadow-xl ring-1 ring-slate-100 bg-white rounded-2xl p-6">
                        <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-6 flex items-center gap-2">
                            <User className="h-4 w-4" />
                            Customer Information
                        </h4>
                        <div className="flex items-center gap-4">
                            <div className="h-16 w-16 rounded-2xl bg-slate-100 flex items-center justify-center text-xl font-black text-slate-500 uppercase">
                                {order.customer?.name?.[0] || <User className="h-6 w-6" />}
                            </div>
                            <div className="text-left">
                                <h3 className="text-lg font-black text-slate-900 leading-tight">
                                    {order.customer?.name}
                                </h3>
                            </div>
                        </div>
                        <div className="space-y-6 text-left mt-6">
                            <div className="flex flex-col gap-2">
                                {order.customer?.email && (
                                    <span className="text-[10px] font-bold text-slate-400 flex items-center gap-3">
                                        <Mail className="h-3.5 w-3.5" /> {order.customer.email}
                                    </span>
                                )}
                                {order.customer?.phone && (
                                    <span className="text-[10px] font-bold text-slate-400 flex items-center gap-3">
                                        <Phone className="h-3.5 w-3.5" /> {order.customer.phone}
                                    </span>
                                )}
                            </div>
                            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-100">
                                <div className="flex items-center justify-between gap-2 mb-1">
                                    <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                                        Delivery Address
                                    </span>
                                    {order?.address?.location &&
                                        typeof order.address.location.lat === "number" &&
                                        typeof order.address.location.lng === "number" && (
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    const { lat, lng } = order.address.location;
                                                    window.open(
                                                        `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`,
                                                        "_blank",
                                                    );
                                                }}
                                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold text-primary hover:bg-primary/5 transition-colors"
                                            >
                                                <MapPin className="h-3 w-3" />
                                                Open in Maps
                                            </button>
                                        )}
                                </div>
                                <p className="text-xs font-bold text-slate-600 leading-relaxed">
                                    {addressText(order.address) || 'No address on this order'}
                                </p>
                            </div>
                            {order.address?.type === "Other" &&
                                (order.address?.name || order.address?.phone) && (
                                    <div className="p-4 bg-brand-50 rounded-2xl border border-brand-100 space-y-2">
                                        <div className="flex items-center justify-between gap-2 mb-1">
                                            <span className="text-[10px] font-black text-brand-700 uppercase tracking-widest">
                                                Recipient (Order For Someone Else)
                                            </span>
                                        </div>
                                        <p className="text-xs font-black text-slate-800">
                                            {order.address?.name}
                                        </p>
                                        {order.address?.phone && (
                                            <p className="text-[11px] font-bold text-brand-700 flex items-center gap-2">
                                                <Phone className="h-3.5 w-3.5" />
                                                {order.address.phone}
                                            </p>
                                        )}
                                    </div>
                                )}
                        </div>
                    </Card>

                    {/* Logistical Channel: Local Rider vs Shiprocket */}
                    {order.fulfillmentType === "SHIPROCKET" ? (
                        <Card className="border-none shadow-xl ring-1 ring-blue-100 bg-white rounded-xl p-6 text-left space-y-4">
                            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                                <div>
                                    <div className="flex items-center gap-2">
                                        <Truck className="h-4 w-4 text-blue-600" />
                                        <h4 className="text-xs font-black text-slate-900 uppercase tracking-wider">
                                            Shiprocket Courier Fulfillment
                                        </h4>
                                    </div>
                                    <p className="text-[10px] text-slate-400 font-medium mt-0.5">
                                        Out-of-reach Pan-India Courier Order
                                    </p>
                                    {order.shiprocket?.simulated && (
                                        <p
                                            data-testid="courier-simulated-badge"
                                            className="mt-1.5 inline-block text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded bg-fuchsia-100 text-fuchsia-800 border border-fuchsia-200"
                                        >
                                            Test mode - no real courier booked
                                        </p>
                                    )}
                                </div>
                                <span className={`text-[9px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full ${
                                    order.shiprocket?.currentStatus === "DELIVERED"
                                        ? "bg-emerald-100 text-emerald-800"
                                        : order.shiprocket?.currentStatus === "AWB_ASSIGNED" || order.shiprocket?.currentStatus === "IN_TRANSIT"
                                        ? "bg-blue-100 text-blue-800"
                                        : "bg-amber-100 text-amber-800"
                                }`}>
                                    {order.shiprocket?.currentStatus || "PENDING SHIPMENT"}
                                </span>
                            </div>

                            {/* Details Grid */}
                            <div className="grid grid-cols-2 gap-3 text-xs">
                                <div className="bg-slate-50 p-3 rounded-xl border border-slate-100">
                                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block">AWB Code</span>
                                    <div className="flex items-center gap-2 mt-1">
                                        <span className="font-mono font-black text-slate-900 text-sm">
                                            {order.shiprocket?.awb || "—"}
                                        </span>
                                        {order.shiprocket?.awb && (
                                            <button
                                                onClick={() => copyToClipboard(order.shiprocket.awb, "AWB Code")}
                                                className="text-[10px] text-blue-600 hover:underline font-bold"
                                            >
                                                Copy
                                            </button>
                                        )}
                                    </div>
                                </div>

                                <div className="bg-slate-50 p-3 rounded-xl border border-slate-100">
                                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block">Courier Partner</span>
                                    <span className="font-black text-slate-800 text-xs mt-1 block">
                                        {order.shiprocket?.courierName || "Pending Assignment"}
                                    </span>
                                </div>

                                {!["delivered", "cancelled"].includes(String(order.status || "").toLowerCase()) && (order.shiprocket?.etd || order.deliveryEstimate) && (
                                <div className="bg-slate-50 p-3 rounded-xl border border-slate-100">
                                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block">Delivery Estimate</span>
                                    <span className="font-bold text-slate-700 text-xs mt-1 block">
                                        {order.shiprocket?.etd || order.deliveryEstimate}
                                    </span>
                                </div>
                                )}

                                <div className="bg-slate-50 p-3 rounded-xl border border-slate-100">
                                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block">Shipment ID</span>
                                    <span className="font-mono font-bold text-slate-700 text-xs mt-1 block truncate">
                                        {order.shiprocket?.shipmentId || "—"}
                                    </span>
                                </div>
                            </div>

                            {/* Courier booking: one status line + one booking button (see courierBooking.js) */}
                            {(() => {
                                const booking = getCourierBookingView(order);
                                if (!booking || booking.kind === "CLOSED") return null;
                                const toneClass = {
                                    success: "text-emerald-700 bg-emerald-50 border-emerald-100",
                                    warning: "text-amber-800 bg-amber-50 border-amber-100",
                                    info: "text-blue-800 bg-blue-50 border-blue-100",
                                }[booking.tone] || "text-slate-700 bg-slate-50 border-slate-100";
                                return (
                                    <>
                                        {booking.message && (
                                            <p className={`text-[11px] font-bold border rounded-xl px-3 py-2 ${toneClass}`}>
                                                {booking.message}
                                            </p>
                                        )}
                                        <div className="pt-2 flex flex-wrap gap-2">
                                            {booking.showBookButton && (
                                                <button
                                                    type="button"
                                                    onClick={handleProcessShiprocket}
                                                    disabled={isProcessingShiprocket}
                                                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-blue-600 text-white rounded-xl text-xs font-bold hover:bg-blue-700 transition disabled:opacity-50 cursor-pointer"
                                                >
                                                    <Package size={14} />
                                                    <span>{isProcessingShiprocket ? "Booking courier..." : booking.bookLabel}</span>
                                                </button>
                                            )}

                                            {booking.showPrintLabel && (
                                                <button
                                                    type="button"
                                                    onClick={handleDownloadLabel}
                                                    disabled={isFetchingLabel}
                                                    className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-800 text-white rounded-xl text-xs font-bold hover:bg-slate-900 transition disabled:opacity-50 cursor-pointer"
                                                >
                                                    <Printer size={14} />
                                                    <span>Print Label</span>
                                                </button>
                                            )}

                                            {booking.kind !== "AWAITING_CONFIRMATION" && (
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setManualStatusData({
                                                        status: order.shiprocket?.currentStatus || "IN_TRANSIT",
                                                        remarks: "",
                                                        location: order.address?.city || "",
                                                    });
                                                    setIsManualStatusModalOpen(true);
                                                }}
                                                className="px-3 py-2 border border-slate-200 text-slate-700 rounded-xl text-xs font-bold hover:bg-slate-50 transition cursor-pointer"
                                            >
                                                Manual Status Update
                                            </button>
                                            )}
                                        </div>
                                    </>
                                );
                            })()}

                            {/* Courier cash on delivery: the courier holds the cash until it pays it to the bank */}
                            {order.paymentMode === "COD" && Number(order.paymentBreakdown?.codCollectedAmount || 0) > 0 && (() => {
                                const pending = Number(order.paymentBreakdown?.codPendingAmount || 0);
                                const received = Number(order.paymentBreakdown?.codRemittedAmount || 0);
                                return (
                                    <div data-testid="courier-cod-box" className="p-3 rounded-xl border border-amber-200 bg-amber-50/60 space-y-2">
                                        <p className="text-[10px] font-black text-amber-800 uppercase tracking-widest">Courier cash (COD)</p>
                                        <p className="text-xs text-slate-700">
                                            Received from courier: <b>₹{received.toLocaleString("en-IN")}</b> &middot; Still with courier: <b data-testid="courier-cod-pending">₹{pending.toLocaleString("en-IN")}</b>
                                        </p>
                                        {pending > 0 ? (
                                            <div className="flex gap-2">
                                                <input
                                                    type="number"
                                                    min="1"
                                                    max={pending}
                                                    value={courierCodAmount}
                                                    onChange={(e) => setCourierCodAmount(e.target.value)}
                                                    placeholder={`${pending}`}
                                                    data-testid="courier-cod-amount"
                                                    className="w-28 px-2 py-1.5 border border-slate-200 rounded-lg text-xs bg-white"
                                                />
                                                <button
                                                    type="button"
                                                    onClick={() => handleReceiveCourierCod(pending)}
                                                    disabled={isReceivingCod}
                                                    data-testid="courier-cod-receive"
                                                    className="flex-1 px-3 py-1.5 bg-amber-600 text-white rounded-lg text-xs font-bold hover:bg-amber-700 disabled:opacity-50"
                                                >
                                                    {isReceivingCod ? "Saving..." : "Courier cash received"}
                                                </button>
                                            </div>
                                        ) : (
                                            <p className="text-[11px] font-bold text-emerald-700">All cash received from the courier.</p>
                                        )}
                                    </div>
                                );
                            })()}

                            {/* History Timeline if exists */}
                            {Array.isArray(order.shiprocket?.history) && order.shiprocket.history.length > 0 && (
                                <div className="pt-3 border-t border-slate-100">
                                    <h5 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">
                                        Shipment Event History
                                    </h5>
                                    <div className="space-y-2 max-h-36 overflow-y-auto pr-1">
                                        {order.shiprocket.history.slice().reverse().map((ev, idx) => (
                                            <div key={idx} className="text-xs bg-slate-50 p-2 rounded-lg border border-slate-100/80 flex items-start justify-between gap-2">
                                                <div>
                                                    <span className="font-bold text-slate-800">{ev.status}</span>
                                                    {ev.location && <span className="text-slate-500"> • {ev.location}</span>}
                                                    {ev.remarks && <p className="text-[11px] text-slate-500 mt-0.5">{ev.remarks}</p>}
                                                </div>
                                                <div className="text-right flex-shrink-0">
                                                    <span className="text-[10px] text-slate-400">
                                                        {new Date(ev.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                                    </span>
                                                    <span className="block text-[9px] uppercase font-bold text-slate-400">
                                                        {ev.source || "api"}
                                                    </span>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </Card>
                    ) : (
                        /* Rider Section for In-House Local Orders */
                        <Card className="border-none shadow-xl ring-1 ring-slate-100 bg-white rounded-xl p-6 text-left">
                            <div className="flex flex-col gap-4">
                                <div className="flex items-center justify-between">
                                    <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest flex items-center gap-2">
                                        <Bike className="h-3.5 w-3.5 text-emerald-600" /> In-House Delivery Boy (Local)
                                    </h4>
                                    <Badge 
                                        variant={order.deliveryBoy ? "success" : (order.deliverySearchMeta?.escalated ? "destructive" : "secondary")} 
                                        className="text-[8px] font-black uppercase tracking-widest"
                                    >
                                        {order.deliveryBoy ? "ASSIGNED" : (order.deliverySearchMeta?.escalated ? "ESCALATED" : "UNASSIGNED")}
                                    </Badge>
                                </div>

                                {order.deliverySearchMeta?.escalated && !order.deliveryBoy && (
                                    <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 text-xs font-semibold flex items-start gap-2">
                                        <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                                        <div>
                                            <span className="font-bold">Auto-Escalation Active:</span> Automated rider search expired. Manual assignment required.
                                        </div>
                                    </div>
                                )}

                                <div className="flex items-center gap-3 mt-1">
                                    <div className="h-10 w-10 bg-slate-50 border border-slate-100 rounded-xl flex items-center justify-center text-slate-300 overflow-hidden">
                                        {order.deliveryBoy ? (
                                            <div className="h-full w-full flex items-center justify-center font-black text-slate-400 bg-brand-50 ds-h3">{order.deliveryBoy.name.charAt(0)}</div>
                                        ) : (
                                            <User className="h-5 w-5" />
                                        )}
                                    </div>
                                    <div>
                                        <h5 className="text-sm font-black text-slate-900">{order.deliveryBoy?.name || "Pending Rider Assignment"}</h5>
                                        <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">CONTACT: {order.deliveryBoy?.phone || "N/A"}</p>
                                    </div>
                                </div>

                                {isAwaitingConfirmation(order) && (
                                    <p data-testid="rider-confirm-first" className="mt-2 text-[11px] font-bold border rounded-xl px-3 py-2 text-blue-800 bg-blue-50 border-blue-100">
                                        This order is still pending. Confirm it first; then you can assign a rider.
                                    </p>
                                )}
                                {order.status !== 'delivered' && order.status !== 'cancelled' && !isAwaitingConfirmation(order) && (
                                    <button
                                        type="button"
                                        onClick={handleOpenAssignRiderModal}
                                        className="w-full mt-2 py-2.5 px-3 bg-brand-600 hover:bg-brand-700 text-white text-xs font-black uppercase tracking-wider rounded-xl transition flex items-center justify-center gap-2 shadow-sm active:scale-95"
                                    >
                                        <Bike className="w-4 h-4" />
                                        {order.deliveryBoy ? "Change Delivery Partner" : "Manual Assign Rider"}
                                    </button>
                                )}
                            </div>
                        </Card>
                    )}

                    {/* Payment Vector */}
                    <Card className="border-none shadow-xl ring-1 ring-slate-100 bg-white rounded-2xl overflow-hidden text-left">
                        <div className="p-6 bg-slate-900 text-white flex items-center justify-between">
                            <h4 className="text-[10px] font-black uppercase tracking-widest flex items-center gap-2 text-white">
                                <CreditCard className="h-4 w-4 text-brand-400" />
                                Payment
                            </h4>
                            {order.paymentMode === 'UPI_QR' && (
                                <Badge className="bg-blue-600 text-white text-[9px] font-bold border-none uppercase">
                                    Direct UPI QR
                                </Badge>
                            )}
                        </div>
                        <div className="p-4 space-y-4">
                            <div className="flex justify-between items-center bg-slate-50 p-4 rounded-2xl">
                                <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Payment Status</span>
                                <Badge className={cn(
                                    "border-none text-[8px] font-black uppercase",
                                    (['PAID', 'CASH_COLLECTED'].includes(order.paymentStatus) || order.payment?.status === 'completed') ? 'bg-emerald-100 text-emerald-700' :
                                    order.paymentStatus === 'REJECTED' ? 'bg-rose-100 text-rose-700' :
                                    'bg-amber-100 text-amber-700'
                                )}>
                                    {paymentStatusLabel(order)}
                                </Badge>
                            </div>

                            <div className="flex items-center justify-between px-2">
                                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Payment Mode</span>
                                <span className="text-[10px] font-black uppercase tracking-widest text-slate-900">
                                    {paymentModeLabel(order)}
                                </span>
                            </div>

                            {getCodAdvance(order) && (
                                <div data-testid="admin-cod-advance" className="p-3 bg-amber-50/70 rounded-xl border border-amber-100 space-y-1.5">
                                    <div className="flex items-center justify-between text-xs">
                                        <span className="font-bold text-slate-500">COD advance ({COD_ADVANCE_STATUS_LABEL[getCodAdvance(order).status]})</span>
                                        <span className="font-black text-slate-900">₹{getCodAdvance(order).amount}</span>
                                    </div>
                                    <div className="flex items-center justify-between text-xs">
                                        <span className="font-bold text-slate-500">Cash on delivery</span>
                                        <span className="font-black text-slate-900">₹{getCodAdvance(order).cashDue}</span>
                                    </div>
                                </div>
                            )}

                            {order.paymentMode === 'UPI_QR' && (
                                <div className="p-3 bg-blue-50/60 rounded-xl border border-blue-100 space-y-2">
                                    <div className="flex items-center justify-between">
                                        <span className="text-[10px] font-bold text-slate-500 uppercase">Customer UTR</span>
                                        <span className="text-xs font-mono font-black text-blue-900">
                                            {order.utrNumber || 'Not submitted yet'}
                                        </span>
                                    </div>
                                    {order.utrSubmittedAt && (
                                        <div className="flex items-center justify-between text-[10px] text-slate-400">
                                            <span>Submitted At</span>
                                            <span>{new Date(order.utrSubmittedAt).toLocaleString('en-IN')}</span>
                                        </div>
                                    )}
                                    {order.paymentRejectedReason && (
                                        <div className="text-[10px] text-rose-600 font-medium bg-rose-50 p-2 rounded-lg border border-rose-100">
                                            Rejection Reason: {order.paymentRejectedReason}
                                        </div>
                                    )}

                                    {/* Action Buttons for UPI Verification */}
                                    {(order.paymentStatus === 'AWAITING_VERIFICATION' || order.paymentStatus === 'CREATED') && (
                                        <div className="pt-2 flex items-center gap-2">
                                            <button
                                                type="button"
                                                onClick={handleApproveUpi}
                                                className="flex-1 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-[10px] font-black uppercase tracking-wider transition-all flex items-center justify-center gap-1 shadow-sm"
                                            >
                                                <CheckCircle2 className="h-3.5 w-3.5" />
                                                Approve Payment
                                            </button>
                                            <button
                                                type="button"
                                                onClick={handleRejectUpi}
                                                className="px-3 py-2 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all border border-rose-200"
                                            >
                                                Reject
                                            </button>
                                        </div>
                                    )}

                                    {order.paymentStatus === 'REJECTED' && (
                                        <div className="pt-2">
                                            <button
                                                type="button"
                                                onClick={handleApproveUpi}
                                                className="w-full py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-[10px] font-black uppercase tracking-wider transition-all flex items-center justify-center gap-1 shadow-sm"
                                            >
                                                <CheckCircle2 className="h-3.5 w-3.5" />
                                                Re-Approve & Mark as Paid
                                            </button>
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    </Card>


                </div>
            </div>

            {/* Hidden Printable Invoice Template */}
            <div className="fixed -left-[9999px] top-0">
                <div 
                    ref={invoiceRef}
                    className="w-[800px] bg-white p-1"
                    style={{ backgroundColor: "#f8fafc" }}
                >
                    {/* Inner Paper with Border */}
                    <div style={{ 
                        backgroundColor: "#ffffff", 
                        margin: "40px",
                        padding: "65px",
                        border: "1px solid #e2e8f0",
                        borderRadius: "2px",
                        boxShadow: "0 0 10px rgba(0,0,0,0.02)",
                        fontFamily: "'Inter', system-ui, sans-serif",
                        color: "#1e293b",
                        minHeight: "1050px"
                    }}>
                        {/* Header: Centered Brand */}
                        <div style={{ textAlign: "center", marginBottom: "50px" }}>
                            {settings?.logoUrl ? (
                                <img src={settings.logoUrl} alt="Logo" width="130" style={{ display: "inline-block", marginBottom: "16px" }} crossOrigin="anonymous" />
                            ) : (
                                <div style={{ fontSize: "26px", fontWeight: "900", color: "#0f172a", marginBottom: "4px" }}>{settings?.appName || 'ANUSHKA CONNECT'}</div>
                            )}
                            <div style={{ fontSize: "10px", color: "#64748b", fontWeight: "800", textTransform: "uppercase", letterSpacing: "3px" }}>Official Tax Invoice</div>
                        </div>

                        {/* Top Meta Details */}
                        <table width="100%" cellPadding="0" cellSpacing="0" style={{ marginBottom: "50px", borderBottom: "1px solid #f1f5f9", paddingBottom: "25px" }}>
                            <tr>
                                <td width="50%" style={{ verticalAlign: "bottom" }}>
                                    <div style={{ fontSize: "28px", fontWeight: "900", color: "#0f172a" }}>INVOICE</div>
                                </td>
                                <td width="50%" align="right" style={{ verticalAlign: "bottom" }}>
                                    <div style={{ fontSize: "12px", fontWeight: "700", marginBottom: "4px" }}>Reference: <span style={{ color: "#2563eb" }}>#{order.orderId}</span></div>
                                    <div style={{ fontSize: "10px", color: "#64748b", fontWeight: "700" }}>Issued: {new Date(order.createdAt).toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' })}</div>
                                </td>
                            </tr>
                        </table>

                        {/* Address Grid */}
                        <table width="100%" cellPadding="0" cellSpacing="0" style={{ marginBottom: "55px" }}>
                            <tr>
                                <td width="48%" style={{ verticalAlign: "top", paddingRight: "25px" }}>
                                    <div style={{ fontSize: "9px", fontWeight: "900", color: "#94a3b8", textTransform: "uppercase", letterSpacing: "1.5px", marginBottom: "12px" }}>Billed To</div>
                                    <div style={{ fontSize: "16px", fontWeight: "800", color: "#0f172a", marginBottom: "8px" }}>{order.customer?.name}</div>
                                    <div style={{ fontSize: "12px", color: "#475569", lineHeight: "1.7" }}>
                                        {addressText(order.address)}
                                    </div>
                                    <div style={{ fontSize: "11px", fontWeight: "700", color: "#64748b", marginTop: "15px" }}>Contact: {order.customer?.phone}</div>
                                </td>
                                <td width="4%" style={{ borderLeft: "1px solid #f1f5f9" }}></td>
                                <td width="48%" style={{ verticalAlign: "top", paddingLeft: "25px" }}>
                                    <div style={{ fontSize: "9px", fontWeight: "900", color: "#94a3b8", textTransform: "uppercase", letterSpacing: "1.5px", marginBottom: "12px" }}>Shipped From</div>
                                    <div style={{ fontSize: "16px", fontWeight: "800", color: "#0f172a", marginBottom: "8px" }}>{order.seller?.shopName || 'Partner Merchant'}</div>
                                    <div style={{ fontSize: "12px", color: "#475569", lineHeight: "1.7" }}>
                                        {settings?.address || 'Verified Business Location'}<br />
                                        Inventory Fulfillment Center
                                    </div>
                                    <div style={{ fontSize: "11px", fontWeight: "800", color: "#2563eb", marginTop: "15px" }}>{settings?.taxId ? `GSTIN: ${settings.taxId}` : 'Tax Verified Partner'}</div>
                                </td>
                            </tr>
                        </table>

                        {/* Manifest Table */}
                        <div style={{ marginBottom: "50px" }}>
                            <table width="100%" cellPadding="0" cellSpacing="0" style={{ borderCollapse: "collapse" }}>
                                <thead>
                                    <tr style={{ backgroundColor: "#f8fafc", borderTop: "1px solid #e2e8f0", borderBottom: "1px solid #e2e8f0" }}>
                                        <th align="left" style={{ padding: "16px 20px", fontSize: "11px", fontWeight: "900", color: "#475569", textTransform: "uppercase" }}>Description</th>
                                        <th align="center" style={{ padding: "16px 20px", fontSize: "11px", fontWeight: "900", color: "#475569", textTransform: "uppercase" }}>Unit Rate</th>
                                        <th align="center" style={{ padding: "16px 20px", fontSize: "11px", fontWeight: "900", color: "#475569", textTransform: "uppercase" }}>Qty</th>
                                        <th align="right" style={{ padding: "16px 20px", fontSize: "11px", fontWeight: "900", color: "#475569", textTransform: "uppercase" }}>Total</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {order.items.map((item, idx) => (
                                        <tr key={idx} style={{ borderBottom: "1px solid #f1f5f9" }}>
                                            <td style={{ padding: "18px 20px" }}>
                                                <div style={{ fontSize: "13px", fontWeight: "700", color: "#0f172a" }}>{item.name}{item.variantName ? ` (${item.variantName})` : ""}</div>
                                                <div style={{ fontSize: "10px", color: "#94a3b8", marginTop: "4px" }}>Item Ref: {item.product?._id?.slice(-8).toUpperCase() || item._id?.slice(-8).toUpperCase()}</div>
                                            </td>
                                            <td align="center" style={{ padding: "18px 20px", fontSize: "13px", color: "#475569", fontWeight: "700" }}>₹{item.price}</td>
                                            <td align="center" style={{ padding: "18px 20px", fontSize: "13px", color: "#475569", fontWeight: "800" }}>{item.quantity}</td>
                                            <td align="right" style={{ padding: "18px 20px", fontSize: "14px", fontWeight: "900", color: "#0f172a" }}>₹{item.price * item.quantity}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>

                        {/* Totals Summary */}
                        <table width="100%" cellPadding="0" cellSpacing="0" style={{ marginBottom: "60px" }}>
                            <tr>
                                <td width="50%" style={{ verticalAlign: "top" }}>
                                    <div style={{ backgroundColor: "#f8fafc", padding: "25px", borderRadius: "8px", border: "1px solid #f1f5f9" }}>
                                        <div style={{ fontSize: "10px", color: "#94a3b8", fontWeight: "900", textTransform: "uppercase", marginBottom: "12px", letterSpacing: "1.5px" }}>Transaction Detail</div>
                                        <div style={{ fontSize: "12px", color: "#475569", marginBottom: "8px" }}>Method: <b style={{ color: "#0f172a" }}>{paymentModeLabel(order)}</b></div>
                                        <div style={{ fontSize: "12px", color: "#475569" }}>Status: <b style={{ color: "#0f172a", }}>{paymentStatusLabel(order)}</b></div>
                                    </div>
                                </td>
                                <td width="10%"></td>
                                <td width="40%" style={{ verticalAlign: "top" }}>
                                    <table width="100%" cellPadding="8" cellSpacing="0">
                                        {priceRows(order.pricing).map(([label, v, sign]) => (
                                            <tr key={label}>
                                                <td align="left" style={{ fontSize: "12px", color: "#64748b", fontWeight: "700" }}>{label}</td>
                                                <td align="right" style={{ fontSize: "13px", fontWeight: "800", color: sign < 0 ? "#059669" : "#0f172a" }}>{sign < 0 ? "− " : ""}{money(v)}</td>
                                            </tr>
                                        ))}
                                        <tr>
                                            <td colSpan="2" style={{ padding: "12px 0" }}><div style={{ height: "1px", backgroundColor: "#e2e8f0" }}></div></td>
                                        </tr>
                                        <tr>
                                            <td align="left" style={{ fontSize: "15px", fontWeight: "900", color: "#0f172a" }}>Grand Total</td>
                                            <td align="right" style={{ fontSize: "24px", fontWeight: "900", color: "#2563eb" }}>{money(order.pricing?.total)}</td>
                                        </tr>
                                        {getCodAdvance(order)?.status === "PAID" && [
                                            ["Advance paid online", getCodAdvance(order).amount],
                                            ["To pay on delivery", getCodAdvance(order).cashDue],
                                        ].map(([label, value]) => (
                                            <tr key={label}>
                                                <td align="left" style={{ fontSize: "12px", color: "#64748b", fontWeight: "700" }}>{label}</td>
                                                <td align="right" style={{ fontSize: "13px", fontWeight: "800", color: "#0f172a" }}>{money(value)}</td>
                                            </tr>
                                        ))}
                                    </table>
                                </td>
                            </tr>
                        </table>

                        {/* Footer: Centered Verification */}
                        <div style={{ marginTop: "auto", paddingTop: "40px", borderTop: "1px solid #f1f5f9", textAlign: "center" }}>
                            <div style={{ fontSize: "12px", color: "#64748b", fontWeight: "800", textTransform: "uppercase", letterSpacing: "3px" }}>
                                Thank you for your business
                            </div>
                            <div style={{ fontSize: "10px", color: "#94a3b8", marginTop: "10px", fontWeight: "600" }}>
                                This is a system-generated commercial invoice. No physical signature required.
                            </div>
                            <div style={{ fontSize: "10px", color: "#94a3b8", marginTop: "5px" }}>
                                {settings?.appName || 'Anushka Connect'}{settings?.supportEmail ? ` • Customer Support: ${settings.supportEmail}` : ''}
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* Modal: Manual Shiprocket Status Update */}
            {isManualStatusModalOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm animate-in fade-in duration-150">
                    <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-100 space-y-4">
                        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                            <div>
                                <h3 className="font-bold text-lg text-slate-900">
                                    Manual Status Update
                                </h3>
                                <p className="text-xs text-slate-400">Shiprocket Courier Order #{orderId}</p>
                            </div>
                            <button
                                onClick={() => setIsManualStatusModalOpen(false)}
                                className="text-slate-400 hover:text-slate-600 transition"
                            >
                                ✕
                            </button>
                        </div>

                        <form onSubmit={handleSubmitManualStatus} className="space-y-4">
                            <div>
                                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                                    Shiprocket Courier Status <span className="text-rose-500">*</span>
                                </label>
                                <select
                                    value={manualStatusData.status}
                                    onChange={(e) => setManualStatusData({ ...manualStatusData, status: e.target.value })}
                                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                                >
                                    <option value="NEW">NEW - Order Placed</option>
                                    <option value="AWB_ASSIGNED">AWB_ASSIGNED - AWB Generated</option>
                                    <option value="PICKUP_SCHEDULED">PICKUP_SCHEDULED - Pickup Scheduled</option>
                                    <option value="PICKUP_QUEUED">PICKUP_QUEUED - Driver Dispatched</option>
                                    <option value="IN_TRANSIT">IN_TRANSIT - In Transit (Hub to Hub)</option>
                                    <option value="OUT_FOR_DELIVERY">OUT_FOR_DELIVERY - Out for Delivery</option>
                                    <option value="DELIVERED">DELIVERED - Successfully Delivered</option>
                                    <option value="CANCELLED">CANCELLED - Cancelled</option>
                                    <option value="RTO_INITIATED">RTO_INITIATED - Returned to Origin</option>
                                    <option value="RTO_DELIVERED">RTO_DELIVERED - Return Completed</option>
                                </select>
                            </div>

                            <div>
                                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                                    Current Location / Hub
                                </label>
                                <input
                                    type="text"
                                    placeholder="e.g. Mauranipur Hub, Delhi Sorting Center"
                                    value={manualStatusData.location}
                                    onChange={(e) => setManualStatusData({ ...manualStatusData, location: e.target.value })}
                                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                                />
                            </div>

                            <div>
                                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                                    Status Remarks
                                </label>
                                <textarea
                                    rows={2}
                                    placeholder="e.g. Courier picked up package from seller"
                                    value={manualStatusData.remarks}
                                    onChange={(e) => setManualStatusData({ ...manualStatusData, remarks: e.target.value })}
                                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                                />
                            </div>

                            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                                <button
                                    type="button"
                                    onClick={() => setIsManualStatusModalOpen(false)}
                                    className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 font-semibold text-sm transition"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={isSubmittingManualStatus}
                                    className="px-5 py-2 bg-primary text-white rounded-xl font-bold text-sm hover:bg-primary/95 transition shadow-sm active:scale-95 disabled:opacity-50"
                                >
                                    {isSubmittingManualStatus ? "Updating..." : "Save Status"}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Manual Rider Assignment Modal */}
            {isAssignRiderModalOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 animate-in fade-in duration-150">
                    <div className="bg-white w-full max-w-md rounded-2xl p-6 shadow-2xl border border-slate-100">
                        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                            <div>
                                <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                                    <Bike className="w-5 h-5 text-brand-600" />
                                    Manual Rider Assignment
                                </h3>
                                <p className="text-xs text-slate-500 mt-0.5">Order #{order.orderId}</p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setIsAssignRiderModalOpen(false)}
                                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-50 transition"
                            >
                                ✕
                            </button>
                        </div>

                        <form onSubmit={handleAssignRiderSubmit} className="mt-4 space-y-4">
                            {isLoadingRiders ? (
                                <div className="py-8 text-center text-sm font-bold text-slate-400">
                                    Loading verified delivery partners...
                                </div>
                            ) : availableRiders.length === 0 ? (
                                <div className="py-6 text-center text-sm text-slate-500">
                                    No verified delivery partners available right now.
                                </div>
                            ) : (
                                <div>
                                    <label className="block text-xs font-bold text-slate-700 uppercase mb-2">
                                        Select Delivery Partner
                                    </label>
                                    <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                                        {availableRiders.map((rider) => (
                                            <label
                                                key={rider._id}
                                                className={cn(
                                                    "flex items-center justify-between p-3 rounded-xl border cursor-pointer transition text-left",
                                                    selectedRiderId === rider._id
                                                        ? "border-brand-500 bg-brand-50/50 ring-1 ring-brand-500"
                                                        : "border-slate-200 hover:border-slate-300 bg-slate-50/40"
                                                )}
                                            >
                                                <div className="flex items-center gap-3">
                                                    <input
                                                        type="radio"
                                                        name="deliveryRider"
                                                        value={rider._id}
                                                        checked={selectedRiderId === rider._id}
                                                        onChange={() => setSelectedRiderId(rider._id)}
                                                        className="text-brand-600 focus:ring-brand-500"
                                                    />
                                                    <div>
                                                        <p className="text-sm font-bold text-slate-900">{rider.name}</p>
                                                        <p className="text-[11px] text-slate-500">{rider.phone} • {rider.vehicleType || "Bike"}</p>
                                                    </div>
                                                </div>
                                                <div className="text-right">
                                                    <span className={cn(
                                                        "text-[10px] font-black uppercase px-2 py-0.5 rounded-full",
                                                        rider.isOnline ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-500"
                                                    )}>
                                                        {rider.isOnline ? "Online" : "Offline"}
                                                    </span>
                                                    <p className="text-[10px] text-slate-400 mt-1 font-medium">{rider.activeOrdersCount || 0} active</p>
                                                </div>
                                            </label>
                                        ))}
                                    </div>
                                </div>
                            )}

                            <div className="p-3 bg-slate-50 rounded-xl text-slate-600 text-xs">
                                💡 <span className="font-semibold">Note:</span> Assigned partner will receive a direct pickup notification and the order will move to <span className="font-bold text-slate-900">DELIVERY_ASSIGNED</span>.
                            </div>

                            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                                <button
                                    type="button"
                                    onClick={() => setIsAssignRiderModalOpen(false)}
                                    className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 font-semibold text-sm transition"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={isAssigningRider || !selectedRiderId || availableRiders.length === 0}
                                    className="px-5 py-2 bg-brand-600 hover:bg-brand-700 text-white rounded-xl font-bold text-sm transition shadow-sm active:scale-95 disabled:opacity-50"
                                >
                                    {isAssigningRider ? "Assigning..." : "Confirm Assignment"}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
};

export default OrderDetail;
