import { test, expect } from '@playwright/test'

// Records what the tracker tries to send, whether by beacon or by fetch
async function watchTracking(page) {
  await page.addInitScript(() => {
    window.sentTracking = []
    const beacon = navigator.sendBeacon.bind(navigator)
    navigator.sendBeacon = (url, body) => {
      window.sentTracking.push({ url: String(url), body: String(body) })
      return beacon(url, body)
    }
    const fetchOriginal = window.fetch
    window.fetch = (url, options) => {
      if (String(url).includes('/api/track')) window.sentTracking.push({ url: String(url), body: String(options?.body) })
      return fetchOriginal(url, options)
    }
  })
}

const sent = (page) => page.evaluate(() => window.sentTracking)
const storedVisitorId = (page) => page.evaluate(() => localStorage.getItem('visitorId'))

// Hiding the tab makes the tracker send whatever it has
const hideTab = (page) => page.evaluate(() => {
  Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
  document.dispatchEvent(new Event('visibilitychange'))
  Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
  document.dispatchEvent(new Event('visibilitychange'))
})

const banner = (page) => page.getByRole('region', { name: 'Help us improve UniGuide' })

test('nothing is sent until the visitor allows it, then what was waiting is sent', async ({ page }) => {
  await watchTracking(page)
  await page.goto('/')
  await expect(banner(page)).toBeVisible()

  await page.locator('.university-grid a').first().click()
  await expect(page).toHaveURL(/\/universities\//)
  await hideTab(page)
  expect(await sent(page)).toEqual([])
  expect(await storedVisitorId(page)).toBeNull()

  await banner(page).getByRole('button', { name: 'Allow' }).click()
  await expect(banner(page)).toHaveCount(0)
  await expect.poll(async () => (await sent(page)).some((r) => r.url.endsWith('/api/track') && r.body.includes('page_view'))).toBe(true)
  expect(await storedVisitorId(page)).not.toBeNull()

  await page.reload()
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(banner(page)).toHaveCount(0)
})

test('saying no sends nothing', async ({ page }) => {
  await watchTracking(page)
  await page.goto('/')
  await banner(page).getByRole('button', { name: 'No thanks' }).click()
  await expect(banner(page)).toHaveCount(0)

  await page.locator('.university-grid a').first().click()
  await expect(page).toHaveURL(/\/universities\//)
  await hideTab(page)
  expect(await sent(page)).toEqual([])
  expect(await storedVisitorId(page)).toBeNull()
})

test('taking consent back from the footer deletes what was sent', async ({ page }) => {
  await watchTracking(page)
  await page.goto('/')
  await banner(page).getByRole('button', { name: 'Allow' }).click()
  await page.locator('.university-grid a').first().click()
  await hideTab(page)
  const visitorId = await storedVisitorId(page)
  expect(visitorId).not.toBeNull()

  await page.getByRole('button', { name: 'Tracking choices' }).click()
  await expect(banner(page)).toBeFocused()
  await expect(banner(page)).toContainText('Right now you have allowed it')
  await banner(page).getByRole('button', { name: 'No thanks' }).click()

  await expect.poll(async () => (await sent(page)).find((r) => r.url.endsWith('/api/track/forget'))?.body)
    .toBe(JSON.stringify({ visitorId }))
  expect(await storedVisitorId(page)).toBeNull()
})

test('a browser sending Global Privacy Control is not asked and not tracked', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { get: () => true })
  })
  await watchTracking(page)
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(banner(page)).toHaveCount(0)

  await page.locator('.university-grid a').first().click()
  await hideTab(page)
  expect(await sent(page)).toEqual([])
})

test('the banner on the privacy page has no link to itself', async ({ page }) => {
  await page.goto('/')
  await expect(banner(page).getByRole('link', { name: 'More details' })).toBeVisible()
  await banner(page).getByRole('link', { name: 'More details' }).click()
  await expect(page).toHaveURL(/\/privacy$/)
  await expect(banner(page)).toBeVisible()
  await expect(banner(page).getByRole('link', { name: 'More details' })).toHaveCount(0)
})

test('the privacy page shows the current choice and can change it', async ({ page }) => {
  await page.goto('/')
  await banner(page).getByRole('button', { name: 'No thanks' }).click()
  await page.getByRole('link', { name: 'Privacy Policy' }).click()
  await expect(page).toHaveURL(/\/privacy$/)
  await expect(page.getByRole('heading', { name: 'What we collect and why' })).toBeVisible()
  await expect(page.getByText('You have said no to tracking on this browser.')).toBeVisible()

  await page.getByRole('button', { name: 'Change my choice' }).click()
  await banner(page).getByRole('button', { name: 'Allow' }).click()
  await expect(page.getByText('You have allowed tracking on this browser.')).toBeVisible()
})
