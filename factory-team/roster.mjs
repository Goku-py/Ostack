import { readFileSync } from 'node:fs'

export const TEAM = Object.freeze(JSON.parse(readFileSync(new URL('./team.json', import.meta.url), 'utf8')))
export const TEAM_IDS = Object.freeze(TEAM.map(agent => agent.id))
