import { ContinuityGateway } from './continuity/recovery'
import { gateway } from './continuity/gateway'
import { AuthProvider } from './contexts/AuthContext'
import { LanguageProvider } from './contexts/LanguageContext'
import { ThemeProvider } from './contexts/ThemeContext'
import { ErrorBoundary } from './components/ErrorBoundary'
import { AppRouter } from './routes/AppRouter'

export function App() {
  return (
    <ErrorBoundary><ThemeProvider>
      <LanguageProvider>
        <AuthProvider>
          <ContinuityGateway.Provider value={gateway}><AppRouter /></ContinuityGateway.Provider>
        </AuthProvider>
      </LanguageProvider>
    </ThemeProvider></ErrorBoundary>
  )
}

export default App
