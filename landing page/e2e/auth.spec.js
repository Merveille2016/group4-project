import { test, expect } from '@playwright/test'
import * as OTPAuth from 'otpauth'

const API = 'http://localhost:5055'
const PASSWORD = 'correct-horse-battery'

let counter = 0
const newEmail = () => `user${Date.now()}${counter++}@uniguide.cm`

const totp = (secret, offsetSteps = 0) => new OTPAuth.TOTP({ secret: OTPAuth.Secret.fromBase32(secret) })
  .generate({ timestamp: Date.now() + offsetSteps * 30000 })

async function signUp(page, email, password = PASSWORD) {
  await page.goto('/signup')
  await page.getByLabel('Full name').fill('Jane Doe')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByLabel('Confirm password').fill(password)
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByText('Your account has been created')).toBeVisible()

  // The email goes out after the response, so wait for the link to arrive
  let link = null
  await expect.poll(async () => {
    link = (await (await page.request.get(`${API}/e2e/verify-link?email=${encodeURIComponent(email)}`)).json()).link
    return link
  }).not.toBeNull()
  const verifyUrl = new URL(link)
  await page.goto(verifyUrl.pathname + verifyUrl.search)
  await expect(page).toHaveURL(/\/login$/)
  await expect(page.getByText('Your email is verified')).toBeVisible()
}

// The login fields are read only until clicked, to stop browser autofill
async function enterPassword(page, email, password = PASSWORD) {
  if (!page.url().endsWith('/login')) await page.goto('/login')
  await page.getByLabel('Email').click()
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password', { exact: true }).click()
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Log in' }).click()
}

async function logIn(page, email, password = PASSWORD) {
  await enterPassword(page, email, password)
  await expect(page.locator('button.login-button', { hasText: 'Logout' })).toBeVisible()
}

async function logOut(page) {
  await page.locator('button.login-button', { hasText: 'Logout' }).click()
  await expect(page.locator('button.login-button', { hasText: 'Logout' })).toHaveCount(0)
}

// Turns on 2FA from the account page and returns the secret and backup codes
async function enableTwoFactor(page) {
  await page.goto('/account')
  await page.getByRole('button', { name: 'Set up two factor authentication' }).click()
  await expect(page.getByAltText('QR code for your authenticator app')).toBeVisible()
  const secret = (await page.locator('.secret-key').innerText()).replace(/\s/g, '')

  await page.getByLabel('Enter the 6 digit code the app shows').fill(totp(secret))
  await page.getByRole('button', { name: 'Turn on' }).click()

  await expect(page.getByRole('list', { name: 'Backup codes' }).locator('li')).toHaveCount(10)
  const codes = await page.getByRole('list', { name: 'Backup codes' }).locator('li').allInnerTexts()
  expect(codes).toHaveLength(10)
  await page.getByRole('button', { name: 'I’ve saved them' }).click()
  await expect(page.getByText('10 backup codes left')).toBeVisible()
  return { secret, codes }
}

test('password reset from the login page', async ({ page, request }) => {
  const email = newEmail()
  await signUp(page, email)

  await page.getByRole('link', { name: 'Forgot password?' }).click()
  await expect(page).toHaveURL(/\/forgot-password$/)
  await page.getByLabel('Email').fill(email)
  await page.getByRole('button', { name: 'Send reset link' }).click()
  await expect(page.getByText('If an account exists for that email')).toBeVisible()

  const { link } = await (await request.get(`${API}/e2e/reset-link?email=${encodeURIComponent(email)}`)).json()
  const resetUrl = new URL(link)
  await page.goto(resetUrl.pathname + resetUrl.search)

  await page.getByLabel('New password', { exact: true }).fill('short')
  await expect(page.getByText('Password must be at least 8 characters')).toBeVisible()
  await page.getByLabel('New password', { exact: true }).fill('a-brand-new-password')
  await page.getByLabel('Confirm new password').fill('a-brand-new-password')
  await page.getByRole('button', { name: 'Reset password' }).click()

  await expect(page).toHaveURL(/\/login$/)
  await expect(page.getByText('Your password has been reset')).toBeVisible()

  await enterPassword(page, email, PASSWORD)
  await expect(page.getByRole('alert')).toHaveText('Invalid email or password')
  await logIn(page, email, 'a-brand-new-password')

  // The link only works once
  await logOut(page)
  await page.goto(resetUrl.pathname + resetUrl.search)
  await page.getByLabel('New password', { exact: true }).fill('another-new-password')
  await page.getByLabel('Confirm new password').fill('another-new-password')
  await page.getByRole('button', { name: 'Reset password' }).click()
  await expect(page.getByRole('alert')).toContainText('invalid or has expired')
  await expect(page.getByRole('link', { name: 'Request a new link' })).toBeVisible()
})

