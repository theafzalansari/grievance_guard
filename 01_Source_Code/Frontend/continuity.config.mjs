import { execFileSync } from 'node:child_process'
const python = process.platform === 'win32' ? 'python' : 'python3'
const scenarios = execFileSync(python, ['../Backend/demo_continuity.py'], {encoding:'utf8'})
export default {
  envDir: false,
  define: { __SCENARIOS__: scenarios },
  server: { host:'127.0.0.1', port:5185, strictPort:true }
}
