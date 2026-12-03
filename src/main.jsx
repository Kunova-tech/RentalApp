import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/index.css'
import App from './App.jsx'
import { TooltipLayer } from './components/HoverTip'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
    <TooltipLayer />
  </StrictMode>,
)
