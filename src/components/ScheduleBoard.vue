<script setup lang="ts">
import { computed, ref } from 'vue'
import { useWorkspace, workspace } from '../store'
import { clockLabel, fullLabel, localDateKey, toMinutes, todayMidnight, overlaps } from '../domain/scheduling'
import type { Booking } from '../core/types'
import SawTimeline from './SawTimeline.vue'

const app = useWorkspace()
const state = computed(() => app.state)

const orderById = computed(() => new Map(state.value.orders.map(order => [order.id, order])))
const sawById = computed(() => new Map(state.value.saws.map(saw => [saw.id, saw])))

function toLocalInput(iso: string): string {
  const date = new Date(iso)
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}
function fromLocalInput(value: string): string {
  return new Date(value).toISOString()
}
function defaultStart(): string {
  const minutes = todayMidnight() + 15 * 60
  return toLocalInput(new Date(minutes * 60000).toISOString())
}

/* ---------------- 预约表单 ---------------- */
const bookingOrderId = ref(state.value.orders[0]?.id ?? '')
const bookingSawId = ref(state.value.saws[0]?.id ?? '')
const bookingStart = ref(defaultStart())
const bookingError = ref('')
const bookingMessage = ref('')

const selectedOrder = computed(() => orderById.value.get(bookingOrderId.value))
const selectedSaw = computed(() => sawById.value.get(bookingSawId.value))
const bookingEndInput = computed(() => {
  if (!bookingStart.value || !selectedOrder.value) return ''
  const end = toMinutes(fromLocalInput(bookingStart.value)) + selectedOrder.value.duration
  return toLocalInput(new Date(end * 60000).toISOString())
})
const alreadyBooked = computed(() => {
  const id = bookingOrderId.value
  return state.value.bookings.find(booking => booking.orderId === id)
})

function useEarliestSlot() {
  const slot = workspace.suggestSlot(bookingOrderId.value, bookingSawId.value)
  if (!slot) {
    bookingError.value = '该锯锯缝不满足工单要求，或工作窗内排不下。'
    return
  }
  bookingStart.value = toLocalInput(new Date(slot.start * 60000).toISOString())
  bookingError.value = ''
  bookingMessage.value = `已填入最早空档：${clockLabel(slot.start)} 起。`
}
function submitBooking() {
  bookingMessage.value = ''
  if (!bookingStart.value) { bookingError.value = '请选择开始时间。'; return }
  bookingError.value = workspace.book({
    orderId: bookingOrderId.value,
    sawId: bookingSawId.value,
    startAt: fromLocalInput(bookingStart.value),
    endAt: fromLocalInput(bookingEndInput.value),
  })
  if (!bookingError.value) bookingMessage.value = '预约成功，已占同台时段。'
}

/* ---------------- 停机登记 ---------------- */
const downSawId = ref(state.value.saws[0]?.id ?? '')
const downStart = ref(defaultStart())
const downDuration = ref(60)
const downReason = ref('更换锯条')
const downError = ref('')
const downEndInput = computed(() => {
  if (!downStart.value) return ''
  const end = toMinutes(fromLocalInput(downStart.value)) + downDuration.value
  return toLocalInput(new Date(end * 60000).toISOString())
})
function submitDowntime() {
  downError.value = workspace.registerDowntime({
    sawId: downSawId.value,
    startAt: fromLocalInput(downStart.value),
    endAt: fromLocalInput(downEndInput.value),
    reason: downReason.value,
  })
}

/* ---------------- 统计与时间轴 ---------------- */
const stats = computed(() => {
  const total = state.value.bookings.length
  const started = state.value.bookings.filter(booking => booking.status === 'started').length
  const unbooked = state.value.orders.length - total
  const onTime = state.value.bookings.filter(booking => {
    const order = orderById.value.get(booking.orderId)
    return order ? toMinutes(booking.endAt) <= toMinutes(order.dueAt) : false
  }).length
  return { total, started, unbooked, onTime }
})

const dayKeys = computed(() => {
  const keys = new Set<string>()
  const midnight = todayMidnight()
  for (let offset = 0; offset < 4; offset += 1) keys.add(localDateKey(midnight + offset * 24 * 60))
  for (const booking of state.value.bookings) keys.add(localDateKey(toMinutes(booking.startAt)))
  for (const down of state.value.downtimes) keys.add(localDateKey(toMinutes(down.startAt)))
  return [...keys].sort()
})

