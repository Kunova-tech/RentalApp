import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { LanguageProvider } from './components/LanguageProvider'
import AppLayout from './jsx/AppLayout'
import { NAV_ITEMS } from './js/navItems'
import CustomerPage from './jsx/CustomerPage'
import AgreementPage from './jsx/AgreementPage'
import Login from './jsx/Login'
import MachinePage from './jsx/MachinePage'
import PlaceholderPage from './jsx/PlaceholderPage'

// Pages that are designed so far; the rest show "This page is being designed."
const PAGES = {
  '/customer': CustomerPage,
  '/machine': MachinePage,
  '/agreement': AgreementPage,
}

function App() {
  return (
    <LanguageProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />

          {/* Pages with the sidebar */}
          <Route element={<AppLayout />}>
            {NAV_ITEMS.map(({ path }) => {
              const Page = PAGES[path] ?? PlaceholderPage
              return <Route key={path} path={path} element={<Page />} />
            })}
          </Route>

          {/* Anything else (including the bare domain) starts at login */}
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </BrowserRouter>
    </LanguageProvider>
  )
}

export default App
