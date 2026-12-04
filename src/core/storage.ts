import { meta } from './workspace'
import type { Role, State } from './types'
import { bookingsSeed, downtimesSeed, ordersSeed, sawsSeed } from '../domain/scheduleSeed'

const key = meta.slug + ':workspace:v1'

function migrate(data: Partial<State>): State | undefined {
  if (!Array.isArray(data.items) || !Array.isArray(data.runs) || !Array.isArray(data.handoffs)) return
  const role = data.role as Role
  if (!['operator', 'reviewer', 'reader'].includes(role)) return
  return {
    items: data.items,
    runs: data.runs,
    handoffs: data.handoffs,
    role,
    saws: Array.isArray(data.saws) && data.saws.length ? data.saws : structuredClone(sawsSeed),
    orders: Array.isArray(data.orders) ? data.orders : structuredClone(ordersSeed),
    bookings: Array.isArray(data.bookings) ? data.bookings : structuredClone(bookingsSeed),
    downtimes: Array.isArray(data.downtimes) ? data.downtimes : structuredClone(downtimesSeed),
    attempts: Array.isArray(data.attempts) ? data.attempts : [],
  }
}

export function readState(): State | undefined {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (!data) return
    return migrate(data)
  } catch {
    return undefined
  }
}

export function writeState(state: State) {
  try {
    localStorage.setItem(key, JSON.stringify(state))
    return ''
  } catch {
    return '浏览器无法保存本次更改，请释放存储空间后重试，或先导出交接凭证。'
  }
}
