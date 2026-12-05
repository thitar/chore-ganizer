// Playwright helpers for driving the app started by scripts/uat/start.sh.
//   const { open } = require('<repo>/scripts/uat/helpers.cjs')
//   const { page, api, nav, close } = await open('http://localhost:5273', 'dad@home.local')
// Seeded users (backend/prisma/seed.ts) all use password123; dad/mom are PARENT.
const { chromium } = require('@playwright/test')

// Parent-only pages sit behind the "Manage" dropdown in TopNav.
const MANAGE = ['Overdue', 'Templates', 'Recurring', 'Assignments', 'Users']

async function open(base, email = 'dad@home.local', password = 'password123') {
  const browser = await chromium.launch()
  const page = await (await browser.newContext({ viewport: { width: 1400, height: 1000 } })).newPage()
  const pageErrors = []
  page.on('pageerror', (e) => pageErrors.push(e.message))

  await page.goto(base + '/login')
  await page.fill('#login-email', email)
  await page.fill('#login-password', password)
  await page.click('button[type=submit]')
  await page.waitForURL((u) => !u.pathname.startsWith('/login'))

  // JSON API call from the logged-in page, with the double-submit CSRF header.
  const api = (method, path, body) =>
    page.evaluate(async ([method, path, body]) => {
      const m = document.cookie.match(/(?:^|; )XSRF-TOKEN=([^;]*)/)
      const r = await fetch('/api' + path, {
        method,
        credentials: 'include',
        headers: { 'content-type': 'application/json', ...(m ? { 'x-xsrf-token': decodeURIComponent(m[1]) } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      })
      const j = await r.json()
      if (!r.ok) throw new Error(`${method} ${path}: ${JSON.stringify(j)}`)
      return j.data
    }, [method, path, body])

  // Client-side navigation via TopNav (keeps the React Query cache, unlike page.goto).
  const nav = async (label) => {
    if (MANAGE.includes(label)) await page.getByRole('button', { name: /Manage/ }).first().click()
    await page.locator('nav a', { hasText: new RegExp(`^${label}$`) }).first().click()
    await page.waitForLoadState('networkidle')
  }

  return { browser, page, api, nav, pageErrors, close: () => browser.close() }
}

module.exports = { open, MANAGE }
