/** Thermal-style bill printout — Brew-style GST layout for Good Vibes Cafe. */

function money(n) {
  return `₹${Number(n || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  })}`;
}

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function stamp(isoOrDate = new Date()) {
  const date = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate || Date.now());
  const safe = Number.isNaN(date.getTime()) ? new Date() : date;
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  })
    .format(safe)
    .replace(/\b(am|pm)\b/i, (part) => part.toLowerCase());
}

export const thermalCss = `
  @page { size: 80mm auto; margin: 0; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 80mm;
    height: auto !important;
    min-height: 0 !important;
    margin: 0;
    padding: 0;
    background: #fff;
    color: #000;
    font: 12px/1.35 Georgia, "Times New Roman", serif;
  }
  .ticket { width: 80mm; padding: 4mm; }
  .center { text-align: center; }
  .shop { font-size: 16px; font-weight: 600; }
  .tag { font-size: 11px; margin-top: 2px; }
  .meta { font-size: 11px; margin-top: 4px; }
  .line {
    border: none;
    border-top: 1px dashed #000;
    margin: 8px 0;
  }
  .info { font-size: 11px; }
  .sub { font-size: 10px; opacity: 0.7; }
  table { width: 100%; border-collapse: collapse; font-size: 11px; }
  th { text-align: left; font-weight: 600; padding-bottom: 4px; }
  th.qty, td.qty { width: 28px; }
  th.amt, td.amt { width: 64px; text-align: right; }
  td { padding: 3px 0; vertical-align: top; }
  .row { display: flex; justify-content: space-between; font-size: 11px; margin: 2px 0; }
  .total { font-size: 13px; font-weight: 700; margin-top: 4px; }
  .thanks { text-align: center; font-size: 10px; margin-top: 12px; }
`;

/** Hidden iframe so the 80mm roll follows the bill height. */
export function printThermalHtml(html) {
  const prev = document.getElementById('thermal-print-frame');
  if (prev) prev.remove();

  const iframe = document.createElement('iframe');
  iframe.id = 'thermal-print-frame';
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.cssText =
    'position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0;pointer-events:none;';
  document.body.appendChild(iframe);

  const doc = iframe.contentDocument ?? iframe.contentWindow?.document;
  if (!doc) {
    window.print();
    return false;
  }

  doc.open();
  doc.write(html);
  doc.close();

  const win = iframe.contentWindow;
  setTimeout(() => {
    try {
      win?.focus();
      win?.print();
    } catch {
      /* ignore */
    }
  }, 150);
  return true;
}

/**
 * Legacy / kitchen simple receipt (no GST breakdown).
 */
