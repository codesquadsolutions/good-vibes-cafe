/** Thermal-style bill printout — matches Malnads Arogya shop receipt layout. */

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

/**
 * @param {{
 *   title?: string,
 *   billNumber: string,
 *   subtitle?: string,
 *   metaLines?: string[],
 *   issuedAt?: string|Date,
 *   lines: { name: string, description?: string|null, quantity: number, unitPrice: number, lineTotal: number }[],
 *   total: number,
 *   footerNote?: string,
 *   paidBy?: string|null,
 * }} input
 */
export function printCafeReceipt(input) {
  const linesHtml = (input.lines || [])
    .map((line) => {
      const desc = line.description
        ? `<div class="desc">${esc(line.description)}</div>`
        : '';
      return `<div class="item">
        <div class="row">
          <div class="name">${esc(line.name)}${desc}</div>
          <div class="qty">${esc(String(line.quantity))}</div>
          <div class="amt">${money(line.lineTotal)}</div>
        </div>
        <div class="unit">@${money(line.unitPrice)}</div>
      </div>`;
    })
    .join('');

  const meta = (input.metaLines || [])
    .filter(Boolean)
    .map((line) => `<div class="meta">${esc(line)}</div>`)
    .join('');

  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${esc(input.billNumber)}</title>
  <style>
    @page { size: 80mm auto; margin: 4mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      color: #111;
      background: #fff;
      font-family: "Noto Sans", "Segoe UI", Arial, sans-serif;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .ticket {
      width: 72mm;
      max-width: 100%;
      margin: 0 auto;
      padding: 8px 2px 16px;
    }
    .center { text-align: center; }
    .brand {
      font-size: 22px;
      font-weight: 700;
      letter-spacing: 0.01em;
      margin: 0 0 4px;
    }
    .sub {
      font-size: 12px;
      font-weight: 400;
      margin: 0 0 2px;
    }
    .place {
      font-size: 12px;
      font-weight: 700;
      margin: 0 0 8px;
    }
    .rule {
      border: 0;
      border-top: 1.6px dashed #222;
      margin: 10px 0;
    }
    .billno {
      font-size: 13px;
      font-weight: 700;
      margin: 0 0 4px;
    }
    .meta {
      font-size: 12px;
      margin: 0 0 3px;
    }
    .head {
      display: grid;
      grid-template-columns: 1fr 36px 64px;
      gap: 4px;
      font-size: 12px;
      font-weight: 700;
      margin-bottom: 8px;
    }
    .head .qty, .item .qty { text-align: center; }
    .head .amt, .item .amt { text-align: right; }
    .item { margin: 0 0 8px; }
    .item .row {
      display: grid;
      grid-template-columns: 1fr 36px 64px;
      gap: 4px;
      align-items: start;
      font-size: 12px;
    }
    .item .name { font-weight: 400; word-break: break-word; }
    .item .desc {
      font-size: 10px;
      color: #444;
      margin-top: 1px;
    }
    .item .unit {
      font-size: 10px;
      color: #444;
      margin-top: 2px;
    }
    .totals { margin-top: 2px; }
    .totals .row {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      font-size: 12px;
      margin: 0 0 6px;
    }
    .totals .total {
      font-size: 16px;
      font-weight: 700;
      margin-top: 4px;
    }
    .thanks {
      text-align: center;
      font-size: 12px;
      margin: 18px 0 4px;
    }
    @media print {
      body { margin: 0; }
      .ticket { width: 72mm; }
    }
  </style>
</head>
<body>
  <div class="ticket">
    <div class="center">
      <p class="brand">Good Vibes Cafe</p>
      <p class="sub">${esc(input.title || 'Table billing')}</p>
      <p class="place">${esc(input.subtitle || 'Bogadi · Mysuru')}</p>
    </div>
    <hr class="rule" />
    <p class="billno">Bill: ${esc(input.billNumber)}</p>
    ${meta}
    <div class="meta">${esc(stamp(input.issuedAt))}</div>
    <hr class="rule" />
    <div class="head">
      <div>Item</div>
      <div class="qty">Qty</div>
      <div class="amt">Amt</div>
    </div>
    ${linesHtml || '<div class="meta">No items</div>'}
    <hr class="rule" />
    <div class="totals">
      <div class="row total"><span>Total</span><span>${money(input.total)}</span></div>
      ${input.paidBy ? `<div class="row"><span>Paid by</span><span>${esc(input.paidBy)}</span></div>` : ''}
    </div>
    <p class="thanks">${esc(input.footerNote || 'Thank you · Visit again')}</p>
  </div>
  <script>
    window.addEventListener('load', function () {
      setTimeout(function () {
        window.focus();
        window.print();
      }, 50);
    });
  </script>
</body>
</html>`;

  // Blob URL avoids blank about:blank when Brave blocks document.write / noopener popups
  const blob = new Blob([html], { type: 'text/html' });
  const url = URL.createObjectURL(blob);
  const w = window.open(url, '_blank', 'width=420,height=720');
  if (!w) {
    URL.revokeObjectURL(url);
    // Fallback: hidden iframe print (no popup)
    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
    document.body.appendChild(iframe);
    const doc = iframe.contentDocument || iframe.contentWindow.document;
    doc.open();
    doc.write(html);
    doc.close();
    iframe.contentWindow.focus();
    iframe.contentWindow.print();
    setTimeout(() => {
      iframe.remove();
    }, 1000);
    return true;
  }
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
}

export function printKitchenTicket(order) {
  const modeLabel =
    order.mode === 'dine'
      ? `Table ${order.tableNumber || '?'}${order.round ? ` · Round ${order.round}` : ''}`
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

/** Full dine-in table bill (all rounds on the session). */
export function printTableSessionBill(session, { paidBy } = {}) {
  const lines = [];
  (session.orders || [])
    .filter((o) => o.status !== 'cancelled')
    .forEach((order) => {
      (order.items || []).forEach((item) => {
        lines.push({
          name: item.name,
          description: [
            order.round ? `Round ${order.round}` : null,
            item.description || null,
          ]
            .filter(Boolean)
            .join(' · '),
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          lineTotal: item.lineTotal,
        });
      });
    });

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
