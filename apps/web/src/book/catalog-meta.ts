import { catalog } from '@astral/generators'
import type { ParameterFile } from '@astral/exporters'
type Summary = (parameters: ParameterFile['parameters']) => string
interface Presentation {
  en: string
  note: string
  category: string
  countLabel: string
  iconCount?: number
  presetSummary: Summary
  entrance: 'spin' | 'rings' | 'rows' | 'outward' | 'auto'
}
const grid: Summary = ({ count }) => count + ' × ' + count
// Atlas order is independent of registration order.
const descriptions: Record<string, Presentation> = {
  'radial-array': {
    en: 'Radial array',
    note: '一枚叶片沿圆周旋转，叶尖之间的留白汇成一道旋涡。',
    category: '阵列与纹理',
    countLabel: '数量',
    iconCount: 18,
    presetSummary: (p) => p.count + ' 枚 · ' + Number(p.step!.toFixed(3)) + '°',
    entrance: 'spin',
  },
  'concentric-circles': {
    en: 'Concentric circles',
    note: '由内向外，圆周依次展开。相同的间隔串起一组圆环。',
    category: '基础几何',
    countLabel: '数量',
    presetSummary: (p) => p.count + ' 环 · 内径 ' + p.innerRatio + '%',
    entrance: 'rings',
  },
  'circular-scale': {
    en: 'Circular scale',
    note: '沿圆周排布短线。间隔出现的长刻度标明分组。',
    category: '基础几何',
    countLabel: '数量',
    iconCount: 30,
    presetSummary: (p) => p.count + ' 刻 · 每组 ' + p.majorEvery,
    entrance: 'auto',
  },
  'dot-matrix': {
    en: 'Dot matrix',
    note: '在规则网格中逐行改变圆点的大小，让留白也有明暗。',
    category: '阵列与纹理',
    countLabel: '每边数量',
    presetSummary: (p) => grid(p) + ' · ' + p.gradient + '%',
    entrance: 'rows',
  },
  'hud-lines': {
    en: 'Index lines',
    note: '折线两端交错，序列的长短随种子变化。',
    category: '工业装饰',
    countLabel: '数量',
    presetSummary: (p) => p.count + ' 组 · 折角 ' + p.bend,
    entrance: 'auto',
  },
  halftone: {
    en: 'Halftone',
    note: '用大小不同的网点表现明暗，近看是圆点，远看形成连续的色调。',
    category: '阵列与纹理',
    countLabel: '每边网点',
    presetSummary: grid,
    entrance: 'auto',
  },
  barcode: {
    en: 'Barcode',
    note: '宽窄不一的竖条排成序列。改变种子可换一组节奏，仅作装饰。',
    category: '符号与编码',
    countLabel: '条数',
    iconCount: 24,
    presetSummary: (p) => p.count + ' 条 · 高 ' + p.barHeight,
    entrance: 'auto',
  },
  waves: {
    en: 'Waves',
    note: '曲线逐行错开，在波峰和波谷之间形成疏密变化。',
    category: '线条与节奏',
    countLabel: '波线数量',
    presetSummary: (p) => p.count + ' 行 · 振幅 ' + p.amplitude,
    entrance: 'auto',
  },
  'repeat-lines': {
    en: 'Repeated lines',
    note: '一组直线重复排列。调整间距与方向，观察线条之间的留白。',
    category: '线条与节奏',
    countLabel: '线条数量',
    presetSummary: (p) => p.count + ' 条 · ' + p.skew + '°',
    entrance: 'auto',
  },
  'polygon-grid': {
    en: 'Polygon grid',
    note: '改变单元的边数和行间错位，让多边形铺成纹样。',
    category: '阵列与纹理',
    countLabel: '每边数量',
    presetSummary: grid,
    entrance: 'auto',
  },
  'basic-shapes': {
    en: 'Basic shapes',
    note: '从一个圆或多边形开始，增加数量，让它沿圆周排列。',
    category: '基础几何',
    countLabel: '图形数量',
    presetSummary: (p) => p.count + ' 个 · 线宽 ' + p.weight,
    entrance: 'auto',
  },
  'nested-shapes': {
    en: 'Nested shapes',
    note: '轮廓逐层缩放，细小的角度差累积成旋转的纵深。',
    category: '基础几何',
    countLabel: '层数',
    presetSummary: (p) => p.count + ' 层 · ' + p.sides + ' 边',
    entrance: 'auto',
  },
  'square-grid': {
    en: 'Square grid',
    note: '横纵线划分画面。调整网格密度，观察单元之间的秩序。',
    category: '阵列与纹理',
    countLabel: '每边格数',
    presetSummary: grid,
    entrance: 'auto',
  },
  rays: {
    en: 'Rays',
    note: '从内圈向外铺开射线，用起伏的端点勾勒轮廓。',
    category: '线条与节奏',
    countLabel: '射线数量',
    iconCount: 24,
    presetSummary: (p) => p.count + ' 条 · ' + p.sweep + '°',
    entrance: 'outward',
  },
  'star-ring': {
    en: 'Star ring',
    note: '星形沿圆周重复，星角的数量和朝向决定环带的细节。',
    category: '基础几何',
    countLabel: '星数',
    presetSummary: (p) => p.count + ' 枚 · ' + p.tips + ' 角',
    entrance: 'spin',
  },
  'mock-code': {
    en: 'Code matrix',
    note: '用方块和留白组成模拟编码纹样。仅作装饰，不存储扫码信息。',
    category: '符号与编码',
    countLabel: '每边格数',
    iconCount: 15,
    presetSummary: grid,
    entrance: 'auto',
  },
  ascii: {
    en: 'ASCII',
    note: '以矢量字符的疏密表现明暗。放大画面，查看每一笔的形状。',
    category: '符号与编码',
    countLabel: '每边字符',
    iconCount: 12,
    presetSummary: grid,
    entrance: 'auto',
  },
  extrusion: {
    en: 'Vector extrusion',
    note: '将多边形截面逐层平移与扭转，在平面上画出立体线框。',
    category: '工业装饰',
    countLabel: '截面数量',
    presetSummary: (p) => p.count + ' 层 · 深 ' + p.extrudeDepth,
    entrance: 'auto',
  },

  contours: {
    en: 'Contours',
    note: '调节山脊的起伏与扭转，观察各层等高线的疏密变化。',
    category: '空间与光影',
    countLabel: '等高线层数',
    iconCount: 9,
    presetSummary: (p) => p.count + ' 层 · 起伏 ' + p.relief + '%',
    entrance: 'auto',
  },
  globe: {
    en: 'Graticule',
    note: '转动球面，观察经纬线在两极汇聚、在边缘压缩。',
    category: '空间与光影',
    countLabel: '经线数',
    presetSummary: (p) => p.count + ' 经 · ' + p.latitudes + ' 纬',
    entrance: 'spin',
  },
  terrain: {
    en: 'Prism terrain',
    note: '改变柱高和俯视角，让棱柱阵列呈现连绵的山谷。',
    category: '空间与光影',
    countLabel: '每边柱数',
    iconCount: 4,
    presetSummary: (p) => grid(p) + ' · 峰高 ' + p.elevation,
    entrance: 'auto',
  },
  streams: {
    en: 'Light streams',
    note: '完整动效下，当前层的光点沿流线移动。纯净态与导出只保留静态线稿。',
    category: '空间与光影',
    countLabel: '流线数',
    presetSummary: (p) => p.count + ' 条 · 振幅 ' + p.amplitude,
    entrance: 'auto',
  },
}
export function presentation(id: string) {
  const entry = descriptions[id]
  if (!entry || !catalog.has(id)) throw new Error('缺少生成器或图录描述：' + id)
  return entry
}
export const plates = Object.keys(descriptions).map((id) => ({
  id,
  ...presentation(id),
  name: catalog.get(id)!.name,
}))