test('a reset link without a token asks for a new one', async ({ page }) => {
  await page.goto('/reset-password')
  await expect(page.getByRole('alert')).toContainText('incomplete')
  await page.getByRole('link', { name: 'Request a new link' }).click()
  await expect(page).toHaveURL(/\/forgot-password$/)
})

test('enrolment, login with a code, backup code recovery and turning it off', async ({ page }) => {
  const email = newEmail()
  await signUp(page, email)
  await logIn(page, email)
  const { secret, codes } = await enableTwoFactor(page)
  await logOut(page)

  // Password alone now leads to the code screen, not a session
  await enterPassword(page, email)
  await expect(page.getByRole('heading', { name: 'Two factor check' })).toBeVisible()
  await page.goto('/dashboard')
  await expect(page).toHaveURL(/\/login$/)

  await enterPassword(page, email)
  await page.getByLabel('Code', { exact: true }).fill('000000')
  await page.getByRole('button', { name: 'Verify' }).click()
  await expect(page.getByRole('alert')).toHaveText('That code is not right. Please try again.')

  // The enrolment code was already used, so take the next one
  await page.getByLabel('Code', { exact: true }).fill(totp(secret, 1))
  await page.getByRole('button', { name: 'Verify' }).click()
  await expect(page.getByRole('button', { name: 'Logout' }).first()).toBeVisible()
  await page.goto('/account')
  await expect(page.getByText('Signing in needs your password and a code from your phone')).toBeVisible()
  await logOut(page)

  await enterPassword(page, email)
  await page.getByRole('button', { name: 'Lost your phone? Use a backup code' }).click()
  await page.getByLabel('Backup code', { exact: true }).fill(codes[0])
  await page.getByRole('button', { name: 'Verify' }).click()
  await expect(page).toHaveURL(/localhost:\d+\/$/)
  await page.locator('nav').getByRole('link', { name: 'Account' }).first().click()
  await expect(page).toHaveURL(/\/account$/)
  await expect(page.getByText('You signed in with a backup code. You have 9 left.')).toBeVisible()
  await logOut(page)

  // A used backup code doesn't work again
  await enterPassword(page, email)
  await page.getByRole('button', { name: 'Lost your phone? Use a backup code' }).click()
  await page.getByLabel('Backup code', { exact: true }).fill(codes[0])
  await page.getByRole('button', { name: 'Verify' }).click()
  await expect(page.getByRole('alert')).toHaveText('That code is not right. Please try again.')
  await page.getByLabel('Backup code', { exact: true }).fill(codes[1])
  await page.getByRole('button', { name: 'Verify' }).click()
  await expect(page).toHaveURL(/localhost:\d+\/$/)
  await page.goto('/account')

  await page.getByRole('button', { name: 'Turn off' }).click()
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.getByLabel('Code from your app, or a backup code').fill(codes[2])
  await page.getByRole('button', { name: 'Turn off' }).click()
  await expect(page.getByText('Add a second step to signing in')).toBeVisible()
  await logOut(page)

  await enterPassword(page, email)
  await expect(page.getByRole('heading', { name: 'Two factor check' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Logout' }).first()).toBeVisible()
})

test('new backup codes replace the old ones', async ({ page }) => {
  const email = newEmail()
  await signUp(page, email)
  await logIn(page, email)
  const { secret, codes } = await enableTwoFactor(page)

  await page.getByRole('button', { name: 'New backup codes' }).click()
  await page.getByLabel('Code from your authenticator app').fill(totp(secret, 1))
  await page.getByRole('button', { name: 'Create new codes' }).click()
  await expect(page.getByRole('list', { name: 'Backup codes' }).locator('li')).toHaveCount(10)
  const fresh = await page.getByRole('list', { name: 'Backup codes' }).locator('li').allInnerTexts()
  expect(fresh).toHaveLength(10)
  expect(fresh).not.toContain(codes[0])
  await page.getByRole('button', { name: 'I’ve saved them' }).click()
  await logOut(page)

  // Backup codes also work in the main code field
  await enterPassword(page, email)
  await page.getByLabel('Code', { exact: true }).fill(codes[0])
  await page.getByRole('button', { name: 'Verify' }).click()
  await expect(page.getByRole('alert')).toHaveText('That code is not right. Please try again.')
  await page.getByLabel('Code', { exact: true }).fill(fresh[0])
  await page.getByRole('button', { name: 'Verify' }).click()
  await expect(page).toHaveURL(/localhost:\d+\/$/)
  await page.locator('nav').getByRole('link', { name: 'Account' }).first().click()
  await expect(page).toHaveURL(/\/account$/)
  await expect(page.getByText('You signed in with a backup code. You have 9 left.')).toBeVisible()
})

test('a timed out code step sends the person back to the password', async ({ page, context }) => {
  const email = newEmail()
  await signUp(page, email)
  await logIn(page, email)
  const { secret } = await enableTwoFactor(page)
  await logOut(page)

  await enterPassword(page, email)
  await expect(page.getByRole('heading', { name: 'Two factor check' })).toBeVisible()
  await context.clearCookies({ name: 'uniguide.pa' })

  await page.getByLabel('Code', { exact: true }).fill(totp(secret, 1))
  await page.getByRole('button', { name: 'Verify' }).click()
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
  await expect(page.getByRole('alert')).toContainText('enter your password again')
})

test('the refresh cookie keeps the login going after the session cookie is gone', async ({ page, context }) => {
  const email = newEmail()
  await signUp(page, email)
  await logIn(page, email)
  await page.goto('/account')
  await expect(page.getByText('Session verified')).toBeVisible()

  await context.clearCookies({ name: 'uniguide.sid' })
  await page.reload()
  await expect(page).toHaveURL(/\/account$/)
  await expect(page.getByText('Session verified')).toBeVisible()
})

test('route guards keep logged out people off the dashboard', async ({ page }) => {
  await page.goto('/dashboard')
  await expect(page).toHaveURL(/\/login$/)
})

test('only admins can open the dashboard', async ({ page, request }) => {
  const email = newEmail()
  await signUp(page, email)
  await logIn(page, email)

  // New accounts are regular users
  await expect(page.locator('nav').getByRole('link', { name: 'Dashboard' })).toHaveCount(0)
  await page.goto('/dashboard')
  await expect(page.getByRole('heading', { name: 'This page is for admins' })).toBeVisible()
  await page.goto('/dashboard/insights')
  await expect(page.getByRole('heading', { name: 'This page is for admins' })).toBeVisible()
  await page.getByRole('link', { name: 'Go to your account' }).click()
  await expect(page).toHaveURL(/\/account$/)
  await expect(page.getByText('user', { exact: true })).toBeVisible()

  await request.post(`${API}/e2e/role`, { data: { email, role: 'admin' } })
  await page.goto('/dashboard')
  await expect(page.getByRole('heading', { name: /Welcome back/ })).toBeVisible()
  await expect(page.locator('nav').getByRole('link', { name: 'Dashboard' }).first()).toBeVisible()
})

test('an admin can make someone else an admin from the dashboard', async ({ browser, request }) => {
  const studentEmail = newEmail()
  const studentContext = await browser.newContext()
  const student = await studentContext.newPage()
  await signUp(student, studentEmail)
  await logIn(student, studentEmail)

  const adminEmail = newEmail()
  const adminContext = await browser.newContext()
  const admin = await adminContext.newPage()
  await signUp(admin, adminEmail)
  await request.post(`${API}/e2e/role`, { data: { email: adminEmail, role: 'admin' } })
  await logIn(admin, adminEmail)
  await admin.goto('/dashboard/people')

  const people = admin.locator('.people-panel')
  await people.getByLabel('Search people').fill(adminEmail)
  await expect(people.locator('.people-list li')).toHaveCount(1)
  // Nobody can take away their own admin role
  await expect(people.getByRole('button', { name: 'Make user' })).toBeDisabled()

  await people.getByLabel('Search people').fill(studentEmail)
  await expect(people.locator('.people-list li')).toHaveCount(1)
  await people.getByRole('button', { name: 'Make admin' }).click()
  await people.getByRole('button', { name: 'Yes' }).click()
  await expect(people.getByRole('status')).toHaveText('Jane Doe is now an admin.')

  await student.goto('/dashboard')
  await expect(student.getByRole('heading', { name: /Welcome back/ })).toBeVisible()
  await studentContext.close()
  await adminContext.close()
})

test('on a phone the dashboard is replaced by a note', async ({ page, request }) => {
  const email = newEmail()
  await signUp(page, email)
  await request.post(`${API}/e2e/role`, { data: { email, role: 'admin' } })
  await logIn(page, email)

  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/dashboard')
  await expect(page.getByRole('heading', { name: 'Open the dashboard on a computer' })).toBeVisible()
  await expect(page.getByRole('heading', { name: /Welcome back/ })).toBeHidden()
  await page.getByRole('button', { name: 'Toggle navigation' }).click()
  await expect(page.locator('nav').getByRole('link', { name: 'Dashboard' })).toBeHidden()

  // A tablet still gets the dashboard
  await page.setViewportSize({ width: 820, height: 1180 })
  await expect(page.getByRole('heading', { name: /Welcome back/ })).toBeVisible()
})

test('after signing up there is nothing to fill in until the email is confirmed', async ({ page, request }) => {
  const email = newEmail()
  await page.goto('/signup')
  await page.getByLabel('Full name').fill('Jane Doe')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.getByLabel('Confirm password').fill(PASSWORD)
  await page.getByRole('button', { name: 'Create account' }).click()

  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible()
  await expect(page.getByText(email)).toBeVisible()
  await expect(page.getByRole('textbox')).toHaveCount(0)
  await expect(page.getByLabel('Password', { exact: true })).toHaveCount(0)

  // A fresh link replaces the first one
  await expect.poll(async () => (await (await request.get(`${API}/e2e/verify-link?email=${encodeURIComponent(email)}`)).json()).link).not.toBeNull()
  const first = (await (await request.get(`${API}/e2e/verify-link?email=${encodeURIComponent(email)}`)).json()).link
  await page.getByRole('button', { name: 'Resend the email' }).click()
  await expect(page.getByRole('status').last()).toBeVisible()
  await expect.poll(async () => (await (await request.get(`${API}/e2e/verify-link?email=${encodeURIComponent(email)}`)).json()).link).not.toBe(first)

  const { link } = await (await request.get(`${API}/e2e/verify-link?email=${encodeURIComponent(email)}`)).json()
  const verifyUrl = new URL(link)
  await page.goto(verifyUrl.pathname + verifyUrl.search)
  await expect(page.getByText('Your email is verified')).toBeVisible()
  await expect(page.getByLabel('Email')).toBeVisible()
})

test('the dashboard explains how its numbers are calculated', async ({ page, request }) => {
  const email = newEmail()
  await signUp(page, email)
  await request.post(`${API}/e2e/role`, { data: { email, role: 'admin' } })
  await logIn(page, email)

  await page.goto('/dashboard/insights')
  // Every calculated number has a "?" that explains it
  const tip = page.getByRole('button', { name: 'How who made it through is worked out' })
  await tip.hover()
  await expect(page.getByRole('tooltip')).toContainText('how many from the step before made this one')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('tooltip')).toHaveCount(0)

  await page.getByRole('link', { name: 'How are these numbers calculated?' }).click()
  await expect(page).toHaveURL(/\/dashboard\/guide$/)
  await expect(page.getByRole('heading', { name: 'How the numbers work', level: 1 })).toBeVisible()
  await expect(page.locator('.admin-nav a.active')).toHaveText('How the numbers work')

  await page.getByRole('navigation', { name: 'On this page' }).getByRole('link', { name: 'Visitors per school' }).click()
  await expect(page).toHaveURL(/#schools$/)
  await expect(page.getByRole('heading', { name: 'Visitors per school' })).toBeInViewport()
})
