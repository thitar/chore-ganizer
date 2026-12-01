import request from 'supertest'
import { app } from '../app'
import { prisma } from '../config/prisma'

const BASE = '/api/points'

let parentCookies: string[] = []
let childCookies: string[] = []
let aliceId: number | null = null
let bobId: number | null = null

beforeAll(async () => {
  const parentRes = await request(app)
    .post('/api/auth/login')
    .send({ email: 'dad@home.local', password: 'password123' })
  const pc = parentRes.headers['set-cookie']
  parentCookies = Array.isArray(pc) ? pc : pc ? [pc] : []

  const childRes = await request(app)
    .post('/api/auth/login')
    .send({ email: 'alice@home.local', password: 'password123' })
  const cc = childRes.headers['set-cookie']
  childCookies = Array.isArray(cc) ? cc : cc ? [cc] : []

  const alice = await prisma.user.findUnique({ where: { email: 'alice@home.local' } })
  const bob = await prisma.user.findUnique({ where: { email: 'bob@home.local' } })
  if (alice) aliceId = alice.id
  if (bob) bobId = bob.id
})

describe('GET /api/points/me', () => {
  it('returns 401 without authentication', async () => {
    const res = await request(app).get(`${BASE}/me`)
    expect(res.status).toBe(401)
  })

  it('returns own points for authenticated user', async () => {
    const res = await request(app).get(`${BASE}/me`).set('Cookie', childCookies)
    expect(res.status).toBe(200)
    expect(res.body.success).toBe(true)
    expect(res.body.data).toHaveProperty('user')
    expect(res.body.data).toHaveProperty('balance')
    expect(res.body.data).toHaveProperty('logs')
    expect(Array.isArray(res.body.data.logs)).toBe(true)
  })
})

describe('GET /api/points/users/:id', () => {
  it('parent can view any user points', async () => {
    if (!bobId) throw new Error('bob not seeded')
    const res = await request(app).get(`${BASE}/users/${bobId}`).set('Cookie', parentCookies)
    expect(res.status).toBe(200)
    expect(res.body.data.user.id).toBe(bobId)
  })

  it('child can view own points', async () => {
    if (!aliceId) throw new Error('alice not seeded')
    const res = await request(app).get(`${BASE}/users/${aliceId}`).set('Cookie', childCookies)
    expect(res.status).toBe(200)
  })

  it('child cannot view another user (403)', async () => {
    if (!bobId) throw new Error('bob not seeded')
    const res = await request(app).get(`${BASE}/users/${bobId}`).set('Cookie', childCookies)
    expect(res.status).toBe(403)
  })
})

describe('POST /api/points/adjust', () => {
  it('returns 401 without authentication', async () => {
    const res = await request(app).post(`${BASE}/adjust`).send({ userId: 3, amount: 5, reason: 'Test' })
    expect(res.status).toBe(401)
  })

  it('returns 403 for CHILD role', async () => {
    if (!aliceId) throw new Error('alice not seeded')
    const res = await request(app)
      .post(`${BASE}/adjust`)
      .set('Cookie', childCookies)
      .send({ userId: aliceId, amount: 5, reason: 'Test' })
    expect(res.status).toBe(403)
  })

  it('parent can create adjustment', async () => {
    if (!aliceId) throw new Error('alice not seeded')
    const res = await request(app)
      .post(`${BASE}/adjust`)
      .set('Cookie', parentCookies)
      .send({ userId: aliceId, amount: 5, reason: 'Test adjustment' })
    expect(res.status).toBe(201)
    expect(res.body.data.type).toBe('ADJUSTMENT')
    expect(res.body.data.amount).toBe(5)
    expect(res.body.data.reason).toBe('Test adjustment')
  })

  it('returns 400 for zero amount', async () => {
    if (!aliceId) throw new Error('alice not seeded')
    const res = await request(app)
      .post(`${BASE}/adjust`)
      .set('Cookie', parentCookies)
      .send({ userId: aliceId, amount: 0, reason: 'Test' })
    expect(res.status).toBe(400)
  })

  it('returns 400 for empty reason', async () => {
    if (!aliceId) throw new Error('alice not seeded')
    const res = await request(app)
      .post(`${BASE}/adjust`)
      .set('Cookie', parentCookies)
      .send({ userId: aliceId, amount: 5, reason: '' })
    expect(res.status).toBe(400)
  })
})

