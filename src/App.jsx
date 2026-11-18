import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { LanguageProvider } from './components/LanguageProvider'
import AppLayout from './jsx/AppLayout'
import { NAV_ITEMS } from './js/navItems'
import Login from './jsx/Login'
import PlaceholderPage from './jsx/PlaceholderPage'

function App() {
  return (
    <LanguageProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />

          {/* Pages with the sidebar */}
          <Route element={<AppLayout />}>
            {NAV_ITEMS.map(({ path }) => (
              <Route key={path} path={path} element={<PlaceholderPage />} />
            ))}
          </Route>

          {/* Anything else (including the bare domain) starts at login */}
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </BrowserRouter>
    </LanguageProvider>
  )
}

export default App
