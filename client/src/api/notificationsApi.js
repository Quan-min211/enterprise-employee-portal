import axiosClient from './axiosClient';

export const notificationsApi = {
  list: (params = {}) => axiosClient.get('/notifications', { params }),
  markRead: (id) => axiosClient.patch(`/notifications/${id}/read`),
  markAllRead: () => axiosClient.patch('/notifications/read-all')
};
