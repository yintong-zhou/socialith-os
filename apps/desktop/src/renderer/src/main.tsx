import { MotionConfig } from 'motion/react'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app'
import { Overlays } from './components/ui/overlays'
import { I18nProvider } from './i18n'
import './styles/globals.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* "user": with prefers-reduced-motion, Motion skips transform and layout animations; opacity fades still run.
        Brand guide §7. tokens.css only covers CSS durations. */}
    <MotionConfig reducedMotion="user">
      <I18nProvider>
        <App />
        <Overlays />
      </I18nProvider>
    </MotionConfig>
  </StrictMode>
)
