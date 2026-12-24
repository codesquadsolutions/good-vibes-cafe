import { Plus, Trash2, X } from 'lucide-react';

const emptyChoice = () => ({ name: '', price: '' });
const emptyGroup = () => ({ name: '', required: true, multi: false, choices: [emptyChoice(), emptyChoice()] });

/** API option groups → editable form rows (prices as strings). */
export function optionsToForm(options) {
  return (Array.isArray(options) ? options : []).map((g) => ({
    name: g.name || '',
    required: g.required !== false,
    multi: g.multi === true,
    choices: (g.choices || []).map((c) => ({ name: c.name || '', price: c.price ? String(c.price) : '' })),
  }));
}

/** Form rows → API payload; blank choices and groups without choices are dropped. */
export function optionsFromForm(groups) {
  return (groups || [])
    .map((g) => ({
      name: g.name.trim(),
      required: Boolean(g.required),
      multi: Boolean(g.multi),
      choices: g.choices
        .map((c) => ({ name: c.name.trim(), price: Math.max(0, Math.round(Number(c.price) || 0)) }))
        .filter((c) => c.name),
    }))
    .filter((g) => g.name && g.choices.length);
}

export default function MenuOptionsEditor({ value, onChange }) {
  const groups = value || [];
  const setGroup = (gi, patch) => onChange(groups.map((g, i) => (i === gi ? { ...g, ...patch } : g)));
  const setChoice = (gi, ci, patch) =>
    setGroup(gi, { choices: groups[gi].choices.map((c, i) => (i === ci ? { ...c, ...patch } : c)) });

  return (
    <div className="field field-span-2 menu-options-editor">
      <span>Options</span>
      <p className="muted menu-options-hint">
        Choices the customer picks when ordering, e.g. Style: Steamed / Fried. Extra price is added to the item price.
      </p>
      {groups.map((group, gi) => (
        <div className="menu-option-group" key={gi}>
          <div className="menu-option-group-head">
            <input
              className="input"
              placeholder="Option name, e.g. Style"
              value={group.name}
              maxLength={40}
              onChange={(e) => setGroup(gi, { name: e.target.value })}
            />
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              aria-label="Remove option"
              title="Remove option"
              onClick={() => onChange(groups.filter((_, i) => i !== gi))}
            >
              <Trash2 size={15} />
            </button>
          </div>
          <div className="check-row">
            <label className="check-pill">
              <input
                type="checkbox"
                checked={group.required}
                onChange={(e) => setGroup(gi, { required: e.target.checked })}
              />
              Must choose
            </label>
            <label className="check-pill">
              <input
                type="checkbox"
                checked={group.multi}
                onChange={(e) => setGroup(gi, { multi: e.target.checked })}
              />
              Can pick more than one
            </label>
          </div>
          {group.choices.map((choice, ci) => (
            <div className="menu-option-choice" key={ci}>
              <input
                className="input"
                placeholder={ci === 0 ? 'e.g. Steamed' : ci === 1 ? 'e.g. Fried' : 'Choice'}
                value={choice.name}
                maxLength={40}
                onChange={(e) => setChoice(gi, ci, { name: e.target.value })}
              />
              <input
                className="input"
                type="number"
                min="0"
                max="9999"
                placeholder="+₹0"
                aria-label="Extra price"
                value={choice.price}
                onChange={(e) => setChoice(gi, ci, { price: e.target.value })}
              />
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                aria-label="Remove choice"
                title="Remove choice"
                disabled={group.choices.length <= 1}
                onClick={() => setGroup(gi, { choices: group.choices.filter((_, i) => i !== ci) })}
              >
                <X size={14} />
              </button>
            </div>
          ))}
          {group.choices.length < 12 ? (
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => setGroup(gi, { choices: [...group.choices, emptyChoice()] })}
            >
              <Plus size={14} /> Add choice
            </button>
          ) : null}
        </div>
      ))}
      {groups.length < 6 ? (
        <button type="button" className="btn btn-outline" onClick={() => onChange([...groups, emptyGroup()])}>
          <Plus size={14} /> Add option
        </button>
      ) : null}
    </div>
  );
}
