import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';

const ToastContext = createContext(null);
const VALID_TOAST_TYPES = new Set(['info', 'success', 'error', 'warning']);

/**
 * Chuẩn hóa tham số đầu vào cho pushToast, đảm bảo message luôn là chuỗi an toàn
 * (ngăn lỗi runtime React "Objects are not valid as a React child" nếu nơi gọi truyền Object hoặc Error).
 */
export const normalizeToastInput = (messageOrPayload, fallbackType = 'info') => {
  let rawMessage = messageOrPayload;
  let rawType = fallbackType;

  if (messageOrPayload && typeof messageOrPayload === 'object') {
    if (typeof messageOrPayload.type === 'string') {
      rawType = messageOrPayload.type;
    }
    if (typeof messageOrPayload.message === 'string') {
      rawMessage = messageOrPayload.message;
    } else {
      rawMessage = '';
    }
  }

  const normalizedMessage =
    rawMessage === null || rawMessage === undefined ? '' : String(rawMessage).trim();
  const normalizedType = VALID_TOAST_TYPES.has(rawType) ? rawType : 'info';

  return {
    message: normalizedMessage,
    type: normalizedType
  };
};

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const removeToast = useCallback((id) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const pushToast = useCallback((messageOrPayload, type = 'info') => {
    const { message, type: resolvedType } = normalizeToastInput(messageOrPayload, type);
    if (!message) return;

    const id = `${Date.now()}-${Math.random()}`;
    setToasts((current) => [...current, { id, message, type: resolvedType }]);
    window.setTimeout(() => removeToast(id), 4500);
  }, [removeToast]);

  const value = useMemo(() => ({ pushToast, removeToast }), [pushToast, removeToast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <aside className="toast-region" aria-label="Thông báo hệ thống" aria-live="polite">
        {toasts.map((toast) => (
          <article className={`toast toast-${toast.type}`} key={toast.id}>
            <p>{toast.message}</p>
            <button
              type="button"
              className="toast-close"
              onClick={() => removeToast(toast.id)}
              aria-label="Đóng thông báo"
            >
              ×
            </button>
          </article>
        ))}
      </aside>
    </ToastContext.Provider>
  );
}

const defaultToastContext = {
  pushToast: () => {},
  removeToast: () => {}
};

export const useToast = () => useContext(ToastContext) || defaultToastContext;
