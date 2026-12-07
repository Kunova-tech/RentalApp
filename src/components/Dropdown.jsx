import { Children, Fragment, forwardRef, isValidElement, useEffect, useId, useImperativeHandle, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { CheckIcon, ChevronDownIcon } from './icons'
import '../styles/Dropdown.css'
import '../styles/Filter.css'

function readOptions(children) {
  return Children.toArray(children).flatMap((child) => {
    if (!isValidElement(child)) return []
    if (child.type === Fragment) return readOptions(child.props.children)
    return [{ value: String(child.props.value ?? ''), label: child.props.children, disabled: child.props.disabled }]
  })
}

const Dropdown = forwardRef(function Dropdown({ id, value, defaultValue = '', options, children, placeholder,
  onChange, onBlur, disabled, required, name, compact = false, filterIcon: FilterIcon, className = '', ...props }, ref) {
  const generatedId = useId()
  const controlId = id || generatedId
  const listId = `${controlId}-options`
  const choices = options ?? readOptions(children)
  const [localValue, setLocalValue] = useState(defaultValue)
  const currentValue = String(value ?? localValue)
  const selected = choices.findIndex((option) => String(option.value) === currentValue)
  const chevronSize = compact ? 11 : FilterIcon ? 16 : 17
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const [position, setPosition] = useState({})
  const buttonRef = useRef(null)
  const rootRef = useRef(null)
  const menuRef = useRef(null)
  const typeahead = useRef({ text: '', time: 0 })
  useImperativeHandle(ref, () => buttonRef.current)

  useEffect(() => {
    if (!open) return
    const outside = (event) => {
      if (!rootRef.current?.contains(event.target) && !menuRef.current?.contains(event.target)) setOpen(false)
    }
    const scroll = (event) => { if (!menuRef.current?.contains(event.target)) setOpen(false) }
    const resize = () => setOpen(false)
    document.addEventListener('pointerdown', outside)
    window.addEventListener('scroll', scroll, true)
    window.addEventListener('resize', resize)
    return () => {
      document.removeEventListener('pointerdown', outside)
      window.removeEventListener('scroll', scroll, true)
      window.removeEventListener('resize', resize)
    }
  }, [open])

  useEffect(() => {
    if (open) menuRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [open, active])

  const show = () => {
    if (disabled) return
    const rect = buttonRef.current.getBoundingClientRect()
    const below = window.innerHeight - rect.bottom - 16
    const above = rect.top - 16
    const up = below < 240 && above > below
    const fitMenu = compact || FilterIcon
    const width = fitMenu ? Math.min(Math.max(rect.width, 220), window.innerWidth - 16) : rect.width
    const left = fitMenu ? Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)) : rect.left
    setPosition({ left, width, maxHeight: Math.min(280, Math.max(80, up ? above : below)),
      ...(up ? { bottom: window.innerHeight - rect.top + 8 } : { top: rect.bottom + 8 }) })
    setActive(selected >= 0 && !choices[selected].disabled ? selected : choices.findIndex((option) => !option.disabled))
    setOpen(true)
  }
  const choose = (index) => {
    const option = choices[index]
    if (!option || option.disabled) return
    const nextValue = String(option.value)
    setLocalValue(nextValue)
    if (nextValue !== currentValue) onChange?.({ target: { value: nextValue, name, id: controlId }, currentTarget: { value: nextValue, name, id: controlId } })
    setOpen(false)
    buttonRef.current?.focus()
  }
  const move = (direction) => {
    let next = active
    for (let count = 0; count < choices.length; count++) {
      next = (next + direction + choices.length) % choices.length
      if (!choices[next].disabled) { setActive(next); break }
    }
  }
  return <div ref={rootRef} className={`dropdown${open && !disabled ? ' dropdown--open' : ''}${FilterIcon ? ' filter-dropdown' : ''}`}>
    {name && <input type="hidden" name={name} value={currentValue} disabled={disabled} />}
    <button {...props} ref={buttonRef} id={controlId} type="button" role="combobox" disabled={disabled}
      aria-haspopup="listbox" aria-expanded={open && !disabled} aria-controls={open && !disabled ? listId : undefined}
      aria-required={required || undefined} aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
      className={`dropdown__trigger${compact ? ' dropdown__trigger--compact' : ''}${!currentValue ? ' dropdown__trigger--placeholder' : ''} ${className}`}
      onClick={() => open ? setOpen(false) : show()}
      onBlur={(event) => { setOpen(false); onBlur?.(event) }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) { event.preventDefault(); event.stopPropagation(); setOpen(false) }
        else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault()
          if (!open) show(); else move(event.key === 'ArrowDown' ? 1 : -1)
        } else if (event.key === 'Home' || event.key === 'End') {
          event.preventDefault()
          if (!open) show()
          const indexes = choices.map((option, index) => option.disabled ? -1 : index).filter((index) => index >= 0)
          setActive(event.key === 'Home' ? indexes[0] ?? -1 : indexes.at(-1) ?? -1)
        } else if ((event.key === 'Enter' || event.key === ' ') && open) {
          event.preventDefault(); choose(active)
        } else if (event.key.length === 1 && event.key !== ' ' && !event.ctrlKey && !event.metaKey && !event.altKey) {
          event.preventDefault()
          if (!open) show()
          const now = Date.now()
          typeahead.current = { text: now - typeahead.current.time < 700 ? typeahead.current.text + event.key : event.key, time: now }
          const match = choices.findIndex((option) => !option.disabled && typeof option.label === 'string' && option.label.toLowerCase().startsWith(typeahead.current.text.toLowerCase()))
          if (match >= 0) setActive(match)
        }
      }}>
      {FilterIcon && <span className="filter-dropdown__icon" aria-hidden="true"><FilterIcon width={16} height={16} /></span>}
      <span className="dropdown__value">
        {selected >= 0 ? choices[selected].triggerLabel ?? choices[selected].label : placeholder || '—'}
      </span>
      <ChevronDownIcon width={chevronSize} height={chevronSize} />
    </button>
    {/* Keep fixed positioning relative to the viewport, even inside blurred cards. */}
    {open && !disabled && createPortal(<div ref={menuRef} id={listId} role="listbox" aria-labelledby={controlId}
      className={compact ? 'dropdown__menu dropdown__menu--compact' : 'dropdown__menu'} style={position} onMouseDown={(event) => event.preventDefault()}>
      {choices.map((option, index) => <div key={option.value} id={`${listId}-${index}`} data-index={index}
        role="option" aria-selected={index === selected} aria-disabled={option.disabled || undefined}
        className={`dropdown__option${index === active ? ' dropdown__option--active' : ''}`}
        onPointerMove={() => { if (!option.disabled) setActive(index) }} onClick={() => choose(index)}>
        <span>{option.label}</span>{index === selected && <CheckIcon width={17} height={17} />}
      </div>)}
    </div>, document.body)}
  </div>
})

export default Dropdown
