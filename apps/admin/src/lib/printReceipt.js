/** Thermal-style bill printout — GST tax invoice layout for The Cafe Good Vibes. */

const DEFAULT_SHOP_NAME = 'The Cafe Good Vibes';
const DEFAULT_SHOP_ADDRESS = 'Bogadi · Mysuru';

function money(n) {
  return `₹${Number(n || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  })}`;
}

/** Two-decimal amount without the rupee sign, for tax lines and item columns. */
function amt(n) {
  return Number(n || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function roundMoney(n) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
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

const ONES = [
  '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
  'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen',
];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function twoDigitWords(n) {
  if (n < 20) return ONES[n];
  return `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ''}`;
}

function threeDigitWords(n) {
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  return [hundreds ? `${ONES[hundreds]} Hundred` : '', rest ? twoDigitWords(rest) : '']
    .filter(Boolean)
    .join(' ');
}

/** Indian numbering (lakh / crore), e.g. 1250 → "Rupees One Thousand Two Hundred Fifty Only". */
function rupeesInWords(amount) {
  const totalPaise = Math.round(Math.abs(Number(amount) || 0) * 100);
  let rupees = Math.floor(totalPaise / 100);
  const paise = totalPaise % 100;

  const crore = Math.floor(rupees / 1e7);
  rupees %= 1e7;
  const lakh = Math.floor(rupees / 1e5);
  rupees %= 1e5;
  const thousand = Math.floor(rupees / 1000);
  rupees %= 1000;

  const parts = [];
  if (crore) parts.push(`${threeDigitWords(crore)} Crore`);
  if (lakh) parts.push(`${twoDigitWords(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigitWords(thousand)} Thousand`);
  if (rupees) parts.push(threeDigitWords(rupees));

  let words = `Rupees ${parts.length ? parts.join(' ') : 'Zero'}`;
  if (paise) words += ` and ${twoDigitWords(paise)} Paise`;
  return `${words} Only`;
}

/** Same maths as the API's calcLine, kept to paise so the printed tax lines are exact. */
function gstBreakdown(lines) {
  const buckets = new Map();
  let gross = 0;
  for (const line of lines) {
    const rate = Number(line.gstRate ?? 5);
    const r = rate / 100;
    const base = Number(line.quantity || 0) * Number(line.unitPrice || 0);
    const includesGst = line.priceIncludesGst !== false;
    const taxable = includesGst ? (r > 0 ? base / (1 + r) : base) : base;
    const total = includesGst ? base : base * (1 + r);
    const bucket = buckets.get(rate) || { rate, taxable: 0, tax: 0 };
    bucket.taxable += taxable;
    bucket.tax += total - taxable;
    buckets.set(rate, bucket);
    gross += total;
  }
  return {
    gross: roundMoney(gross),
    rates: [...buckets.values()]
      .sort((a, b) => a.rate - b.rate)
      .map((b) => ({
        rate: b.rate,
        taxable: roundMoney(b.taxable),
        cgst: roundMoney(b.tax / 2),
        sgst: roundMoney(b.tax / 2),
      })),
  };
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
    font: 700 12px/1.4 Arial, "Helvetica Neue", Helvetica, sans-serif;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .ticket, .ticket * { font-weight: 700; color: #000; }
  .ticket { width: 80mm; padding: 4mm; }
  .center { text-align: center; }
  .shop { font-size: 17px; font-weight: 800; letter-spacing: 0.3px; }
  .tag { font-size: 11px; margin-top: 2px; }
  .meta { font-size: 11px; margin-top: 2px; }
  .doc-title { font-size: 13px; font-weight: 800; letter-spacing: 1.5px; text-transform: uppercase; }
  .line {
    border: none;
    border-top: 1px dashed #000;
    margin: 8px 0;
  }
  .info { font-size: 11px; }
  .sub { font-size: 10px; }
  table { width: 100%; border-collapse: collapse; font-size: 11px; }
  th { text-align: left; padding-bottom: 4px; border-bottom: 1px solid #000; }
  th.qty, td.qty { width: 28px; text-align: center; }
  th.rate, td.rate { width: 52px; text-align: right; }
  th.amt, td.amt { width: 60px; text-align: right; }
  td { padding: 3px 0; vertical-align: top; }
  .row { display: flex; justify-content: space-between; font-size: 11px; margin: 2px 0; }
  .total { font-size: 13px; margin-top: 4px; }
  .grand { font-size: 16px; font-weight: 800; margin: 4px 0; }
  .words { font-size: 10px; margin-top: 4px; }
  .note { text-align: center; font-size: 10px; margin-top: 6px; }
  .thanks { text-align: center; font-size: 10px; margin-top: 12px; }
  .reorder { text-align: center; font-size: 11px; margin-top: 6px; }
  .reorder strong { font-size: 13px; }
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
 * Kitchen ticket / simple receipt (no GST breakdown).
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
      <div class="shop">${esc(input.shopName || DEFAULT_SHOP_NAME)}</div>
      <div class="tag">${esc(input.title || 'Table billing')}</div>
      <div class="meta">${esc(input.subtitle || DEFAULT_SHOP_ADDRESS)}</div>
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
 * GST bill — settled tax invoice (POS / Today reprint) or unpaid tab preview (`preview: true`).
 * @param {{
 *   billNo?: string|null,
 *   code?: string|null,
 *   preview?: boolean,
 *   saleKind?: string,
 *   tableNumber?: number|null,
 *   customerName?: string|null,
 *   customerPhone?: string|null,
 *   taxable?: number,
 *   cgst?: number,
 *   sgst?: number,
 *   grossTotal?: number,
 *   discountPercent?: number,
 *   discountAmount?: number,
 *   tipAmount?: number,
 *   payableTotal?: number,
 *   paidAt?: string|null,
 *   shop?: { name?: string, address?: string, gstin?: string, phone?: string, fssai?: string, upiId?: string },
 *   payment?: { method?: string, reference?: string|null }|null,
 *   lines?: Array<{ name: string, description?: string|null, quantity: number, unitPrice: number, lineTotal: number, gstRate?: number, priceIncludesGst?: boolean }>,
 * }} bill
 */
export function printSettledBill(bill) {
  const shop = bill.shop || {};
  const shopName = shop.name || DEFAULT_SHOP_NAME;
  const address = shop.address || DEFAULT_SHOP_ADDRESS;
  const isPreview = Boolean(bill.preview);
  const typeLabel =
    bill.typeLabel ||
    (bill.saleKind === 'takeaway' || bill.saleKind === 'TAKEAWAY'
      ? 'Takeaway'
      : `Dine-in${bill.tableNumber != null ? ` · Table ${bill.tableNumber}` : ''}`);

  const lines = bill.lines || [];
  const totalQty = lines.reduce((sum, line) => sum + Number(line.quantity || 0), 0);

  const itemsHtml = lines
    .map(
      (item) => `
      <tr>
        <td>
          ${esc(item.name)}
          ${item.description ? `<div class="sub">${esc(item.description)}</div>` : ''}
        </td>
        <td class="qty">${esc(String(item.quantity))}</td>
        <td class="rate">${esc(amt(item.unitPrice))}</td>
        <td class="amt">${esc(amt(item.lineTotal))}</td>
      </tr>`,
    )
    .join('');

  const breakdown = lines.length
    ? gstBreakdown(lines)
    : {
        gross: Number(bill.grossTotal || 0),
        rates: [{ rate: null, taxable: bill.taxable, cgst: bill.cgst, sgst: bill.sgst }],
      };
  const discount = Number(bill.discountAmount || 0);
  const tip = Number(bill.tipAmount || 0);
  const beforeRounding = roundMoney(breakdown.gross - discount + tip);
  const payable = Number(bill.payableTotal ?? Math.round(beforeRounding));
  const roundOff = roundMoney(payable - beforeRounding);

  const singleRate = breakdown.rates.length === 1;
  const taxHtml = breakdown.rates
    .map((r) => {
      const half = r.rate != null ? ` @ ${r.rate / 2}%` : '';
      const taxableLabel =
        singleRate || r.rate == null ? 'Taxable value' : `Taxable value @ ${r.rate}%`;
      return `
    <div class="row"><span>${esc(taxableLabel)}</span><span>${esc(amt(r.taxable))}</span></div>
    <div class="row"><span>CGST${esc(half)}</span><span>${esc(amt(r.cgst))}</span></div>
    <div class="row"><span>SGST${esc(half)}</span><span>${esc(amt(r.sgst))}</span></div>`;
    })
    .join('');

  const discountLabel =
    Number(bill.discountPercent || 0) > 0 ? `Discount (${Number(bill.discountPercent)}%)` : 'Discount';
  const discountHtml =
    discount > 0
      ? `<div class="row"><span>${esc(discountLabel)}</span><span>-${esc(amt(discount))}</span></div>`
      : '';
  const tipHtml =
    tip > 0 ? `<div class="row"><span>Tip</span><span>+${esc(amt(tip))}</span></div>` : '';
  const roundOffHtml =
    Math.abs(roundOff) >= 0.01
      ? `<div class="row"><span>Round off</span><span>${roundOff > 0 ? '+' : '-'}${esc(amt(Math.abs(roundOff)))}</span></div>`
      : '';

  const allInclusive = lines.length > 0 && lines.every((line) => line.priceIncludesGst !== false);

  let paidHtml = '';
  if (!isPreview) {
    const paidMethod = String(bill.payment?.method || '').toUpperCase() || 'COUNTER';
    const upiId = shop.upiId || '';
    const paidRef = bill.payment?.reference || (paidMethod === 'UPI' && upiId ? upiId : '');
    const paid = paidMethod + (paidRef ? ` · ${paidRef}` : '');
    paidHtml = `<div class="row"><span>Paid by</span><span>${esc(paid)}</span></div>`;
  }

  const billRef = bill.billNo
    ? `<div class="info">Bill No: ${esc(bill.billNo)}</div>`
    : bill.orderNo
      ? `<div class="info">Order No: #${esc(bill.orderNo)}</div>`
      : bill.code
        ? `<div class="info">Tab: ${esc(bill.code)}</div>`
        : '';

  const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<title>${esc(bill.billNo || bill.code || 'Bill')}</title>
<style>${thermalCss}</style>
</head>
<body>
  <div class="ticket">
    <div class="center">
      <div class="shop">${esc(shopName)}</div>
      <div class="meta">${esc(address)}</div>
      ${shop.phone ? `<div class="meta">Ph: ${esc(shop.phone)}</div>` : ''}
      ${shop.gstin ? `<div class="meta">GSTIN: ${esc(shop.gstin)}</div>` : ''}
      ${shop.fssai ? `<div class="meta">FSSAI Lic No: ${esc(shop.fssai)}</div>` : ''}
    </div>
    <hr class="line" />
    ${isPreview ? '' : '<div class="center doc-title">Tax Invoice</div><hr class="line" />'}
    ${billRef}
    <div class="info">Date: ${esc(stamp(bill.paidAt || new Date()))}</div>
    <div class="info">${esc(typeLabel)}</div>
    ${bill.customerName ? `<div class="info">Guest: ${esc(bill.customerName)}</div>` : ''}
    ${bill.customerPhone ? `<div class="info">Phone: +91 ${esc(bill.customerPhone)}</div>` : ''}
    <hr class="line" />
    <table>
      <thead>
        <tr>
          <th>Item</th>
          <th class="qty">Qty</th>
          <th class="rate">Rate</th>
          <th class="amt">Amt</th>
        </tr>
      </thead>
      <tbody>${itemsHtml || '<tr><td colspan="4">No items</td></tr>'}</tbody>
    </table>
    <hr class="line" />
    <div class="row"><span>Items: ${lines.length}</span><span>Qty: ${totalQty}</span></div>
    <hr class="line" />
    ${taxHtml}
    <div class="row total"><span>Gross amount</span><span>${esc(amt(breakdown.gross))}</span></div>
    ${discountHtml}
    ${tipHtml}
    ${roundOffHtml}
    <hr class="line" />
    <div class="row grand"><span>Grand total</span><span>${esc(money(payable))}</span></div>
    <div class="words">${esc(rupeesInWords(payable))}</div>
    ${paidHtml}
    ${allInclusive ? '<div class="note">Menu prices are inclusive of GST</div>' : ''}
    ${isPreview && bill.payNote !== false ? '<div class="note">Please pay at the counter</div>' : ''}
    <div class="thanks">Thank you · Visit again</div>
    <div class="reorder">Order again at<br /><strong>order.cafegoodvibes.in</strong></div>
    <div class="reorder">Follow us on Instagram<br /><strong>@cafegoodvibes</strong></div>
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

/** GST bill layout for a standalone pickup / delivery order (no table tab, payment state unknown). */
export function printOrderBill(order, shop) {
  const typeLabel =
    order.mode === 'delivery'
      ? 'Delivery'
      : order.mode === 'pickup'
        ? 'Pickup'
        : order.tableNumber
          ? `Dine-in · Table ${order.tableNumber}`
          : 'Dine-in';

  return printSettledBill({
    preview: true,
    payNote: false,
    orderNo: order.number,
    typeLabel,
    customerName: order.customerName,
    customerPhone: order.customerPhone,
    paidAt: order.createdAt,
    payableTotal: order.total,
    shop: shop || undefined,
    lines: (order.items || []).map((item) => ({
      name: item.name,
      description: item.description,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      lineTotal: item.lineTotal,
      gstRate: item.gstRate,
      priceIncludesGst: item.priceIncludesGst,
    })),
  });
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
    footerNote: `Kitchen copy · ${DEFAULT_SHOP_NAME}`,
  });
}
