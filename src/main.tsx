// import { StrictMode } from 'react'
import { Provider } from 'react-redux'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { store } from './redux/store'
import { Toaster } from './components/ui/sonner'
import { configureBoxDevToken } from './lib/boxDevToken'
import { configureRenderLog } from './hooks/useRenderLog'

// ローカル開発用の Box トークン（開発時のみ有効）。詳細は src/lib/boxDevToken.ts を参照。
configureBoxDevToken({
  enabled: import.meta.env.DEV,
  envToken: import.meta.env.VITE_BOX_DEV_TOKEN,
})

// 無駄な再レンダリングの調査用ログ（useRenderLog。開発時のみ）。.env.local に VITE_RENDER_LOG=true で有効。
// 詳細は docs/spec-use-render-log.md を参照。
configureRenderLog({
  enabled: import.meta.env.DEV && import.meta.env.VITE_RENDER_LOG === 'true',
})

createRoot(document.getElementById('root')!).render(
  // <StrictMode>
  //   <Provider store={store}>
  //       <Toaster />
  //       <App />
  //   </Provider>
  // </StrictMode>
    <Provider store={store}>
        <Toaster />
        <App />
    </Provider>
  
)
