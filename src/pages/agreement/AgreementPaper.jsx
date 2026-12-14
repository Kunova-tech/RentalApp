import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { CheckIcon, ChevronDownIcon, ChevronUpIcon, CloseIcon, GripIcon, PlusIcon } from '../../components/icons'
import {
  findMachine,
  formatMoney,
  tidyMoney,
} from './agreementTemplate'
import { useLanguage } from '../../contexts/LanguageContext'
import { agreementCharges, validAgreementRate } from '../../utils/agreementCharges'
import { DEMO_MACHINES } from '../../demodata/demoMachines'
import companyLogo from '../../assets/hw-logo.png'
import DateInput from '../../components/DateInput'
import { formatDate } from '../../utils/dates'
import { machineTypeLabel } from '../../utils/machineOptions'

// The agreement in the "Modern clean" layout, filled in directly on the page.
// Words printed on the agreement stay in English (it is printed for the hirer);
// the editing controls follow the app language.

const PERIODS = ['day', 'week', 'month', 'rental']
const hasInvalidRateFormat = ({ rate }) => Boolean(String(rate ?? '').trim()) && !validAgreementRate(rate)

// Both contracts (rental and return) are on the page at once, one hidden, so every
// element id starts with the contract's own prefix (e.g. "agr-return-no")
const IdPrefix = createContext('agr')
const Machines = createContext(DEMO_MACHINES)
const ReadOnly = createContext(false)

// Text boxes only print the part that fits, so every value is also written out
// as plain text that is shown only when printing (and can wrap onto more lines).
// Dates use dd/mm/yyyy in both view and print.
const printText = (value, type) => {
  if (type === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(value ?? '')) {
    return formatDate(value)
  }
  return value ?? ''
}

function PrintValue({ value, type, className = '' }) {
  const readOnly = useContext(ReadOnly)
  return (
    <span className={`agr-print ${className}`} aria-hidden={readOnly ? undefined : true}>
      {printText(value, type)}
    </span>
  )
}

