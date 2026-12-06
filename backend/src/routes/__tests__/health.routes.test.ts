import request from 'supertest'
import express from 'express'
import { mkdtempSync, readFileSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'

jest.mock('../../config/prisma', () => ({
  prisma: { user: { count: jest.fn() } },
}))

const { prisma } = require('../../config/prisma')
const PACKAGE_VERSION = JSON.parse(readFileSync(join(__dirname, '../../../package.json'), 'utf8')).version

function loadApp(commitFile: string) {
  process.env.BUILD_COMMIT_FILE = commitFile
  let router!: express.Router
  jest.isolateModules(() => {
    router = require('../health.routes').default
  })
  const app = express()
  app.use('/api/health', router)
  return app
}

describe('GET /api/health', () => {
  const dir = mkdtempSync(join(tmpdir(), 'health-'))

  afterAll(() => {
    delete process.env.BUILD_COMMIT_FILE
  })

  beforeEach(() => {
    prisma.user.count.mockReset()
  })

  it('reports the package.json version and the baked-in commit', async () => {
    const commitFile = join(dir, 'COMMIT')
    writeFileSync(commitFile, 'abc1234\n')
    prisma.user.count.mockResolvedValue(4)

    const res = await request(loadApp(commitFile)).get('/api/health')

    expect(res.status).toBe(200)
    expect(res.body.data).toMatchObject({ status: 'ok', version: PACKAGE_VERSION, commit: 'abc1234' })
  })

  it('reports commit "unknown" when no commit file was baked in (local dev)', async () => {
    prisma.user.count.mockResolvedValue(4)

    const res = await request(loadApp(join(dir, 'missing'))).get('/api/health')

    expect(res.body.data).toMatchObject({ version: PACKAGE_VERSION, commit: 'unknown' })
  })

  it('still reports version and commit when the database is down', async () => {
    const commitFile = join(dir, 'COMMIT')
    writeFileSync(commitFile, 'abc1234\n')
    prisma.user.count.mockRejectedValue(new Error('db gone'))

    const res = await request(loadApp(commitFile)).get('/api/health')

    expect(res.status).toBe(503)
    expect(res.body.data).toMatchObject({ status: 'unhealthy', version: PACKAGE_VERSION, commit: 'abc1234' })
  })
})
