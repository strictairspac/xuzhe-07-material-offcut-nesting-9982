import { fields, seedRecords } from '../domain/records'
import { controls } from '../domain/controls'
import { bookingsSeed, downtimesSeed, ordersSeed, sawsSeed } from '../domain/scheduleSeed'
import { planReschedule, summarizeAttempt, toMinutes, overlaps, validateWindow, earliestSlot, sawAcceptsOrder } from '../domain/scheduling'
import { readState, writeState } from './storage'
import { createSnapshot } from './snapshots'
import { validateFields } from './validation'
import type { Booking, DownTime, Item, Parameters, RescheduleAttempt, Role, State } from './types'

export function createWorkspace() {
  let current: State = readState() ?? {
    items: structuredClone(seedRecords), runs: [], handoffs: [], role: 'operator',
    saws: structuredClone(sawsSeed), orders: structuredClone(ordersSeed),
    bookings: structuredClone(bookingsSeed), downtimes: structuredClone(downtimesSeed), attempts: [],
  }
  const observers = new Set<() => void>()

  function commit(next: State) {
    const error = writeState(next)
    if (!error) {
      current = next
      for (const refresh of observers) refresh()
    }
    return error
  }

  function denyReader() {
    return current.role === 'reader' ? '访客仅可查看排程，不能操作。' : ''
  }

  function orderById(id: string) {
    return current.orders.find(order => order.id === id)
  }

  function sawById(id: string) {
    return current.saws.find(saw => saw.id === id)
  }

  return {
    state: () => current,
    subscribe(refresh: () => void) {
      observers.add(refresh)
      return () => { observers.delete(refresh) }
    },
    role(role: Role) { return commit({ ...current, role }) },
    save(source: Item) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      const item = { ...source, name: source.name.trim(), group: source.group.trim(), values: { ...source.values } }
      if (!item.name || !item.group) return '请填写记录名称和分组。'
      const error = validateFields(fields, item.values)
      if (error) return error
      if (!item.id) return commit({ ...current, items: [...current.items, { ...item, id: crypto.randomUUID() }] })
      return commit({ ...current, items: current.items.map(existing => existing.id === item.id ? item : existing) })
    },
    remove(id: string) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      return commit({ ...current, items: current.items.filter(item => item.id !== id) })
    },
    run(parameters: Parameters, scenario: string, selected: string[]) {
      if (current.role === 'reader') return '访客仅可查看已有结论。'
      const items = current.items.filter(item => selected.includes(item.id))
      if (!items.length) return '请至少选择一条记录。'
      const error = validateFields(controls, parameters)
      if (error) return error
      try {
        const run = createSnapshot(items, parameters, scenario)
        return commit({ ...current, runs: [run, ...current.runs] })
      } catch {
        return '演算未完成，请检查当前输入和参数。'
      }
    },
    sign(runId: string, note: string) {
      if (current.role !== 'reviewer') return '请切换到复核员后签发。'
      if (!note.trim()) return '请填写交接说明。'
      if (!current.runs.some(run => run.id === runId)) return '这份演算记录已经不存在。'
      if (current.handoffs.some(handoff => handoff.runId === runId)) return '这份记录已签发。'
      const handoffs = [{ runId, at: new Date().toISOString(), note: note.trim() }, ...current.handoffs]
      return commit({ ...current, handoffs })
    },

    /** 预约开料：同台时段不能重叠，换台需满足该单锯缝要求。 */
    book(input: { orderId: string; sawId: string; startAt: string; endAt: string }) {
      const denied = denyReader()
      if (denied) return denied
      const order = orderById(input.orderId)
      if (!order) return '请选择要预约的工单。'
      const saw = sawById(input.sawId)
      if (!saw) return '请选择板锯。'
      if (current.bookings.some(booking => booking.orderId === order.id)) return '该工单已有预约，请先释放原时段。'
      if (!sawAcceptsOrder(saw, order)) return `${saw.name} 锯缝 ${saw.kerf} mm，小于工单要求的 ${order.minKerf} mm，不能换台加工。`
      const start = toMinutes(input.startAt)
      const end = toMinutes(input.endAt)
      const windowError = validateWindow(start, end)
      if (windowError) return windowError
      if (end - start !== order.duration) return `该单工时为 ${order.duration} 分钟，请按工时选择时段。`
      const clash = [...current.bookings.filter(item => item.sawId === saw.id), ...current.downtimes.filter(item => item.sawId === saw.id)]
        .find(item => overlaps(start, end, toMinutes(item.startAt), toMinutes(item.endAt)))
      if (clash) return '该时段与同台现有预约或停机时段重叠，请改约空档。'
      const booking: Booking = {
        id: crypto.randomUUID(), orderId: order.id, sawId: saw.id,
        startAt: input.startAt, endAt: input.endAt, status: 'booked',
      }
      return commit({ ...current, bookings: [...current.bookings, booking] })
    },
    /** 标记开工：开工后的单在停机改排中保留原刀序，不再移动。 */
    start(bookingId: string) {
      const denied = denyReader()
      if (denied) return denied
      const booking = current.bookings.find(item => item.id === bookingId)
      if (!booking) return '预约不存在。'
      if (booking.status === 'started') return '该单已开工。'
      return commit({
        ...current,
        bookings: current.bookings.map(item => item.id === bookingId ? { ...item, status: 'started' } : item),
      })
    },
    /** 释放未开工预约，腾出空档给别的单。 */
    release(bookingId: string) {
      const denied = denyReader()
      if (denied) return denied
      const booking = current.bookings.find(item => item.id === bookingId)
      if (!booking) return '预约不存在。'
      if (booking.status === 'started') return '已开工的单保留原刀序，不能释放。'
      return commit({ ...current, bookings: current.bookings.filter(item => item.id !== bookingId) })
    },

    /** 登记停机并立即改排：只动受影响且未开工的单；失败则原预约和停机标记照旧。 */
    registerDowntime(input: { sawId: string; startAt: string; endAt: string; reason: string }) {
      const denied = denyReader()
      if (denied) return denied
      if (!sawById(input.sawId)) return '请选择板锯。'
      const start = toMinutes(input.startAt)
      const end = toMinutes(input.endAt)
      const windowError = validateWindow(start, end)
      if (windowError) return windowError
      const clash = current.downtimes.find(item => item.sawId === input.sawId && overlaps(start, end, toMinutes(item.startAt), toMinutes(item.endAt)))
      if (clash) return '该锯已有重叠的停机登记。'
      const running = current.bookings.find(item =>
        item.sawId === input.sawId && item.status === 'started' &&
        overlaps(start, end, toMinutes(item.startAt), toMinutes(item.endAt)))
      if (running) return '该时段与已开工单重叠，已开工单保留原刀序不能移动，请改登记其他时段。'

      const downtime: DownTime = { id: crypto.randomUUID(), sawId: input.sawId, startAt: input.startAt, endAt: input.endAt, reason: input.reason.trim() || '停机维护' }
      const plan = planReschedule({
        saws: current.saws, orders: current.orders, bookings: current.bookings,
        downtimes: [...current.downtimes, downtime], downtime,
      })
      const attempt = this.buildAttempt(downtime.id, plan, crypto.randomUUID(), new Date().toISOString())
      if (!plan.ok) {
        // 改排失败：停机标记保留，预约一个不动，等待重试或人工安排。
        return commit({ ...current, downtimes: [...current.downtimes, downtime], attempts: [attempt, ...current.attempts] })
      }
      const bookings = this.applyPlan(current.bookings, plan.placed, downtime.id)
      return commit({
        ...current,
        downtimes: [...current.downtimes, downtime],
        bookings,
        attempts: [attempt, ...current.attempts],
      })
    },
    /** 重试同一次改排：沿用原 attempt 与停机 id，重算并覆盖结果，绝不重复占用时段。 */
    retryAttempt(attemptId: string) {
      const denied = denyReader()
      if (denied) return denied
      const previous = current.attempts.find(item => item.id === attemptId)
      if (!previous) return '改排单不存在。'
      if (previous.status === 'success') return '该次改排已成功，无需重试。'
      const downtime = current.downtimes.find(item => item.id === previous.downtimeId)
      if (!downtime) return '对应的停机登记已不存在。'
      const plan = planReschedule({
        saws: current.saws, orders: current.orders, bookings: current.bookings,
        downtimes: current.downtimes, downtime,
      })
      const attempt = this.buildAttempt(downtime.id, plan, previous.id, previous.at)
      if (!plan.ok) {
        return commit({ ...current, attempts: current.attempts.map(item => item.id === attemptId ? attempt : item) })
      }
      const bookings = this.applyPlan(current.bookings, plan.placed, downtime.id)
      return commit({
        ...current,
        bookings,
        attempts: current.attempts.map(item => item.id === attemptId ? attempt : item),
      })
    },
    /** 撤销仍失败的改排单（成功单保留作台账）；停机标记不受影响。 */
    cancelAttempt(attemptId: string) {
      const denied = denyReader()
      if (denied) return denied
      const attempt = current.attempts.find(item => item.id === attemptId)
      if (!attempt) return '改排单不存在。'
      if (attempt.status === 'success') return '成功的改排单作为台账保留，不能撤销。'
      return commit({ ...current, attempts: current.attempts.filter(item => item.id !== attemptId) })
    },
    /** 删除停机登记；关联的改排单一并清掉。 */
    removeDowntime(downtimeId: string) {
      const denied = denyReader()
      if (denied) return denied
      return commit({
        ...current,
        downtimes: current.downtimes.filter(item => item.id !== downtimeId),
        attempts: current.attempts.filter(item => item.downtimeId !== downtimeId),
      })
    },

    buildAttempt(
      downtimeId: string,
      plan: Awaited<ReturnType<typeof planReschedule>>,
      id: string,
      at: string,
    ): RescheduleAttempt {
      if (!plan.ok) {
        return { id, downtimeId, at, status: 'failed', affected: plan.affectedIds.length, onTime: 0, switched: 0, message: plan.reason }
      }
      const stats = summarizeAttempt(plan, current.orders)
      const message = stats.affected
        ? `改排 ${stats.affected} 单，${stats.onTime} 单可按时交，${stats.switched} 单换台。`
        : '停机时段内没有受影响的未开工单。'
      return { id, downtimeId, at, status: 'success', ...stats, message }
    },
    applyPlan(bookings: Booking[], placed: { orderId: string; sawId: string; start: number; end: number }[], downtimeId: string): Booking[] {
      const orderIds = new Set(placed.map(item => item.orderId))
      const kept = bookings.filter(booking => !orderIds.has(booking.orderId))
      const moved: Booking[] = placed.map(item => ({
        id: bookings.find(booking => booking.orderId === item.orderId)?.id ?? crypto.randomUUID(),
        orderId: item.orderId,
        sawId: item.sawId,
        startAt: new Date(item.start * 60000).toISOString(),
        endAt: new Date(item.end * 60000).toISOString(),
        status: 'booked',
        attemptId: downtimeId,
      }))
      return [...kept, ...moved]
    },
    suggestSlot(orderId: string, preferredSawId: string) {
      const order = orderById(orderId)
      if (!order) return undefined
      const saw = sawById(preferredSawId)
      if (!saw || !sawAcceptsOrder(saw, order)) return undefined
      return earliestSlot(saw.id, order.duration, toMinutes(new Date().toISOString()), current.bookings, current.downtimes)
    },
  }
}

export const workspace = createWorkspace()
