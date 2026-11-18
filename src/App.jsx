import { LanguageProvider } from './i18n/LanguageProvider'
import Login from './pages/Login/Login'

function App() {
  return (
    <LanguageProvider>
      <Login />
    </LanguageProvider>
  )
}

export default App
