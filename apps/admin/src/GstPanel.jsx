import { useEffect, useMemo, useState } from 'react';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import { adminApi } from './lib/api';

function money(n) {
  return `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;
}

function currentIstMonth() {
  const ymd = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
  }).format(new Date());
  const [y, m] = ymd.split('-').map(Number);
  return { y, m };
}

const FILE_INFO = {
  'gstr1-b2cs.csv': 'GSTR-1 · B2C small, grouped by tax rate',
  'gstr1-documents.csv': 'GSTR-1 · Documents issued (bill number range)',
  'gstr3b-summary.csv': 'GSTR-3B · Table 3.1(a) outward taxable supplies',
  'bills.csv': 'Every paid bill for the month',
  'SUMMARY.txt': 'Plain-text summary to email your CA',
};

export default function GstPanel({ onError }) {
  const now = currentIstMonth();
  const months = useMemo(() => {
    const list = [];
    for (let i = 0; i < 18; i++) {
      const d = new Date(Date.UTC(now.y, now.m - 1 - i, 1));
      const y = d.getUTCFullYear();
      const m = d.getUTCMonth() + 1;
      list.push({
        value: `${y}-${m}`,
        y,
        m,
        label: d.toLocaleString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' }),
      });
    }
    return list;
  }, [now.y, now.m]);

  const [period, setPeriod] = useState(() => {
    const prev = new Date(Date.UTC(now.y, now.m - 2, 1));
    return `${prev.getUTCFullYear()}-${prev.getUTCMonth() + 1}`;
  });
  const [pack, setPack] = useState(null);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState('');

  const [year, month] = period.split('-').map(Number);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    adminApi
      .gstPack(year, month)
      .then((res) => alive && setPack(res.pack))
      .catch((err) => alive && onError?.(err instanceof Error ? err.message : 'Could not build GST pack'))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [year, month]);

  const download = async (name) => {
    setDownloading(name);
    try {
      await adminApi.downloadGstFile(year, month, name);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Download failed');
    } finally {
      setDownloading('');
    }
  };

  const downloadAll = async () => {
    for (const name of Object.keys(FILE_INFO)) {
      // eslint-disable-next-line no-await-in-loop
      await download(name);
    }
  };

  const t = pack?.totals;

  return (
    <section className="page-section gst-page">
      <div className="stage-top">
        <div>
          <p className="kicker">Compliance</p>
          <h2 style={{ margin: '4px 0 0' }}>Monthly GST pack</h2>
          <p className="muted" style={{ margin: '6px 0 0' }}>
            GSTR-1 and GSTR-3B working papers built from your paid bills. Hand these to your CA. They are not a
            replacement for the official upload.
          </p>
        </div>
        <div className="today-filters">
          <label className="field">
            <span>Month</span>
            <select className="select" value={period} onChange={(e) => setPeriod(e.target.value)}>
              {months.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                  {m.y === now.y && m.m === now.m ? ' (so far)' : ''}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className="btn btn-dark" disabled={!pack || loading || !!downloading} onClick={downloadAll}>
            <Download size={16} /> Download all
          </button>
        </div>
      </div>

      {loading && !pack ? (
        <div className="empty-state panel">Building pack…</div>
      ) : !pack ? null : (
        <div className={loading ? 'rep-body is-loading' : 'rep-body'}>
          {!pack.shop.gstin && (
            <div className="error-box">
              No GSTIN set. Add <code>SHOP_GSTIN</code> to the API environment so it prints on bills and in this pack.
            </div>
          )}

          <div className="today-summary-grid">
            <article className="panel today-tile">
              <span className="kicker">Paid bills</span>
              <strong>{t.bills}</strong>
            </article>
            <article className="panel today-tile">
              <span className="kicker">Taxable value</span>
              <strong>{money(t.taxable)}</strong>
            </article>
            <article className="panel today-tile">
              <span className="kicker">CGST</span>
              <strong>{money(t.cgst)}</strong>
            </article>
            <article className="panel today-tile">
              <span className="kicker">SGST</span>
              <strong>{money(t.sgst)}</strong>
            </article>
            <article className="panel today-tile">
              <span className="kicker">Total tax</span>
              <strong>{money(t.tax)}</strong>
            </article>
            <article className="panel today-tile">
              <span className="kicker">Collected</span>
              <strong>{money(t.payable)}</strong>
            </article>
          </div>

          <div className="rep-grid">
            <article className="panel rep-card">
              <header>
                <h3>GSTR-1 · B2CS by rate</h3>
                <span className="muted">Place of supply {pack.gstr1.b2cs[0]?.placeOfSupply || '29-Karnataka'}</span>
              </header>
              {pack.gstr1.b2cs.length === 0 ? (
                <p className="muted">No taxable sales this month.</p>
              ) : (
                <table className="today-table gst-table">
                  <thead>
                    <tr>
                      <th>Rate</th>
                      <th>Taxable</th>
                      <th>CGST</th>
                      <th>SGST</th>
                      <th>Bills</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pack.gstr1.b2cs.map((row) => (
                      <tr key={row.rate}>
                        <td>
                          <strong>{row.rate}%</strong>
                        </td>
                        <td>{money(row.taxableValue)}</td>
                        <td>{money(row.cgst)}</td>
                        <td>{money(row.sgst)}</td>
                        <td>{row.invoiceCount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <dl className="rep-dl">
                <div>
                  <dt>Bill numbers</dt>
                  <dd>
                    {pack.gstr1.documents.from || '—'} → {pack.gstr1.documents.to || '—'}
                  </dd>
                </div>
                <div>
                  <dt>Issued</dt>
                  <dd>{pack.gstr1.documents.totalNumber}</dd>
                </div>
                <div>
                  <dt>Cancelled</dt>
                  <dd>{pack.gstr1.documents.cancelled}</dd>
                </div>
              </dl>
            </article>

            <article className="panel rep-card">
              <header>
                <h3>GSTR-3B · Table 3.1(a)</h3>
                <span className="muted">{pack.gstr3b.outwardTaxable.label}</span>
              </header>
              <dl className="rep-dl rep-dl-stack">
                <div>
                  <dt>Taxable value</dt>
                  <dd>{money(pack.gstr3b.outwardTaxable.taxableValue)}</dd>
                </div>
                <div>
                  <dt>Integrated tax</dt>
                  <dd>{money(0)}</dd>
                </div>
                <div>
                  <dt>Central tax</dt>
                  <dd>{money(pack.gstr3b.outwardTaxable.centralTax)}</dd>
                </div>
                <div>
                  <dt>State tax</dt>
                  <dd>{money(pack.gstr3b.outwardTaxable.stateTax)}</dd>
                </div>
                <div>
                  <dt>Bill discounts recorded</dt>
                  <dd>{money(pack.gstr3b.discountsRecorded)}</dd>
                </div>
              </dl>
            </article>

            <article className="panel rep-card rep-wide">
              <header>
                <h3>Files</h3>
                <span className="muted">CSV opens in Excel or Google Sheets</span>
              </header>
              <ul className="gst-files">
                {Object.entries(FILE_INFO).map(([name, info]) => (
                  <li key={name}>
                    <span className="gst-file-icon" aria-hidden="true">
                      {name.endsWith('.csv') ? <FileSpreadsheet size={18} /> : <FileText size={18} />}
                    </span>
                    <span className="gst-file-copy">
                      <strong>{name}</strong>
                      <small className="muted">{info}</small>
                    </span>
                    <button
                      type="button"
                      className="btn btn-outline"
                      disabled={!!downloading}
                      onClick={() => download(name)}
                    >
                      <Download size={14} /> {downloading === name ? 'Saving…' : 'Download'}
                    </button>
                  </li>
                ))}
              </ul>
            </article>
          </div>
        </div>
      )}
    </section>
  );
}
