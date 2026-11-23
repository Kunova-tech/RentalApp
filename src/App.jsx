import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { LanguageProvider } from './contexts/LanguageProvider'
import AppLayout from './layouts/AppLayout'
import { NAV_ITEMS } from './constants/navItems'
import CustomerPage from './pages/customer/CustomerPage'
import AgreementPage from './pages/agreement/AgreementPage'
import Login from './pages/login/Login'
import MachinePage from './pages/machine/MachinePage'
import ProcessPage from './pages/process/ProcessPage'
import ReportPage from './pages/report/ReportPage'
import PlaceholderPage from './pages/placeholder/PlaceholderPage'
import EmployeePage from './pages/employee/EmployeePage'
import { AuthProvider } from './contexts/AuthProvider'

// Pages that are designed so far; the rest show "This page is being designed."
const PAGES = {
  '/customer': CustomerPage,
  '/machine': MachinePage,
  '/process': ProcessPage,
  '/report': ReportPage,
  '/employee': EmployeePage,
  '/agreement': AgreementPage,
}

function App() {
  return (
    <LanguageProvider>
      <AuthProvider>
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
      </AuthProvider>
    </LanguageProvider>
  )
}

export default App
