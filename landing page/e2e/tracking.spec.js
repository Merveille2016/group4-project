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

test('the visit list goes page by page', async ({ page, request }) => {
  const API = 'http://localhost:5055'
  // Twelve short visits, a minute apart, so the newest comes first
  for (let i = 0; i < 12; i++) {
    await request.post(`${API}/api/track`, {
      headers: { 'Content-Type': 'text/plain' },
      data: JSON.stringify({
        visitorId: `visitor-pages-${i}`,
        sessionId: `session-pages-${String(i).padStart(2, '0')}`,
        events: [{ type: 'page_view', path: '/', ts: Date.now() - (12 - i) * 60000, durationMs: 3000, data: {} }],
      }),
    })
  }
  const email = `pages${Date.now()}@uniguide.cm`
  await request.post(`${API}/api/auth/register`, { data: { name: 'Page Tester', email, password: 'correct-horse-battery' } })
  await request.post(`${API}/e2e/role`, { data: { email, role: 'admin' } })
  const { link } = await (await request.get(`${API}/e2e/verify-link?email=${encodeURIComponent(email)}`)).json()
  const verify = new URL(link)
  await page.goto(verify.pathname + verify.search)
  await page.getByLabel('Email').click()
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password', { exact: true }).click()
  await page.getByLabel('Password', { exact: true }).fill('correct-horse-battery')
  await page.getByRole('button', { name: 'Log in' }).click()
  await expect(page.locator('button.login-button', { hasText: 'Logout' })).toBeVisible()

  await page.goto('/dashboard/insights')
  const list = page.locator('.visits-panel')
  await list.getByRole('button', { name: 'Everyone' }).click()
  const pager = list.getByRole('navigation', { name: 'Pages of visits' })
  await expect(list.locator('.visit-list li')).toHaveCount(5)
  await expect(list.locator('.funnel-summary')).toContainText('Showing 1 to 5 of')
  await expect(pager.getByRole('button', { name: '‹ Previous' })).toBeDisabled()

  await pager.getByRole('button', { name: 'Next ›' }).click()
  await expect(list.locator('.funnel-summary')).toContainText('Showing 6 to 10 of')
  await expect(pager.getByRole('button', { name: 'Page 2' })).toHaveAttribute('aria-current', 'page')

  const last = await pager.locator('ul button').last()
  await last.click()
  await expect(pager.getByRole('button', { name: 'Next ›' })).toBeDisabled()
  const lastPageFirstRow = await list.locator('.visit-list li').first().innerText()

  await pager.getByRole('button', { name: '‹ Previous' }).click()
  await expect(list.locator('.visit-list li')).toHaveCount(5)
  expect(await list.locator('.visit-list li').first().innerText()).not.toBe(lastPageFirstRow)
})