export function printCafeReceipt(input) {
  const linesHtml = (input.lines || [])
    .map((line) => {
      const desc = line.description
        ? `<div class="sub">${esc(line.description)}</div>`
        : '';
      return `<tr>
        <td>${esc(line.name)}${desc}</td>
        <td class="qty">${esc(String(line.quantity))}</td>
        <td class="amt">${money(line.lineTotal)}</td>
      </tr>`;
    })
    .join('');

  const meta = (input.metaLines || [])
    .filter(Boolean)
    .map((line) => `<div class="info">${esc(line)}</div>`)
    .join('');

  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${esc(input.billNumber)}</title>
  <style>${thermalCss}</style>
</head>
<body>
  <div class="ticket">
    <div class="center">
      <div class="shop">Good Vibes Cafe</div>
      <div class="tag">${esc(input.title || 'Table billing')}</div>
      <div class="meta">${esc(input.subtitle || 'Bogadi · Mysuru')}</div>
    </div>
    <hr class="line" />
    <div class="info">Bill: ${esc(input.billNumber)}</div>
    ${meta}
    <div class="info">${esc(stamp(input.issuedAt))}</div>
    <hr class="line" />
    <table>
      <thead>
        <tr><th>Item</th><th class="qty">Qty</th><th class="amt">Amt</th></tr>
      </thead>
      <tbody>${linesHtml || '<tr><td colspan="3">No items</td></tr>'}</tbody>
    </table>
    <hr class="line" />
    <div class="row total"><span>Total</span><span>${money(input.total)}</span></div>
    ${input.paidBy ? `<div class="row"><span>Paid by</span><span>${esc(input.paidBy)}</span></div>` : ''}
    <div class="thanks">${esc(input.footerNote || 'Thank you · Visit again')}</div>
  </div>
  <script>
    window.onload = function () {
      setTimeout(function () { window.focus(); window.print(); }, 150);
    };
  </script>
</body>
</html>`;

  return printThermalHtml(html);
}

/**
 * Settled GST bill (POS / Today reprint).
 * @param {{
 *   billNo?: string|null,
 *   saleKind?: string,
 *   tableNumber?: number|null,
 *   customerName?: string|null,
 *   customerPhone?: string|null,
 *   taxable?: number,
 *   cgst?: number,
 *   sgst?: number,
 *   discountAmount?: number,
 *   payableTotal?: number,
 *   paidAt?: string|null,
 *   shop?: { name?: string, address?: string, gstin?: string },
 *   payment?: { method?: string, reference?: string|null }|null,
 *   lines?: Array<{ name: string, description?: string|null, quantity: number, unitPrice: number, lineTotal: number, gstRate?: number }>,
 * }} bill
 */
export function printSettledBill(bill) {
  const shop = bill.shop || {};
  const shopName = shop.name || 'Good Vibes Cafe';
  const address = shop.address || 'Bogadi · Mysuru';
  const gstin = shop.gstin || '';
  const typeLabel =
    bill.saleKind === 'takeaway' || bill.saleKind === 'TAKEAWAY'
      ? 'Takeaway'
      : `Dine-in${bill.tableNumber != null ? ` · Table ${bill.tableNumber}` : ''}`;

  const itemsHtml = (bill.lines || [])
    .map(
      (item) => `
      <tr>
        <td>
          ${esc(item.name)}
          <div class="sub">@${esc(money(item.unitPrice))} · GST ${item.gstRate ?? 5}%</div>
          ${item.description ? `<div class="sub">${esc(item.description)}</div>` : ''}
        </td>
        <td class="qty">${esc(String(item.quantity))}</td>
        <td class="amt">${esc(money(item.lineTotal))}</td>
      </tr>`,
    )
    .join('');

  const discountHtml =
    Number(bill.discountAmount || 0) > 0
      ? `<div class="row"><span>Discount</span><span>-${esc(money(bill.discountAmount))}</span></div>`
      : '';

  const tipHtml =
    Number(bill.tipAmount || 0) > 0
      ? `<div class="row"><span>Tip</span><span>${esc(money(bill.tipAmount))}</span></div>`
      : '';

  const paidMethod = String(bill.payment?.method || '').toUpperCase() || 'COUNTER';
  const upiId = shop.upiId || '';
  const paidRef =
    bill.payment?.reference ||
    (paidMethod === 'UPI' && upiId ? upiId : '');
  const paid = paidMethod + (paidRef ? ` · ${paidRef}` : '');

  const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<title>${esc(bill.billNo || 'Bill')}</title>
<style>${thermalCss}</style>
</head>
<body>
  <div class="ticket">
    <div class="center">
      <div class="shop">${esc(shopName)}</div>
      <div class="tag">Cafe billing</div>
      <div class="meta">${esc(address)}</div>
      ${gstin ? `<div class="meta">GSTIN: ${esc(gstin)}</div>` : ''}
    </div>
    <hr class="line" />
    <div class="info">Bill: ${esc(bill.billNo || '')}</div>
    <div class="info">${esc(typeLabel)}</div>
    <div class="info">${esc(stamp(bill.paidAt || new Date()))}</div>
    ${bill.customerName ? `<div class="info">Customer: ${esc(bill.customerName)}</div>` : ''}
    ${bill.customerPhone ? `<div class="info">Mobile: +91 ${esc(bill.customerPhone)}</div>` : ''}
    <hr class="line" />
    <table>
      <thead>
        <tr>
          <th>Item</th>
          <th class="qty">Qty</th>
          <th class="amt">Amt</th>
        </tr>
      </thead>
      <tbody>${itemsHtml || '<tr><td colspan="3">No items</td></tr>'}</tbody>
    </table>
    <hr class="line" />
    <div class="row"><span>Taxable</span><span>${esc(money(bill.taxable))}</span></div>
    <div class="row"><span>CGST</span><span>${esc(money(bill.cgst))}</span></div>
    <div class="row"><span>SGST</span><span>${esc(money(bill.sgst))}</span></div>
    ${discountHtml}
    ${tipHtml}
    <div class="row total"><span>Total</span><span>${esc(money(bill.payableTotal))}</span></div>
    <div class="row"><span>Paid by</span><span>${esc(paid)}</span></div>
    <div class="thanks">Thank you · Visit again</div>
  </div>
  <script>
    window.onload = function () {
      setTimeout(function () {
        window.focus();
        window.print();
      }, 150);
    };
  </script>
</body>
</html>`;

  return printThermalHtml(html);
}

