import './styles/theme.css'
import './api/client'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app/App'
import { logCrash } from './app/log-crash'
import { AppBoundary } from './app/StoppedPage'
import { startSession } from './session/entry'

// 컴포넌트 밖에서 한 번만 시작한다. 결과는 SessionGate가 화면으로 바꾼다.
void startSession()

createRoot(document.getElementById('root')!, {
  onCaughtError: logCrash,
  onUncaughtError: logCrash,
  // 다시 그려 되살아난 오류
  onRecoverableError: logCrash,
}).render(
  <StrictMode>
    <AppBoundary>
      <App />
    </AppBoundary>
  </StrictMode>,
)
