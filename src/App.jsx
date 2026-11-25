import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { LanguageProvider } from './contexts/LanguageProvider'
import AppLayout from './layouts/AppLayout'
import { NAV_PAGES } from './constants/navItems'
import CustomerPage from './pages/customer/CustomerPage'
import AgreementPage from './pages/agreement/AgreementPage'
import Login from './pages/login/Login'
import MachinePage from './pages/machine/MachinePage'
import ProcessPage from './pages/process/ProcessPage'
import ReportPage from './pages/report/ReportPage'
import AgreementReportPage from './pages/report/AgreementReportPage'
import PlaceholderPage from './pages/placeholder/PlaceholderPage'
import EmployeePage from './pages/employee/EmployeePage'
import { AuthProvider } from './contexts/AuthProvider'

// Pages that are designed so far; the rest show "This page is being designed."
const PAGES = {
  '/customer': CustomerPage,
  '/machine': MachinePage,
  '/process': ProcessPage,
  '/report/process': ReportPage,
  '/report/agreement': AgreementReportPage,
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
            {NAV_PAGES.map(({ path }) => {
              const Page = PAGES[path] ?? PlaceholderPage
              return <Route key={path} path={path} element={<Page />} />
            })}
            {/* The old Report address opens Process Report */}
            <Route path="/report" element={<Navigate to="/report/process" replace />} />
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
