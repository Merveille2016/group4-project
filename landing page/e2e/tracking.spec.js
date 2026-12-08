import { test, expect } from '@playwright/test'

// Records the events the tracker sends
async function watchTracking(page) {
  await page.addInitScript(() => {
    window.sentEvents = []
    navigator.sendBeacon = (url, body) => {
      if (String(url).endsWith('/api/track')) window.sentEvents.push(...JSON.parse(body).events)
      return true
    }
  })
}

const pageViews = (page) => page.evaluate(() => window.sentEvents.filter((e) => e.type === 'page_view'))

test('time stops counting when nobody touches the page', async ({ page }) => {
  await page.clock.install()
  await watchTracking(page)
  await page.goto('/')
  await page.getByRole('button', { name: 'Allow' }).click()

  // A few seconds of use, then the person walks away
  await page.clock.runFor(4000)
  await page.mouse.move(200, 300)
  await page.clock.runFor(6 * 60 * 1000)

  await expect.poll(() => pageViews(page)).toHaveLength(1)
  const [away] = await pageViews(page)
  expect(away).toMatchObject({ path: '/' })
  // Only the time up to the last movement counts, not the six quiet minutes
  expect(away.durationMs).toBeLessThan(60 * 1000)

  // Coming back starts a new stretch on the same page
  await page.mouse.move(250, 320)
  await page.clock.runFor(3000)
  await page.locator('.university-grid a').first().click()
  await expect.poll(() => pageViews(page)).toHaveLength(2)
  const [, back] = await pageViews(page)
  expect(back).toMatchObject({ path: '/', data: { resumed: true } })
  expect(back.durationMs).toBeLessThan(60 * 1000)
})
