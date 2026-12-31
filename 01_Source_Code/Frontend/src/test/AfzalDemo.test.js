import 'fake-indexeddb/auto'
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import config from '../../continuity.config.mjs'

it('exercises the local demo controls with the Python scenario generator', async () => {
  const html = readFileSync('continuity.html', 'utf8')
  document.body.innerHTML = config.plugins[0].transformIndexHtml(html)
  await import('../../continuity-demo.js')
  const click = id => document.getElementById(id).onclick()
  const result = () => document.getElementById('result').textContent
  await click('lost')
  expect(result()).toContain('Pending')
  await click('connect')
  await click('connect')
  expect(result()).toContain('Confirmed')
  expect(result()).toContain('Saved cases · 1')
  click('silent')
  expect(document.body.textContent).toContain('Human attention required')
  click('restart')
  click('next')
  click('next')
  click('next')
  expect(document.querySelectorAll('article')).toHaveLength(4)
  expect(document.body.textContent).toContain('HOUR 19')
})
