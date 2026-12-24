import React, { useEffect, useState } from 'react';
import {
  Plus,
  Save,
  Pencil,
  Trash2,
  Megaphone
} from 'lucide-react';
import { announcementsApi } from '../api/announcementsApi';
import ConfirmDialog from '../components/ConfirmDialog';
import Pagination from '../components/Pagination';
import { EmptyState } from '../components/TableSkeleton';
import { useToast } from '../contexts/ToastContext';
import { useAuth } from '../contexts/AuthContext';

const emptyForm = { title: '', content: '', priority: 'normal', expires_at: '' };

const checkAnnouncementExpired = (ann) => {
  if (typeof ann?.is_expired === 'boolean') {
    return ann.is_expired;
  }
  if (!ann?.expires_at) {
    return false;
  }
  const expiresDateStr = String(ann.expires_at).slice(0, 10);
  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
  return expiresDateStr < todayStr;
};

export default function Announcements() {
  const { user } = useAuth();
  const { pushToast } = useToast();
  const isAdmin = user?.role === 'admin';
  const isPublisher = isAdmin || user?.role === 'manager';

  const [announcements, setAnnouncements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [priority, setPriority] = useState('');
  const [includeExpired, setIncludeExpired] = useState(true);
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState({ total: 0, totalPages: 1 });
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [formData, setFormData] = useState(emptyForm);

  const fetchAnnouncements = async (nextPage = page) => {
    setLoading(true);
    try {
      const params = {
        priority: priority || undefined,
        page: nextPage,
        limit: 10
      };
      if (isAdmin && includeExpired) {
        params.include_expired = 'true';
      }
      const res = await announcementsApi.list(params);
      setAnnouncements(res.announcements || []);
      setMeta({ total: res.total || 0, totalPages: res.totalPages || 1 });
      setPage(res.page || nextPage);
    } catch (error) {
      pushToast(error.message || 'Khong the tai thong bao.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAnnouncements(1);
  }, [priority, isAdmin, includeExpired]);

  const openCreate = () => {
    setEditing(null);
    setFormData(emptyForm);
    setDialogOpen(true);
  };

  const openEdit = (announcement) => {
    setEditing(announcement);
    setFormData({
      title: announcement.title,
      content: announcement.content,
      priority: announcement.priority,
      expires_at: announcement.expires_at ? announcement.expires_at.slice(0, 10) : ''
    });
    setDialogOpen(true);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    try {
      const payload = { ...formData, expires_at: formData.expires_at || null };
      if (editing) await announcementsApi.update(editing.id, payload);
      else await announcementsApi.create(payload);
      setDialogOpen(false);
      pushToast(
        editing ? 'Cap nhat thong bao thanh cong.' : 'Dang thong bao thanh cong.',
        'success'
      );
      fetchAnnouncements(page);
    } catch (error) {
      pushToast(error.message || 'Khong the luu thong bao.', 'error');
    }
  };

  const handleDelete = async () => {
    try {
      await announcementsApi.remove(deleteTarget.id);
      setDeleteTarget(null);
      pushToast('Xoa thong bao thanh cong.', 'success');
      fetchAnnouncements(page);
    } catch (error) {
      pushToast(error.message || 'Khong the xoa thong bao.', 'error');
    }
  };

  const canEdit = (announcement) =>
    isAdmin || announcement.author_id === user?.id || announcement.author?.id === user?.id;

  return (
    <section aria-labelledby="news-heading">
      <header className="page-header">
        <hgroup>
          <h1 id="news-heading">Bang Tin & Thong Bao Cong Ty</h1>
          <p>Cac tin tuc chinh sach, an toan nha may va su kien noi bo Fu Sheng.</p>
        </hgroup>
        <menu className="toolbar" aria-label="Công cụ bảng tin">
          {isAdmin && (
            <label className="checkbox-label" htmlFor="include-expired-toggle">
              <input
                id="include-expired-toggle"
                type="checkbox"
                checked={includeExpired}
                onChange={(event) => setIncludeExpired(event.target.checked)}
              />
              Hiển thị tin hết hạn
            </label>
          )}
          <label htmlFor="priority-filter" className="visually-hidden">
            Loc muc uu tien
          </label>
          <select
            id="priority-filter"
            value={priority}
            onChange={(event) => setPriority(event.target.value)}
          >
            <option value="">Tat ca muc uu tien</option>
            <option value="urgent">Urgent</option>
            <option value="important">Important</option>
            <option value="normal">Normal</option>
          </select>
          {isPublisher && (
            <button type="button" onClick={openCreate} className="btn btn-primary">
              <Plus size={16} aria-hidden="true" />
              Đăng thông báo mới
            </button>
          )}
        </menu>
      </header>

      {dialogOpen && (
        <dialog open className="dialog" aria-labelledby="announcement-dialog-title">
          <h2 id="announcement-dialog-title">{editing ? 'Sua Thong Bao' : 'Tao Thong Bao Moi'}</h2>
          <form onSubmit={handleSubmit}>
            <fieldset>
              <legend className="visually-hidden">Thong tin thong bao noi bo</legend>
              <p className="field-group">
                <label htmlFor="ann_title">Tieu de thong bao</label>
                <input
                  id="ann_title"
                  required
                  minLength={5}
                  value={formData.title}
                  onChange={(event) => setFormData({ ...formData, title: event.target.value })}
                />
              </p>
              <div className="form-grid">
                <p className="field-group">
                  <label htmlFor="ann_priority">Muc uu tien</label>
                  <select
                    id="ann_priority"
                    value={formData.priority}
                    onChange={(event) => setFormData({ ...formData, priority: event.target.value })}
                  >
                    <option value="normal">Normal</option>
                    <option value="important">Important</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </p>
                <p className="field-group">
                  <label htmlFor="ann_expires_at">Ngay het han</label>
                  <input
                    id="ann_expires_at"
                    type="date"
                    value={formData.expires_at}
                    onChange={(event) =>
                      setFormData({ ...formData, expires_at: event.target.value })
                    }
                  />
                </p>
              </div>
              <p className="field-group">
                <label htmlFor="ann_content">Noi dung chi tiet</label>
                <textarea
                  id="ann_content"
                  required
                  rows={5}
                  minLength={10}
                  value={formData.content}
                  onChange={(event) => setFormData({ ...formData, content: event.target.value })}
                />
              </p>
              <footer className="action-row">
                <button
                  type="button"
                  onClick={() => setDialogOpen(false)}
                  className="btn btn-secondary"
                >
                  Huy
                </button>
                <button type="submit" className="btn btn-primary">
                  {editing ? (
                    <>
                      <Save size={15} aria-hidden="true" />
                      Lưu thay đổi
                    </>
                  ) : (
                    <>
                      <Plus size={15} aria-hidden="true" />
                      Đăng thông báo
                    </>
                  )}
                </button>
              </footer>
            </fieldset>
          </form>
        </dialog>
      )}

      {loading ? (
        <section className="stack" aria-label="Đang tải thông báo" aria-busy="true">
          {Array.from({ length: 3 }, (_, i) => (
            <article key={i} className="announcement-card skeleton-card" aria-hidden="true">
              <mark className="skeleton skeleton-title" style={{ width: '60%' }} />
              <mark
                className="skeleton skeleton-line"
                style={{ marginTop: '8px', height: '14px', width: '100%' }}
              />
              <mark
                className="skeleton skeleton-line"
                style={{ marginTop: '6px', height: '14px', width: '80%' }}
              />
            </article>
          ))}
        </section>
      ) : announcements.length === 0 ? (
        <EmptyState
          icon={Megaphone}
          title="Hiện chưa có thông báo nào"
          description="Chưa có tin tức hoặc thông báo nội bộ. Quản lý có thể đăng thông báo mới."
        />
      ) : (
        <section className="stack" aria-label="Danh sach thong bao">
          {announcements.map((ann) => {
            const expired = checkAnnouncementExpired(ann);
            return (
              <article
                key={ann.id}
                className={`announcement-card ${ann.priority}${expired ? ' announcement-expired' : ''}`}
              >
                <header>
                  <hgroup>
                    <h2>{ann.title}</h2>
                    <p className="announcement-meta">
                      <time dateTime={ann.created_at}>
                        {new Date(ann.created_at).toLocaleDateString('vi-VN')}
                      </time>
                      {' | '}Boi: {ann.author?.full_name || 'Ban Quan Tri'}
                      {ann.expires_at && (
                        <>
                          {' | '}Hạn:{' '}
                          <time dateTime={String(ann.expires_at).slice(0, 10)}>
                            {new Date(ann.expires_at).toLocaleDateString('vi-VN')}
                          </time>
                        </>
                      )}
                    </p>
                  </hgroup>
                  <p className="announcement-badges">
                    {isAdmin && expired && (
                      <mark className="badge badge-cancelled">Đã hết hạn</mark>
                    )}
                    <mark className={`badge badge-${ann.priority}`}>{ann.priority}</mark>
                  </p>
                </header>
                <p>{ann.content}</p>
                {isPublisher && canEdit(ann) && (
                  <footer className="action-row">
                    <button
                      type="button"
                      className="btn btn-secondary compact-button"
                      onClick={() => openEdit(ann)}
                    >
                      <Pencil size={14} aria-hidden="true" />
                      Sửa
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary compact-button danger-text"
                      onClick={() => setDeleteTarget(ann)}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                      Xóa
                    </button>
                  </footer>
                )}
              </article>
            );
          })}
        </section>
      )}
      <Pagination
        page={page}
        totalPages={meta.totalPages}
        total={meta.total}
        limit={10}
        onChange={fetchAnnouncements}
      />
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Xoa thong bao?"
        message={
          deleteTarget ? `Thong bao "${deleteTarget.title}" se bi xoa vinh vien.` : ''
        }
        confirmLabel="Xoa thong bao"
        danger
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </section>
  );
}
