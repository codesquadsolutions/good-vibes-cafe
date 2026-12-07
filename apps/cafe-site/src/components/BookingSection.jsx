import { useEffect, useState } from 'react';
import { CalendarCheck, Check, Copy, MessageCircle } from 'lucide-react';
import {
  BOOKING_ADDONS,
  CAFE_INFO,
  DEFAULT_OFFER,
  SPACES,
  TIME_SLOTS,
} from '../data/cafeData';
import { api } from '../lib/api';
import { captureUtmParams, trackEvent } from '../lib/tracking';

const BOOKING_TYPES = [
  { value: 'TABLE', label: 'Table' },
  { value: 'CELEBRATION', label: 'Celebration' },
  { value: 'MEETING', label: 'Meeting' },
  { value: 'EVENT', label: 'Event' },
];

function getTodayIST() {
  const now = new Date();
  const ist = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
}

export default function BookingSection({ preset }) {
  const [offer, setOffer] = useState(DEFAULT_OFFER);
  const [copied, setCopied] = useState(false);
  const [spaces, setSpaces] = useState(SPACES);

  const [type, setType] = useState('TABLE');
  const [spaceSlug, setSpaceSlug] = useState('brick-terrace');
  const [tableId, setTableId] = useState('');
  const [date, setDate] = useState(getTodayIST);
  const [timeSlot, setTimeSlot] = useState('19:00');
  const [guestCount, setGuestCount] = useState(4);
  const [addons, setAddons] = useState([]);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [occasionNotes, setOccasionNotes] = useState('');

  const [availability, setAvailability] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [confirmed, setConfirmed] = useState(null);

  const selectedSpace = spaces.find((s) => s.slug === spaceSlug);
  const spaceTables = selectedSpace?.tables || [];
  const isTableBooking = type === 'TABLE';
  const slotTables = availability[timeSlot]?.availableTables || [];

  useEffect(() => {
    api
      .getActiveOffer()
      .then((res) => {
        if (res?.offer) setOffer(res.offer);
      })
      .catch(() => {
        // fallback to DEFAULT_OFFER if API is offline in preview
      });

    api
      .getSpaces()
      .then((res) => {
        if (Array.isArray(res?.spaces) && res.spaces.length > 0) {
          setSpaces(res.spaces);
        }
      })
      .catch(() => {
        // keep static SPACES fallback
      });
  }, []);

  useEffect(() => {
    if (!preset) return;
    if (preset.type) setType(preset.type);
    if (preset.spaceSlug) setSpaceSlug(preset.spaceSlug);
    if (Array.isArray(preset.addons)) setAddons(preset.addons);
    if (preset.occasionNotes) setOccasionNotes(preset.occasionNotes);
    if (preset.type === 'CELEBRATION' && guestCount < 6) setGuestCount(10);
    setTableId('');
    setConfirmed(null);
  }, [preset]);

  useEffect(() => {
    let active = true;
    api
      .getAvailability(date, spaceSlug, guestCount, type)
      .then((res) => {
        if (!active || !Array.isArray(res?.slots)) return;
        const map = {};
        for (const s of res.slots) {
          map[s.timeSlot] = s;
        }
        setAvailability(map);
      })
      .catch(() => {
        if (active) setAvailability({});
      });
    return () => {
      active = false;
    };
  }, [date, spaceSlug, guestCount, type]);

  useEffect(() => {
    setTableId('');
  }, [spaceSlug, type, date, timeSlot, guestCount]);

  const toggleAddon = (label) => {
    setAddons((prev) =>
      prev.includes(label) ? prev.filter((item) => item !== label) : [...prev, label],
    );
  };

  const copyOfferCode = () => {
    navigator.clipboard?.writeText(offer.code).catch(() => {});
    setCopied(true);
    trackEvent('OfferCopied', { code: offer.code });
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const cleanPhone = customerPhone.replace(/[^\d]/g, '');
    if (cleanPhone.length < 10) {
      setError('Please enter a valid 10-digit mobile number so we can confirm your booking.');
      return;
    }

    setSubmitting(true);
    const utm = captureUtmParams();
    try {
      const res = await api.createBooking({
        type,
        spaceSlug,
        tableId: isTableBooking && tableId ? tableId : null,
        date,
        timeSlot,
        guestCount: Number(guestCount),
        customerName: customerName.trim(),
        customerPhone: cleanPhone,
        occasionNotes: occasionNotes.trim(),
        addons,
        utmSource: utm.utmSource || null,
        utmCampaign: utm.utmCampaign || null,
        utmContent: utm.utmContent || null,
      });
      setConfirmed(res.booking);
      trackEvent('BookingConfirmed', {
        booking_type: type,
        space: spaceSlug,
        table: res.booking?.table?.label || null,
        guests: Number(guestCount),
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not reach the booking server. Please call 9916087397 to reserve immediately.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const buildWhatsAppLink = (booking) => {
    const spaceName =
      booking.space?.name || spaces.find((s) => s.slug === spaceSlug)?.name || 'Good Vibes Cafe';
    const tableBit = booking.table?.label ? `, Table: ${booking.table.label}` : '';
    const text = `Hi Good Vibes Cafe! My booking code is ${booking.code}. Type: ${booking.type}, Space: ${spaceName}${tableBit}, Date: ${booking.date} at ${booking.timeSlot}, Guests: ${booking.guestCount}, Name: ${booking.customerName}.`;
    return `https://wa.me/${CAFE_INFO.whatsappNumber}?text=${encodeURIComponent(text)}`;
  };

  return (
    <section id="book" className="section section-dark booking-section">
      <div className="wrap">
        <div className="section-head">
          <div>
            <p className="kicker kicker-light">Walk-In Offer & Instant Booking</p>
            <h2 className="serif section-title">Lock in your table or event in 30 seconds</h2>
          </div>
          <p className="section-sub booking-sub">
            Zero booking fee. Your reservation goes straight to our Bhogadi manager dashboard for
            instant confirmation.
          </p>
        </div>

        <div className="booking-layout">
          <div>
            <div className="offer-ticket">
              <p className="offer-ticket-label">Walk-In Counter Offer</p>
              <h3 className="serif">{offer.title}</h3>
              <p className="offer-terms">{offer.description}</p>
              <div className="offer-code-box">
                <strong>{offer.code}</strong>
                <button type="button" className="offer-copy-btn" onClick={copyOfferCode}>
                  {copied ? (
                    <>
                      <Check size={13} style={{ verticalAlign: '-2px' }} /> Copied
                    </>
                  ) : (
                    <>
                      <Copy size={13} style={{ verticalAlign: '-2px' }} /> Copy Code
                    </>
                  )}
                </button>
              </div>
              <div className="offer-valid">
                Show this code at the counter · Valid till {offer.validUntil || 'this month'}
              </div>
            </div>

            <div className="offer-side-photo">
              <img
                src="/media/real/real-2-800.webp"
                alt="Entrance of Good Vibes Cafe with the cake display case and warm yellow walls"
                loading="lazy"
              />
            </div>
          </div>

          <div className="booking-card">
            {confirmed ? (
              <div className="booking-success">
                <p className="kicker">Reservation Received</p>
                <h3 className="serif">We’ve saved your spot, {confirmed.customerName}!</h3>
                <div className="booking-code-pill">{confirmed.code}</div>
                <p className="booking-card-sub">
                  <strong>{confirmed.type}</strong> ·{' '}
                  {confirmed.space?.name || 'Preferred Cafe Zone'}
                  {confirmed.table?.label ? ` · Table ${confirmed.table.label}` : ''} ·{' '}
                  {confirmed.date} at {confirmed.timeSlot} · {confirmed.guestCount} guests
                </p>
                <p style={{ fontSize: '0.92rem', lineHeight: 1.6, marginBottom: '1.3rem' }}>
                  Our manager has received your request on the live dashboard and will confirm on{' '}
                  <strong>{confirmed.customerPhone}</strong>. Want instant WhatsApp confirmation?
                </p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
                  <a
                    href={buildWhatsAppLink(confirmed)}
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-brick"
                  >
                    <MessageCircle size={17} /> Send on WhatsApp
                  </a>
                  <button
                    type="button"
                    className="btn btn-ghost-dark"
                    onClick={() => setConfirmed(null)}
                  >
                    Make another booking
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="booking-form">
                <h3 className="serif booking-heading">Reserve Your Space</h3>
                <p className="booking-card-sub">
                  Choose a table, celebration hall, meeting setup, or full event block.
                </p>

                <label className="form-label">What are you booking?</label>
                <div className="type-pills" role="radiogroup" aria-label="Booking type">
                  {BOOKING_TYPES.map((item) => (
                    <button
                      key={item.value}
                      type="button"
                      className={`type-pill ${type === item.value ? 'active' : ''}`}
                      onClick={() => {
                        setType(item.value);
                        if (item.value === 'CELEBRATION') setSpaceSlug('celebration-room');
                      }}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                <div className="form-grid-2">
                  <div className="span-2">
                    <label className="form-label" htmlFor="booking-space">
                      Preferred Space
                    </label>
                    <select
                      id="booking-space"
                      className="field-select"
                      value={spaceSlug}
                      onChange={(e) => setSpaceSlug(e.target.value)}
                    >
                      {spaces.map((s) => (
                        <option key={s.slug} value={s.slug}>
                          {s.name} ({s.capacity}
                          {Array.isArray(s.tables) && s.tables.length
                            ? ` · ${s.tables.length} tables`
                            : ''}
                          )
                        </option>
                      ))}
                    </select>
                  </div>

                  {isTableBooking && spaceTables.length > 0 && (
                    <div className="span-2">
                      <label className="form-label" htmlFor="booking-table">
                        Table (optional — we auto-assign if empty)
                      </label>
                      <select
                        id="booking-table"
                        className="field-select"
                        value={tableId}
                        onChange={(e) => setTableId(e.target.value)}
                      >
                        <option value="">Auto-assign best fit</option>
                        {(slotTables.length > 0 ? slotTables : spaceTables).map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.label} · {t.seats} seats
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div>
                    <label className="form-label" htmlFor="booking-guests">
                      Guests
                    </label>
                    <input
                      id="booking-guests"
                      type="number"
                      min={1}
                      max={60}
                      className="field-input"
                      value={guestCount}
                      onChange={(e) => setGuestCount(e.target.value)}
                      required
                    />
                  </div>

                  <div>
                    <label className="form-label" htmlFor="booking-date">
                      Date
                    </label>
                    <input
                      id="booking-date"
                      type="date"
                      min={getTodayIST()}
                      className="field-input"
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      required
                    />
                  </div>

                  <div className="m-full">
                    <label className="form-label" htmlFor="booking-phone">
                      Mobile / WhatsApp
                    </label>
                    <input
                      id="booking-phone"
                      type="tel"
                      placeholder="10-digit number"
                      className="field-input"
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      required
                    />
                  </div>

                  <div className="m-full">
                    <label className="form-label" htmlFor="booking-name">
                      Your Name
                    </label>
                    <input
                      id="booking-name"
                      type="text"
                      placeholder="e.g. Rohan Shetty"
                      className="field-input"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      required
                    />
                  </div>

                  <div className="span-2">
                    <label className="form-label" htmlFor="booking-notes">
                      Occasion / Special Request
                    </label>
                    <input
                      id="booking-notes"
                      type="text"
                      placeholder="Birthday cake, Jain food, projector..."
                      className="field-input"
                      value={occasionNotes}
                      onChange={(e) => setOccasionNotes(e.target.value)}
                    />
                  </div>
                </div>

                <label className="form-label">Time (12 PM – 10 PM)</label>
                <div className="slot-grid">
                  {TIME_SLOTS.map((slot) => {
                    const info = availability[slot.value];
                    const disabled = info ? !info.available : false;
                    return (
                      <button
                        key={slot.value}
                        type="button"
                        disabled={disabled}
                        title={info?.blockedReason || ''}
                        className={`slot-chip ${timeSlot === slot.value ? 'active' : ''}`}
                        onClick={() => setTimeSlot(slot.value)}
                      >
                        {slot.label}
                      </button>
                    );
                  })}
                </div>

                <label className="form-label">Add-ons</label>
                <div className="addon-chips">
                  {BOOKING_ADDONS.map((label) => (
                    <button
                      key={label}
                      type="button"
                      className={`addon-chip ${addons.includes(label) ? 'active' : ''}`}
                      onClick={() => toggleAddon(label)}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {error && <div className="form-error">{error}</div>}

                <button
                  type="submit"
                  className="btn btn-brick booking-submit"
                  disabled={submitting}
                >
                  <CalendarCheck size={18} />
                  {submitting ? 'Confirming slot...' : 'Confirm My Booking'}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