describe('GET /api/points/gamification', () => {
  it('returns 401 without authentication', async () => {
    const res = await request(app).get(`${BASE}/gamification`)
    expect(res.status).toBe(401)
  })

  it('returns streak, level, and badge catalog for the session user', async () => {
    const res = await request(app).get(`${BASE}/gamification`).set('Cookie', childCookies)
    expect(res.status).toBe(200)
    expect(res.body.success).toBe(true)
    expect(res.body.data).toHaveProperty('streak')
    expect(typeof res.body.data.streak).toBe('number')
    expect(res.body.data.level).toHaveProperty('level')
    expect(res.body.data.level).toHaveProperty('progress')
    expect(Array.isArray(res.body.data.badges)).toBe(true)
    expect(res.body.data.badges).toHaveLength(10)
    expect(res.body.data.badges[0]).toHaveProperty('earnedAt')
  })
})

describe('GET /api/points/weekly', () => {
  it('returns 401 without authentication', async () => {
    const res = await request(app).get('/api/points/weekly')
    expect(res.status).toBe(401)
  })

  it('returns 403 for CHILD role', async () => {
    const res = await request(app).get('/api/points/weekly').set('Cookie', childCookies)
    expect(res.status).toBe(403)
  })

  it('returns per-child weekly points sorted descending for PARENT', async () => {
    const res = await request(app).get('/api/points/weekly').set('Cookie', parentCookies)
    expect(res.status).toBe(200)
    const data = res.body.data as Array<{ user: { role: string }; points: number }>
    expect(Array.isArray(data)).toBe(true)
    expect(data.length).toBeGreaterThanOrEqual(2)
    expect(data.every(e => e.user.role === 'CHILD')).toBe(true)
    for (let i = 1; i < data.length; i++) {
      expect(data[i - 1].points).toBeGreaterThanOrEqual(data[i].points)
    }
  })
})

describe('GET /api/points/stats', () => {
  it('returns 401 without authentication', async () => {
    const res = await request(app).get('/api/points/stats')
    expect(res.status).toBe(401)
  })

  it('returns 403 for CHILD role', async () => {
    const res = await request(app).get('/api/points/stats').set('Cookie', childCookies)
    expect(res.status).toBe(403)
  })

  it('defaults to the current week when no range is given', async () => {
    const res = await request(app).get('/api/points/stats').set('Cookie', parentCookies)
    expect(res.status).toBe(200)
    expect(res.body.data).toHaveProperty('from')
    expect(res.body.data.to).toBeNull()
    expect(Array.isArray(res.body.data.entries)).toBe(true)
    expect(res.body.data.entries.every((e: { user: { role: string } }) => e.user.role === 'CHILD')).toBe(true)
  })

  it('accepts an explicit from/to range', async () => {
    const res = await request(app)
      .get('/api/points/stats?from=2026-01-01&to=2026-12-31')
      .set('Cookie', parentCookies)
    expect(res.status).toBe(200)
    expect(res.body.data.from).toBe(new Date('2026-01-01').toISOString())
    expect(res.body.data.to).toBe(new Date('2026-12-31T23:59:59.999Z').toISOString())
  })

  it('rejects an invalid date string', async () => {
    const res = await request(app).get('/api/points/stats?from=not-a-date').set('Cookie', parentCookies)
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('VALIDATION_ERROR')
  })

  it('rejects a to before from', async () => {
    const res = await request(app)
      .get('/api/points/stats?from=2026-08-31&to=2026-08-01')
      .set('Cookie', parentCookies)
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('VALIDATION_ERROR')
  })

  it('rejects a day-overflow date instead of silently normalizing it', async () => {
    const res = await request(app).get('/api/points/stats?from=2026-02-30').set('Cookie', parentCookies)
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('VALIDATION_ERROR')
  })

  it('rejects Feb 29 on a non-leap year', async () => {
    const res = await request(app).get('/api/points/stats?to=2026-02-29').set('Cookie', parentCookies)
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('VALIDATION_ERROR')
  })

  it('accepts Feb 29 on a leap year', async () => {
    const res = await request(app).get('/api/points/stats?from=2024-02-29&to=2024-02-29').set('Cookie', parentCookies)
    expect(res.status).toBe(200)
  })

  it('rejects a month-overflow date', async () => {
    const res = await request(app).get('/api/points/stats?from=2026-13-01').set('Cookie', parentCookies)
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('VALIDATION_ERROR')
  })

  it('rejects a full ISO datetime string, requiring date-only YYYY-MM-DD', async () => {
    const res = await request(app)
      .get('/api/points/stats?from=2026-08-01T18:00:00Z')
      .set('Cookie', parentCookies)
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('VALIDATION_ERROR')
  })
})

