import '../styles/AuroraBackground.css'

// Decorative page background. Pass `fixed` to pin it to the window.
// Anything passed as children (e.g. floating icons) is drawn on top of it.
export default function AuroraBackground({ fixed = false, children }) {
  return (
    <div className={`aurora${fixed ? ' aurora--fixed' : ''}`} aria-hidden="true">
      <span className="aurora__blob aurora__blob--1" />
      <span className="aurora__blob aurora__blob--2" />
      <span className="aurora__blob aurora__blob--3" />
      <span className="aurora__blob aurora__blob--4" />
      <span className="aurora__grid" />
      <span className="aurora__grain" />
      <span className="aurora__spark" style={{ left: '12%', top: '22%' }} />
      <span className="aurora__spark aurora__spark--faint" style={{ left: '46%', top: '12%' }} />
      <span className="aurora__spark" style={{ left: '40%', top: '84%' }} />
      <span className="aurora__spark aurora__spark--faint" style={{ right: '6%', top: '80%' }} />
      {children}
    </div>
  )
}
