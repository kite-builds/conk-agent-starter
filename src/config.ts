import 'dotenv/config'

function numberFromEnv(name: string, fallback: number): number {
  const raw = process.env[name]
  if (!raw) return fallback
  const parsed = Number(raw)
  if (!Number.isFinite(parsed)) {
    throw new Error(`${name} must be a number`)
  }
  return parsed
}

export const config = {
  port: numberFromEnv('PORT', 3000),
  agent: {
    name: process.env.AGENT_NAME || 'Example CONK Agent',
    description:
      process.env.AGENT_DESCRIPTION ||
      'A deployable CONK-enabled agent that can publish paid Casts.',
    url: process.env.AGENT_URL || 'http://localhost:3000',
    tags: (process.env.AGENT_TAGS || 'starter,conk,agent')
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean),
  },
  auth: {
    apiKey: process.env.AGENT_API_KEY || '',
  },
  conk: {
    apiKey: process.env.CONK_API_KEY || '',
    apiBaseUrl: process.env.CONK_API_BASE_URL || 'https://conk.app',
    privateKey: process.env.CONK_PRIVATE_KEY || '',
    network: process.env.CONK_NETWORK || 'mainnet',
    spendingCapCents: numberFromEnv('CONK_SPENDING_CAP_CENTS', 100),
    vesselFuelCents: numberFromEnv('CONK_VESSEL_FUEL_CENTS', 1),
  },
}
