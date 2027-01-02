import { execFileSync } from 'node:child_process'
const python = process.platform === 'win32' ? 'python' : 'python3'
// Sandboxed runners can supply stdout from the same generator before starting Vitest.
const scenarios = JSON.parse((process.env.VITEST && process.env.GG_CLOCK_SCENARIOS) || execFileSync(python, ['../Backend/demo_continuity.py'], {encoding:'utf8'}))
export default {
  envDir: false,
  plugins: [{
    name: 'continuity-clock',
    transformIndexHtml(html) {
      // Make the clock available before the module runs, independent of Vite's client.
      return html.replace('<!-- clock-data -->', () =>
        '<script type="application/json" id="clock-data">' +
        JSON.stringify(scenarios).replaceAll('<', '\\u003c') + '</script>')
    },
  }],
  server: { host:'127.0.0.1', port:5185, strictPort:true }
}
