import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './design-variants/studio-variants.css'
import App from './App.jsx'
import { applySavedTheme } from './utils/theme'

// اعمال تم ذخیره‌شده قبل از اولین رندر — جلوگیری از فلش رنگ هنگام بوت
applySavedTheme()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
