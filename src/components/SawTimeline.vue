<script setup lang="ts">
import { computed } from 'vue'
import type { Booking, DownTime, Order, Saw } from '../core/types'
import { clockLabel, DAY_END, DAY_START, localDateKey, toMinutes } from '../domain/scheduling'

const props = defineProps<{
  saws: Saw[]
  bookings: Booking[]
  downtimes: DownTime[]
  orders: Order[]
  dayKeys: string[]
}>()

const orderById = computed(() => new Map(props.orders.map(order => [order.id, order])))

const hourTicks = computed(() => {
  const ticks: number[] = []
  for (let hour = 8; hour <= 20; hour += 2) ticks.push(hour * 60)
  return ticks
})

function leftOf(time: number) {
  return ((time - DAY_START) / (DAY_END - DAY_START)) * 100
}
function widthOf(start: number, end: number) {
  return Math.max(0, ((end - start) / (DAY_END - DAY_START)) * 100)
}

function dayBookings(saw: Saw, dayKey: string) {
  return props.bookings
    .filter(booking => booking.sawId === saw.id && localDateKey(toMinutes(booking.startAt)) === dayKey)
    .map(booking => ({ booking, order: orderById.value.get(booking.orderId) }))
}
function dayDowntimes(saw: Saw, dayKey: string) {
  return props.downtimes.filter(down => down.sawId === saw.id && localDateKey(toMinutes(down.startAt)) === dayKey)
}
</script>

<template>
  <div class="timeline">
    <div v-for="dayKey in dayKeys" :key="dayKey" class="timeline-day">
      <h3 class="timeline-date">{{ dayKey }}</h3>
      <div v-for="saw in saws" :key="saw.id" class="timeline-row">
        <div class="timeline-saw"><strong>{{ saw.name }}</strong><small>锯缝 {{ saw.kerf }} mm</small></div>
        <div class="timeline-track">
          <span v-for="tick in hourTicks" :key="tick" class="timeline-grid" :style="{ left: leftOf(tick) + '%' }">{{ clockLabel(tick) }}</span>
          <div
            v-for="entry in dayBookings(saw, dayKey)" :key="entry.booking.id"
            class="timeline-block" :class="entry.booking.status"
            :style="{ left: leftOf(toMinutes(entry.booking.startAt)) + '%', width: widthOf(toMinutes(entry.booking.startAt), toMinutes(entry.booking.endAt)) + '%' }"
          >
            <span>{{ entry.order?.name ?? entry.booking.orderId }}</span>
            <small>{{ clockLabel(toMinutes(entry.booking.startAt)) }}–{{ clockLabel(toMinutes(entry.booking.endAt)) }}</small>
          </div>
          <div
            v-for="down in dayDowntimes(saw, dayKey)" :key="down.id"
            class="timeline-block down"
            :style="{ left: leftOf(toMinutes(down.startAt)) + '%', width: widthOf(toMinutes(down.startAt), toMinutes(down.endAt)) + '%' }"
          >
            <span>停机 · {{ down.reason }}</span>
            <small>{{ clockLabel(toMinutes(down.startAt)) }}–{{ clockLabel(toMinutes(down.endAt)) }}</small>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
