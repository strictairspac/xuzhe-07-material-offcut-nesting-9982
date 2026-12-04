import type { Booking, DownTime, Order, Saw } from '../core/types'
import { DAY_START, todayMidnight } from './scheduling'

export const sawsSeed: Saw[] = [
  { id: 'SAW-1', name: '一号锯（精切）', kerf: 3 },
  { id: 'SAW-2', name: '二号锯（粗切）', kerf: 6 },
]

function isoAt(dayOffset: number, minuteOfDay: number): string {
  return new Date((todayMidnight() + dayOffset * 24 * 60 + minuteOfDay) * 60000).toISOString()
}

function dueAt(dayOffset: number, minuteOfDay = DAY_START): string {
  return isoAt(dayOffset, minuteOfDay)
}

export const ordersSeed: Order[] = [
  { id: 'ORD-01', name: '抽屉短单 · 前背板组', minKerf: 3, duration: 150, dueAt: dueAt(1, 18 * 60) },
  { id: 'ORD-02', name: '抽屉短单 · 左右侧板', minKerf: 3, duration: 110, dueAt: dueAt(2, 18 * 60) },
  { id: 'ORD-03', name: '台面小件 · 卡片盒底批', minKerf: 6, duration: 90, dueAt: dueAt(1, 20 * 60) },
  { id: 'ORD-04', name: '台面小件 · 长边隔条', minKerf: 3, duration: 70, dueAt: dueAt(3, 18 * 60) },
  { id: 'ORD-05', name: '胡桃木整板 · 修边首件', minKerf: 6, duration: 200, dueAt: dueAt(4, 18 * 60) },
  { id: 'ORD-06', name: '置物盒 · 围板补单', minKerf: 3, duration: 130, dueAt: dueAt(5, 18 * 60) },
]

export const bookingsSeed: Booking[] = [
  // 已开工单：停机改排时必须保留原刀序、原时段。
  { id: 'BKG-S1', orderId: 'ORD-01', sawId: 'SAW-1', startAt: isoAt(0, 8 * 60), endAt: isoAt(0, 10 * 60 + 30), status: 'started' },
  { id: 'BKG-S2', orderId: 'ORD-02', sawId: 'SAW-1', startAt: isoAt(0, 10 * 60 + 30), endAt: isoAt(0, 12 * 60 + 20), status: 'booked' },
  { id: 'BKG-S3', orderId: 'ORD-04', sawId: 'SAW-1', startAt: isoAt(0, 13 * 60 + 30), endAt: isoAt(0, 14 * 60 + 40), status: 'booked' },
  { id: 'BKG-S4', orderId: 'ORD-03', sawId: 'SAW-2', startAt: isoAt(0, 9 * 60), endAt: isoAt(0, 10 * 60 + 30), status: 'booked' },
  { id: 'BKG-S5', orderId: 'ORD-05', sawId: 'SAW-2', startAt: isoAt(1, 8 * 60), endAt: isoAt(1, 11 * 60 + 20), status: 'booked' },
]

export const downtimesSeed: DownTime[] = []
