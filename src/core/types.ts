export type InputValue = string | number
export type Field = { key: string; label: string; type: 'number' | 'text' | 'select'; unit?: string; min?: number; max?: number; step?: number; options?: string[] }
export type Item = { id: string; name: string; group: string; values: Record<string, InputValue>; note: string }
export type Scenario = { name: string; description: string; values: Record<string, InputValue> }
export type Tone = 'good' | 'warn' | 'neutral'
export type Finding = { id: string; title: string; detail: string; value: string; tone: Tone }
export type Metric = { label: string; value: string; detail: string }
export type Mark = { label: string; value: number; limit?: number; group?: string }
export type Plot = { title: string; unit: string; marks: Mark[]; variant: 'bars' | 'line' | 'range' | 'matrix' | 'stack' }
export type Result = { headline: string; summary: string; metrics: Metric[]; findings: Finding[]; plot: Plot }
export type Parameters = Record<string, InputValue>

export type Role = 'operator' | 'reviewer' | 'reader'
export type Snapshot = { id: string; at: string; scenario: string; parameters: Parameters; inputs: string[]; result: Result }
export type Handoff = { runId: string; at: string; note: string }

/** 板锯：两台锯锯缝不同，换台需要按新锯缝重新试排。 */
export type Saw = { id: string; name: string; kerf: number }
/** 开料工单：minKerf 为该单允许的最小锯缝（mm），duration 为工时（分钟），dueAt 为交期。 */
export type Order = { id: string; name: string; minKerf: number; duration: number; dueAt: string }
export type BookingStatus = 'booked' | 'started'
/** 预约时段：同一台锯上的时段互不重叠（半开区间）。 */
export type Booking = {
  id: string
  orderId: string
  sawId: string
  startAt: string
  endAt: string
  status: BookingStatus
  attemptId?: string
}
/** 停机时段登记。 */
export type DownTime = { id: string; sawId: string; startAt: string; endAt: string; reason: string }
export type AttemptStatus = 'success' | 'failed'
/** 一次停机改排单：重试沿用同一 id，不重复占用时段。 */
export type RescheduleAttempt = {
  id: string
  downtimeId: string
  at: string
  status: AttemptStatus
  affected: number
  onTime: number
  switched: number
  message: string
}

export type State = {
  items: Item[]
  runs: Snapshot[]
  handoffs: Handoff[]
  role: Role
  saws: Saw[]
  orders: Order[]
  bookings: Booking[]
  downtimes: DownTime[]
  attempts: RescheduleAttempt[]
}
