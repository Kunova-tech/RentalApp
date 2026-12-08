import { useRef, useState } from 'react'
import { accountApi } from '../../api/accountApi'
import { useAuth } from '../../contexts/AuthContext'
import { Navigate, useNavigate } from 'react-router'
import AuroraBackground from '../../components/AuroraBackground'
import LanguageSwitch from '../../components/LanguageSwitch'
import {
  ArrowRightIcon,
  BatteryIcon,
  BoxIcon,
  CalendarIcon,
  ChartIcon,
  CheckIcon,
  EyeIcon,
  EyeOffIcon,
  FileCheckIcon,
  LockIcon,
  RefreshIcon,
  UserIcon,
  UsersIcon,
  ZapIcon,
} from '../../components/icons'
import { useLanguage } from '../../contexts/LanguageContext'
import '../../styles/Login.css'

// Glass icons floating around the card (positions live in Login.css)
const CHIPS = [BatteryIcon, ChartIcon, FileCheckIcon, CalendarIcon, UsersIcon, RefreshIcon, BoxIcon, ZapIcon]

const YEAR = new Date().getFullYear()

export default function Login() {
  const { t } = useLanguage()
  const [showPassword, setShowPassword] = useState(false)
  const [remember, setRemember] = useState(true)

  const navigate = useNavigate()
  const { user, loading, setUser } = useAuth()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [invalidCredentials, setInvalidCredentials] = useState(false)
  const [missingFields, setMissingFields] = useState([])
  const submitting = useRef(false)
  const passwordError = missingFields.includes('password') ? 'login.passwordRequired'
    : invalidCredentials ? 'login.invalidCredentials' : ''

  const handleFieldChange = ({ target }) => {
    const { name, value } = target
    setInvalidCredentials(false)
    if (missingFields.includes(name) && (name === 'username' ? value.trim() : value)) {
      setMissingFields((fields) => fields.filter((field) => field !== name))
    }
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (submitting.current) return
    const form = event.currentTarget
    const values = Object.fromEntries(new FormData(form))
    const missing = []
    if (!values.username.trim()) missing.push('username')
    if (!values.password) missing.push('password')
    setMissingFields(missing)
    setError('')
    setInvalidCredentials(false)
    if (missing.length) {
      form.elements.namedItem(missing[0]).focus()
      return
    }
    submitting.current = true
    setBusy(true)
    try {
      setUser(await accountApi.login({ ...values, remember }))
      navigate('/customer', { replace: true })
    } catch (failure) {
      if (failure.status === 401) setInvalidCredentials(true)
      else setError(failure.message)
    }
    finally { submitting.current = false; setBusy(false) }
  }

  if (loading) return <div className="login" role="status">{t('login.checkingSession')}</div>
  if (user) return <Navigate to="/customer" replace />

  return (
    <div className="login">
      <AuroraBackground>
        <span className="login__watermark">RENTAL</span>
        {CHIPS.map((Icon, i) => (
          <span key={i} className={`login__chip login__chip--${i + 1}`}>
            <Icon />
          </span>
        ))}
      </AuroraBackground>

      <header className="login__top">
        <span className="login__brand">
          <span className="login__brand-logo">
            <BoxIcon width={22} height={22} />
          </span>
          <span className="login__brand-name">{t('login.title')}</span>
        </span>
        {/* <a className="login__help" href="#">
          {t('login.help')}
        </a> */}
      </header>

      <main className="login__main">
        <section className="login__card" aria-labelledby="login-title">
          <div className="login__logo">
            <BoxIcon width={52} height={52} />
          </div>

          <h1 id="login-title" className="login__title">
            {t('login.title')}
          </h1>
          <p className="login__subtitle">
            {t('login.subtitle').map((word, i) => (
              <span key={word}>
                {i > 0 && <span className="login__dot" aria-hidden="true">·</span>}
                {word}
              </span>
            ))}
          </p>

          <form className="login__form" noValidate onSubmit={handleSubmit}>
            {error && <p role="alert">{error}</p>}
            <div>
              <label className="login__field">
                <span className="visually-hidden">{t('login.username')}</span>
                <UserIcon className="login__field-icon" />
                <input
                  type="text"
                  name="username"
                  required
                  aria-invalid={missingFields.includes('username')}
                  aria-describedby={missingFields.includes('username') ? 'login-username-error' : undefined}
                  onChange={handleFieldChange}
                  maxLength={80}
                  disabled={busy}
                  autoComplete="username"
                  placeholder={t('login.username')}
                />
              </label>
              {missingFields.includes('username') && (
                <p id="login-username-error" className="login__field-error" role="alert">{t('login.usernameRequired')}</p>
              )}
            </div>

            <div>
              <label className="login__field">
                <span className="visually-hidden">{t('login.password')}</span>
                <LockIcon className="login__field-icon" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  name="password"
                  required
                  aria-invalid={Boolean(passwordError)}
                  aria-describedby={passwordError ? 'login-password-error' : undefined}
                  onChange={handleFieldChange}
                  maxLength={128}
                  disabled={busy}
                  autoComplete="current-password"
                  placeholder={t('login.password')}
                />
                <button
                  type="button"
                  className="login__eye"
                  aria-label={showPassword ? t('login.hidePassword') : t('login.showPassword')}
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword((v) => !v)}
                >
                  {showPassword ? <EyeIcon /> : <EyeOffIcon />}
                </button>
              </label>
              {passwordError && (
                <p id="login-password-error" className="login__field-error" role="alert">{t(passwordError)}</p>
              )}
            </div>

            <div className="login__row">
              <label className="login__check">
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={(e) => setRemember(e.target.checked)}
                />
                <span className="login__check-box" aria-hidden="true">
                  <CheckIcon width={16} height={16} />
                </span>
                {t('login.remember')}
              </label>

              {/* <a className="login__forgot" href="#">
                {t('login.forgot')}
              </a> */}
            </div>

            <button type="submit" className="login__submit" disabled={busy}>
              {t(busy ? 'employee.saving' : 'login.submit')}
              <ArrowRightIcon />
            </button>
          </form>

          <LanguageSwitch className="login__lang" />
        </section>
      </main>

      <footer className="login__bottom">
        <span>
          © {YEAR} {t('login.copyright')}
        </span>
        {/* <nav className="login__links">
          <a href="#">{t('login.privacy')}</a>
          <a href="#">{t('login.terms')}</a>
          <a href="#">{t('login.contact')}</a>
        </nav> */}
      </footer>
    </div>
  )
}
