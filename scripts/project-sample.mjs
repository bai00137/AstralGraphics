import assert from 'node:assert/strict'
import { sha256 } from './qa-report.mjs'
import { setNumber } from './qa-workbench.mjs'
export { setNumber }

export async function startCircles(page) {
  await page.click('[data-plate=concentric-circles]')
  await page.click('#start')
}
export async function animateRadius(page) {
  await page.click('[data-keyframe=radius]')
  await setNumber(page, '#frames', 4)
  await setNumber(page, '#frame', 3)
  await setNumber(page, 'input[type=number][data-key=radius]', 350)
}
export async function linkCount(page) {
  for (const button of ['#nodes', '[data-port=from-radius]', '[data-port=to-count]'])
    await page.click(button)
  await setNumber(page, '#node-scale', 0.1)
  await page.click('#connect')
  await page.click('#close-nodes')
}
export function assertLinkedProject(bytes) {
  // The Windows 0.8.0 and 0.9.0 desktop round trips both produced this exact file.
  assert.equal(sha256(bytes), 'ad111bd6b27ca9891e4090bca972cc09c4820ac9c2be0d4723037d6afb347c31')
}
