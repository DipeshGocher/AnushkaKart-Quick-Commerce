import axiosInstance from '@core/api/axios';

/**
 * Admin finance, wallet, payouts, and cash-collection endpoints.
 * Per-domain split (P4.5).
 */
export const adminFinanceApi = {
    getAdminWalletData: (params) =>
        axiosInstance.get('/admin/wallet-data', { params }),

    getFinanceSummary: () => axiosInstance.get('/admin/finance/summary'),
    getFinanceLedger: (params) =>
        axiosInstance.get('/admin/finance/ledger', { params }),
    getFinancePayouts: (params) =>
        axiosInstance.get('/admin/finance/payouts', { params }),
    processFinancePayouts: (data) =>
        axiosInstance.post('/admin/finance/payouts/process', data),
    exportFinanceStatement: (params) =>
        axiosInstance.get('/admin/finance/export-statement', {
            params,
            responseType: 'blob',
        }),

    // Seller / Delivery withdrawals
    getSellerWithdrawals: (params) =>
        axiosInstance.get('/admin/seller-withdrawals', { params }),
    getDeliveryWithdrawals: (params) =>
        axiosInstance.get('/admin/delivery-withdrawals', { params }),
    // Customer refund money sent to the customer's bank / UPI
    getCustomerWithdrawals: (params) =>
        axiosInstance.get('/admin/customer-withdrawals', { params }),
    payCustomerWithdrawal: (id, data) =>
        axiosInstance.put(`/admin/customer-withdrawals/${id}/pay`, data),
    rejectCustomerWithdrawal: (id, data) =>
        axiosInstance.put(`/admin/customer-withdrawals/${id}/reject`, data),
    updateWithdrawalStatus: (id, data) =>
        axiosInstance.put(`/admin/withdrawals/${id}`, data),

    // Cash Collection Hub
    getDeliveryCashBalances: (params) =>
        axiosInstance.get('/admin/delivery-cash', { params }),
    getRiderCashDetails: (id) =>
        axiosInstance.get(`/admin/rider-cash-details/${id}`),
    settleRiderCash: (data) => axiosInstance.post('/admin/settle-cash', data),
    rejectCashHandover: (data) => axiosInstance.post('/admin/reject-cash-handover', data),
    getCashSettlementHistory: (params) =>
        axiosInstance.get('/admin/cash-history', { params }),
};

export default adminFinanceApi;
