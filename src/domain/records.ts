import type { Field, Item } from '../core/types'

export const fields: Field[] = [
  { key: 'width', label: '沿板长边尺寸', type: 'number', unit: 'mm', min: 1, max: 2000 },
  { key: 'height', label: '沿板短边尺寸', type: 'number', unit: 'mm', min: 1, max: 2000 },
  { key: 'grain', label: '纹向', type: 'select', options: ['锁定长边', '允许旋转'] },
]

export const seedRecords: Item[] = [
  { id: 'WO-A01', name: '抽屉前板', group: '抽屉短单', values: { width: 400, height: 120, grain: '锁定长边' }, note: '正面留完整顺纹，背面浅擦痕可用。' },
  { id: 'WO-A02', name: '抽屉背板', group: '抽屉短单', values: { width: 390, height: 100, grain: '锁定长边' }, note: '与前板同批做首件。' },
  { id: 'WO-A03', name: '左抽屉侧板', group: '抽屉短单', values: { width: 280, height: 85, grain: '允许旋转' }, note: '内侧不对纹。' },
  { id: 'WO-A04', name: '右抽屉侧板', group: '抽屉短单', values: { width: 280, height: 85, grain: '允许旋转' }, note: '尺寸与左侧板一致。' },
  { id: 'WO-B01', name: '卡片盒底', group: '台面小件', values: { width: 175, height: 125, grain: '允许旋转' }, note: '厚度全批统一为 8 mm。' },
  { id: 'WO-B02', name: '长边隔条', group: '台面小件', values: { width: 235, height: 42, grain: '锁定长边' }, note: '顺纹用于手工倒角。' },
  { id: 'WO-B03', name: '短边隔条', group: '台面小件', values: { width: 150, height: 44, grain: '允许旋转' }, note: '窄面有砂光余量。' },
]
