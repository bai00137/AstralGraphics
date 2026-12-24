import { definePattern } from './pattern'

export const radialArray = definePattern({
  id: 'radial-array',
  name: '环形排列',
  count: 48,
  parameters: { step: { min: 0, max: 180, default: 7.5 } },
  presets: {
    sparse: ['疏朗叶片', { count: 12, step: 30 }],
    clover: ['五瓣花', { count: 5, step: 72 }],
    fan: ['半圆扇面', { count: 16, step: 11, angle: -106, y: 96 }],
    coil: ['向心旋涡', { count: 76, step: 9, growth: -0.95 }],
  },
  draw(p, i) {
    const angle = (((i * p.step) % 360) * Math.PI) / 180
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    const rotate = (x: number, y: number) => ({ x: x * cos - y * sin, y: x * sin + y * cos })
    const start = rotate(0, -65)
    return [
      {
        kind: 'bezier',
        start,
        segments: [
          { c1: rotate(80, -89), c2: rotate(141, -172), end: rotate(94, -229) },
          { c1: rotate(174, -167), c2: rotate(94, -75), end: start },
        ],
      },
    ]
  },
})
