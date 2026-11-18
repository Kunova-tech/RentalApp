import { useState } from 'react'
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
import { useLanguage } from '../../i18n/context'
import './Login.css'

// Glass icons floating around the card (positions live in Login.css)
const CHIPS = [BatteryIcon, ChartIcon, FileCheckIcon, CalendarIcon, UsersIcon, RefreshIcon, BoxIcon, ZapIcon]

const YEAR = new Date().getFullYear()

export default function Login() {
  const { t } = useLanguage()
  const [showPassword, setShowPassword] = useState(false)
  const [remember, setRemember] = useState(true)

  // Design only: the backend team wires up the real sign-in.
  const handleSubmit = (event) => event.preventDefault()

  return (
    <div className="login">
      {/* Background: soft aurora glows + a faint grid that fades out at the edges */}
      <div className="login__bg" aria-hidden="true">
        <span className="login__blob login__blob--1" />
        <span className="login__blob login__blob--2" />
        <span className="login__blob login__blob--3" />
        <span className="login__blob login__blob--4" />
        <span className="login__grid" />
        <span className="login__grain" />
        <span className="login__spark" style={{ left: '12%', top: '22%' }} />
        <span className="login__spark login__spark--faint" style={{ left: '46%', top: '12%' }} />
        <span className="login__spark" style={{ left: '40%', top: '84%' }} />
        <span className="login__spark login__spark--faint" style={{ right: '6%', top: '80%' }} />
        <span className="login__watermark">RENTAL</span>
        {CHIPS.map((Icon, i) => (
          <span key={i} className={`login__chip login__chip--${i + 1}`}>
            <Icon />
          </span>
        ))}
      </div>

      <header className="login__top">
        <span className="login__brand">
          <span className="login__brand-logo">
            <BoxIcon width={22} height={22} />
          </span>
          <span className="login__brand-name">{t('login.title')}</span>
        </span>
        <a className="login__help" href="#">
          {t('login.help')}
        </a>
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

          <form className="login__form" onSubmit={handleSubmit} noValidate>
            <label className="login__field">
              <span className="visually-hidden">{t('login.username')}</span>
              <UserIcon className="login__field-icon" />
              <input
                type="text"
                name="username"
                autoComplete="username"
                placeholder={t('login.username')}
              />
            </label>

            <label className="login__field">
              <span className="visually-hidden">{t('login.password')}</span>
              <LockIcon className="login__field-icon" />
              <input
                type={showPassword ? 'text' : 'password'}
                name="password"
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

              <a className="login__forgot" href="#">
                {t('login.forgot')}
              </a>
            </div>

            <button type="submit" className="login__submit">
              {t('login.submit')}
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
        <nav className="login__links">
          <a href="#">{t('login.privacy')}</a>
          <a href="#">{t('login.terms')}</a>
          <a href="#">{t('login.contact')}</a>
        </nav>
      </footer>
    </div>
  )
}
