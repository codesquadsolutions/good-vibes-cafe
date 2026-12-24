import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { PackageCheck, X } from 'lucide-react';

const STORAGE_KEY = 'gvc.morningStockCheck';
const SNOOZE_MS = 60 * 60 * 1000;
/** Don't ask before the cafe day starts (IST). */
const FIRST_HOUR = 6;

function istNow() {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      hour12: false,
    })
      .formatToParts(new Date())
      .map((p) => [p.type, p.value]),
  );
  return { ymd: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) % 24 };
}

function readState() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') || {};
  } catch {
    return {};
  }
}

function writeState(next) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* private mode — the check just asks again */
  }
}

/** Once a day per device: ask whether items still marked sold out are back in stock. */
export default function MorningStockCheck({ categories, enabled, onMarkAvailable }) {
  const [tick, setTick] = useState(0);
  const [dismissed, setDismissed] = useState(false);
  /** item id -> 'back' | 'out' | 'saving' */
  const [answers, setAnswers] = useState({});

  useEffect(() => {
    const timer = window.setInterval(() => setTick((t) => t + 1), 5 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, []);

  const soldOut = useMemo(
    () =>
      (categories || [])
        .filter((cat) => cat.active !== false)
        .flatMap((cat) =>
          (cat.items || [])
            .filter((item) => item.active !== false && item.available === false)
            .map((item) => ({ ...item, categoryName: cat.name })),
        ),
    [categories],
  );

  const due = useMemo(() => {
    if (!enabled || dismissed) return false;
    const { ymd, hour } = istNow();
    if (hour < FIRST_HOUR) return false;
    const saved = readState();
    if (saved.doneDate === ymd) return false;
    if (saved.snoozeUntil && Date.now() < saved.snoozeUntil) return false;
    return true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, dismissed, tick]);

  const pending = soldOut.filter((item) => !answers[item.id] || answers[item.id] === 'saving');
  const answered = Object.keys(answers).length > 0;
  const loaded = (categories || []).length > 0;

  const finish = () => {
    writeState({ doneDate: istNow().ymd });
    setDismissed(true);
  };

  const later = () => {
    writeState({ ...readState(), snoozeUntil: Date.now() + SNOOZE_MS });
    setDismissed(true);
    window.setTimeout(() => setDismissed(false), SNOOZE_MS + 1000);
  };

  useEffect(() => {
    if (!due || !loaded) return;
    // Nothing sold out this morning, or every item answered: done for today, so items
    // marked sold out later in the day don't trigger the morning prompt.
    if ((!answered && soldOut.length === 0) || (answered && pending.length === 0)) finish();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [due, loaded, answered, soldOut.length, pending.length]);

  if (!due || soldOut.length === 0) return null;

  const markBack = async (item) => {
    setAnswers((a) => ({ ...a, [item.id]: 'saving' }));
    try {
      await onMarkAvailable(item);
      setAnswers((a) => ({ ...a, [item.id]: 'back' }));
    } catch {
      setAnswers((a) => {
        const next = { ...a };
        delete next[item.id];
        return next;
      });
    }
  };

  const stillOut = (item) => setAnswers((a) => ({ ...a, [item.id]: 'out' }));

  return createPortal(
    <div className="stock-check-scrim" role="presentation">
      <section className="stock-check" role="dialog" aria-modal="true" aria-labelledby="stock-check-title">
        <header>
          <PackageCheck size={20} />
          <div>
            <h2 id="stock-check-title">Good morning — stock check</h2>
            <p>
              {soldOut.length} item{soldOut.length === 1 ? ' is' : 's are'} still marked sold out. Are they back in
              stock today?
            </p>
          </div>
          <button type="button" className="stock-check-x" onClick={later} aria-label="Ask me later">
            <X size={18} />
          </button>
        </header>
        <ul>
          {soldOut.map((item) => {
            const answer = answers[item.id];
            return (
              <li key={item.id}>
                <span>
                  <strong>{item.name}</strong>
                  <small>{item.categoryName}</small>
                </span>
                {answer === 'out' ? (
                  <em className="stock-check-tag out">Still out</em>
                ) : (
                  <span className="stock-check-actions">
                    <button
                      type="button"
                      className="btn btn-dark"
                      disabled={answer === 'saving'}
                      onClick={() => markBack(item)}
                    >
                      {answer === 'saving' ? 'Saving…' : 'Back in stock'}
                    </button>
                    <button type="button" className="btn btn-outline" onClick={() => stillOut(item)}>
                      Still out
                    </button>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
        <footer>
          <button type="button" className="btn btn-outline" onClick={later}>
            Ask me later
          </button>
          <button type="button" className="btn btn-dark" onClick={finish}>
            Done for today
          </button>
        </footer>
      </section>
    </div>,
    document.body,
  );
}