const sortedBookings = computed(() =>
  [...state.value.bookings].sort((a, b) => toMinutes(a.startAt) - toMinutes(b.startAt) || a.sawId.localeCompare(b.sawId)),
)

function isLate(booking: Booking): boolean {
  const order = orderById.value.get(booking.orderId)
  return order ? toMinutes(booking.endAt) > toMinutes(order.dueAt) : false
}
function conflictText(booking: Booking): string {
  const down = state.value.downtimes.find(item =>
    item.sawId === booking.sawId &&
    overlaps(toMinutes(booking.startAt), toMinutes(booking.endAt), toMinutes(item.startAt), toMinutes(item.endAt)))
  return down ? `与停机「${down.reason}」冲突待安排` : ''
}
</script>

<template>
  <div class="schedule-board">
    <section class="panel">
      <h2>排程概览</h2>
      <div class="schedule-metrics">
        <div><strong>{{ stats.total }}</strong><span>已预约单</span></div>
        <div><strong>{{ stats.started }}</strong><span>已开工（刀序锁定）</span></div>
        <div><strong>{{ stats.onTime }}/{{ stats.total }}</strong><span>当前可按时交</span></div>
        <div><strong>{{ stats.unbooked }}</strong><span>待安排工单</span></div>
      </div>
    </section>

    <div class="schedule-forms">
      <section class="panel">
        <h2>预约开料</h2>
        <div class="form-grid">
          <label class="field"><span>工单</span>
            <select v-model="bookingOrderId">
              <option v-for="order in state.orders" :key="order.id" :value="order.id">
                {{ order.name }} · {{ order.duration }} 分钟 · 交期 {{ fullLabel(toMinutes(order.dueAt)) }}
              </option>
            </select>
          </label>
          <label class="field"><span>板锯</span>
            <select v-model="bookingSawId">
              <option v-for="saw in state.saws" :key="saw.id" :value="saw.id">{{ saw.name }} · 锯缝 {{ saw.kerf }} mm</option>
            </select>
          </label>
          <label class="field"><span>开始时间</span><input v-model="bookingStart" type="datetime-local" step="300" /></label>
          <label class="field"><span>结束时间（按工时）</span><input :value="bookingEndInput" type="datetime-local" disabled /></label>
        </div>
        <p v-if="selectedOrder && selectedSaw" class="field-hint">
          工单要求锯缝 ≥ {{ selectedOrder.minKerf }} mm，{{ selectedSaw.kerf >= selectedOrder.minKerf ? '当前锯满足。' : '当前锯缝不足，换台会被拒绝。' }}
        </p>
        <p v-if="alreadyBooked" class="feedback">该工单已有预约（{{ sawById.get(alreadyBooked.sawId)?.name }} {{ clockLabel(toMinutes(alreadyBooked.startAt)) }} 起），请先在下方释放。</p>
        <div class="actions action-row">
          <AppButton primary :disabled="state.role === 'reader' || Boolean(alreadyBooked)" @click="submitBooking">预约此时段</AppButton>
          <AppButton :disabled="state.role === 'reader' || Boolean(alreadyBooked)" @click="useEarliestSlot">填入最早空档</AppButton>
        </div>
        <p v-if="bookingError" class="feedback" role="alert">{{ bookingError }}</p>
        <p v-if="bookingMessage" class="ok-note" role="status">{{ bookingMessage }}</p>
      </section>

      <section class="panel">
        <h2>登记停机</h2>
        <div class="form-grid">
          <label class="field"><span>板锯</span>
            <select v-model="downSawId">
              <option v-for="saw in state.saws" :key="saw.id" :value="saw.id">{{ saw.name }}</option>
            </select>
          </label>
          <label class="field"><span>停机原因</span><input v-model="downReason" type="text" placeholder="如：更换锯条、保养" /></label>
          <label class="field"><span>开始时间</span><input v-model="downStart" type="datetime-local" step="300" /></label>
          <label class="field"><span>停机时长（分钟）</span><input v-model.number="downDuration" type="number" min="5" step="5" /></label>
        </div>
        <p class="field-hint">登记后自动改排受影响且未开工的单；已开工单保留原刀序。工作窗 08:00–20:00。</p>
        <div class="actions action-row">
          <AppButton primary :disabled="state.role === 'reader'" @click="submitDowntime">登记并改排</AppButton>
        </div>
        <p v-if="downError" class="feedback" role="alert">{{ downError }}</p>
      </section>
    </div>

    <section class="panel">
      <h2>双锯时间轴</h2>
      <SawTimeline :saws="state.saws" :bookings="state.bookings" :downtimes="state.downtimes" :orders="state.orders" :day-keys="dayKeys" />
    </section>

    <section class="panel">
      <h2>预约台账</h2>
      <div class="table-scroll">
        <table>
          <thead><tr><th>工单</th><th>板锯</th><th>时段</th><th>交期</th><th>状态</th><th>操作</th></tr></thead>
          <tbody>
            <tr v-for="booking in sortedBookings" :key="booking.id">
              <td>{{ orderById.get(booking.orderId)?.name ?? booking.orderId }}</td>
              <td>{{ sawById.get(booking.sawId)?.name ?? booking.sawId }}</td>
              <td>{{ fullLabel(toMinutes(booking.startAt)) }} – {{ clockLabel(toMinutes(booking.endAt)) }}</td>
              <td>
                {{ fullLabel(toMinutes(orderById.get(booking.orderId)?.dueAt ?? booking.endAt)) }}
                <small v-if="isLate(booking)" class="warn-text">（已迟）</small>
              </td>
              <td>
                <StatusPill :tone="booking.status === 'started' ? 'good' : isLate(booking) ? 'warn' : 'neutral'">
                  {{ booking.status === 'started' ? '已开工' : '待开工' }}
                </StatusPill>
                <small v-if="conflictText(booking)" class="warn-text">{{ conflictText(booking) }}</small>
              </td>
              <td>
                <div class="row-actions">
                  <AppButton v-if="booking.status === 'booked'" class="small-button" :disabled="state.role === 'reader'" @click="workspace.start(booking.id)">开工</AppButton>
                  <AppButton v-if="booking.status === 'booked'" class="small-button" :disabled="state.role === 'reader'" @click="workspace.release(booking.id)">释放</AppButton>
                  <small v-else class="muted">刀序保留</small>
                </div>
              </td>
            </tr>
            <tr v-if="!sortedBookings.length"><td colspan="6" class="muted">暂无预约。</td></tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="panel">
      <div class="actions"><h2>停机与改排单</h2><StatusPill :tone="state.attempts.some(a => a.status === 'failed') ? 'warn' : 'neutral'">{{ state.attempts.filter(a => a.status === 'failed').length }} 单待重试</StatusPill></div>
      <div class="table-scroll">
        <table>
          <thead><tr><th>登记时间</th><th>板锯</th><th>停机时段</th><th>原因</th><th>改排结果</th><th>操作</th></tr></thead>
          <tbody>
            <tr v-for="down in state.downtimes" :key="down.id">
              <td>{{ fullLabel(toMinutes(down.startAt)) }}</td>
              <td>{{ sawById.get(down.sawId)?.name ?? down.sawId }}</td>
              <td>{{ clockLabel(toMinutes(down.startAt)) }}–{{ clockLabel(toMinutes(down.endAt)) }}</td>
              <td>{{ down.reason }}</td>
              <td>
                <template v-for="attempt in state.attempts.filter(a => a.downtimeId === down.id)" :key="attempt.id">
                  <div class="attempt-cell">
                    <StatusPill :tone="attempt.status === 'success' ? 'good' : 'warn'">{{ attempt.status === 'success' ? '改排成功' : '改排失败' }}</StatusPill>
                    <small>{{ attempt.message }}</small>
                  </div>
                  <div class="row-actions">
                    <AppButton v-if="attempt.status === 'failed'" class="small-button" :disabled="state.role === 'reader'" @click="workspace.retryAttempt(attempt.id)">重试</AppButton>
                    <AppButton v-if="attempt.status === 'failed'" class="small-button" :disabled="state.role === 'reader'" @click="workspace.cancelAttempt(attempt.id)">撤销标记</AppButton>
                  </div>
                </template>
                <small v-if="!state.attempts.some(a => a.downtimeId === down.id)" class="muted">无受影响单</small>
              </td>
              <td><AppButton class="small-button" :disabled="state.role === 'reader'" @click="workspace.removeDowntime(down.id)">删除停机</AppButton></td>
            </tr>
            <tr v-if="!state.downtimes.length"><td colspan="6" class="muted">暂无停机登记。</td></tr>
          </tbody>
        </table>
      </div>
      <p class="field-hint">重试同一次改排会基于最新空档重算，沿用原单号，不重复占用时段；失败期间原预约与停机标记始终保留。</p>
    </section>
  </div>
</template>
