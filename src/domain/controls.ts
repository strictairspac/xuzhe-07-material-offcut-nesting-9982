import type { Field, Scenario } from '../core/types'

export const controls: Field[] = [
  { key: 'width', label: '余板长', type: 'number', unit: 'mm', min: 50, max: 3000 },
  { key: 'height', label: '余板宽', type: 'number', unit: 'mm', min: 50, max: 3000 },
  { key: 'kerf', label: '锯缝', type: 'number', unit: 'mm', min: 0, max: 20 },
  { key: 'trim', label: '每边修边', type: 'number', unit: 'mm', min: 0, max: 100 },
]

export const scenarios: Scenario[] = [
  { name: 'WO-18 余板', description: '使用胡桃木主余板，板边预留 8 mm。', values: { width: 620, height: 430, kerf: 3, trim: 8 } },
  { name: '小板清退', description: '用 375 mm 短档余板处理可旋转的小件。', values: { width: 375, height: 420, kerf: 3, trim: 8 } },
  { name: '旧锯粗切', description: '旧锯多留一道修边余量，复核首件顺序。', values: { width: 620, height: 430, kerf: 6, trim: 15 } },
]
