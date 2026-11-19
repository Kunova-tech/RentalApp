import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { LanguageProvider } from './contexts/LanguageProvider'
import AppLayout from './layouts/AppLayout'
import { NAV_ITEMS } from './constants/navItems'
import CustomerPage from './pages/CustomerPage'
import Login from './pages/Login'
import MachinePage from './pages/MachinePage'
import PlaceholderPage from './pages/PlaceholderPage'

// Pages that are designed so far; the rest show "This page is being designed."
const PAGES = {
  '/customer': CustomerPage,
  '/machine': MachinePage,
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
