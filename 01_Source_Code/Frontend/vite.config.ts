import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

function securityHeaders(api: string, dev: boolean) {
  const origin = api.startsWith('/') ? '' : new URL(api).origin
  return {
    'Content-Security-Policy': [
      "default-src 'self'",
      "frame-ancestors 'none'",
      "base-uri 'none'",
      "object-src 'none'",
      "form-action 'self'",
      // React Fast Refresh injects an inline preamble in development.
      dev ? "script-src 'self' 'unsafe-inline'" : "script-src 'self'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com",
      "img-src 'self' data: blob: https://tile.openstreetmap.org https://*.supabase.co/storage/v1/object/sign/ " + origin,
      "media-src 'self' blob: data: https://*.supabase.co/storage/v1/object/sign/ " + origin,
      "connect-src 'self' " + origin + (dev ? ' ws://localhost:* ws://127.0.0.1:*' : ''),
    ].join('; '),
    'X-Frame-Options': 'DENY',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(self), microphone=(self), geolocation=(self), payment=()',
  }
}

export default defineConfig(({ mode }) => {
  const api = mode === 'production' ? '/' : loadEnv(mode, process.cwd()).VITE_API_BASE_URL || 'http://localhost:8000'
  const headers = securityHeaders(api, false)
  return {
    plugins: [
      react(), tailwindcss(),
      {
        name: 'browser-router-origin',
        apply: 'build',
        transform(code, id) {
          // React Router's browser bundle contains synthetic fallback URL bases.
          if (id.includes('/node_modules/react-router/dist/')) {
            return code.replaceAll('"http://localhost"', 'window.location.origin')
          }
        },
      },
      {
        name: 'static-security-headers',
        generateBundle() {
          const lines = Object.entries(headers).map(([key, value]) => '  ' + key + ': ' + value)
          this.emitFile({ type: 'asset', fileName: '_headers', source: ['/*', ...lines, ''].join('\n') })
        },
      },
    ],
    server: { headers: securityHeaders(api, true) },
    preview: { headers },
  }
})
