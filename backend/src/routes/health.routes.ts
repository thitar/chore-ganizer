import { Router, Request, Response } from 'express'
import { prisma } from '../config/prisma'
import { buildInfo } from '../config/build-info'

const router = Router()

router.get('/', async (_req: Request, res: Response) => {
  try {
    // Verify DB connectivity with a lightweight query
    const userCount = await prisma.user.count()
    res.json({
      success: true,
      data: {
        status: 'ok',
        ...buildInfo,
        db: { connected: true, users: userCount },
        uptime: process.uptime(),
        timestamp: new Date().toISOString(),
      },
      error: null,
    })
  } catch (err) {
    res.status(503).json({
      success: false,
      data: { status: 'unhealthy', ...buildInfo, db: { connected: false } },
      error: { message: err instanceof Error ? err.message : 'Database unavailable' },
    })
  }
})

export default router
