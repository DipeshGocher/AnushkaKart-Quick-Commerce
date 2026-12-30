import axiosInstance from '@core/api/axios';

/**
 * Admin catalog endpoints: categories and products (moderation included).
 * Per-domain split (P4.5).
 */
export const adminCatalogApi = {
    // Category Management - always bypass browser cache with unique query timestamp
    getCategories: (params) =>
        axiosInstance.get('/admin/categories', {
            params: { ...params, _t: Date.now() },
        }),
    getCategoryTree: (params) =>
        axiosInstance.get('/admin/categories?tree=true', {
            params: { ...params, _t: Date.now() },
        }),
    createCategory: (formData) =>
        axiosInstance.post('/admin/categories', formData),
    updateCategory: (id, formData) =>
        axiosInstance.put(`/admin/categories/${id}`, formData),
    deleteCategory: (id) => axiosInstance.delete(`/admin/categories/${id}`),
    // Form Builder: the list of named Add Product forms that header categories use
    listProductForms: () => axiosInstance.get('/admin/categories/product-forms', { params: { _t: Date.now() } }),
    createProductForm: (form) => axiosInstance.post('/admin/categories/product-forms', form),
    updateProductForm: (id, form) => axiosInstance.put(`/admin/categories/product-forms/${id}`, form),
    deleteProductForm: (id) => axiosInstance.delete(`/admin/categories/product-forms/${id}`),
    restoreProductForm: (id) => axiosInstance.post(`/admin/categories/product-forms/${id}/restore`),
    // Brand master (one brand = one Brand Store page for customers)
    getPublicBrands: (headerId) => axiosInstance.get('/brands', { params: { headerId, _t: Date.now() } }),
    getBrands: (params) => axiosInstance.get('/admin/brands', { params: { ...params, _t: Date.now() } }),
    createBrand: (formData) => axiosInstance.post('/admin/brands', formData),
    updateBrand: (id, formData) => axiosInstance.put(`/admin/brands/${id}`, formData),
    deleteBrand: (id) => axiosInstance.delete(`/admin/brands/${id}`),
    // Bulk upload of categories (Excel): template, check the file, save it
    downloadCategoryTemplate: () => axiosInstance.get('/admin/categories/bulk/template', { responseType: 'blob' }),
    bulkPreviewCategories: (file) => { const f = new FormData(); f.append('file', file); return axiosInstance.post('/admin/categories/bulk/preview', f, { timeout: 120000 }); },
    bulkCommitCategories: (file) => { const f = new FormData(); f.append('file', file); return axiosInstance.post('/admin/categories/bulk/commit', f, { timeout: 300000 }); },
    getParentUnits: () =>
        axiosInstance.get('/admin/categories?flat=true', {
            params: { _t: Date.now() },
        }),

    // Product Management
    getProducts: (params) => axiosInstance.get('/products', { params }),
    getProductModerationList: (params) =>
        axiosInstance.get('/products/moderation', { params }),
    approveProductModeration: (id, data = {}) =>
        axiosInstance.patch(`/products/moderation/${id}/approve`, data),
    rejectProductModeration: (id, data = {}) =>
        axiosInstance.patch(`/products/moderation/${id}/reject`, data),
    createProduct: (formData) => axiosInstance.post('/products', formData),
    // the admin can only hide / show a seller's product (no edit, no delete)
    setProductHidden: (id, hidden) => axiosInstance.patch(`/products/${id}/visibility`, { hidden }),

    // Dynamic Attributes Management
    getAttributes: (params) => axiosInstance.get('/attributes', { params }),
    getCategoryAttributes: (categoryId) => axiosInstance.get(`/attributes/category/${categoryId}`),
    createAttribute: (data) => axiosInstance.post('/attributes', data),
    updateAttribute: (id, data) => axiosInstance.put(`/attributes/${id}`, data),
    deleteAttribute: (id) => axiosInstance.delete(`/attributes/${id}`),
};

export default adminCatalogApi;
