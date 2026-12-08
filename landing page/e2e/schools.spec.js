import { test, expect } from '@playwright/test'

const API = 'http://localhost:5055'
const PASSWORD = 'correct-horse-battery'

async function signUpAndLogIn(page) {
  const email = `schools${Date.now()}@uniguide.cm`
  await page.goto('/signup')
  await page.getByLabel('Full name').fill('Jane Doe')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.getByLabel('Confirm password').fill(PASSWORD)
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByText('Your account has been created')).toBeVisible()

  // New accounts confirm their email first, and only admins manage schools
  let link = null
  await expect.poll(async () => {
    link = (await (await page.request.get(`${API}/e2e/verify-link?email=${encodeURIComponent(email)}`)).json()).link
    return link
  }).not.toBeNull()
  const verifyUrl = new URL(link)
  await page.goto(verifyUrl.pathname + verifyUrl.search)
  await expect(page.getByText('Your email is verified')).toBeVisible()
  await page.request.post(`${API}/e2e/role`, { data: { email, role: 'admin' } })

  if (!page.url().endsWith('/login')) await page.goto('/login')
  await page.getByLabel('Email').click()
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password', { exact: true }).click()
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Log in' }).click()
  await expect(page.locator('button.login-button', { hasText: 'Logout' })).toBeVisible()
}

test('an admin can add, edit and remove a school from the dashboard', async ({ page }) => {
  await signUpAndLogIn(page)
  await page.goto('/dashboard/schools')

  await page.getByRole('button', { name: '+ Add school' }).click()
  await page.getByLabel('Short name').fill('E2E-U')
  await page.getByLabel('Full name').fill('End To End University')
  await page.getByLabel('Town').fill('Bamenda')
  await page.getByLabel('Department 1').fill('Computing')
  await page.getByLabel('Courses').fill('Software Engineering\nNetworks')
  await page.getByRole('button', { name: 'Add school', exact: true }).click()
  await expect(page.getByText('E2E-U was added.')).toBeVisible()

  await page.getByRole('button', { name: 'Edit E2E-U' }).click()
  await page.getByLabel('Full name').fill('Renamed University')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByText('E2E-U was saved.')).toBeVisible()

  // The public page shows the change straight away
  await page.getByRole('link', { name: /E2E-U/ }).click()
  await expect(page.getByRole('heading', { name: 'Renamed University' })).toBeVisible()
  await expect(page.getByText('Networks')).toBeVisible()

  await page.goto('/dashboard/schools')
  await page.getByRole('button', { name: 'Remove E2E-U' }).click()
  await page.getByRole('button', { name: 'Remove', exact: true }).click()
  await expect(page.getByText('E2E-U was removed.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Edit E2E-U' })).toHaveCount(0)
})

test('open pages pick up changes to schools without a refresh', async ({ browser }) => {
  test.setTimeout(90 * 1000)
  const visitorContext = await browser.newContext()
  const visitor = await visitorContext.newPage()
  await visitor.goto('/universities/iuc')
  await expect(visitor.getByRole('heading', { level: 1 })).toContainText('Institut Universitaire de la Côte')

  const adminContext = await browser.newContext()
  const admin = await adminContext.newPage()
  await signUpAndLogIn(admin)

  await admin.request.post(`${API}/api/universities/iuc/suspend`, { data: {} })
  await expect(visitor.getByRole('heading', { name: 'We couldn’t find that school' })).toBeVisible({ timeout: 20 * 1000 })

  await admin.request.post(`${API}/api/universities/iuc/reactivate`, { data: {} })
  await expect(visitor.getByRole('heading', { level: 1 })).toContainText('Institut Universitaire de la Côte', { timeout: 20 * 1000 })

  await visitorContext.close()
  await adminContext.close()
})
