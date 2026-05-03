import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import axios from 'axios'

// axios.defaults.baseURL = import.meta.env.VITE_API_URL || 'http://localhost:5001'

axios.defaults.baseURL = "https://team-task-manager-f75v.onrender.com/api"
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
