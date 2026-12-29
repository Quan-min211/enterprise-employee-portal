import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck } from 'lucide-react';
import { notificationsApi } from '../../api/notificationsApi';
import { useAuth } from '../../contexts/AuthContext';

const formatNotificationTime = (isoDate) => {
  if (!isoDate) return '';
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  });
};

export default function NotificationBell() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const containerRef = useRef(null);

  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);

  const canLoadNotifications = Boolean(user && !user.must_change_password);

  const fetchNotifications = useCallback(async (showSpinner = false) => {
    if (!canLoadNotifications) return;
    if (showSpinner) setLoading(true);
    try {
      const res = await notificationsApi.list({ limit: 15 });
      setNotifications(res.notifications || []);
      setUnreadCount(Number(res.unreadCount || 0));
    } catch {
      // Fail silently on background header poll so unit tests or offline states are unaffected
    } finally {
      if (showSpinner) setLoading(false);
    }
  }, [canLoadNotifications]);

  useEffect(() => {
    if (!canLoadNotifications) {
      setNotifications([]);
      setUnreadCount(0);
      return undefined;
    }

    fetchNotifications(false);
    const intervalId = window.setInterval(() => {
      fetchNotifications(false);
    }, 60000);

    return () => window.clearInterval(intervalId);
  }, [canLoadNotifications, fetchNotifications]);

  useEffect(() => {
    if (!open) return undefined;

    const handlePointerDown = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };

    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  if (!canLoadNotifications) {
    return null;
  }

  const handleToggle = () => {
    const nextOpen = !open;
    setOpen(nextOpen);
    if (nextOpen) {
      fetchNotifications(notifications.length === 0);
    }
  };

  const handleSelectItem = async (item) => {
    setOpen(false);
    if (!item.is_read) {
      setNotifications((curr) =>
        curr.map((n) => (n.id === item.id ? { ...n, is_read: true } : n))
      );
      setUnreadCount((count) => Math.max(0, count - 1));
      try {
        await notificationsApi.markRead(item.id);
      } catch {
        // Ignore transient network errors; next poll reconciles state
      }
    }
    if (item.link) {
      navigate(item.link);
    }
  };

  const handleMarkAllRead = async () => {
    if (unreadCount <= 0) return;
    setNotifications((curr) => curr.map((n) => ({ ...n, is_read: true })));
    setUnreadCount(0);
    try {
      await notificationsApi.markAllRead();
    } catch {
      fetchNotifications(false);
    }
  };

  return (
    <section
      className="notification-center"
      aria-label="Trung tâm thông báo"
      ref={containerRef}
    >
      <button
        type="button"
        className="btn btn-secondary compact-button notification-bell-btn"
        onClick={handleToggle}
        aria-expanded={open}
        aria-label={
          unreadCount > 0
            ? `Thông báo nội bộ (${unreadCount} chưa đọc)`
            : 'Thông báo nội bộ'
        }
      >
        <Bell size={17} aria-hidden="true" />
        {unreadCount > 0 && (
          <data value={unreadCount} className="notification-badge">
            {unreadCount > 99 ? '99+' : unreadCount}
          </data>
        )}
      </button>

      {open && (
        <section
          className="notification-popover"
          role="region"
          aria-label="Danh sách thông báo nội bộ"
        >
          <header className="notification-popover-header">
            <strong>Thông báo nội bộ</strong>
            {unreadCount > 0 && (
              <button
                type="button"
                className="notification-mark-all-btn"
                onClick={handleMarkAllRead}
              >
                <CheckCheck size={14} aria-hidden="true" />
                Đánh dấu đã đọc tất cả
              </button>
            )}
          </header>

          {loading ? (
            <p className="notification-empty muted" aria-busy="true">
              Đang tải thông báo...
            </p>
          ) : notifications.length === 0 ? (
            <p className="notification-empty muted">
              Chưa có thông báo mới nào.
            </p>
          ) : (
            <ul className="notification-list">
              {notifications.map((item) => (
                <li
                  key={item.id}
                  className={`notification-list-item${item.is_read ? '' : ' is-unread'}`}
                >
                  <button
                    type="button"
                    className="notification-item-btn"
                    onClick={() => handleSelectItem(item)}
                  >
                    <article className="notification-item-content">
                      <header className="notification-item-header">
                        <strong>{item.title}</strong>
                        {!item.is_read && (
                          <mark
                            className="notification-unread-dot"
                            aria-label="Chưa đọc"
                          />
                        )}
                      </header>
                      <p>{item.message}</p>
                      <time dateTime={item.created_at}>
                        {formatNotificationTime(item.created_at)}
                      </time>
                    </article>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </section>
  );
}
