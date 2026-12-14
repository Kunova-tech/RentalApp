import { Children, Fragment, forwardRef, isValidElement, useEffect, useId, useImperativeHandle, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { CheckIcon, ChevronDownIcon, SearchIcon } from './icons'
import { useAnchoredPopup } from '../hooks/useAnchoredPopup'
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
  onChange, onBlur, disabled, required, name, compact = false, filterIcon: FilterIcon, className = '', search, ...props }, ref) {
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
  const [query, setQuery] = useState('')
  const searchRef = useRef(null)
  const matches = (option, term) => !term || (typeof option.label === 'string' && option.label.toLowerCase().includes(term))
  const term = query.trim().toLowerCase()
  const buttonRef = useRef(null)
  const rootRef = useRef(null)
  const menuRef = useRef(null)
  const { originRef, position } = useAnchoredPopup(open && !disabled, buttonRef, menuRef, {
    minWidth: compact || FilterIcon ? 220 : 0, maxHeight: 280, gap: 8,
  })
  const typeahead = useRef({ text: '', time: 0 })
  useImperativeHandle(ref, () => buttonRef.current)

  useEffect(() => {
    if (open && !disabled) searchRef.current?.focus({ preventScroll: true })
  }, [open, disabled])

  useEffect(() => {
    if (!open) return
    const outside = (event) => {
      if (!rootRef.current?.contains(event.target) && !menuRef.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    return () => {
      document.removeEventListener('pointerdown', outside)
    }
  }, [open])

  useEffect(() => {
    const menu = menuRef.current
    const option = menu?.querySelector(`[data-index="${active}"]`)
    if (!open || !option) return
    const bounds = menu.getBoundingClientRect()
    const rect = option.getBoundingClientRect()
    if (rect.top < bounds.top) menu.scrollTop -= bounds.top - rect.top
    else if (rect.bottom > bounds.bottom) menu.scrollTop += rect.bottom - bounds.bottom
  }, [open, active])

  const show = () => {
    if (disabled) return
    setQuery('')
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
    buttonRef.current?.focus({ preventScroll: true })
  }
  const move = (direction) => {
    let next = active
    for (let count = 0; count < choices.length; count++) {
      next = (next + direction + choices.length) % choices.length
      if (!choices[next].disabled && matches(choices[next], term)) { setActive(next); break }
    }
  }
  return <div ref={rootRef} className={`dropdown${open && !disabled ? ' dropdown--open' : ''}${FilterIcon ? ' filter-dropdown' : ''}`}>
    {name && <input type="hidden" name={name} value={currentValue} disabled={disabled} />}
    <button {...props} ref={buttonRef} id={controlId} type="button" role="combobox" disabled={disabled}
      aria-haspopup="listbox" aria-expanded={open && !disabled} aria-controls={open && !disabled ? listId : undefined}
      aria-required={required || undefined} aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
      className={`dropdown__trigger${compact ? ' dropdown__trigger--compact' : ''}${!currentValue ? ' dropdown__trigger--placeholder' : ''} ${className}`}
      onClick={() => open ? setOpen(false) : show()}
      onBlur={(event) => {
        if (search && menuRef.current?.contains(event.relatedTarget)) return
        setOpen(false)
        onBlur?.(event)
      }}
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
        {choices[selected]?.description ? <>
          <span className="dropdown__value-label">{choices[selected].triggerLabel ?? choices[selected].label}</span>
          <small className="dropdown__description">{choices[selected].description}</small>
        </> : selected >= 0 ? choices[selected].triggerLabel ?? choices[selected].label : placeholder || '—'}
      </span>
      <ChevronDownIcon width={chevronSize} height={chevronSize} />
    </button>
    {open && !disabled && createPortal(<div ref={originRef} className="anchored-popup"><div ref={menuRef}
      className={compact ? 'dropdown__menu dropdown__menu--compact' : 'dropdown__menu'} style={position}
      onMouseDown={(event) => { if (event.target !== searchRef.current) event.preventDefault() }}>
      {search && <div className="dropdown__search-field">
        <SearchIcon width={16} height={16} aria-hidden="true" />
        <input ref={searchRef} className="dropdown__search" type="search" autoComplete="off"
        role="combobox" aria-expanded="true" aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
        aria-label={search.placeholder} placeholder={search.placeholder} aria-controls={listId}
        value={query} onChange={(event) => {
          setQuery(event.target.value)
          const nextTerm = event.target.value.trim().toLowerCase()
          setActive(choices.findIndex((option) => !option.disabled && matches(option, nextTerm)))
        }}
        onBlur={(event) => { if (event.relatedTarget !== buttonRef.current) setOpen(false) }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return
          if (event.key === 'Escape') {
            event.preventDefault()
            event.stopPropagation()
            setOpen(false)
            buttonRef.current?.focus({ preventScroll: true })
          } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            move(event.key === 'ArrowDown' ? 1 : -1)
          } else if (event.key === 'Enter') {
            event.preventDefault()
            choose(active)
          }
        }} />
      </div>}
      <div id={listId} role="listbox" aria-labelledby={controlId}>
      {choices.map((option, index) => matches(option, term) && <div key={option.value} id={`${listId}-${index}`} data-index={index}
        role="option" aria-selected={index === selected} aria-disabled={option.disabled || undefined}
        className={`dropdown__option${index === active ? ' dropdown__option--active' : ''}`}
        onPointerMove={() => { if (!option.disabled) setActive(index) }} onClick={() => choose(index)}>
        <span>{option.label}{option.description && <small className="dropdown__description">{option.description}</small>}</span>
        {index === selected && <CheckIcon width={17} height={17} />}
      </div>)}
      </div>
      {search && term && !choices.some((option) => matches(option, term)) &&
        <div className="dropdown__empty" role="status">{search.empty}</div>}
    </div></div>, document.body)}
  </div>
})

export default Dropdown
