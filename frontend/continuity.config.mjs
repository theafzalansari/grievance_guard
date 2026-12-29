import { execFileSync } from 'node:child_process'
const python = process.platform === 'win32' ? '../backend/.venv/Scripts/python.exe' : '../backend/.venv/bin/python'
const scenarios = execFileSync(python, ['../backend/demo_continuity.py'], {encoding:'utf8'})
export default {
  envDir: false,
  define: { __SCENARIOS__: scenarios },
  server: { host:'127.0.0.1', port:5185, strictPort:true }
}
