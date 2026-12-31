import { expect, it } from 'vitest'
import { densityGrid } from '../components/gisHeat'

it('adds overlapping weighted samples and fades out at the boundary', () => {
  const point = { x: 3, y: 3, radius: 3, weight: 2 }
  const field = densityGrid(7, 7, [point, { ...point, weight: 3 }])
  expect(field[24]).toBe(5)
  expect(field[25]).toBeLessThan(field[24])
  expect(field[25]).toBeGreaterThan(field[26])
  expect(field[27]).toBe(0)
})

it('clips offscreen samples and ignores zero weights', () => {
  const point = { x: -1, y: 0, radius: 2, weight: 1 }
  const field = densityGrid(4, 4, [point, { ...point, x: 3, weight: 0 }])
  expect(field[0]).toBeGreaterThan(0)
  expect(field[3]).toBe(0)
  expect(densityGrid(4, 4, [])).toEqual(new Float32Array(16))
})