export function printKitchenTicket(order) {
  const modeLabel =
    order.mode === 'dine'
      ? order.tableNumber
        ? `Table ${order.tableNumber}${order.round ? ` · Round ${order.round}` : ''}`
        : 'Dine in'
      : order.mode === 'pickup'
        ? 'Pickup'
        : order.mode === 'delivery'
          ? 'Delivery'
          : order.mode;

  return printCafeReceipt({
    title: 'Kitchen ticket',
    subtitle: modeLabel,
    billNumber: String(order.number),
    issuedAt: order.createdAt,
    metaLines: [
      order.customerName ? `Guest: ${order.customerName}` : '',
      order.customerPhone ? `Phone: +91 ${order.customerPhone}` : '',
      order.session?.code ? `Tab: ${order.session.code}` : '',
      order.address ? `Address: ${order.address}` : '',
      order.customerNote ? `Note: ${order.customerNote}` : '',
    ],
    lines: (order.items || []).map((item) => ({
      name: item.name,
      description: item.description,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      lineTotal: item.lineTotal,
    })),
    total: order.total,
    footerNote: 'Kitchen copy · Good Vibes Cafe',
  });
}

/** Full dine-in table bill preview (pre-settle, no GST breakdown). */
export function printTableSessionBill(session, { paidBy } = {}) {
  const lines = [];
  (session.orders || [])
    .filter((o) => o.status !== 'cancelled')
    .forEach((order) => {
      (order.items || []).forEach((item) => {
        lines.push({
          name: item.name,
          description: [order.round ? `Round ${order.round}` : null, item.description || null]
            .filter(Boolean)
            .join(' · '),
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          lineTotal: item.lineTotal,
          gstRate: item.gstRate ?? 5,
        });
      });
    });

  if (session.billNo || session.payableTotal) {
    return printSettledBill({
      billNo: session.billNo || session.code,
      saleKind: session.saleKind || 'dine_in',
      tableNumber: session.tableNumber,
      customerName: session.customerName,
      customerPhone: session.customerPhone,
      taxable: session.taxable,
      cgst: session.cgst,
      sgst: session.sgst,
      discountAmount: session.discountAmount,
      payableTotal: session.payableTotal || session.billTotal,
      paidAt: session.paidAt,
      payment: session.payment || (paidBy ? { method: paidBy } : null),
      lines,
    });
  }

  return printCafeReceipt({
    title: 'Table bill',
    subtitle: `Table ${session.tableNumber}${session.code ? ` · ${session.code}` : ''}`,
    billNumber: session.code || session.id,
    issuedAt: session.billRequestedAt || session.updatedAt || session.createdAt || new Date(),
    metaLines: [
      session.customerName ? `Guest: ${session.customerName}` : '',
      session.customerPhone ? `Phone: +91 ${session.customerPhone}` : '',
      `${session.roundCount || 0} round${(session.roundCount || 0) === 1 ? '' : 's'}`,
    ],
    lines,
    total: session.billTotal,
    paidBy: paidBy || null,
    footerNote: 'Thank you · Visit again',
  });
}
