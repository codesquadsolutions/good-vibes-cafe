const LEVEL_COPY = {
  calm: 'Kitchen clear',
  steady: 'Kitchen warming up',
  busy: 'Kitchen cooking',
  slammed: 'Kitchen slammed',
};

export function kitchenHeatLevel({ sent = 0, preparing = 0, ready = 0 }) {
  const score = sent * 2 + preparing + ready;
  if (score === 0) return 'calm';
  if (score <= 3) return 'steady';
  if (score <= 7) return 'busy';
  return 'slammed';
}

/** Animated kitchen load meter: flames grow and tickets stack on the pass as load rises. */
export default function StationHeatBadge({ sent = 0, preparing = 0, ready = 0, compact = false, onClick }) {
  const total = sent + preparing + ready;
  const level = kitchenHeatLevel({ sent, preparing, ready });
  const flames = { calm: 1, steady: 2, busy: 3, slammed: 4 }[level];
  const tickets = Math.min(6, total);
  const label = LEVEL_COPY[level];
  const detail =
    total === 0
      ? 'No tickets on the pass'
      : [sent && `${sent} new`, preparing && `${preparing} cooking`, ready && `${ready} ready`]
          .filter(Boolean)
          .join(' · ');

  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      {...(onClick ? { type: 'button', onClick } : { role: 'status' })}
      className={`heat-badge heat-${level}${compact ? ' heat-compact' : ''}`}
      aria-label={`${label}. ${detail}.`}
      title={detail}
    >
      <span className="heat-stage" aria-hidden="true">
        <span className="heat-steam">
          <i />
          <i />
          <i />
        </span>
        <span className="heat-flames">
          {Array.from({ length: flames }).map((_, i) => (
            <i key={i} style={{ '--f': i }} />
          ))}
        </span>
        <span className="heat-grill" />
        <span className="heat-pass">
          {Array.from({ length: tickets }).map((_, i) => (
            <i key={i} style={{ '--t': i }} />
          ))}
        </span>
      </span>
      <span className="heat-copy">
        <strong>{label}</strong>
        <small>{detail}</small>
      </span>
    </Tag>
  );
}
