/**
 * Points ledger E2E (v3.15.1, ADR-006 amendment)
 *
 * Drives the real UI to check the invariants the Points ledger
 * (backend/src/services/points.ledger.ts) owns:
 *   - a positive manual adjustment awards points badges straight away
 *     (before v3.15.1 it skipped badge evaluation entirely)
 *   - a chore completion adds to balance and lifetime points and awards
 *     completion badges
 *   - an overdue penalty and a negative adjustment lower the balance but
 *     never the lifetime points, and never revoke a badge
 *
 * It creates its own child per run so the badge and lifetime assertions
 * don't depend on how much the seeded users have already been through.
 * The child can't be deleted afterwards (deleteUser refuses users with
 * point logs), so each run leaves one "Ledger E2E …" child in the dev DB,
 * the same way other specs leave timestamped templates behind.
 */

import { test, expect, Page, Browser } from '@playwright/test'
import { login } from './helpers/auth'
import { getCsrfToken } from './helpers/csrf'

const DAD = { email: 'dad@home.local', password: 'password123' }
const PASSWORD = 'password123'

async function api<T = any>(page: Page, method: string, url: string, body?: unknown): Promise<T> {
  const csrfToken = method === 'GET' ? '' : await getCsrfToken(page)
  const json = await page.evaluate(
    async (a: { method: string; url: string; body?: unknown; csrfToken: string }) => {
      const res = await fetch(a.url, {
        method: a.method,
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'x-xsrf-token': a.csrfToken },
        body: a.body === undefined ? undefined : JSON.stringify(a.body),
      })
      return res.json()
    },
    { method, url, body, csrfToken }
  )
  expect(json.success, `${method} ${url}: ${json.error ?? ''}`).toBe(true)
  return json.data as T
}

async function loginViaForm(browser: Browser, email: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage()
  await page.goto('/login')
  await page.fill('input[type="email"]', email)
  await page.fill('input[type="password"]', PASSWORD)
  await page.click('button[type="submit"]')
  await page.waitForURL('/', { timeout: 10000 })
  return page
}

// The balance animates via CountUp, so poll the rendered text until it settles
// on the expected value instead of reading it once.
async function pointsText(page: Page): Promise<string> {
  return page.locator('body').innerText()
}
const balanceOf = (text: string) => Number(text.match(/Current Balance\s*(-?\d+)/i)?.[1])
const lifetimeOf = (text: string) => Number(text.match(/Level \d+\s*([\d,]+) \/ [\d,]+ pts/)?.[1]?.replace(/,/g, ''))

async function expectPoints(page: Page, balance: number, lifetime: number): Promise<void> {
  await page.goto('/points')
  await expect.poll(async () => balanceOf(await pointsText(page)), { timeout: 10000 }).toBe(balance)
  await expect.poll(async () => lifetimeOf(await pointsText(page)), { timeout: 10000 }).toBe(lifetime)
}

// Badge evaluation runs fire-and-forget after the ledger transaction commits,
// so poll the profile until the badge shows up rather than checking once.
async function expectBadge(page: Page, name: string, state: 'earned' | 'locked'): Promise<void> {
  await expect
    .poll(
      async () => {
        await page.goto('/profile')
        return page.locator(`[aria-label^="${name} — "]`).getAttribute('aria-label')
      },
      { timeout: 10000 }
    )
    .toBe(`${name} — ${state}`)
}

async function adjust(dad: Page, childLabel: string, amount: number, reason: string): Promise<void> {
  await dad.goto('/points')
  await dad.selectOption('#user-select', { label: childLabel })
  await dad.fill('#amount', String(amount))
  await dad.fill('#reason', reason)
  await dad.getByRole('button', { name: /^Adjust$/ }).click()
  // The form clears once the adjustment is saved (the history table below it
  // is the parent's own, so the reason doesn't show up there).
  await expect(dad.locator('#amount')).toHaveValue('')
}

test.describe('Points ledger', () => {
  test('adjustments, completions and penalties keep balance, lifetime points and badges consistent', async ({
    page: dad,
    browser,
  }) => {
    test.setTimeout(120000)
    const stamp = Date.now()
    const childName = `Ledger E2E ${stamp}`
    const childEmail = `ledger-e2e-${stamp}@home.local`
    const doneTitle = `Ledger E2E done ${stamp}`
    const overdueTitle = `Ledger E2E overdue ${stamp}`

    // Setup through the API: a fresh child, a 5-point chore due next week
    // and a 5-point chore that was due yesterday (so it shows as overdue).
    await login(dad, DAD)
    const child = await api<{ id: number }>(dad, 'POST', '/api/users', {
      name: childName,
      email: childEmail,
      password: PASSWORD,
      role: 'CHILD',
      color: '#22c55e',
    })
    const day = 24 * 60 * 60 * 1000
    const isoDate = (offset: number) => new Date(Date.now() + offset).toISOString().slice(0, 10)
    for (const [title, due] of [
      [doneTitle, isoDate(7 * day)],
      [overdueTitle, isoDate(-day)],
    ]) {
      const tpl = await api<{ id: number }>(dad, 'POST', '/api/templates', { title, points: 5, category: 'e2e-ledger' })
      await api(dad, 'POST', '/api/assignments', { choreTemplateId: tpl.id, assignedToId: child.id, dueDate: due })
    }

    const kid = await loginViaForm(browser, childEmail)
    const childLabel = `${childName} (CHILD)`

    // Baseline: nothing earned, Flappy Bird locked.
    await expectPoints(kid, 0, 0)
    await expectBadge(kid, '100 Points', 'locked')
    await kid.goto('/games')
    await expect(kid.getByText('Flappy Bird is locked')).toBeVisible()

    // A +120 adjustment alone crosses 100 lifetime points: the badge and the
    // Flappy Bird unlock must follow without any chore being completed.
    await adjust(dad, childLabel, 120, `Ledger E2E bonus ${stamp}`)
    await expectPoints(kid, 120, 120)
    await expectBadge(kid, '100 Points', 'earned')
    await kid.goto('/games')
    await expect(kid.getByText('Flappy Bird is locked')).toHaveCount(0)

    // Completing a 5-point chore adds to both balance and lifetime.
    await kid.goto('/my-chores')
    const doneRow = kid
      .locator('div')
      .filter({ hasText: doneTitle })
      .filter({ has: kid.getByRole('button', { name: 'Mark Complete' }) })
      .last()
    await doneRow.getByRole('button', { name: 'Mark Complete' }).click()
    await expectPoints(kid, 125, 125)
    await expectBadge(kid, 'First Chore', 'earned')

    // Cancelling the overdue chore with a 3-point penalty: balance drops,
    // lifetime doesn't.
    await dad.goto('/overdue')
    const overdueRow = dad
      .locator('div')
      .filter({ hasText: overdueTitle })
      .filter({ has: dad.getByRole('button', { name: 'Cancel' }) })
      .last()
    await overdueRow.getByRole('button', { name: 'Cancel' }).click()
    await expect(dad.getByText(`Penalty for ${childName}`)).toBeVisible()
    await dad.getByLabel('Penalty points').fill('3')
    await dad.getByRole('button', { name: 'Cancel Chore' }).click()
    await expect(dad.getByText(overdueTitle)).toHaveCount(0)
    await expectPoints(kid, 122, 125)

    // A negative adjustment: balance drops, lifetime doesn't, badge stays.
    await adjust(dad, childLabel, -20, `Ledger E2E deduction ${stamp}`)
    await expectPoints(kid, 102, 125)
    await expectBadge(kid, '100 Points', 'earned')

    await kid.context().close()
  })
})
