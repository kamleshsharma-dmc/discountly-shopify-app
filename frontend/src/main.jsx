import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './layout.css'
import './common.css'
import App from './App.jsx'
// Sabse aakhir mein: responsive overrides
import './responsive.css'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
