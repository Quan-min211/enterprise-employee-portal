import axios from 'axios';

let memoryCsrfToken = null;

export const setCsrfToken = (token) => {
  memoryCsrfToken = token;
};

export const getCsrfToken = () => memoryCsrfToken;

export const navigateToPath = (targetPath) => {
  if (typeof window !== 'undefined' && window.location.pathname !== targetPath) {
    window.location.assign(targetPath);
  }
};

export const handleApiResponseSuccess = (response) => {
  if (response.data?.csrfToken) {
    setCsrfToken(response.data.csrfToken);
  }
  return response.data;
};

/**
 * Centralized API error interceptor — SEC-15
 * Strictly separates HTTP 401 (expired/revoked session -> redirect /login)
 * from HTTP 403 authorization errors (FORBIDDEN / CSRF_INVALID -> stay in session),
 * while routing 403 PASSWORD_CHANGE_REQUIRED to /profile.
 */
export const handleApiResponseError = (error, navigate = navigateToPath) => {
  const requestUrl = error.config?.url || '';
  const isAuthEndpoint =
    requestUrl.includes('/auth/login') ||
    requestUrl.includes('/auth/me') ||
    requestUrl.includes('/auth/csrf-token');

  const status = error.response?.status;
  const errorCode = error.response?.data?.code;

  if (status === 403 && errorCode === 'PASSWORD_CHANGE_REQUIRED') {
    navigate('/profile');
    const pwdMessage =
      error.response?.data?.message || 'Bạn cần đổi mật khẩu lần đầu trước khi tiếp tục.';
    const pwdError = new Error(pwdMessage);
    pwdError.status = status;
    pwdError.code = errorCode;
    return Promise.reject(pwdError);
  }

  const isSessionInvalid =
    status === 401 || (status === 403 && errorCode === 'INVALID_TOKEN');

  if (isSessionInvalid && !isAuthEndpoint) {
    setCsrfToken(null);
    if (typeof window !== 'undefined') {
      window.sessionStorage.setItem('session-expired', '1');
    }
    navigate('/login');
  }

  const message = error.response?.data?.message || 'Có lỗi xảy ra, vui lòng thử lại.';
  const normalizedError = new Error(message);
  if (status !== undefined) {
    normalizedError.status = status;
  }
  if (errorCode !== undefined) {
    normalizedError.code = errorCode;
  }
  return Promise.reject(normalizedError);
};

const axiosClient = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api',
  withCredentials: true,
  xsrfCookieName: 'XSRF-TOKEN',
  xsrfHeaderName: 'X-XSRF-TOKEN',
  headers: {
    'Content-Type': 'application/json'
  }
});

axiosClient.interceptors.request.use(
  (config) => {
    if (memoryCsrfToken) {
      config.headers = config.headers || {};
      config.headers['X-CSRF-Token'] = memoryCsrfToken;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

axiosClient.interceptors.response.use(handleApiResponseSuccess, (error) =>
  handleApiResponseError(error)
);

export default axiosClient;

