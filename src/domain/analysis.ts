import type { Item, Parameters, Result } from '../core/types'

type Rect = { x: number; y: number; width: number; height: number }
type Choice = { rect: Rect; width: number; height: number; rotated: boolean; short: number; long: number }

function choose(spaces: Rect[], width: number, height: number, lock: boolean): Choice | undefined {
  const orientations = [{ width, height, rotated: false }]
  if (!lock && width !== height) orientations.push({ width: height, height: width, rotated: true })
  return spaces.flatMap(rect => orientations.filter(value => value.width <= rect.width && value.height <= rect.height).map(value => {
    const across = rect.width - value.width
    const down = rect.height - value.height
    return { rect, ...value, short: Math.min(across, down), long: Math.max(across, down) }
  })).sort((a, b) => a.short - b.short || a.long - b.long || a.rect.y - b.rect.y || a.rect.x - b.rect.x)[0]
}

function cut(choice: Choice, kerf: number): Rect[] {
  const { rect, width, height } = choice
  const horizontal = rect.width - width - kerf
  const vertical = rect.height - height - kerf
  const right = { x: rect.x + width + kerf, y: rect.y, width: horizontal, height }
  const bottom = { x: rect.x, y: rect.y + height + kerf, width, height: vertical }
  if (horizontal > vertical) right.height = rect.height
  else bottom.width = rect.width
  return [right, bottom].filter(space => space.width > 0 && space.height > 0)
}

export function evaluate(items: Item[], parameters: Parameters): Result {
  const trim = Math.max(0, Number(parameters.trim) || 0)
  const kerf = Math.max(0, Number(parameters.kerf) || 0)
  const width = Math.max(0, (Number(parameters.width) || 0) - 2 * trim)
  const height = Math.max(0, (Number(parameters.height) || 0) - 2 * trim)
  let spaces: Rect[] = width && height ? [{ x: trim, y: trim, width, height }] : []
  const queue = items.map(item => ({ item, width: Number(item.values.width), height: Number(item.values.height) }))
    .sort((a, b) => b.width * b.height - a.width * a.height || a.item.id.localeCompare(b.item.id))
  let placed = 0
  let used = 0
  const findings: Result['findings'] = []
  const marks: Result['plot']['marks'] = []
  for (const entry of queue) {
    const { item } = entry
    const fit = entry.width > 0 && entry.height > 0
      ? choose(spaces, entry.width, entry.height, item.values.grain === '锁定长边')
      : undefined
    if (!fit) {
      findings.push({ id: item.id, title: item.name, detail: '现有净空或纹向不满足，请另找余板。', value: '待改板', tone: 'warn' })
      marks.push({ label: item.name, value: 0, limit: Math.max(0, entry.width * entry.height || 0) / 100, group: '待改板' })
      continue
    }
    spaces = [...spaces.filter(rect => rect !== fit.rect), ...cut(fit, kerf)]
    const area = fit.width * fit.height
    used += area
    placed += 1
    findings.push({ id: item.id, title: item.name, detail: `第 ${placed} 刀序 · 起点 (${fit.rect.x}, ${fit.rect.y}) mm${fit.rotated ? ' · 旋转 90°' : ' · 保持朝向'}`, value: `${fit.width} × ${fit.height} mm`, tone: 'good' })
    marks.push({ label: item.name, value: area / 100, group: '已入版' })
  }
  const pending = items.length - placed
  const largest = Math.max(0, ...spaces.map(rect => rect.width * rect.height))
  return {
    headline: !items.length ? '待录入零件' : pending ? `${pending} 件待改板` : '本单零件均已入版',
    summary: `可用净尺 ${width} × ${height} mm，车间按板左上角复核试排坐标。`,
    metrics: [
      { label: '入版数量', value: `${placed} / ${items.length}`, detail: '已分配可切矩形' },
      { label: '净面利用率', value: `${(width && height ? used / (width * height) * 100 : 0).toFixed(1)}%`, detail: '零件面积 ÷ 去修边后的净面' },
      { label: '最大连续余料', value: `${Math.round(largest / 100)} cm²`, detail: '可回库的最大剩余矩形' },
    ],
    findings,
    plot: { title: '各零件实际占用面积', unit: 'cm²', variant: 'bars', marks },
  }
}
