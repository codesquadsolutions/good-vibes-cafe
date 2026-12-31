import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Banknote, IndianRupee, Printer, ReceiptText, Search, ShoppingBag, Trash2 } from 'lucide-react';
import { adminApi } from './lib/api';
import { useCafeEvents, useLiveRefresh } from './lib/realtime';
import { printSettledBill } from './lib/printReceipt';
import SettledBillsDrawer from './SettledBillsDrawer';

const DEFAULT_UPI_ID = '9916087397-3@ybl';

/** "22:00" -> "10:00 PM" */
function fmtHm(hm) {
  const [h, m] = String(hm || '00:00').split(':').map(Number);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
}

function money(n) {
  return `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;
}

function roundMoney(n) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/** Mirrors the API's calcOrderTotalsWithPercent + toRupeeTotals so the screen matches the settled bill. */
function calcPreview(lines, discountPercent, tipAmount = 0) {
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
  const gross = roundMoney(taxableParts.reduce((s, p) => s + p.total, 0));
  const discount = roundMoney((gross * Math.max(0, Math.min(100, discountPercent || 0))) / 100);
  const taxable = Math.round(taxableParts.reduce((s, p) => s + p.sub, 0));
  const tax = taxableParts.reduce((s, p) => s + p.tax, 0);
  return {
    gross: Math.round(gross),
    discount: Math.round(discount),
    tip,
    taxable,
    cgst: Math.round(tax / 2),
    sgst: Math.round(tax / 2),
    payable: Math.round(Math.max(0, gross - discount)) + tip,
  };
}

const DISCOUNT_PRESETS = [0, 5, 10, 15];
const TIP_PRESETS = [0, 20, 50, 100];

export default function BillingPanel({ onError, settleSessionId = null, onSettled }) {
  const [mode, setMode] = useState('dine_in');
  const [categories, setCategories] = useState([]);
  const [openTabs, setOpenTabs] = useState([]);
  const [floorTables, setFloorTables] = useState([]);
  const [shop, setShop] = useState(null);
  const [q, setQ] = useState('');
  const [cart, setCart] = useState([]);
  const [selectedTabId, setSelectedTabId] = useState(settleSessionId || '');
  /** Free table picked at the counter; its tab is only opened once items are sent. */
  const [pendingTableId, setPendingTableId] = useState('');
  const [mergeIntoId, setMergeIntoId] = useState('');
  const [discountDraft, setDiscountDraft] = useState(null);
  const [tipAmount, setTipAmount] = useState(0);
  const [tipCustom, setTipCustom] = useState(false);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  /** '' until the cashier picks Cash or UPI; settling needs an explicit confirm. */
  const [payMethod, setPayMethod] = useState('');
  const [busy, setBusy] = useState(false);
  /** null until loaded; whether the QR order app accepts new orders. */
  const [qrOrdering, setQrOrdering] = useState(null);
  const [qrOrderingBusy, setQrOrderingBusy] = useState(false);
  /** Auto open/close hours + whether the app is inside them right now. */
  const [qrSchedule, setQrSchedule] = useState({ enabled: true, open: '12:00', close: '22:00' });
  const [qrInHours, setQrInHours] = useState(true);
  const [showHours, setShowHours] = useState(false);
  const [hoursDraft, setHoursDraft] = useState(null);
  const [notice, setNoticeState] = useState(null);
  const [showSettled, setShowSettled] = useState(false);
  /** Menu item waiting for its options (Steamed / Fried…) before it goes in the cart. */
  const [optionItem, setOptionItem] = useState(null);
  const [optionPicks, setOptionPicks] = useState([]);
  const setNotice = (text) => setNoticeState(text ? { text, id: Date.now() } : null);

  const upiId = shop?.upiId || DEFAULT_UPI_ID;

  useEffect(() => {
    setPayMethod('');
  }, [mode, selectedTabId, pendingTableId]);

  const load = async () => {
    try {
      const [menuRes, tabsRes, shopRes, floorRes] = await Promise.all([
        adminApi.billingMenu(),
        adminApi.billingOpenTabs(),
        adminApi.billingShop(),
        adminApi.billingFloor(),
      ]);
      setCategories(menuRes.categories || []);
      setOpenTabs(tabsRes.sessions || []);
      setShop(shopRes.shop || null);
      setFloorTables(floorRes.tables || []);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Could not load billing');
    }
  };

  useEffect(() => {
    if (!notice) return undefined;
    const timer = window.setTimeout(() => setNoticeState(null), 3000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const applyOrderingState = (res) => {
    setQrOrdering(res.enabled !== false);
    if (res.schedule) setQrSchedule(res.schedule);
    if (typeof res.inHours === 'boolean') setQrInHours(res.inHours);
  };

  const refreshOrdering = () =>
    adminApi
      .qrOrdering()
      .then(applyOrderingState)
      .catch(() => {});

  useEffect(() => {
    refreshOrdering();
    // Re-check every minute so the label flips at opening / closing time.
    const timer = window.setInterval(refreshOrdering, 60000);
    return () => window.clearInterval(timer);
  }, []);

  useCafeEvents((event) => {
    if (typeof event.payload?.enabled === 'boolean') {
      setQrOrdering(event.payload.enabled);
      refreshOrdering();
    }
  }, ['ordering.updated']);

  const openHoursEditor = () => {
    setHoursDraft({ ...qrSchedule });
    setShowHours((v) => !v);
  };

  const saveHours = async () => {
    if (!hoursDraft) return;
    setQrOrderingBusy(true);
    try {
      const res = await adminApi.setQrSchedule(hoursDraft);
      applyOrderingState(res);
      setShowHours(false);
      setNotice(
        hoursDraft.enabled
          ? `Order app opens ${fmtHm(hoursDraft.open)} – ${fmtHm(hoursDraft.close)} automatically`
          : 'Auto hours turned off',
      );
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Could not save the hours');
    } finally {
      setQrOrderingBusy(false);
    }
  };

  const toggleQrOrdering = async () => {
    if (qrOrdering == null) return;
    const next = !qrOrdering;
    if (
      !next &&
      !window.confirm("Pause the order app? Customers won't be able to place orders until you turn it back on.")
    ) {
      return;
    }
    setQrOrderingBusy(true);
    try {
      const res = await adminApi.setQrOrdering(next);
      applyOrderingState(res);
      setNotice(
        !res.enabled
          ? 'Order app paused'
          : res.inHours === false
            ? `Order app on – it opens at ${fmtHm(res.schedule?.open)}`
            : 'Order app is taking orders',
      );
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Could not update the order app');
    } finally {
      setQrOrderingBusy(false);
    }
  };

  useLiveRefresh(load, {
    types: [
      'order.created',
      'order.updated',
      'session.updated',
      'bill.requested',
      'menu.updated',
      'waiter.call',
      'waiter.updated',
    ],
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
    setTipAmount(selectedTab.tipAmount || 0);
    setTipCustom(selectedTab.tipAmount > 0 && !TIP_PRESETS.includes(selectedTab.tipAmount));
  }, [selectedTab?.id]);

  const products = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const isNumber = /^\d+$/.test(needle);
    const rows = [];
    for (const cat of categories) {
      const categoryName = cat.groupName ? `${cat.groupName} · ${cat.name}` : cat.name;
      for (const item of cat.items || []) {
        if (!item.price && item.price !== 0) continue;
        const code = item.code != null ? String(item.code) : '';
        if (needle) {
          const hit = isNumber
            ? code.startsWith(needle)
            : `${item.name} ${categoryName}`.toLowerCase().includes(needle);
          if (!hit) continue;
        }
        rows.push({ ...item, categoryName });
      }
    }
    if (isNumber) rows.sort((a, b) => (String(b.code) === needle) - (String(a.code) === needle));
    return rows;
  }, [categories, q]);

  const productGroups = useMemo(() => {
    const groups = [];
    for (const item of products) {
      const last = groups[groups.length - 1];
      if (last && last.name === item.categoryName) last.items.push(item);
      else groups.push({ name: item.categoryName, items: [item] });
    }
    return groups;
  }, [products]);

  /** Enter on an exact item number (or a single result) adds it, so staff can key in orders by number. */
  const onSearchKeyDown = (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const needle = q.trim();
    const pick = products.find((p) => String(p.code) === needle) || (products.length === 1 ? products[0] : null);
    if (!pick) return;
    addToCart(pick);
    setQ('');
  };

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

  const tableGroups = useMemo(() => {
    const groups = new Map();
    for (const t of floorTables) {
      const key = t.spaceId || 'none';
      if (!groups.has(key)) groups.set(key, { id: key, name: t.space || 'Tables', tables: [] });
      groups.get(key).tables.push(t);
    }
    return [...groups.values()];
  }, [floorTables]);

  const pendingTable = useMemo(
    () => (pendingTableId ? floorTables.find((t) => t.id === pendingTableId) || null : null),
    [floorTables, pendingTableId],
  );

  const saleKey = mode === 'takeaway' ? 'takeaway' : selectedTabId || `table:${pendingTableId}`;
  const discountPercent = discountDraft?.key === saleKey
    ? discountDraft.percent
    : selectedTab?.discountPercent ?? 0;

  // Keep the cashier's selection when a free table becomes an open session.
  const activateSession = (id) => {
    setDiscountDraft((draft) => draft?.key === saleKey ? { ...draft, key: id } : draft);
    setSelectedTabId(id);
    setPendingTableId('');
  };

  useEffect(() => {
    if (!pendingTable?.session) return;
    activateSession(pendingTable.session.id);
  }, [pendingTable?.session?.id]);

  const hasTarget = !!selectedTabId || !!pendingTable;

  const freeCount = floorTables.filter((t) => !t.session).length;

  const labelByNumber = useMemo(
    () => new Map(floorTables.filter((t) => t.orderNumber != null).map((t) => [t.orderNumber, t.label])),
    [floorTables],
  );
  /** Staff know tables by their label; the QR number (tableNumber) can differ from it. */
  const tabName = (session) =>
    (session && labelByNumber.get(Number(session.tableNumber))) || `T${session?.tableNumber ?? ''}`;

  const activeLines = mode === 'takeaway' ? cart : dineLines;
  const preview = useMemo(
    () => calcPreview(activeLines, discountPercent, tipAmount),
    [activeLines, discountPercent, tipAmount],
  );
  const stagingPreview = useMemo(() => calcPreview(cart, discountPercent), [cart, discountPercent]);

  /** `picks` = chosen { group, choice, price } for items with options; omitted opens the picker. */
  const addToCart = (item, picks) => {
    if (mode === 'dine_in' && !hasTarget) {
      onError?.('Select a table first');
      return;
    }
    if (item.options?.length && !picks) {
      setOptionItem(item);
      setOptionPicks(item.options.map(() => []));
      return;
    }
    const chosen = picks || [];
    const key = [item.id, ...chosen.map((p) => `${p.group}:${p.choice}`)].join('|');
    setCart((prev) => {
      const existing = prev.find((l) => l.key === key);
      if (existing) {
        return prev.map((l) => (l.key === key ? { ...l, quantity: l.quantity + 1 } : l));
      }
      return [
        ...prev,
        {
          key,
          menuItemId: item.id,
          name: item.name,
          description: chosen.map((p) => p.choice).join(', ') || null,
          options: chosen.length ? chosen.map(({ group, choice }) => ({ group, choice })) : null,
          quantity: 1,
          unitPrice: item.price + chosen.reduce((n, p) => n + (p.price || 0), 0),
          gstRate: item.gstRate ?? 5,
          priceIncludesGst: item.priceIncludesGst !== false,
          catalogKey: item.catalogKey,
        },
      ];
    });
    setNotice('');
  };

  const toggleOptionPick = (gi, ci) => {
    const group = optionItem.options[gi];
    setOptionPicks((prev) =>
      prev.map((sel, i) => {
        if (i !== gi) return sel;
        if (sel.includes(ci)) return group.required && !group.multi ? sel : sel.filter((x) => x !== ci);
        return group.multi ? [...sel, ci] : [ci];
      }),
    );
  };

  const missingOptionGroup = optionItem
    ? optionItem.options.find((g, gi) => g.required && !optionPicks[gi]?.length)
    : null;

  const confirmOptions = () => {
    if (!optionItem || missingOptionGroup) return;
    const picks = optionItem.options.flatMap((g, gi) =>
      (optionPicks[gi] || []).map((ci) => ({ group: g.name, choice: g.choices[ci].name, price: g.choices[ci].price || 0 })),
    );
    addToCart(optionItem, picks);
    setOptionItem(null);
  };

  const selectTab = (sessionId) => {
    if (!sessionId || sessionId !== selectedTabId) setDiscountDraft(null);
    setSelectedTabId(sessionId);
    setPendingTableId('');
    setMergeIntoId('');
    setCart([]);
  };

  const onTableTap = (table) => {
    if (busy) return;
    if (table.session) {
      selectTab(table.session.id);
      return;
    }
    selectTab('');
    setPendingTableId(table.id);
    setNotice('');
  };

  const addCartToTab = async () => {
    if (!hasTarget) {
      onError?.('Select a table first');
      return;
    }
    if (!cart.length) {
      onError?.('Add items from the menu first');
      return;
    }
    setBusy(true);
    setNotice('');
    try {
      let tabId = selectedTabId;
      if (!tabId) {
        const opened = await adminApi.billingOpenTab({
          tableNumber: pendingTable.orderNumber,
          customerName: customerName.trim() || null,
          customerPhone: customerPhone.trim() || null,
        });
        tabId = opened.session.id;
        activateSession(tabId);
      }
      const res = await adminApi.billingAddItems(tabId, {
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
          options: l.options,
        })),
      });
      setCart([]);
      setOpenTabs((prev) => {
        const next = prev.filter((s) => s.id !== res.session.id);
        return [res.session, ...next];
      });
      setSelectedTabId(res.session.id);
      setNotice(`Sent to kitchen · ${tabName(res.session)}`);
      await load();
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Could not send to kitchen');
    } finally {
      setBusy(false);
    }
  };

  const freeSelectedTab = async () => {
    if (!selectedTab) return;
    const hasOrders = Number(selectedTab.billTotal) > 0 || dineLines.length > 0;
    if (
      hasOrders &&
      !window.confirm(
        `Make ${tabName(selectedTab)} free? This cancels the tab (${money(selectedTab.billTotal)}) and its open kitchen tickets. It cannot be undone.`,
      )
    ) {
      return;
    }
    setBusy(true);
    setNotice('');
    try {
      await adminApi.billingCancelSession(selectedTab.id, { reason: 'Freed from billing' });
      setNotice(`${tabName(selectedTab)} is free`);
      selectTab('');
      await load();
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Could not free table');
    } finally {
      setBusy(false);
    }
  };

  const mergeSelectedTab = async () => {
    if (!selectedTab || !mergeIntoId) return;
    const target = openTabs.find((s) => s.id === mergeIntoId);
    setBusy(true);
    setNotice('');
    try {
      await adminApi.billingMergeSessions({
        sourceSessionId: selectedTab.id,
        targetSessionId: mergeIntoId,
      });
      setNotice(`${tabName(selectedTab)} merged into ${target ? tabName(target) : 'the other table'}`);
      selectTab(mergeIntoId);
      await load();
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Could not merge tabs');
    } finally {
      setBusy(false);
    }
  };

  const setQty = (key, quantity) => {
    setCart((prev) =>
      prev
        .map((l) => (l.key === key ? { ...l, quantity } : l))
        .filter((l) => l.quantity > 0),
    );
  };

  const clearSale = () => {
    setCart([]);
    setDiscountDraft(null);
    setTipAmount(0);
    setTipCustom(false);
    setCustomerName('');
    setCustomerPhone('');
    setPayMethod('');
    setSelectedTabId('');
    setPendingTableId('');
    setMergeIntoId('');
    setNotice('');
  };

  const checkout = async (paymentMethod) => {
    if (!activeLines.length) {
      onError?.('Add items or pick an open tab first');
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
          paymentReference: paymentMethod === 'upi' ? upiId : null,
          items: cart.map((l) => ({
            menuItemId: l.menuItemId,
            name: l.name,
            quantity: l.quantity,
            unitPrice: l.unitPrice,
            gstRate: l.gstRate,
            priceIncludesGst: l.priceIncludesGst,
            catalogKey: l.catalogKey,
            options: l.options,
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
          paymentReference: paymentMethod === 'upi' ? upiId : null,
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

  const productPicker = (
    <>
      <div className="toolbar-row">
        <label className="billing-search">
          <Search size={16} />
          <input
            type="search"
            placeholder="Item no. or name, Enter to add…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={onSearchKeyDown}
          />
        </label>
      </div>
      <div className="billing-product-list">
        {productGroups.map((group) => (
          <section key={group.name} className="billing-product-cat">
            <h4>
              {group.name} <span>{group.items.length}</span>
            </h4>
            <div className="billing-product-grid">
              {group.items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="billing-product"
                  title={`${item.name} · ${money(item.price)}`}
                  onClick={() => addToCart(item)}
                >
                  <span className="billing-product-name">
                    {item.code != null ? <b className="billing-product-code">{item.code}</b> : null}
                    {item.name}
                  </span>
                  <strong className={item.happyHourPercent ? 'billing-hh-price' : undefined}>
                    {item.happyHourPercent ? <s>{money(item.basePrice)}</s> : null}
                    {money(item.price)}
                  </strong>
                </button>
              ))}
            </div>
          </section>
        ))}
        {!products.length ? (
          <div className="empty-state">{q.trim() ? 'No item matches that search.' : 'No priced menu items. Add prices under Menu.'}</div>
        ) : null}
      </div>
    </>
  );

  return (
    <section className="page-section billing-pos">
      <div className="billing-topbar">
        <h2>Counter POS</h2>
        <div className="billing-topbar-actions">
          <div className="billing-mode-toggle" role="tablist" aria-label="Sale mode">
            <button
              type="button"
              className={`btn ${mode === 'takeaway' ? 'btn-dark' : 'btn-outline'}`}
              onClick={() => {
                setMode('takeaway');
                if (mode !== 'takeaway') setDiscountDraft(null);
                setSelectedTabId('');
                setPendingTableId('');
              }}
            >
              Takeaway
            </button>
            <button
              type="button"
              className={`btn ${mode === 'dine_in' ? 'btn-dark' : 'btn-outline'}`}
              onClick={() => {
                if (mode !== 'dine_in') setDiscountDraft(null);
                setMode('dine_in');
              }}
            >
              Dine-in
            </button>
          </div>
          <button type="button" className="btn btn-outline" onClick={() => setShowSettled(true)}>
            <ReceiptText size={15} /> Settled bills
          </button>
          <div className="order-app-wrap">
          <div
            className={`order-app-toggle ${qrOrdering === false ? 'paused' : qrOrdering && qrSchedule.enabled && !qrInHours ? 'closed' : ''}`}
          >
            <span>
              <strong>Order app</strong>
              <small>
                {qrOrdering == null
                  ? '…'
                  : !qrOrdering
                    ? 'Paused'
                    : qrSchedule.enabled && !qrInHours
                      ? `Closed · opens ${fmtHm(qrSchedule.open)}`
                      : qrSchedule.enabled
                        ? `Taking orders · until ${fmtHm(qrSchedule.close)}`
                        : 'Taking orders'}
              </small>
            </span>
            <button
              type="button"
              className="order-app-hours-btn"
              onClick={openHoursEditor}
              aria-expanded={showHours}
              title="Auto open / close hours"
            >
              Hours
            </button>
            <button
              type="button"
              role="switch"
              aria-checked={qrOrdering === true}
              aria-label="Accept orders from the order app"
              className={`order-app-switch ${qrOrdering ? 'on' : ''}`}
              disabled={qrOrdering == null || qrOrderingBusy}
              onClick={toggleQrOrdering}
            >
              <i />
            </button>
          </div>
          {showHours && hoursDraft ? (
            <div className="order-app-hours" role="dialog" aria-label="Order app hours">
              <label className="order-app-hours-check">
                <input
                  type="checkbox"
                  checked={hoursDraft.enabled}
                  onChange={(e) => setHoursDraft({ ...hoursDraft, enabled: e.target.checked })}
                />
                <span>Open and close automatically</span>
              </label>
              <div className="order-app-hours-row">
                <label>
                  Opens
                  <input
                    type="time"
                    value={hoursDraft.open}
                    disabled={!hoursDraft.enabled}
                    onChange={(e) => setHoursDraft({ ...hoursDraft, open: e.target.value })}
                  />
                </label>
                <label>
                  Closes
                  <input
                    type="time"
                    value={hoursDraft.close}
                    disabled={!hoursDraft.enabled}
                    onChange={(e) => setHoursDraft({ ...hoursDraft, close: e.target.value })}
                  />
                </label>
              </div>
              <p className="order-app-hours-hint">
                Keep the switch on. Customers can order only inside these hours (IST). Switch off to pause any time.
              </p>
              <div className="order-app-hours-actions">
                <button type="button" className="btn btn-outline" onClick={() => setShowHours(false)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-dark"
                  disabled={qrOrderingBusy || !hoursDraft.open || !hoursDraft.close}
                  onClick={saveHours}
                >
                  Save
                </button>
              </div>
            </div>
          ) : null}
          </div>
        </div>
      </div>

      {notice
        ? createPortal(
            <div key={notice.id} className="billing-toast" role="status" aria-live="polite">
              {notice.text}
            </div>,
            document.body,
          )
        : null}

      {showSettled ? <SettledBillsDrawer onClose={() => setShowSettled(false)} onError={onError} /> : null}

      {optionItem
        ? createPortal(
            <div className="history-scrim billing-options-scrim" onClick={() => setOptionItem(null)} role="presentation">
              <div
                className="panel billing-options-card"
                role="dialog"
                aria-modal="true"
                aria-label={`Options for ${optionItem.name}`}
                onClick={(e) => e.stopPropagation()}
              >
                <h3>{optionItem.name}</h3>
                {optionItem.options.map((group, gi) => (
                  <div key={group.name} className="billing-options-group">
                    <span className="label">
                      {group.name}
                      {group.required ? ' · required' : ''}
                    </span>
                    <div className="billing-options-choices">
                      {group.choices.map((choice, ci) => (
                        <button
                          key={choice.name}
                          type="button"
                          className={`btn ${optionPicks[gi]?.includes(ci) ? 'btn-dark' : 'btn-outline'}`}
                          aria-pressed={optionPicks[gi]?.includes(ci) || false}
                          onClick={() => toggleOptionPick(gi, ci)}
                        >
                          {choice.name}
                          {choice.price ? ` +${money(choice.price)}` : ''}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
                <div className="form-actions">
                  <button
                    type="button"
                    className="btn btn-dark"
                    disabled={Boolean(missingOptionGroup)}
                    onClick={confirmOptions}
                  >
                    {missingOptionGroup ? `Choose ${missingOptionGroup.name.toLowerCase()}` : 'Add to cart'}
                  </button>
                  <button type="button" className="btn btn-outline" onClick={() => setOptionItem(null)}>
                    Cancel
                  </button>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}

      {mode === 'dine_in' ? (
        <div className="panel billing-tables-strip">
          <div className="billing-tables-head">
            <h3 className="label">
              Tables · {floorTables.length - freeCount} occupied · {freeCount} free
            </h3>
            <div className="billing-table-legend" aria-hidden="true">
              <span className="is-free">Free</span>
              <span className="is-busy">Occupied</span>
            </div>
          </div>
          {!floorTables.length ? (
            <div className="empty-state" style={{ padding: 24 }}>
              No active tables yet. Add tables under Tables and assign a QR number.
            </div>
          ) : (
            <div className="billing-table-groups">
              {tableGroups.map((group) => (
                <div key={group.id} className="billing-table-group">
                  {tableGroups.length > 1 ? <p className="billing-table-space">{group.name}</p> : null}
                  <div className="billing-table-grid">
                    {group.tables.map((t) => {
                      const isBusy = !!t.session;
                      const isBill = t.status === 'bill_requested';
                      const isActive = isBusy ? t.session.id === selectedTabId : t.id === pendingTableId;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          className={`billing-table-sq ${isBusy ? 'is-busy' : 'is-free'}${isActive ? ' active' : ''}${isBill ? ' is-bill' : ''}`}
                          disabled={busy && !isBusy}
                          aria-pressed={isActive}
                          aria-label={`${t.label}, ${isBusy ? `occupied, ${money(t.session.billTotal)}` : 'free'}${isBill ? ', bill requested' : ''}${t.waiterCallAt ? ', calling staff' : ''}`}
                          title={isBusy ? `${t.label} · ${t.session.coverCount || 1} pax` : `${t.label} · free`}
                          onClick={() => onTableTap(t)}
                        >
                          <strong>{t.label}</strong>
                          <span>{isBusy ? money(t.session.billTotal) : 'Free'}</span>
                          {isBill ? <em>Bill</em> : null}
                          {t.waiterCallAt ? <i className="billing-table-call" aria-hidden="true" /> : null}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}

          {selectedTab ? (
            <div className="billing-tab-actions">
              <span className="billing-tab-actions-title">
                <strong>{tabName(selectedTab)}</strong> · {selectedTab.coverCount || 1} pax ·{' '}
                {money(selectedTab.billTotal)}
              </span>
              {openTabs.length > 1 ? (
                <>
                  <select
                    className="select"
                    value={mergeIntoId}
                    onChange={(e) => setMergeIntoId(e.target.value)}
                    aria-label="Merge this tab into another table"
                  >
                    <option value="">Merge into…</option>
                    {openTabs
                      .filter((s) => s.id !== selectedTab.id)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {tabName(s)} · {money(s.billTotal)}
                        </option>
                      ))}
                  </select>
                  <button
                    type="button"
                    className="btn btn-outline"
                    disabled={busy || !mergeIntoId}
                    onClick={mergeSelectedTab}
                  >
                    Merge
                  </button>
                </>
              ) : null}
              <button type="button" className="btn btn-danger" disabled={busy} onClick={freeSelectedTab}>
                Make free
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="billing-grid">
        <div className="billing-shelf panel">
          {mode === 'dine_in' ? (
            <div className="billing-tabs-block">
              {hasTarget ? (
                productPicker
              ) : (
                <div className="empty-state" style={{ padding: 24 }}>
                  Tap a table above to see its bill and add items.
                </div>
              )}
            </div>
          ) : (
            productPicker
          )}
        </div>

        <aside className="billing-cart panel">
          <header className="billing-cart-head">
            <ShoppingBag size={18} />
            <div>
              <strong>
                {mode === 'takeaway'
                  ? 'Takeaway cart'
                  : selectedTab
                    ? `${tabName(selectedTab)} bill`
                    : pendingTable
                      ? `${pendingTable.label} bill`
                      : 'Tab bill'}
              </strong>
              <span className="muted">
                {activeLines.length} line{activeLines.length === 1 ? '' : 's'}
              </span>
            </div>
            <label className="billing-discount-select">
              <span className="sr-only">Discount</span>
              <select
                className="select"
                value={discountPercent}
                disabled={busy || (mode === 'dine_in' && !hasTarget)}
                onChange={(e) => setDiscountDraft({ key: saleKey, percent: Number(e.target.value) })}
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
                <span className="muted">
                  {discountPercent > 0 && `${discountPercent}% off · `}{money(stagingPreview.payable)}
                </span>
              </div>
              <ul className="billing-cart-lines">
                {cart.map((line) => (
                  <li key={line.key}>
                    <div>
                      <strong>{line.name}</strong>
                      {line.description ? <em>{line.description}</em> : null}
                      <span className="muted">
                        {money(line.unitPrice)} · GST {line.gstRate ?? 5}%
                      </span>
                    </div>
                    <div className="billing-qty">
                      <button type="button" onClick={() => setQty(line.key, line.quantity - 1)}>
                        −
                      </button>
                      <span>{line.quantity}</span>
                      <button type="button" onClick={() => setQty(line.key, line.quantity + 1)}>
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
                Send to kitchen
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
                    <button type="button" onClick={() => setQty(line.key, line.quantity - 1)}>
                      −
                    </button>
                    <span>{line.quantity}</span>
                    <button type="button" onClick={() => setQty(line.key, line.quantity + 1)}>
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
                  : pendingTable
                    ? `${pendingTable.label} is free. Add items, then Send to kitchen to seat it.`
                    : selectedTabId
                      ? 'Tab is empty, add items from the menu.'
                      : 'Tap a table to see its bill.'}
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

          <div className="billing-pay-actions" role="radiogroup" aria-label="Payment method">
            <button
              type="button"
              role="radio"
              aria-checked={payMethod === 'cash'}
              className={`btn ${payMethod === 'cash' ? 'btn-dark' : 'btn-outline'}`}
              disabled={busy || !activeLines.length}
              onClick={() => setPayMethod((m) => (m === 'cash' ? '' : 'cash'))}
            >
              <Banknote size={16} />
              Cash
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={payMethod === 'upi'}
              className={`btn ${payMethod === 'upi' ? 'btn-dark' : 'btn-outline'}`}
              disabled={busy || !activeLines.length}
              onClick={() => setPayMethod((m) => (m === 'upi' ? '' : 'upi'))}
            >
              <IndianRupee size={16} />
              UPI
            </button>
          </div>
          {payMethod ? (
            <button
              type="button"
              className="btn btn-dark billing-confirm-btn"
              disabled={busy || !activeLines.length}
              onClick={() => checkout(payMethod)}
            >
              <Printer size={16} />
              {busy ? 'Saving…' : `Confirm & print · ${payMethod === 'upi' ? 'UPI' : 'Cash'}`}
            </button>
          ) : null}
        </aside>
      </div>
    </section>
  );
}
