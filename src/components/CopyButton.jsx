import { useEffect, useState } from 'react'
import { useLanguage } from '../contexts/LanguageContext'
import { CheckIcon, CopyIcon } from './icons'

// Copies through a hidden text box; returns true when it worked
function copyWithSelection(text) {
  const box = document.createElement('textarea')
  box.value = text
  box.setAttribute('readonly', '')
  box.style.position = 'fixed'
  box.style.opacity = '0'
  document.body.appendChild(box)
  box.select()
  let ok = false
  try {
    ok = document.execCommand('copy')
  } catch {
    ok = false
  }
  box.remove()
  return ok
}

// Small button that copies a value (phone number, company number…).
// It turns into a green tick for a moment, and "Copied" is read out.
export default function CopyButton({ value, label }) {
  const { t } = useLanguage()
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 1500)
    return () => clearTimeout(timer)
  }, [copied])

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
    } catch {
      // Some browsers block the clipboard API; fall back to the older way
      setCopied(copyWithSelection(value))
    }
  }

  return (
    <button
      type="button"
      className={`copy-btn${copied ? ' copy-btn--done' : ''}`}
      aria-label={t('copy.label', { name: label })}
      data-tooltip={copied ? t('copy.done') : t('copy.label', { name: label })}
      onClick={copy}
    >
      {copied ? <CheckIcon width={16} height={16} /> : <CopyIcon width={16} height={16} />}
      <span className="visually-hidden" role="status">
        {copied ? t('copy.done') : ''}
      </span>
    </button>
  )
}
