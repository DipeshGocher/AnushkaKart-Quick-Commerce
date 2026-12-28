import axiosInstance from '@core/api/axios';

/** The links saved on the admin "Platforms Links" page (main admin only). */
export const adminPlatformLinksApi = {
    listPlatformLinks: () => axiosInstance.get('/admin/platform-links'),
    createPlatformLink: (data) => axiosInstance.post('/admin/platform-links', data),
    updatePlatformLink: (id, data) => axiosInstance.put(`/admin/platform-links/${id}`, data),
    deletePlatformLink: (id) => axiosInstance.delete(`/admin/platform-links/${id}`),
};
