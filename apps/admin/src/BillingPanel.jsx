import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Banknote, Copy, IndianRupee, Plus, Search, ShoppingBag, Trash2, X } from 'lucide-react';
import { adminApi } from './lib/api';
import { useLiveRefresh } from './lib/realtime';
import { printSettledBill } from './lib/printReceipt';

const DEFAULT_UPI_ID = '9916087397-3@ybl';
const DEFAULT_UPI_QR = '/upi-qr.jpeg';

function money(n) {
  return `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;
}

function calcPreview(lines, discountPercent, tipAmount = 0) {
  const gross = lines.reduce((s, l) => s + l.quantity * l.unitPrice, 0);
  const discount = Math.round((gross * Math.max(0, Math.min(100, discountPercent || 0))) / 100);
  const tip = Math.max(0, Math.round(Number(tipAmount) || 0));
  const taxableParts = lines.map((l) => {
    const base = l.quantity * l.unitPrice;
    const rate = (l.gstRate ?? 5) / 100;
    const includes = l.priceIncludesGst !== false;
    if (includes) {
      const sub = rate > 0 ? base / (1 + rate) : base;
      return { sub, tax: base - sub, total: base };
    }
    const tax = base * rate;
    return { sub: base, tax, total: base + tax };
  });
  const taxable = Math.round(taxableParts.reduce((s, p) => s + p.sub, 0));
  const tax = Math.round(taxableParts.reduce((s, p) => s + p.tax, 0));
  return {
    gross,
    discount,
    tip,
    taxable,
    cgst: Math.round(tax / 2),
    sgst: Math.round(tax / 2),
    payable: Math.max(0, gross - discount) + tip,
  };
}

const DISCOUNT_PRESETS = [0, 5, 10, 15];
const TIP_PRESETS = [0, 20, 50, 100];

export default function BillingPanel({ onError, settleSessionId = null, onSettled }) {
  const [mode, setMode] = useState('dine_in');
  const [categories, setCategories] = useState([]);
  const [openTabs, setOpenTabs] = useState([]);
  const [tables, setTables] = useState([]);
  const [shop, setShop] = useState(null);
  const [q, setQ] = useState('');
  const [cart, setCart] = useState([]);
  const [selectedTabId, setSelectedTabId] = useState(settleSessionId || '');
  const [newTableId, setNewTableId] = useState('');
  const [discountPercent, setDiscountPercent] = useState(0);
  const [tipAmount, setTipAmount] = useState(0);
  const [tipCustom, setTipCustom] = useState(false);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [upiRef, setUpiRef] = useState('');
  const [showUpiPay, setShowUpiPay] = useState(false);
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  const upiId = shop?.upiId || DEFAULT_UPI_ID;
  const upiQrUrl = shop?.upiQrUrl || DEFAULT_UPI_QR;

  const load = async () => {
    try {
      const [menuRes, tabsRes, shopRes, tablesRes] = await Promise.all([
        adminApi.billingMenu(),
        adminApi.billingOpenTabs(),
        adminApi.billingShop(),
        adminApi.tables(),
      ]);
      setCategories(menuRes.categories || []);
      setOpenTabs(tabsRes.sessions || []);
      setShop(shopRes.shop || null);
      setTables(tablesRes.tables || []);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Could not load billing');
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useLiveRefresh(load, {
    types: ['order.created', 'order.updated', 'session.updated', 'bill.requested', 'menu.updated'],
    fastMs: 30000,
    slowMs: 120000,
    debounceMs: 400,
  });

  useEffect(() => {
    if (settleSessionId) {
      setMode('dine_in');
      setSelectedTabId(settleSessionId);
    }
  }, [settleSessionId]);

  const selectedTab = useMemo(
    () => openTabs.find((s) => s.id === selectedTabId) || null,
    [openTabs, selectedTabId],
  );

  useEffect(() => {
    if (!selectedTab) return;
    setCustomerName(selectedTab.customerName || '');
    setCustomerPhone(selectedTab.customerPhone || '');
    setDiscountPercent(selectedTab.discountPercent || 0);
    setTipAmount(selectedTab.tipAmount || 0);
    setTipCustom(selectedTab.tipAmount > 0 && !TIP_PRESETS.includes(selectedTab.tipAmount));
  }, [selectedTab?.id]);

  const products = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const rows = [];
    for (const cat of categories) {
      for (const item of cat.items || []) {
        if (!item.price && item.price !== 0) continue;
        if (
          needle &&
          !`${item.name} ${cat.name}`.toLowerCase().includes(needle)
        ) {
          continue;
        }
        rows.push({ ...item, categoryName: cat.name });
      }
    }
    return rows;
  }, [categories, q]);

  const dineLines = useMemo(() => {
    if (!selectedTab) return [];
    const lines = [];
    for (const order of selectedTab.orders || []) {
      if (order.status === 'cancelled') continue;
      for (const item of order.items || []) {
        lines.push({
          key: item.id,
          name: item.name,
          description: [order.round ? `Round ${order.round}` : null, item.description]
            .filter(Boolean)
            .join(' · '),
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          gstRate: item.gstRate ?? 5,
          priceIncludesGst: item.priceIncludesGst !== false,
        });
      }
    }
    return lines;
  }, [selectedTab]);

  const occupiedTableNumbers = useMemo(() => {
    const set = new Set();
    for (const tab of openTabs) {
      if (tab.tableNumber != null) set.add(Number(tab.tableNumber));
    }
    return set;
  }, [openTabs]);

  const freeTables = useMemo(() => {
    return (tables || [])
      .filter((t) => t.active !== false)
      .filter((t) => {
        if (t.orderNumber == null) return true;
        return !occupiedTableNumbers.has(Number(t.orderNumber));
      })
      .slice()
      .sort((a, b) => {
        const an = a.orderNumber == null ? 999 : Number(a.orderNumber);
        const bn = b.orderNumber == null ? 999 : Number(b.orderNumber);
        if (an !== bn) return an - bn;
        return String(a.label || '').localeCompare(String(b.label || ''));
      });
  }, [tables, occupiedTableNumbers]);

  const activeLines = mode === 'takeaway' ? cart : dineLines;
  const preview = useMemo(
    () => calcPreview(activeLines, discountPercent, tipAmount),
    [activeLines, discountPercent, tipAmount],
  );
  const stagingPreview = useMemo(() => calcPreview(cart, 0), [cart]);

  const addToCart = (item) => {
    if (mode === 'dine_in' && !selectedTabId) {
      onError?.('Open or select a table tab first');
      return;
    }
    setCart((prev) => {
      const existing = prev.find((l) => l.menuItemId === item.id);
      if (existing) {
        return prev.map((l) =>
          l.menuItemId === item.id ? { ...l, quantity: l.quantity + 1 } : l,
        );
      }
      return [
        ...prev,
        {
          menuItemId: item.id,
          name: item.name,
          quantity: 1,
          unitPrice: item.price,
          gstRate: item.gstRate ?? 5,
          priceIncludesGst: item.priceIncludesGst !== false,
          catalogKey: item.catalogKey,
        },
      ];
    });
    setNotice('');
  };

  const openTableTab = async () => {
    if (!newTableId) {
      onError?.('Choose a table');
      return;
    }
    setBusy(true);
    setNotice('');
    try {
      const res = await adminApi.billingOpenTab({
        tableId: newTableId,
        customerName: customerName.trim() || null,
        customerPhone: customerPhone.trim() || null,
      });
      setNewTableId('');
      setSelectedTabId(res.session.id);
      setCart([]);
      setNotice(`Table ${res.session.tableNumber} opened`);
      await load();
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Could not open tab');
    } finally {
      setBusy(false);
    }
  };

  const addCartToTab = async () => {
    if (!selectedTabId) {
      onError?.('Select an open tab first');
      return;
    }
    if (!cart.length) {
      onError?.('Add items from the menu first');
      return;
    }
    setBusy(true);
    setNotice('');
    try {
      const res = await adminApi.billingAddItems(selectedTabId, {
        customerName: customerName.trim() || null,
        customerPhone: customerPhone.trim() || null,
        items: cart.map((l) => ({
          menuItemId: l.menuItemId,
          name: l.name,
          quantity: l.quantity,
          unitPrice: l.unitPrice,
          gstRate: l.gstRate,
          priceIncludesGst: l.priceIncludesGst,
          catalogKey: l.catalogKey,
        })),
      });
      setCart([]);
      setOpenTabs((prev) => {
        const next = prev.filter((s) => s.id !== res.session.id);
        return [res.session, ...next];
      });
      setSelectedTabId(res.session.id);
      setNotice(`Added to table ${res.session.tableNumber}`);
      await load();
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Could not add items');
    } finally {
      setBusy(false);
    }
  };

  const setQty = (menuItemId, quantity) => {
    setCart((prev) =>
      prev
        .map((l) => (l.menuItemId === menuItemId ? { ...l, quantity } : l))
        .filter((l) => l.quantity > 0),
    );
  };

  const clearSale = () => {
    setCart([]);
    setDiscountPercent(0);
    setTipAmount(0);
    setTipCustom(false);
    setCustomerName('');
    setCustomerPhone('');
    setUpiRef('');
    setSelectedTabId('');
    setNewTableId('');
    setShowUpiPay(false);
    setCopiedUpi(false);
    setNotice('');
  };

  const copyUpiId = async () => {
    try {
      await navigator.clipboard.writeText(upiId);
      setCopiedUpi(true);
      setTimeout(() => setCopiedUpi(false), 1600);
    } catch {
      onError?.('Could not copy UPI ID');
    }
  };

  const checkout = async (paymentMethod) => {
    if (!activeLines.length) {
      onError?.('Add items or pick an open tab first');
      return;
    }
    if (paymentMethod === 'upi' && !showUpiPay) {
      setShowUpiPay(true);
      return;
    }
    setBusy(true);
    setNotice('');
    try {
      let result;
      if (mode === 'takeaway') {
        result = await adminApi.billingTakeaway({
          customerName: customerName.trim() || null,
          customerPhone: customerPhone.trim() || null,
          discountPercent,
          tipAmount,
          paymentMethod,
          paymentReference: paymentMethod === 'upi' ? upiRef.trim() || upiId : null,
          items: cart.map((l) => ({
            menuItemId: l.menuItemId,
            name: l.name,
            quantity: l.quantity,
            unitPrice: l.unitPrice,
            gstRate: l.gstRate,
            priceIncludesGst: l.priceIncludesGst,
            catalogKey: l.catalogKey,
          })),
        });
      } else {
        if (!selectedTabId) {
          throw new Error('Select an open table tab');
        }
        result = await adminApi.billingSettle(selectedTabId, {
          discountPercent,
          tipAmount,
          paymentMethod,
          paymentReference: paymentMethod === 'upi' ? upiRef.trim() || upiId : null,
          customerName: customerName.trim() || null,
          customerPhone: customerPhone.trim() || null,
        });
      }
      const bill = { ...(result.bill || {}), shop: result.bill?.shop || shop };
      printSettledBill(bill);
      setNotice(`Bill ${bill.billNo} · ${money(bill.payableTotal)} · ${paymentMethod.toUpperCase()}`);
      clearSale();
      await load();
      onSettled?.(result.session);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Checkout failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="page-section billing-pos">
      <div className="stage-top">
        <div>
          <p className="label">Billing</p>
          <h2 style={{ margin: '4px 0 0' }}>Counter POS</h2>
          <p className="muted" style={{ margin: '6px 0 0' }}>
            Takeaway walk-up or settle dine-in tabs with Cash / UPI · GST inclusive
          </p>
        </div>
        <div className="billing-mode-toggle" role="tablist" aria-label="Sale mode">
          <button
            type="button"
            className={`btn ${mode === 'takeaway' ? 'btn-dark' : 'btn-outline'}`}
            onClick={() => {
              setMode('takeaway');
              setSelectedTabId('');
            }}
          >
            Takeaway
          </button>
          <button
            type="button"
            className={`btn ${mode === 'dine_in' ? 'btn-dark' : 'btn-outline'}`}
            onClick={() => setMode('dine_in')}
          >
            Dine-in
          </button>
        </div>
      </div>

      {notice ? <div className="success-box">{notice}</div> : null}

      <div className="billing-grid">
        <div className="billing-shelf panel">
          {mode === 'dine_in' ? (
            <div className="billing-tabs-block">
              <div className="billing-open-tab-row">
                <label className="field billing-open-tab-field">
                  <span>Open table</span>
                  <select
                    className="select"
                    value={newTableId}
                    onChange={(e) => setNewTableId(e.target.value)}
                  >
                    <option value="">Choose table…</option>
                    {freeTables.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.orderNumber != null ? `T${t.orderNumber} · ` : ''}
                        {t.label || 'Table'}
                        {t.space?.name ? ` · ${t.space.name}` : ''}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  className="btn btn-dark"
                  disabled={busy || !newTableId}
                  onClick={openTableTab}
                >
                  Open tab
                </button>
              </div>

              <h3 className="label" style={{ marginTop: 14 }}>
                Open tabs
              </h3>
              {!openTabs.length ? (
                <div className="empty-state" style={{ padding: 24 }}>
                  No open tabs yet. Choose a table above, or wait for a QR order.
                </div>
              ) : (
                <div className="billing-tabs-list">
                  {openTabs.map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      className={`billing-tab-chip ${selectedTabId === tab.id ? 'active' : ''}`}
                      onClick={() => {
                        setSelectedTabId(tab.id);
                        setCart([]);
                      }}
                    >
                      <strong>T{tab.tableNumber}</strong>
                      <span>{money(tab.billTotal)}</span>
                      <em>{tab.status === 'bill_requested' ? 'Bill requested' : 'Open'}</em>
                    </button>
                  ))}
                </div>
              )}

              {selectedTabId ? (
                <>
                  <div className="toolbar-row" style={{ marginTop: 14 }}>
                    <label className="billing-search">
                      <Search size={16} />
                      <input
                        type="search"
                        placeholder="Add items to this tab…"
                        value={q}
                        onChange={(e) => setQ(e.target.value)}
                      />
                    </label>
                  </div>
                  <div className="billing-product-grid">
                    {products.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className="billing-product"
                        onClick={() => addToCart(item)}
                      >
                        <span className="billing-product-name">{item.name}</span>
                        <span className="billing-product-meta">{item.categoryName}</span>
                        <strong className={item.happyHourPercent ? 'billing-hh-price' : undefined}>
                          {item.happyHourPercent ? <s>{money(item.basePrice)}</s> : null}
                          {money(item.price)}
                        </strong>
                        <Plus size={14} className="billing-product-add" />
                      </button>
                    ))}
                    {!products.length ? (
                      <div className="empty-state" style={{ gridColumn: '1 / -1' }}>
                        No priced menu items. Add prices under Menu.
                      </div>
                    ) : null}
                  </div>
                </>
              ) : null}
            </div>
          ) : (
            <>
              <div className="toolbar-row">
                <label className="billing-search">
                  <Search size={16} />
                  <input
                    type="search"
                    placeholder="Search menu…"
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                  />
                </label>
              </div>
              <div className="billing-product-grid">
                {products.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="billing-product"
                    onClick={() => addToCart(item)}
                  >
                    <span className="billing-product-name">{item.name}</span>
                    <span className="billing-product-meta">{item.categoryName}</span>
                    <strong className={item.happyHourPercent ? 'billing-hh-price' : undefined}>
                          {item.happyHourPercent ? <s>{money(item.basePrice)}</s> : null}
                          {money(item.price)}
                        </strong>
                    <Plus size={14} className="billing-product-add" />
                  </button>
                ))}
                {!products.length ? (
                  <div className="empty-state" style={{ gridColumn: '1 / -1' }}>
                    No priced menu items. Add prices under Menu.
                  </div>
                ) : null}
              </div>
            </>
          )}
        </div>

        <aside className="billing-cart panel">
          <header className="billing-cart-head">
            <ShoppingBag size={18} />
            <div>
              <strong>{mode === 'takeaway' ? 'Takeaway cart' : 'Tab bill'}</strong>
              <span className="muted">
                {activeLines.length} line{activeLines.length === 1 ? '' : 's'}
              </span>
            </div>
            <label className="billing-discount-select">
              <span className="sr-only">Discount</span>
              <select
                className="select"
                value={discountPercent}
                onChange={(e) => setDiscountPercent(Number(e.target.value))}
                aria-label="Discount"
              >
                {DISCOUNT_PRESETS.map((p) => (
                  <option key={p} value={p}>
                    {p}% off
                  </option>
                ))}
              </select>
            </label>
            {mode === 'takeaway' && cart.length ? (
              <button type="button" className="btn btn-ghost btn-icon" onClick={() => setCart([])} title="Clear cart">
                <Trash2 size={16} />
              </button>
            ) : null}
          </header>

          {mode === 'dine_in' && cart.length ? (
            <div className="billing-staging">
              <div className="billing-staging-head">
                <strong>New items</strong>
                <span className="muted">{money(stagingPreview.payable)}</span>
              </div>
              <ul className="billing-cart-lines">
                {cart.map((line) => (
                  <li key={line.menuItemId}>
                    <div>
                      <strong>{line.name}</strong>
                      <span className="muted">
                        {money(line.unitPrice)} · GST {line.gstRate ?? 5}%
                      </span>
                    </div>
                    <div className="billing-qty">
                      <button type="button" onClick={() => setQty(line.menuItemId, line.quantity - 1)}>
                        −
                      </button>
                      <span>{line.quantity}</span>
                      <button type="button" onClick={() => setQty(line.menuItemId, line.quantity + 1)}>
                        +
                      </button>
                    </div>
                    <strong>{money(line.quantity * line.unitPrice)}</strong>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                className="btn btn-dark"
                style={{ width: '100%', marginTop: 8 }}
                disabled={busy}
                onClick={addCartToTab}
              >
                Add to tab
              </button>
            </div>
          ) : null}

          <ul className="billing-cart-lines">
            {activeLines.map((line) => (
              <li key={line.key || line.menuItemId}>
                <div>
                  <strong>{line.name}</strong>
                  {line.description ? <em>{line.description}</em> : null}
                  <span className="muted">
                    {money(line.unitPrice)} · GST {line.gstRate ?? 5}%
                  </span>
                </div>
                {mode === 'takeaway' ? (
                  <div className="billing-qty">
                    <button type="button" onClick={() => setQty(line.menuItemId, line.quantity - 1)}>
                      −
                    </button>
                    <span>{line.quantity}</span>
                    <button type="button" onClick={() => setQty(line.menuItemId, line.quantity + 1)}>
                      +
                    </button>
                  </div>
                ) : (
                  <span className="billing-qty-static">{line.quantity}×</span>
                )}
                <strong>{money(line.quantity * line.unitPrice)}</strong>
              </li>
            ))}
            {!activeLines.length ? (
              <li className="billing-cart-empty">
                {mode === 'takeaway'
                  ? 'Tap items to build the cart.'
                  : selectedTabId
                    ? 'Tab is empty — add items from the menu.'
                    : 'Open or select a table tab.'}
              </li>
            ) : null}
          </ul>

          <div className="form-stack billing-guest">
            <label className="field">
              <span>Guest name</span>
              <input
                className="input"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Optional"
              />
            </label>
            <label className="field">
              <span>Phone</span>
              <input
                className="input"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                placeholder="10-digit"
              />
            </label>
          </div>

          <div className="billing-totals">
            <div>
              <span>Gross</span>
              <span>{money(preview.gross)}</span>
            </div>
            <div>
              <span>Taxable</span>
              <span>{money(preview.taxable)}</span>
            </div>
            <div>
              <span>CGST</span>
              <span>{money(preview.cgst)}</span>
            </div>
            <div>
              <span>SGST</span>
              <span>{money(preview.sgst)}</span>
            </div>
            {preview.discount > 0 ? (
              <div>
                <span>Discount</span>
                <span>-{money(preview.discount)}</span>
              </div>
            ) : null}
            <div className="billing-tip-block">
              <span>Tip</span>
              <div className="billing-tip-presets" role="group" aria-label="Tip amount">
                {TIP_PRESETS.map((amount) => (
                  <button
                    key={amount}
                    type="button"
                    className={`billing-tip-chip${!tipCustom && tipAmount === amount ? ' active' : ''}`}
                    onClick={() => {
                      setTipCustom(false);
                      setTipAmount(amount);
                    }}
                  >
                    {amount === 0 ? 'None' : money(amount)}
                  </button>
                ))}
                <button
                  type="button"
                  className={`billing-tip-chip${tipCustom ? ' active' : ''}`}
                  onClick={() => setTipCustom(true)}
                >
                  Custom
                </button>
              </div>
              {tipCustom ? (
                <label className="billing-tip-custom">
                  <span className="sr-only">Custom tip</span>
                  <input
                    className="input"
                    type="number"
                    min="0"
                    max="99999"
                    inputMode="numeric"
                    value={tipAmount || ''}
                    placeholder="₹"
                    onChange={(e) => {
                      const next = Math.max(0, Math.min(99999, Math.round(Number(e.target.value) || 0)));
                      setTipAmount(next);
                    }}
                  />
                </label>
              ) : null}
              {preview.tip > 0 ? <span className="billing-tip-value">+{money(preview.tip)}</span> : null}
            </div>
            <div className="billing-payable">
              <span>Payable</span>
              <strong>{money(preview.payable)}</strong>
            </div>
          </div>

          <div className="billing-pay-actions">
            <button
              type="button"
              className="btn btn-dark"
              disabled={busy || !activeLines.length}
              onClick={() => checkout('cash')}
            >
              <Banknote size={16} />
              Cash
            </button>
            <button
              type="button"
              className="btn btn-outline"
              disabled={busy || !activeLines.length}
              onClick={() => checkout('upi')}
            >
              <IndianRupee size={16} />
              UPI
            </button>
          </div>
        </aside>
      </div>

      {showUpiPay && typeof document !== 'undefined'
        ? createPortal(
            <div
              className="order-modal-scrim"
              role="presentation"
              onClick={() => !busy && setShowUpiPay(false)}
            >
              <div
                className="order-modal billing-upi-modal"
                role="dialog"
                aria-modal="true"
                aria-label="UPI payment"
                onClick={(e) => e.stopPropagation()}
              >
                <header className="order-modal-head">
                  <div>
                    <h3>Scan &amp; pay</h3>
                    <p>PhonePe · THE CAFE GOOD VIBES</p>
                  </div>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon"
                    onClick={() => setShowUpiPay(false)}
                    disabled={busy}
                    aria-label="Close"
                  >
                    <X size={18} />
                  </button>
                </header>

                <div className="billing-upi-body">
                  <div className="billing-upi-amount">{money(preview.payable)}</div>
                  <img
                    className="billing-upi-qr"
                    src={upiQrUrl}
                    alt="PhonePe UPI QR for The Cafe Good Vibes"
                  />
                  <div className="billing-upi-id-row">
                    <code>{upiId}</code>
                    <button
                      type="button"
                      className="btn btn-outline btn-icon"
                      onClick={copyUpiId}
                      title="Copy UPI ID"
                      aria-label="Copy UPI ID"
                    >
                      <Copy size={15} />
                    </button>
                  </div>
                  {copiedUpi ? <p className="billing-upi-copied">UPI ID copied</p> : null}
                  <label className="field">
                    <span>Payment reference (optional)</span>
                    <input
                      className="input"
                      value={upiRef}
                      onChange={(e) => setUpiRef(e.target.value)}
                      placeholder="Txn note from PhonePe"
                    />
                  </label>
                </div>

                <footer className="billing-upi-actions">
                  <button
                    type="button"
                    className="btn btn-outline"
                    disabled={busy}
                    onClick={() => setShowUpiPay(false)}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn btn-dark"
                    disabled={busy}
                    onClick={() => checkout('upi')}
                  >
                    {busy ? 'Saving…' : 'Payment received'}
                  </button>
                </footer>
              </div>
            </div>,
            document.body,
          )
        : null}
    </section>
  );
}
