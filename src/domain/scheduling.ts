import type { Booking, DownTime, Order, RescheduleAttempt, Saw } from '../core/types'

/** 每天工作窗 08:00–20:00，共 720 分钟。 */
export const DAY_START = 8 * 60
export const DAY_END = 20 * 60
export const WINDOW_MINUTES = DAY_END - DAY_START

/** 以「纪元分钟」为统一时间单位（UTC 纪元起的分钟数，本地时区解释），避免毫秒与字符串比较问题。 */
export function toMinutes(iso: string): number {
  return Math.round(new Date(iso).getTime() / 60000)
}

export function localDateKey(time: number): string {
  const date = new Date(time * 60000)
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

export function clockLabel(time: number): string {
  const date = new Date(time * 60000)
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

export function fullLabel(time: number): string {
  return `${localDateKey(time)} ${clockLabel(time)}`
}

/** 今天 0 点（本地时区）的分钟刻度。 */
export function todayMidnight(now: Date = new Date()): number {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() / 60000
}

export function minutesOfDay(time: number): number {
  const date = new Date(time * 60000)
  return date.getHours() * 60 + date.getMinutes()
}

/** 半开区间重叠判定：[aStart, aEnd) 与 [bStart, bEnd)。 */
export function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd
}

/** 该锯缝能否加工此单（锯缝只能偏大，不能小于单要求）。 */
export function sawAcceptsOrder(saw: Saw, order: Order): boolean {
  return saw.kerf >= order.minKerf
}

type Block = { start: number; end: number }

function blocksOn(sawId: string, bookings: Booking[], downtimes: DownTime[]): Block[] {
  const bookingBlocks = bookings
    .filter(booking => booking.sawId === sawId)
    .map(booking => ({ start: toMinutes(booking.startAt), end: toMinutes(booking.endAt) }))
  const downBlocks = downtimes
    .filter(down => down.sawId === sawId)
    .map(down => ({ start: toMinutes(down.startAt), end: toMinutes(down.endAt) }))
  return [...bookingBlocks, ...downBlocks].sort((a, b) => a.start - b.start || a.end - b.end)}

/**
 * 在指定锯上找不早于 earliest、可容纳 duration 分钟的最早可行空档。
 * 只排每日 08:00–20:00 工作窗，避开该锯全部预约与停机时段；找不到返回 null。
 */
export function earliestSlot(
  sawId: string,
  duration: number,
  earliest: number,
  bookings: Booking[],
  downtimes: DownTime[],
  horizonDays = 21,
): { start: number; end: number } | null {
  if (duration <= 0 || duration > WINDOW_MINUTES) return null
  const blocks = blocksOn(sawId, bookings, downtimes)
  const midnight = todayMidnight()
  let day = Math.max(0, Math.floor((earliest - midnight) / (24 * 60)))
  let cursor = Math.max(earliest, midnight + day * 24 * 60 + DAY_START)

  while (day < horizonDays) {
    const windowStart = midnight + day * 24 * 60 + DAY_START
    const windowEnd = midnight + day * 24 * 60 + DAY_END
    if (cursor < windowStart) cursor = windowStart
    if (cursor + duration <= windowEnd) {
      const blocking = blocks.filter(block => block.end > cursor && block.start < windowEnd)
      let advanced = false
      for (const block of blocking) {
        if (block.end <= cursor) continue
        if (block.start >= cursor + duration) break // 前面的空档已足够，后面的块不影响
        if (block.end > cursor) { cursor = block.end; advanced = true }
      }
      if (!advanced && cursor + duration <= windowEnd) return { start: cursor, end: cursor + duration }
      if (cursor + duration <= windowEnd) continue // 当天推进后再检查一次
    }
    day += 1
    cursor = midnight + day * 24 * 60 + DAY_START
  }
  return null
}

/** 校验一个拟登记时段本身是否落在工作窗内且起止合法。 */
export function validateWindow(start: number, end: number): string {
  if (!(end > start)) return '结束时间必须晚于开始时间。'
  const startMin = minutesOfDay(start)
  const endMin = minutesOfDay(end)
  const sameDay = localDateKey(start) === localDateKey(end)
  if (!sameDay) return '时段需在同一天内，请按日分别登记。'
  if (startMin < DAY_START || endMin > DAY_END) return `时段需位于每日工作窗 ${clockLabel(todayMidnight() + DAY_START)}–${clockLabel(todayMidnight() + DAY_END)} 内。`
  return ''
}

export type PlacedBooking = { orderId: string; sawId: string; start: number; end: number; switched: boolean }

/**
 * 停机改排核心（纯函数，不修改入参）：
 * 只处理与停机时段重叠且未开工的预约；已开工单保留原刀序，完全不动。
 * 按交期升序（平局按工时降序、单号）贪心，先试原锯再试另一台（按新锯缝重新试排），
 * 让按时交的单数最多；任何一单排不下则整体失败、不留任何试探占用。
 */
export function planReschedule(input: {
  saws: Saw[]
  orders: Order[]
  bookings: Booking[]
  downtimes: DownTime[]
  downtime: DownTime
}): { ok: true; placed: PlacedBooking[]; affectedIds: string[] } | { ok: false; reason: string; affectedIds: string[] } {
  const { saws, orders, bookings, downtimes, downtime } = input
  const downStart = toMinutes(downtime.startAt)
  const downEnd = toMinutes(downtime.endAt)

  const affected = bookings.filter(booking =>
    booking.sawId === downtime.sawId &&
    booking.status !== 'started' &&
    overlaps(toMinutes(booking.startAt), toMinutes(booking.endAt), downStart, downEnd),
  )
  const affectedIds = affected.map(booking => booking.id)
  if (!affected.length) return { ok: true, placed: [], affectedIds }

  const orderById = new Map(orders.map(order => [order.id, order]))
  const ranked = [...affected].sort((a, b) => {
    const oa = orderById.get(a.orderId)
    const ob = orderById.get(b.orderId)
    if (!oa || !ob) return a.id.localeCompare(b.id)
    const dueDiff = toMinutes(oa.dueAt) - toMinutes(ob.dueAt)
    if (dueDiff) return dueDiff
    if (ob.duration !== oa.duration) return ob.duration - oa.duration
    return a.id.localeCompare(b.id)
  })

  // 固定预约（已开工单 + 不受影响的未开工单）全程保留，试探性排程只作用于临时副本。
  const fixed = bookings.filter(booking => !affectedIds.includes(booking.id))
  const trial: Booking[] = [...fixed]
  const placed: PlacedBooking[] = []
  const sawById = new Map(saws.map(saw => [saw.id, saw]))

  for (const booking of ranked) {
    const order = orderById.get(booking.orderId)
    if (!order) return { ok: false, reason: `工单 ${booking.orderId} 已不存在，无法改排。`, affectedIds }
    const originalSaw = sawById.get(booking.sawId)
    const otherSaws = saws.filter(saw => saw.id !== booking.sawId)
    // 原锯优先；换台按新锯缝重新试排。
    const candidates = [
      ...(originalSaw && sawAcceptsOrder(originalSaw, order) ? [originalSaw] : []),
      ...otherSaws.filter(saw => sawAcceptsOrder(saw, order)),
    ]
    let chosen: { saw: Saw; slot: { start: number; end: number } } | undefined
    for (const saw of candidates) {
      const slot = earliestSlot(saw.id, order.duration, downStart, trial, downtimes)
      if (slot && slot.end <= toMinutes(order.dueAt)) { chosen = { saw, slot }; break }
    }
    // 若都无法按时，退而求其次取停机点之后的最早可行档（先原锯后换台），保证按时交单数最大化。
    if (!chosen) {
      for (const saw of candidates) {
        const slot = earliestSlot(saw.id, order.duration, downStart, trial, downtimes)
        if (slot) { chosen = { saw, slot }; break }
      }
    }
    if (!chosen) {
      return { ok: false, reason: `「${order.name}」在两台锯上都排不进工作窗，改排中止，原预约保持不变。`, affectedIds }
    }
    trial.push({
      id: booking.id,
      orderId: order.id,
      sawId: chosen.saw.id,
      startAt: new Date(chosen.slot.start * 60000).toISOString(),
      endAt: new Date(chosen.slot.end * 60000).toISOString(),
      status: 'booked',
      attemptId: downtime.id,
    })
    placed.push({
      orderId: order.id,
      sawId: chosen.saw.id,
      start: chosen.slot.start,
      end: chosen.slot.end,
      switched: chosen.saw.id !== booking.sawId,
    })
  }
  return { ok: true, placed, affectedIds }
}

/** 汇总一次改排结果的统计，用于面板展示。 */
export function summarizeAttempt(
  plan: { ok: boolean; placed: PlacedBooking[] },
  orders: Order[],
): Pick<RescheduleAttempt, 'affected' | 'onTime' | 'switched'> {
  const orderById = new Map(orders.map(order => [order.id, order]))
  return {
    affected: plan.placed.length,
    onTime: plan.placed.filter(item => {
      const order = orderById.get(item.orderId)
      return order ? item.end <= toMinutes(order.dueAt) : false
    }).length,
    switched: plan.placed.filter(item => item.switched).length,
  }
}
