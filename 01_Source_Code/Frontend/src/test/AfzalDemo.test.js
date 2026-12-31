import 'fake-indexeddb/auto'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { expect, it, vi } from 'vitest'

it('exercises the local demo controls with the Python scenario generator', async () => {
  const python = process.platform === 'win32' ? 'python' : 'python3'
  vi.stubGlobal('__SCENARIOS__', JSON.parse(execFileSync(python, ['../Backend/demo_continuity.py'], { encoding: 'utf8' })))
  document.body.innerHTML = readFileSync('continuity.html','utf8').split('<script')[0]
  await import('../../continuity-demo.js')
  const click = id => document.getElementById(id).onclick()
  const result = () => document.getElementById('result').textContent
  await click('lost')
  expect(result()).toContain('Pending')
  await click('connect')
  await click('connect')
  expect(result()).toContain('Confirmed')
  expect(result()).toContain('Saved cases Â· 1')
  click('silent')
  expect(document.body.textContent).toContain('Human attention required')
  click('restart')
  click('next')
  click('next')
  click('next')
  expect(document.querySelectorAll('article')).toHaveLength(4)
  expect(document.body.textContent).toContain('HOUR 19')
  vi.unstubAllGlobals()
})