describe('Points ledger invariants (ADR-006)', () => {
  let tempChildId: number | null = null
  let templateId: number | null = null
  let assignmentId: number | null = null

  beforeAll(async () => {
    const parent = await prisma.user.findUnique({ where: { email: 'dad@home.local' } })
    if (!parent) throw new Error('dad not seeded')
    // Start already synced so every assertion exercises the write-path
    // increments, not the one-time self-heal backfill.
    const child = await prisma.user.create({
      data: {
        email: `ledger-${Date.now()}@home.local`,
        name: 'Ledger Test',
        password: 'unused',
        role: 'CHILD',
        lifetimePoints: 0,
        lifetimePointsSyncedAt: new Date(),
      },
    })
    tempChildId = child.id
    const template = await prisma.choreTemplate.create({
      data: { title: 'Ledger chore', points: 12, createdById: parent.id },
    })
    templateId = template.id
    const assignment = await prisma.choreAssignment.create({
      data: { choreTemplateId: template.id, assignedToId: child.id, dueDate: new Date() },
    })
    assignmentId = assignment.id
  })

  afterAll(async () => {
    // Let fire-and-forget post-commit badge evaluation settle before deleting
    // the user it reads and writes.
    await new Promise((r) => setTimeout(r, 200))
    if (assignmentId) await prisma.choreAssignment.delete({ where: { id: assignmentId } })
    if (templateId) await prisma.choreTemplate.delete({ where: { id: templateId } })
    if (!tempChildId) return
    await prisma.pointLog.deleteMany({ where: { userId: tempChildId } })
    await prisma.user.delete({ where: { id: tempChildId } })
  })

  async function waitForBadge(userId: number, badgeId: string): Promise<boolean> {
    for (let i = 0; i < 40; i++) {
      const badge = await prisma.userBadge.findUnique({ where: { userId_badgeId: { userId, badgeId } } })
      if (badge) return true
      await new Promise((r) => setTimeout(r, 25))
    }
    return false
  }

  it('a positive adjustment crossing 100 lifetime points awards the hundred-points badge', async () => {
    if (!tempChildId) throw new Error('temp child not created')
    const res = await request(app)
      .post(`${BASE}/adjust`)
      .set('Cookie', parentCookies)
      .send({ userId: tempChildId, amount: 150, reason: 'Bonus' })
    expect(res.status).toBe(201)
    expect(await waitForBadge(tempChildId, 'hundred-points')).toBe(true)
  })

  it('keeps the lifetimePoints cache equal to the sum of positive PointLog entries', async () => {
    if (!tempChildId || !assignmentId) throw new Error('fixtures not created')
    for (const amount of [20, -30, 7]) {
      const res = await request(app)
        .post(`${BASE}/adjust`)
        .set('Cookie', parentCookies)
        .send({ userId: tempChildId, amount, reason: 'Invariant check' })
      expect(res.status).toBe(201)
    }
    const complete = await request(app)
      .post(`/api/assignments/${assignmentId}/complete`)
      .set('Cookie', parentCookies)
    expect(complete.status).toBe(200)
    const uncomplete = await request(app)
      .post(`/api/assignments/${assignmentId}/uncomplete`)
      .set('Cookie', parentCookies)
    expect(uncomplete.status).toBe(200)

    const [user, positive] = await Promise.all([
      prisma.user.findUnique({ where: { id: tempChildId }, select: { lifetimePoints: true } }),
      prisma.pointLog.aggregate({ where: { userId: tempChildId, amount: { gt: 0 } }, _sum: { amount: true } }),
    ])
    expect(user?.lifetimePoints).toBe(positive._sum.amount)
  })
})
