import { syncAccountLanguage } from "./i18n/language";
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import "./utils/theme";
import "./styles/DarkTheme.css";

void syncAccountLanguage().catch(() => {});

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
