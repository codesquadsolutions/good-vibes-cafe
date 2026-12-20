import { useEffect, useMemo, useState } from 'react';
import { Pencil, Plus, Trash2, Users } from 'lucide-react';
import { adminApi } from './lib/api';

const ROLE_OPTIONS = [
  { value: 'OWNER', label: 'Owner' },
  { value: 'MANAGER', label: 'Manager' },
  { value: 'STAFF', label: 'Staff' },
];

const DEFAULT_MENUS = [
  'dashboard',
  'floor',
  'billing',
  'today',
  'kitchen',
  'orders',
  'eightysix',
  'bookings',
  'spaces',
  'tables',
  'menu',
  'inventory',
  'happyhour',
  'reports',
  'gst',
  'offers',
  'profile',
];

function emptyForm() {
  return {
    name: '',
    email: '',
    password: '',
    role: 'MANAGER',
    menuAccess: [...DEFAULT_MENUS],
  };
}

function roleLabel(role) {
  return ROLE_OPTIONS.find((item) => item.value === role)?.label || role;
}

export default function UsersPanel({ currentAdmin, onError }) {
  const [users, setUsers] = useState([]);
  const [menuOptions, setMenuOptions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [showForm, setShowForm] = useState(false);

  const isOwner = currentAdmin?.role === 'OWNER';

  const load = async () => {
    try {
      setLoading(true);
      const res = await adminApi.users();
      setUsers(res.users || []);
      setMenuOptions(res.menuOptions || []);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Could not load users');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sortedUsers = useMemo(() => {
    const rank = { OWNER: 0, MANAGER: 1, STAFF: 2 };
    return [...users].sort((a, b) => {
      const roleDiff = (rank[a.role] ?? 9) - (rank[b.role] ?? 9);
      if (roleDiff !== 0) return roleDiff;
      return String(a.name).localeCompare(String(b.name));
    });
  }, [users]);

  const updateField = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const toggleMenu = (key) => {
    if (form.role === 'OWNER') return;
    setForm((prev) => {
      const has = prev.menuAccess.includes(key);
      if (has && key === 'profile') return prev;
      const next = has
        ? prev.menuAccess.filter((item) => item !== key)
        : [...prev.menuAccess, key];
      return { ...prev, menuAccess: next };
    });
  };

  const openCreate = () => {
    setEditingId(null);
    setForm(emptyForm());
    setShowForm(true);
  };

  const openEdit = (user) => {
    setEditingId(user.id);
    setForm({
      name: user.name || '',
      email: user.email || '',
      password: '',
      role: user.role || 'MANAGER',
      menuAccess:
        user.role === 'OWNER'
          ? menuOptions.map((item) => item.key)
          : Array.isArray(user.menuAccess) && user.menuAccess.length
            ? [...user.menuAccess]
            : [...DEFAULT_MENUS],
    });
    setShowForm(true);
  };

  const cancelForm = () => {
    setShowForm(false);
    setEditingId(null);
    setForm(emptyForm());
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.name.trim() || !form.email.trim()) return;
    if (!editingId && !form.password) {
      onError?.('Password is required for new users');
      return;
    }
    if (form.role !== 'OWNER' && form.menuAccess.length === 0) {
      onError?.('Select at least one menu permission');
      return;
    }

    try {
      setSaving(true);
      const payload = {
        name: form.name.trim(),
        email: form.email.trim(),
        role: form.role,
        menuAccess: form.role === 'OWNER' ? null : form.menuAccess,
      };
      if (form.password) payload.password = form.password;

      if (editingId) {
        await adminApi.updateUser(editingId, payload);
      } else {
        await adminApi.createUser({ ...payload, password: form.password });
      }
      cancelForm();
      await load();
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Could not save user');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (user) => {
    if (user.id === currentAdmin?.id) {
      onError?.('You cannot delete your own account');
      return;
    }
    const ok = window.confirm(`Remove access for ${user.name}?`);
    if (!ok) return;
    try {
      await adminApi.deleteUser(user.id);
      if (editingId === user.id) cancelForm();
      await load();
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Could not delete user');
    }
  };

  return (
    <section className="split-2 users-page">
      <div className="panel">
        <div className="panel-head">
          <div>
            <h3>Team access</h3>
            <p>Invite staff and choose which sidebar menus each person can open.</p>
          </div>
          {!showForm ? (
            <button type="button" className="btn btn-dark btn-fab" onClick={openCreate} aria-label="Add user">
              <Plus size={18} />
            </button>
          ) : null}
        </div>

        {loading ? (
          <p style={{ color: 'var(--muted)' }}>Loading users…</p>
        ) : sortedUsers.length === 0 ? (
          <div className="empty-state">
            <Users size={22} />
            <p>No users yet. Add your first team member.</p>
          </div>
        ) : (
          <div className="table-list users-list">
            {sortedUsers.map((user) => {
              const menus =
                user.role === 'OWNER'
                  ? 'All menus'
                  : (user.menuAccess || [])
                      .map((key) => menuOptions.find((opt) => opt.key === key)?.label || key)
                      .join(' · ') || 'No menus';
              return (
                <div className="table-row" key={user.id}>
                  <div className="table-row-main">
                    <div className="table-row-primary">
                      <strong>{user.name}</strong>
                      <div className="table-row-meta">
                        <span>{user.email}</span>
                        <span className={`badge badge-${user.role === 'OWNER' ? 'CONFIRMED' : 'PENDING'}`}>
                          {roleLabel(user.role)}
                        </span>
                      </div>
                      <div className="users-menu-summary">{menus}</div>
                    </div>
                    <div className="table-row-actions">
                      <button
                        type="button"
                        className="btn btn-outline btn-icon"
                        aria-label={`Edit ${user.name}`}
                        onClick={() => openEdit(user)}
                      >
                        <Pencil size={15} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        aria-label={`Delete ${user.name}`}
                        disabled={user.id === currentAdmin?.id}
                        onClick={() => handleDelete(user)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {showForm ? (
        <div className="panel form-panel">
          <div className="panel-head">
            <div>
              <h3>{editingId ? 'Edit user' : 'Add user'}</h3>
              <p>Menu access permissions control what appears in their sidebar.</p>
            </div>
          </div>

          <form className="form-stack" onSubmit={handleSubmit}>
            <div className="field-grid">
              <label className="field">
                <span>Name</span>
                <input
                  className="input"
                  value={form.name}
                  onChange={(e) => updateField('name', e.target.value)}
                  required
                  minLength={2}
                  maxLength={120}
                />
              </label>
              <label className="field">
                <span>Email</span>
                <input
                  className="input"
                  type="email"
                  value={form.email}
                  onChange={(e) => updateField('email', e.target.value)}
                  required
                />
              </label>
              <label className="field">
                <span>{editingId ? 'New password (optional)' : 'Password'}</span>
                <input
                  className="input"
                  type="password"
                  value={form.password}
                  onChange={(e) => updateField('password', e.target.value)}
                  required={!editingId}
                  minLength={6}
                  autoComplete="new-password"
                />
              </label>
              <label className="field">
                <span>Role</span>
                <select
                  className="input"
                  value={form.role}
                  onChange={(e) => {
                    const role = e.target.value;
                    setForm((prev) => ({
                      ...prev,
                      role,
                      menuAccess:
                        role === 'OWNER'
                          ? menuOptions.map((item) => item.key)
                          : prev.menuAccess.length
                            ? prev.menuAccess.filter((key) => key !== 'users' || isOwner)
                            : [...DEFAULT_MENUS],
                    }));
                  }}
                  disabled={!isOwner && form.role === 'OWNER'}
                >
                  {ROLE_OPTIONS.filter((opt) => isOwner || opt.value !== 'OWNER' || form.role === 'OWNER').map(
                    (opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ),
                  )}
                </select>
              </label>
            </div>

            <fieldset className="users-perms" disabled={form.role === 'OWNER'}>
              <legend>Menu access permissions</legend>
              <p className="users-perms-hint">
                {form.role === 'OWNER'
                  ? 'Owners always have access to every menu.'
                  : 'Choose which sections this person can open.'}
              </p>
              <div className="users-perms-grid">
                {(menuOptions.length
                  ? menuOptions
                  : DEFAULT_MENUS.map((key) => ({ key, label: key }))
                ).map((opt) => {
                  const checked = form.role === 'OWNER' || form.menuAccess.includes(opt.key);
                  return (
                    <label key={opt.key} className={`users-perm-chip ${checked ? 'on' : ''}`}>
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={form.role === 'OWNER' || opt.key === 'profile'}
                        onChange={() => toggleMenu(opt.key)}
                      />
                      <span>{opt.label}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <div className="form-actions">
              <button type="submit" className="btn btn-dark" disabled={saving}>
                {saving ? 'Saving…' : editingId ? 'Save changes' : 'Create user'}
              </button>
              <button type="button" className="btn btn-ghost" onClick={cancelForm} disabled={saving}>
                Cancel
              </button>
            </div>
          </form>
        </div>
      ) : (
        <div className="panel">
          <div className="panel-head">
            <div>
              <h3>How permissions work</h3>
              <p>
                Each checkbox maps to a sidebar item. Staff only see the menus you enable. Profile stays
                available for everyone.
              </p>
            </div>
          </div>
          <ul className="users-help-list">
            <li>
              <strong>Owner</strong> — full access, including user management
            </li>
            <li>
              <strong>Manager / Staff</strong> — custom menu set; grant User Management only when needed
            </li>
            <li>Removing a menu hides it from their dock immediately after their next sign-in or refresh</li>
          </ul>
        </div>
      )}
    </section>
  );
}
