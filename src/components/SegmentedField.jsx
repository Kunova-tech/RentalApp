// A labelled choice shown as side-by-side buttons (e.g. Condition: New | Used).
// Built from radio buttons, so arrow keys move between the choices.
// options: [{ value, label, tone }] — tone picks the colour when chosen (green / blue)
export default function SegmentedField({ name, label, options, value, onChange, disabled = false }) {
  return (
    <fieldset className="form-field form-segmented" disabled={disabled}>
      <legend>{label}</legend>
      <div className="form-segmented__track">
        {options.map((o) => (
          <label key={o.value} className={`form-segmented__option form-segmented__option--${o.tone}`}>
            <input
              type="radio"
              name={name}
              value={o.value}
              checked={value === o.value}
              onChange={() => onChange(o.value)}
            />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}