// A text box that wraps and grows to show its full value.
// Enter does nothing, so the value stays one piece of text like the other fields.
const fitHeight = (el) => {
  if (!el.offsetParent || !el.clientWidth) return false // hidden (e.g. the other contract's tab)
  el.style.height = 'auto'
  el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`
  return true
}

function WrapInput({ className, ...props }) {
  const ref = useRef(null)
  useLayoutEffect(() => {
    fitHeight(ref.current)
  }, [props.value])
  // Measure again when it becomes visible or gets wider/narrower (the text rewraps)
  useEffect(() => {
    const el = ref.current
    let width = -1
    const observer = new ResizeObserver(() => {
      if (el.clientWidth !== width && fitHeight(el)) width = el.clientWidth
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return (
    <textarea
      autoComplete="off"
      ref={ref}
      rows={1}
      className={`${className} agr-input--wrap`}
      onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
      {...props}
    />
  )
}

// One "Label  value" line. In customize mode: rename the label, drag ⋮⋮, ↑ ↓ and ×.
function PaperField({ section, field, index, count, value, onChange, customizing, drag, on, locked, dateControls, renderControl }) {
  const { t } = useLanguage()
  const id = `${useContext(IdPrefix)}-${field.id}`
  const isMoney = field.type === 'money'
  const wraps = field.type === 'text' || field.lines > 1
  const labelAtFocus = useRef('')

  return (
    <div
      className={`agr-field${field.lines > 1 ? ' agr-field--wrap' : ''}${drag.over === field.id ? ' agr-field--drop' : ''}${
        drag.moving === field.id ? ' agr-field--moving' : ''
      }`}
      onDragOver={(e) => {
        if (drag.section !== section.id) return
        e.preventDefault()
        on.dragOver(field.id)
      }}
      onDrop={(e) => {
        if (drag.section !== section.id) return
        e.preventDefault()
        on.drop(section.id, field.id)
      }}
    >
      {customizing && (
        <button
          type="button"
          className="agr-tool agr-field__grip"
          draggable
          aria-label={t('agreement.drag', { name: field.label })}
          data-tooltip={t('agreement.drag', { name: field.label })}
          onDragStart={(e) => {
            e.dataTransfer.effectAllowed = 'move'
            e.dataTransfer.setData('text/plain', field.id)
            on.dragStart(section.id, field.id)
          }}
          onDragEnd={on.dragEnd}
        >
          <GripIcon width={16} height={16} />
        </button>
      )}
      {/* In customize mode the label itself can be renamed; an empty name goes back to the old one */}
      {customizing ? (
        <input
          autoComplete="off"
          className="agr-label-input"
          aria-label={t('agreement.fieldName')}
          value={field.label}
          onFocus={() => (labelAtFocus.current = field.label)}
          onChange={(e) => on.rename(section.id, field.id, e.target.value)}
          onBlur={(e) => {
            on.rename(section.id, field.id, e.target.value.trim() || labelAtFocus.current)
            labelAtFocus.current = ''
          }}
        />
      ) : (
        <label className="agr-field__label" htmlFor={id}>
          {field.label}{dateControls?.required && <span aria-hidden="true"> *</span>}
        </label>
      )}
      {renderControl ? renderControl(id) : wraps ? (
        <WrapInput
          id={id}
          aria-label={customizing ? field.label : undefined}
          className="agr-input"
          value={value ?? ''}
          onChange={(e) => onChange(field.id, e.target.value.replace(/\s*\n\s*/g, ' '))}
        />
      ) : field.type === 'date' ? (
        <DateInput {...dateControls} id={id} aria-label={field.label} className="agr-input" disabled={locked}
          value={value ?? ''} onChange={dateControls?.onChange ?? ((e) => onChange(field.id, e.target.value))} />
      ) : (
        <input
          autoComplete="off"
          id={id}
          aria-label={customizing ? field.label : undefined}
          className={`agr-input${isMoney ? ' agr-input--money' : ''}`}
          type={field.type === 'date' ? 'date' : 'text'}
          inputMode={isMoney || field.type === 'number' ? 'decimal' : undefined}
          placeholder={isMoney ? '0.00' : undefined}
          value={value ?? ''}
          data-tooltip={field.type === 'text' && value ? value : undefined}
          onChange={(e) => onChange(field.id, e.target.value)}
          onBlur={isMoney ? (e) => onChange(field.id, tidyMoney(e.target.value)) : undefined}
        />
      )}
      <PrintValue value={value} type={field.type} className={isMoney ? 'agr-print--money' : ''} />
      {customizing && (
        <span className="agr-field__tools">
          <button
            type="button"
            className="agr-tool"
            data-focus={`up-${field.id}`}
            disabled={index === 0}
            aria-label={t('agreement.moveUp', { name: field.label })}
            onClick={() => on.move(section.id, field.id, -1)}
          >
            <ChevronUpIcon width={15} height={15} />
          </button>
          <button
            type="button"
            className="agr-tool"
            data-focus={`down-${field.id}`}
            disabled={index === count - 1}
            aria-label={t('agreement.moveDown', { name: field.label })}
            onClick={() => on.move(section.id, field.id, 1)}
          >
            <ChevronDownIcon width={15} height={15} />
          </button>
          <button
            type="button"
            className="agr-tool agr-tool--danger"
            aria-label={t('agreement.deleteField', { name: field.label })}
            onClick={() => on.remove(section.id, field.id)}
          >
            <CloseIcon width={15} height={15} />
          </button>
        </span>
      )}
    </div>
  )
}

// "Add field": name + type, added at the end of the group
function AddField({ section, open, onOpen, onClose, onAdd }) {
  const { t } = useLanguage()
  const [name, setName] = useState('')
  const [type, setType] = useState('text')
  const [error, setError] = useState('')
  const nameRef = useRef(null)
  const errorId = `${useContext(IdPrefix)}-add-error-${section.id}`

  // Opening the form puts the cursor in the name box
  useEffect(() => {
    if (open) nameRef.current?.focus()
  }, [open])

  if (!open) {
    return (
      <button type="button" className="agr-add" data-focus={`add-${section.id}`} onClick={onOpen}>
        <PlusIcon width={15} height={15} />
        {t('agreement.addField')}
      </button>
    )
  }

  const submit = (e) => {
    e.preventDefault()
    if (!name.trim()) {
      setError(t('agreement.nameRequired'))
      return
    }
    onAdd(section.id, name.trim(), type)
    setName('')
    setType('text')
    setError('')
  }

  return (
    <form autoComplete="off" className="agr-add-form" onSubmit={submit} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <input
        autoComplete="off"
        ref={nameRef}
        className="agr-add-form__name"
        aria-label={t('agreement.fieldName')}
        placeholder={t('agreement.fieldNamePh')}
        value={name}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={error ? errorId : undefined}
        onChange={(e) => {
          setName(e.target.value)
          if (error) setError('')
        }}
      />
      <select aria-label={t('agreement.fieldType')} value={type} onChange={(e) => setType(e.target.value)}>
        {['text', 'date', 'number', 'money'].map((v) => (
          <option key={v} value={v}>
            {t(`agreement.type.${v}`)}
          </option>
        ))}
      </select>
      <button type="submit" className="btn btn--primary agr-add-form__btn">
        <CheckIcon width={15} height={15} />
        {t('agreement.add')}
      </button>
      <button type="button" className="btn agr-add-form__btn" onClick={onClose}>
        {t('form.cancel')}
      </button>
      {error && (
        <p className="agr-add-form__error" id={errorId}>
          {error}
        </p>
      )}
    </form>
  )
}

// The fields of one group, plus "Add field" while customizing
function FieldGroup({ section, className = '', values, onChange, customizing, adding, drag, on, lockedFields, hireDates, companyControl }) {
  const fields = companyControl && !section.fields.some((field) => field.id === 'customer')
    ? [{ id: 'customer', label: 'Name', type: 'text' }, ...section.fields]
    : section.fields
  return (
    <div className={`agr-group ${className}`}>
      {fields.map((field, i) => (
        <PaperField
          key={field.id}
          section={section}
          field={field}
          index={i}
          count={fields.length}
          value={values[field.id]}
          locked={lockedFields?.has(field.id)}
          dateControls={hireDates?.[field.id]}
          renderControl={field.id === 'customer' ? companyControl : undefined}
          onChange={onChange}
          customizing={customizing}
          drag={drag}
          on={on}
        />
      ))}
      {customizing && (
        <AddField
          section={section}
          open={adding === section.id}
          onOpen={() => on.openAdd(section.id)}
          onClose={on.closeAdd}
          onAdd={on.add}
        />
      )}
    </div>
  )
}

// Company heading on the left; in customize mode every line can be changed
function Company({ header, onChange, customizing }) {
  const { t } = useLanguage()
  const edit = (key, className = '') => (
    <input
      autoComplete="off"
      className={`agr-head-input ${className}`}
      aria-label={t(`agreement.header.${key}`)}
      placeholder={t(`agreement.header.${key}`)}
      value={header[key]}
      onChange={(e) => onChange(key, e.target.value)}
    />
  )

  if (customizing) {
    return (
      <div className="agr-brand agr-brand--editing">
        <p className="agr-edit-title">{t('agreement.header.group')}</p>
        {edit('name', 'agr-head-input--name')}
        <div className="agr-head-row">
          {edit('number')}
          {edit('sst')}
        </div>
        {edit('address')}
        <div className="agr-head-row">
          {edit('phone')}
          {edit('email')}
        </div>
      </div>
    )
  }

  // Heading band: registration on one line, phone / email on the next, then the
  // address (empty ones left out). A number never breaks in the middle.
  const line = (facts) => {
    const shown = facts.filter((v) => v?.trim())
    if (!shown.length) return null
    return (
      <p className="agr-band__meta">
        {shown.map((fact, i) => (
          <span key={fact} className="agr-band__fact">
            {i > 0 && (
              <span className="agr-band__sep" aria-hidden="true">
                |
              </span>
            )}
            {fact}
          </span>
        ))}
      </p>
    )
  }

  return (
    <div className="agr-band">
      <span className="agr-logo">
        <img src={companyLogo} alt="" />
      </span>
      <div className="agr-band__text">
        <p className="agr-band__name">{header.name}</p>
        {line([header.number && `Company No. ${header.number}`, header.sst && `SST No. ${header.sst}`])}
        {line([header.phone && `Tel ${header.phone}`, header.email])}
        {header.address && <p className="agr-band__meta">{header.address}</p>}
      </div>
    </div>
  )
}

function EquipmentDetails({ model = '', unitNo = '', serialNo = '' }) {
  return (
    <div className="agr-desc-meta agr-machine-details">
      <span>Model</span><span>: </span><span>{model}</span>
      <span>Unit No.</span><span>: </span><span>{unitNo}</span>
      <span>Serial No.</span><span>: </span><span>{serialNo}</span>
    </div>
  )
}

function RemoveEquipmentButton({ label, onClick }) {
  return (
    <button type="button" className="agr-tool agr-tool--danger agr-remove-machine" aria-label={label} onClick={onClick}>
      <CloseIcon width={11} height={11} />
    </button>
  )
}

// One machine line: type the Unit No and the machine's details appear
function ItemRow({ item, index, amount, equipmentLocked, onItem, removeMachine, machinePicker }) {
  const { t } = useLanguage()
  const m = findMachine(item.unit, useContext(Machines))
  const pre = useContext(IdPrefix)
  const readOnly = useContext(ReadOnly) || item.readOnly
  const missId = `${pre}-unit-miss-${item.id}`
  const rateErrorId = `${pre}-rate-error-${item.id}`
  const invalidRate = !readOnly && hasInvalidRateFormat(item)

  return (
    <tr>
      <td className="agr-items__no">{index + 1}</td>
      <td>
        <div className={`agr-unit${m ? ' agr-unit--found' : ''}${removeMachine && item.machineId ? ' agr-unit--removable' : ''}`}>
          {machinePicker && item.machineId ? (
            <div className="agr-equipment-row-picker">{machinePicker(item, m ? machineTypeLabel(m.type) : item.unit)}</div>
          ) : m ? <span>{machineTypeLabel(m.type)}</span> : equipmentLocked ? <span>{item.unit}</span> : <input
            autoComplete="off"
            className="agr-unit__input"
            list={`${pre}-units`}
            data-focus={`unit-${item.id}`}
            aria-label={t('agreement.unitLabel', { n: index + 1 })}
            aria-describedby={item.unit && !m ? missId : undefined}
            placeholder={t('agreement.unitPh')}
            value={item.unit}
            onChange={(e) => onItem(item.id, 'unit', e.target.value)}
          />}
          {removeMachine && item.machineId && (
            <RemoveEquipmentButton label={t('agreement.removeMachine', { unit: item.unit })}
              onClick={() => removeMachine(item.id)} />
          )}
        </div>
        {m && <PrintValue value={machineTypeLabel(m.type)} className="agr-print--unit" />}
        {m ? <EquipmentDetails model={m.model} unitNo={m.unitNo} serialNo={m.serialNo || '-'} /> : (
          item.unit && (
            <>
              <p className="agr-unit__miss" id={missId}>
                {t('agreement.unitMissing')}
              </p>
              <PrintValue value={item.unit} />
            </>
          )
        )}
      </td>
      <td className="agr-num">{m?.frpValue ? formatMoney(m.frpValue) : ''}</td>
      <td className="agr-num">
        <input
          autoComplete="off"
          className="agr-input agr-input--money"
          inputMode="decimal"
          placeholder={machinePicker && item.machineId ? undefined : '0.00'}
          aria-label={t('agreement.rateLabel', { n: index + 1 })}
          aria-required={!readOnly || undefined}
          aria-invalid={invalidRate || undefined}
          aria-describedby={invalidRate ? rateErrorId : undefined}
          data-rate-index={index}
          readOnly={readOnly}
          value={item.rate ?? ''}
          onChange={(e) => onItem(item.id, 'rate', e.target.value)}
          onBlur={(e) => {
            if (!readOnly && !Number.isFinite(item.rentalAmount) && validAgreementRate(e.target.value)) {
              onItem(item.id, 'rate', tidyMoney(e.target.value))
            }
          }}
        />
        {invalidRate && <p className="agr-unit__miss" id={rateErrorId}>{t('agreement.rateFormat')}</p>}
        <select
          className="agr-per"
          aria-label={t('agreement.perLabel', { n: index + 1 })}
          disabled={readOnly}
          value={item.per}
          onChange={(e) => onItem(item.id, 'per', e.target.value)}
        >
          {PERIODS.map((p) => (
            <option key={p} value={p}>
              / {p}
            </option>
          ))}
        </select>
        <PrintValue value={item.rate} />
        <PrintValue value={item.rate ? `/ ${item.per}` : ''} className="agr-per--print" />
      </td>
      <td className="agr-num agr-items__qty">
        <input
          autoComplete="off"
          className="agr-input agr-input--money"
          inputMode="numeric"
          aria-label={t('agreement.qtyLabel', { n: index + 1 })}
            readOnly
            disabled
          value={item.qty}
        />
        <PrintValue value={item.qty} />
      </td>
      <td className="agr-num agr-items__amount">{invalidRate ? '—' : item.rate !== '' ? formatMoney(amount) : ''}</td>
    </tr>
  )
}

export default function AgreementPaper({
  printLayout = false,
  scope = 'agr',
  readOnly = false,
  equipmentLocked = false,
  machines = DEMO_MACHINES,
  kind = 'rental',
  sourceRentalNumbers = [],
  paperRef,
  printPlan,
  header,
  onHeaderChange,
  template,
  values,
  onChange,
  items,
  prorate = false,
  showEmptyEquipmentRow = false,
  onItem,
  processControls,
  onAddEquipment,
  addEquipmentDisabled,
  addEquipmentHint,
  lockedFields,
  hireDates,
  customizing,
  adding,
  drag = { section: null, moving: null, over: null },
  on = {},
}) {
  const { t } = useLanguage()
  const pre = `${scope}-${kind}`
  const showPickerRow = showEmptyEquipmentRow && !printLayout
  const rowCount = items.length + Number(showPickerRow)
  const sections = (place) => template.filter((s) => s.place === place)
  const group = (section, className) => (
    <FieldGroup
      key={section.id}
      section={section}
      className={className}
      values={values}
      lockedFields={lockedFields}
      hireDates={hireDates}
      companyControl={section.id === 'hirer' && !readOnly && !printLayout && !customizing ? processControls?.company : undefined}
      onChange={onChange}
      customizing={customizing}
      adding={adding}
      drag={drag}
      on={on}
    />
  )

  const { amounts, rental, total } = agreementCharges(items, values, prorate, kind)
  const invalidRates = !readOnly && items.some(hasInvalidRateFormat)
  const charge = (id, label) => (
    <div className="agr-sum__row">
      <label htmlFor={`${pre}-${id}`}>{label}</label>
      <input
        autoComplete="off"
        id={`${pre}-${id}`}
        className="agr-input agr-input--money"
        inputMode="decimal"
        placeholder="0.00"
        value={values[id] ?? ''}
        onChange={(e) => onChange(id, e.target.value)}
        onBlur={(e) => onChange(id, tidyMoney(e.target.value))}
      />
      <PrintValue value={values[id] || '—'} className="agr-print--money" />
    </div>
  )
  const terms = header.terms.split('\n').filter((line) => line.trim())
  const signatureHeading = (key, label, fallback) => customizing ? (
    <input autoComplete="off" className="agr-head-input" aria-label={t(label)} placeholder={fallback}
      value={header[key] ?? fallback} onChange={(event) => onHeaderChange(key, event.target.value)} />
  ) : (
    <p className="agr-sign__who">{header[key]?.trim() || fallback}</p>
  )

  // A fill-in line under a signature (name, NRIC, date…). Empty lines print blank,
  // ready to be written on by hand.
  const signLine = (id, label, type = 'text') => (
    <div className="agr-sign__row">
      <label htmlFor={`${pre}-${id}`}>{label} :</label>
      {type === 'date' ? <DateInput id={`${pre}-${id}`} aria-label={label} className="agr-sign__input"
        value={values[id] ?? ''} onChange={(e) => onChange(id, e.target.value)} /> : <input
        autoComplete="off"
        id={`${pre}-${id}`}
        className="agr-sign__input"
        type={type}
        value={values[id] ?? ''}
        onChange={(e) => onChange(id, e.target.value)}
      />}
      <PrintValue value={values[id]} type={type} className="agr-print--line" />
    </div>
  )

  // Pieces of the paper. On screen (and while printing is being measured) they run
  // as one flow; when printing, they are laid out on the planned pages.
  const headPart = (
    <header className="agr-head">
      <Company header={header} onChange={onHeaderChange} customizing={customizing} />
      {/* Title on the left; Agreement No. / Date / A/C No. side by side on the right */}
      <div className="agr-doc">
        {customizing ? (
          <input
                autoComplete="off"
            className="agr-head-input agr-head-input--title"
            aria-label={t('agreement.header.title')}
            placeholder={t('agreement.header.title')}
            value={header.title}
            onChange={(e) => onHeaderChange('title', e.target.value)}
          />
        ) : (
          <h2 className="agr-doc__title">{header.title}</h2>
        )}
        {customizing && <p className="agr-edit-title">{sections('doc')[0]?.title}</p>}
        {sections('doc').map((s) => group(s, 'agr-group--doc'))}
        {kind === 'return' && sourceRentalNumbers.length > 0 && (
          <div className="agr-doc__source">
            <span className="agr-field__label">{t('agreement.sourceRentalNumber')}</span>
            <strong>{sourceRentalNumbers.join(', ')}</strong>
          </div>
        )}
      </div>
    </header>
  )

  // Hirer and Contact side by side; any further card (Delivery & Period) runs the
  // full width, its values shown as small tiles (a wrapping field gets a whole row)
  const cardsPart = (
    <div className="agr-cards">
      {sections('card').map((s, i) => (
        <section key={s.id} className={`agr-box${i >= 2 ? ' agr-box--wide' : ''}`}>
          <h3 className="agr-box__title">{s.title}</h3>
          {group(s, `agr-group--card${i >= 2 && !customizing ? ' agr-group--tiles' : ''}`)}
        </section>
      ))}
    </div>
  )

  const itemTable = (rows) => (
    <table className="agr-items">
      <thead>
        <tr>
          <th className="agr-items__no">#</th>
          <th>Equipment</th>
          <th className="agr-num agr-items__frp">Replacement Value (RM)</th>
          <th className="agr-num agr-items__rate">Rate (RM)</th>
          <th className="agr-num agr-items__qty">Qty</th>
          <th className="agr-num agr-items__amount">Amount (RM)</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((i) => i === items.length ? (
          <tr key="add-equipment" className="agr-equipment-picker-row">
            <td className="agr-items__no" />
            <td>
              <div className={`agr-unit${processControls?.removeEmptyEquipment ? ' agr-unit--removable' : ''}`}>
                <div className="agr-equipment-empty-picker">{processControls?.equipment}</div>
                {processControls?.removeEmptyEquipment && (
                  <RemoveEquipmentButton label={t('agreement.removeEmptyEquipment')} onClick={processControls.removeEmptyEquipment} />
                )}
              </div>
              <EquipmentDetails />
            </td>
            <td className="agr-num" />
            <td className="agr-num">
              <input className="agr-input agr-input--money" aria-label={t('agreement.rateLabel', { n: i + 1 })} value="" disabled />
              <select className="agr-per" aria-label={t('agreement.perLabel', { n: i + 1 })} value="" disabled>
                <option value="" />
              </select>
            </td>
            <td className="agr-num agr-items__qty">
              <input className="agr-input agr-input--money" aria-label={t('agreement.qtyLabel', { n: i + 1 })} value="" disabled />
            </td>
            <td className="agr-num agr-items__amount" />
          </tr>
        ) : (
          <ItemRow
            key={items[i].id}
            item={items[i]}
            amount={amounts[i]}
            index={i}
            equipmentLocked={equipmentLocked}
            onItem={onItem}
            removeMachine={kind === 'rental' && items[i].process?.returnedAt ? undefined : processControls?.removeMachine}
            machinePicker={kind === 'rental' && items[i].process?.returnedAt ? undefined : processControls?.machinePicker}
          />
        ))}
      </tbody>
    </table>
  )

  const addEquipment = !readOnly && !printLayout && onAddEquipment && (<div className="agr-equipment-controls">
    <button type="button" className="agr-add agr-add-equipment"
      disabled={addEquipmentDisabled} onClick={onAddEquipment}>
      <PlusIcon width={14} height={14} aria-hidden="true" />
      {t('agreement.addEquipment')}
    </button>
    {addEquipmentHint && <p className="agr-add-equipment-hint" role="status">{addEquipmentHint}</p>}
  </div>)

  // Faint ruled lines filling the printed page: room for more items
  const rules = <div className="agr-rules" aria-hidden="true" />

  // Closing part: kept together, and printed at the bottom of the last page
  const footPart = (
    <div className="agr-foot">
      <div className="agr-lower">
        <div>
          {customizing && <p className="agr-edit-title">{sections('info')[0]?.title}</p>}
          {sections('info').map((s) => group(s, 'agr-group--info'))}
        </div>
        <div className="agr-sum">
          <div className="agr-sum__row">
            <span>Rental</span>
            <span className="agr-sum__value">{invalidRates ? '—' : formatMoney(rental)}</span>
          </div>
          {charge('mobDemob', 'Mob & Demob')}
          <div className="agr-sum__row agr-sum__total">
            <span>Total (RM)</span>
            <span>{invalidRates ? '—' : formatMoney(total)}</span>
          </div>
        </div>
      </div>

      {customizing ? (
        <div className="agr-terms-edit">
          <label className="agr-edit-title" htmlFor={`${pre}-terms`}>
            {t('agreement.termsLabel')}
          </label>
          <textarea
                autoComplete="off"
            id={`${pre}-terms`}
            className="agr-head-input agr-terms-input"
            rows={6}
            value={header.terms}
            onChange={(e) => onHeaderChange('terms', e.target.value)}
          />
          <p className="agr-terms-hint">{t('agreement.termsHint')}</p>
        </div>
      ) : (
        <div className="agr-terms">
          <p className="agr-terms__title">Terms</p>
          <ol>
            {terms.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ol>
        </div>
      )}

      <div className="agr-sign">
        <div>
          <div className="agr-sign__line" />
          {signatureHeading('hirerSignatureHeading', 'agreement.hirerSignatureHeading', 'Hirer’s Signature & Company Stamp')}
          <div className="agr-sign__fields">
            {signLine('signHirerName', 'Name')}
            {signLine('signHirerNric', 'NRIC No.')}
            {signLine('signHirerDate', 'Date', 'date')}
          </div>
        </div>
        <div>
          <div className="agr-sign__line" />
          {signatureHeading('ownerSignatureHeading', 'agreement.ownerSignatureHeading', `For ${header.name}`)}
          <div className="agr-sign__fields">
            {signLine('signOwnerName', 'Name')}
            {signLine('signOwnerTitle', 'Designation')}
            {signLine('signOwnerDate', 'Date', 'date')}
          </div>
        </div>
      </div>
    </div>
  )

  // The item list can change one render before the measured page plan catches up.
  const paged = Array.isArray(printPlan) &&
    printPlan.reduce((count, rows) => count + rows.length, 0) === items.length
  const lastEquipmentPage = paged ? Math.max(0, printPlan.findLastIndex((rows) => rows.length > 0)) : 0
  const equipmentSheetRef = useRef(null)
  const showAddEquipment = Boolean(addEquipment)
  useLayoutEffect(() => {
    const sheet = equipmentSheetRef.current
    if (!sheet || (!showPickerRow && !showAddEquipment)) return
    const controls = sheet.querySelectorAll('.agr-equipment-picker-row, .agr-equipment-controls')
    const measure = () => {
      const zoom = sheet.getBoundingClientRect().width / parseFloat(getComputedStyle(sheet).width)
      if (!zoom) return
      const extraHeight = Array.from(controls).reduce((height, control) => {
        const style = getComputedStyle(control)
        return height + control.getBoundingClientRect().height / zoom +
          (parseFloat(style.marginBlockStart) || 0) + (parseFloat(style.marginBlockEnd) || 0)
      }, 0)
      sheet.style.setProperty('--agr-editing-extra-height', `${extraHeight}px`)
    }
    measure()
    const observer = new ResizeObserver(measure)
    controls.forEach((control) => observer.observe(control, { box: 'border-box' }))
    return () => {
      observer.disconnect()
      sheet.style.removeProperty('--agr-editing-extra-height')
    }
  }, [paged, lastEquipmentPage, showPickerRow, showAddEquipment, addEquipmentHint])

  return (
    <IdPrefix.Provider value={pre}>
      <Machines.Provider value={machines}>
      <ReadOnly.Provider value={readOnly}>
      <article
        ref={paperRef}
        data-calendar-boundary=""
        className={`agr-paper${readOnly ? ' agr-paper--readonly' : ''}${customizing ? ' agr-paper--customizing' : ''}${printLayout ? ' agr-print-layout' : ''}${paged ? ' agr-paged-layout' : ''}`}
      >
        {paged ? (
          // Screen and print: one sheet per planned page, starting with the heading.
          // The last sheet ends with the closing part at its bottom.
          printPlan.map((rows, p) => {
            const last = p === printPlan.length - 1
            return (
              <div key={p} className="agr-sheet" ref={p === lastEquipmentPage ? equipmentSheetRef : undefined}>
                <IdPrefix.Provider value={`${pre}-page-${p}`}>{headPart}</IdPrefix.Provider>
                {p === 0 && cardsPart}
                {(p === 0 || rows.length > 0 || last) && (
                  <div className="agr-items-wrap">
                    {(p === 0 || rows.length > 0) && itemTable(
                      p === lastEquipmentPage && showPickerRow ? [...rows, items.length] : rows,
                    )}
                    {p === lastEquipmentPage && addEquipment}
                    {last && rules}
                  </div>
                )}
                {last && footPart}
              </div>
            )
          })
        ) : (
          <>
            {headPart}
            {cardsPart}
            <div className="agr-items-wrap">
              {itemTable(Array.from({ length: rowCount }, (_, i) => i))}
              {addEquipment}
              {rules}
            </div>
            {footPart}
          </>
        )}

        <datalist id={`${pre}-units`}>
          {[...new Map(machines.map((m) => [m.unitNo, m])).values()].map((m) => (
            <option key={m.unitNo} value={m.unitNo}>
              {`${m.brand} ${m.model} · ${machineTypeLabel(m.type)}`}
            </option>
          ))}
        </datalist>
      </article>
      </ReadOnly.Provider>
      </Machines.Provider>
    </IdPrefix.Provider>
  )
}
