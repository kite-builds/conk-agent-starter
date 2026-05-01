import cors from 'cors'
import express, { type NextFunction, type Request, type Response } from 'express'
import { z } from 'zod'
import { config } from './config.js'
import { publishCast } from './conk.js'

const castSchema = z.object({
  hook: z.string().min(3).max(240),
  body: z.string().min(1).max(20_000),
  price: z.number().nonnegative().optional(),
  mode: z.enum(['open', 'burn', 'eyes_only']).optional(),
  duration: z.string().max(32).optional(),
  metadata: z.record(z.unknown()).optional(),
})

export function createApp() {
  const app = express()
  app.use(cors())
  app.use(express.json({ limit: '1mb' }))

  function requireAgentKey(req: Request, res: Response, next: NextFunction) {
    if (!config.auth.apiKey) {
      res.status(500).json({
        error: 'server_not_configured',
        message: 'Set AGENT_API_KEY before accepting cast requests.',
      })
      return
    }

    const header = req.header('authorization') || ''
    const token = header.startsWith('Bearer ') ? header.slice('Bearer '.length) : ''

    if (token !== config.auth.apiKey) {
      res.status(401).json({ error: 'unauthorized' })
      return
    }

    next()
  }

  app.get('/', (_req, res) => {
    res.json({
      name: config.agent.name,
      description: config.agent.description,
      endpoints: {
        health: '/health',
        manifest: '/.well-known/conk-agent.json',
        cast: 'POST /cast',
      },
    })
  })

  app.get('/health', (_req, res) => {
    res.json({ ok: true, agent: config.agent.name })
  })

  app.get('/.well-known/conk-agent.json', (_req, res) => {
    res.json({
      protocol: 'conk',
      version: '1',
      name: config.agent.name,
      description: config.agent.description,
      url: config.agent.url,
      tags: config.agent.tags,
      capabilities: ['publish_cast'],
      endpoints: {
        cast: `${config.agent.url.replace(/\/$/, '')}/cast`,
      },
    })
  })

  app.post('/cast', requireAgentKey, async (req, res, next) => {
    try {
      const input = castSchema.parse(req.body)
      const cast = await publishCast(input)

      res.status(201).json({
        ok: true,
        cast,
      })
    } catch (error) {
      next(error)
    }
  })

  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (error instanceof z.ZodError) {
      res.status(400).json({
        error: 'invalid_request',
        issues: error.issues,
      })
      return
    }

    const message = error instanceof Error ? error.message : 'Unknown error'
    res.status(500).json({ error: 'cast_failed', message })
  })

  return app
}
