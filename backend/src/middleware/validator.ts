import { Request, Response, NextFunction } from 'express'
import { ZodSchema, ZodError } from 'zod'

/** Validates `req.body` (default) or the route `req.params` against a Zod schema; 400 on failure. */
export function validate(schema: ZodSchema, source: 'body' | 'params' = 'body') {
  return (req: Request, res: Response, next: NextFunction): void => {
    try {
      // Params are checked, not replaced: Express types them as strings.
      if (source === 'params') schema.parse(req.params)
      else req.body = schema.parse(req.body)
      next()
    } catch (err) {
      if (err instanceof ZodError) {
        res.status(400).json({
          success: false,
          error: {
            message: 'Validation failed',
            code: 'VALIDATION_ERROR',
            details: err.issues.map(e => ({ path: e.path.join('.'), message: e.message })),
          },
          data: null,
        })
        return
      }
      next(err)
    }
  }
}
