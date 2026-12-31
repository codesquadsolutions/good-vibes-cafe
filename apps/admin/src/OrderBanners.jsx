import { useEffect, useState } from 'react';
import { adminApi, API_BASE } from './lib/api';
import { shrinkMenuImage } from './lib/menuImage';

export default function OrderBanners() {
  const [rows, setRows] = useState(null);
  const [slot, setSlot] = useState('1');
  const [alt, setAlt] = useState('');
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const current = rows?.find(b => b.slot === slot);

  async function load() {
    const { banners } = await adminApi.banners();
    setRows(banners);
  }
  useEffect(() => {
    load().catch(() => setMessage('Could not load banners. Check the API and refresh.'));
  }, []);
  useEffect(() => () => { if (draft) URL.revokeObjectURL(draft.url); }, [draft]);

  async function choose(file) {
    if (!file) return;
    setBusy(true);
    setMessage('');
    setDraft(null);
    try {
      const blob = await shrinkMenuImage(file);
      if (blob.size > 900 * 1024) throw new Error('Choose a smaller image, ideally 1200 × 500 px.');
      setDraft({ blob, url: URL.createObjectURL(blob) });
    } catch (err) { setMessage(err.message); }
    finally { setBusy(false); }
  }

  async function save(remove) {
    if (remove && !window.confirm('Remove this offer from the order page?')) return;
    setBusy(true);
    setMessage('');
    try {
      if (remove) await adminApi.removeBanner(slot);
      else await adminApi.publishBanner(slot, alt.trim(), draft.blob);
      setDraft(null);
      setAlt('');
      setRows(null);
      await load();
      setMessage(remove ? 'Offer removed.' : 'Offer published. Refresh the order page to see it.');
    } catch (err) { setMessage(err.message); }
    finally { setBusy(false); }
  }

  return (
    <section className="page-section">
      <div className="panel form-panel">
        <h2>Order banners</h2>
        <p className="muted">Slides appear in number order before the pizza banner. Use a wide image (1200 × 500 px). Set discounts separately in Happy Hour.</p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {[1, 2, 3, 4, 5].map(String).map(id => (
            <button key={id} disabled={busy || !rows} aria-pressed={id === slot}
              className={'btn ' + (id === slot ? 'btn-dark' : 'btn-outline')}
              onClick={() => {
                if (id === slot) return;
                setSlot(id); setDraft(null); setAlt(''); setMessage('');
              }}>
              Slide {id}{rows?.some(b => b.slot === id) ? ' · Live' : ''}
            </button>
          ))}
        </div>
        {(draft || current) && (
          <div style={{ maxWidth: 480, marginBlock: 12 }}>
            <img style={{ width: '100%', aspectRatio: '12/5', objectFit: 'contain', background: '#211b18', borderRadius: 14 }}
              src={draft?.url || API_BASE + '/api/order-banners/' + slot + '?v=' + current.version}
              alt={draft ? alt : current.alt} />
            <small>{draft ? 'Preview' : current.alt}</small>
          </div>
        )}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', marginTop: 14 }}>
          <input type="file" accept="image/png,image/jpeg,image/webp" aria-label="Upload banner" disabled={busy || !rows}
            style={{ maxWidth: '100%' }} onChange={e => { choose(e.target.files[0]); e.target.value = ''; }} />
          <input className="input" style={{ flex: '1 1 220px' }} placeholder="Offer description for screen readers"
            aria-label="Offer description" maxLength={160} disabled={busy} value={alt} onChange={e => setAlt(e.target.value)} />
          <button className="btn btn-dark" disabled={busy || !draft || !alt.trim() || !rows} onClick={() => save(false)}>
            {current ? 'Replace live banner' : 'Publish banner'}
          </button>
          {current && <button className="btn btn-outline" disabled={busy} onClick={() => save(true)}>Remove live banner</button>}
        </div>
        <p role="status">{busy ? 'Working…' : message}</p>
      </div>
    </section>
  );
}
