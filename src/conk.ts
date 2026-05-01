import { ConkClient } from '@axiomtide/conk-sdk'
import { config } from './config.js'

export type CastInput = {
  hook: string
  body: string
  price?: number
  mode?: 'open' | 'burn' | 'eyes_only'
  duration?: string
  metadata?: Record<string, unknown>
}

export type CastResult = {
  id?: string
  url?: string
  txDigest?: string
  mode: 'hosted-api' | 'sdk'
  raw?: unknown
}

async function publishViaHostedApi(input: CastInput): Promise<CastResult> {
  const response = await fetch(`${config.conk.apiBaseUrl.replace(/\/$/, '')}/api/cast`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${config.conk.apiKey}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify(input),
  })

  const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>

  if (!response.ok) {
    throw new Error(
      `CONK hosted API rejected cast (${response.status}): ${JSON.stringify(payload)}`,
    )
  }

  return {
    id: typeof payload.id === 'string' ? payload.id : undefined,
    url: typeof payload.url === 'string' ? payload.url : undefined,
    txDigest: typeof payload.txDigest === 'string' ? payload.txDigest : undefined,
    mode: 'hosted-api',
    raw: payload,
  }
}

async function publishViaSdk(input: CastInput): Promise<CastResult> {
  if (!config.conk.privateKey) {
    throw new Error(
      'Missing CONK credentials. Set CONK_API_KEY for hosted mode or CONK_PRIVATE_KEY for SDK mode.',
    )
  }

  const conk = new ConkClient({
    privateKey: config.conk.privateKey,
    network: config.conk.network,
  } as any)

  const harbor = await (conk as any).harbor({
    spendingCapCents: config.conk.spendingCapCents,
  })

  const vessel = await harbor.createVessel({
    fuelAmount: config.conk.vesselFuelCents,
  })

  const cast = await vessel.publish({
    hook: input.hook,
    body: input.body,
    price: input.price ?? 0.001,
    mode: input.mode ?? 'open',
    duration: input.duration ?? '24h',
    metadata: {
      agent: config.agent.name,
      source: 'conk-agent-starter',
      ...input.metadata,
    },
  })

  return {
    id: cast?.id,
    url: cast?.url,
    txDigest: cast?.receipt?.txDigest,
    mode: 'sdk',
    raw: cast,
  }
}

export async function publishCast(input: CastInput): Promise<CastResult> {
  if (config.conk.apiKey) {
    return publishViaHostedApi(input)
  }

  return publishViaSdk(input)
}
