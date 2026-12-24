/* global window */
window.graphics = (() => {
  const { sin, cos, PI } = Math
  const many = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('')
  const path = (n, fn) =>
    many(
      n + 1,
      (i) =>
        (i ? 'L' : 'M') +
        fn(i / n)
          .map((x) => x.toFixed(2))
          .join(' '),
    )
  const list = [
    [
      '环形排列',
      'Radial array',
      48,
      '一枚叶片沿圆周旋转，叶尖之间的留白汇成一道旋涡。',
      '阵列与纹理',
    ],
    [
      '波浪',
      'Wave field',
      73,
      '波线逐行向下移动，相位也随之偏移。波峰靠拢的地方，蓝色渐渐加深。',
      '阵列与纹理',
    ],
    ['等高线', 'Contour lines', 72, '从偏斜的山峰向外展开。线条挤得越密，坡面越陡。', '地形与空间'],
    [
      '同心圆',
      'Concentric circles',
      18,
      '由内向外，圆周依次展开。相同的间隔串起一组圆环。',
      '基础几何',
    ],
    ['刻度圆', 'Circular scale', 120, '沿圆周排布短线。间隔出现的长刻度标明分组。', '基础几何'],
    ['点阵', 'Dot matrix', 27, '在规则网格中逐行改变圆点的大小，让留白也有明暗。', '阵列与纹理'],
    ['HUD 线', 'Index lines', 12, '折线两端交错，序列的长短随种子变化。', '工业装饰'],
    ['射线', 'Rays', 96, '从中央留白的边缘出发，向外伸展出长短不一的射线。', '基础几何'],
  ]
  const special = [
    ['旋转步长', 0, 180, 0.001, 7.5, '°'],
    ['振幅', 0, 100, 1, 76],
    ['起伏', 0, 150, 1, 100, '%'],
    ['内径比', 0, 90, 1, 10, '%'],
    ['每组刻度', 2, 24, 1, 10],
    ['渐变', 0, 100, 1, 85, '%'],
    ['折角高度', 0, 100, 1, 34],
    ['内径比', 0, 95, 1, 32, '%'],
  ]
  function schema(k) {
    return {
      n: [k === 5 ? '每边数量' : '数量', 2, k === 5 ? 46 : 160, 1, list[k][2]],
      r: ['半径', 50, 800, 1, 600, 'px'],
      angle: ['起始角度', -180, 180, 1, 0, '°'],
      v: special[k],
      growth: ['缩放步长', -1, 1, 0.01, 0, '%'],
      x: ['水平偏移', -800, 800, 1, 0, 'px'],
      y: ['垂直偏移', -800, 800, 1, 0, 'px'],
      weight: ['线宽', 0.2, 12, 0.1, k === 4 ? 2 : 1.6, 'px'],
      opacity: ['不透明度', 0, 100, 1, 100, '%'],
      seed: ['随机种子', 1, 9999, 1, 1024],
      jitter: ['随机偏移', 0, 100, 1, 0, '%'],
    }
  }
  function fresh(k) {
    return {
      k,
      ...Object.fromEntries(Object.entries(schema(k)).map(([key, a]) => [key, a[4]])),
      color: '#3a5bc2',
      edge: '#22282b',
      stroke: false,
      shape: '叶片',
      custom: '',
      blend: 'normal',
      visible: true,
      locked: false,
      dots: false,
      offset: false,
      grain: false,
    }
  }
  const blade = 'M0 -65 C80 -89 141 -172 94 -229 C174 -167 94 -75 0 -65Z'
  function pattern(l, id) {
    const { k, n, r, v, weight, color } = l
    let seed = l.seed
    const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
    const filled = k === 0 || k === 5
    const item = (i) => {
      const a = i / (n - 1),
        d = rand(),
        z = (d - 0.5) * l.jitter
      let g = ''
      switch (k) {
        case 0:
          g = `<g transform="rotate(${i * v})">${l.shape === '叶片' ? `<path d="${blade}"/>` : l.shape === '矩形' ? '<rect x="-6" y="-230" width="12" height="126"/>' : l.shape === '自定义' && l.custom ? `<g transform="translate(0 -176)">${l.custom}</g>` : '<circle cy="-196" r="12"/>'}</g>`
          break
        case 1:
          g = `<path d="${path(150, (t) => [(t - 0.5) * 520, (a - 0.5) * 320 + v * sin(t * 7.8 + i * 0.06) + 15 * sin(t * 14 + i * 0.06)])}"/>`
          break
        case 2:
          g = `<path d="${path(180, (t) => {
            const q = t * PI * 2,
              h = 12 + 200 * a,
              b =
                h *
                (1 +
                  (v / 100) *
                    (0.12 * cos(q * 3 + h * 0.008) +
                      0.06 * sin(5 * q) +
                      0.04 * sin(8 * q + h * 0.01)))
            return [b * cos(q) + 0.22 * h - 42, b * sin(q) * 0.87 - 0.18 * h + 26]
          })}Z" stroke-width="${weight * (i % 10 ? 1 : 2)}"/>`
          break
        case 3:
          g = `<circle r="${240 * (v / 100 + a * (1 - v / 100))}"/>`
          break
        case 4:
        case 7:
          g = `<path transform="rotate(${(360 * i) / n})" d="M0 -${k === 4 ? 240 : (240 * v) / 100} V-${k === 4 ? (i % v ? 217 : 185) : 240 - (1 - d) * 0.4 * (240 - (240 * v) / 100)}" stroke-width="${weight * (k === 4 && i % v === 0 ? 2 : 1)}"/>`
          break
        case 5:
          g = many(
            n,
            (j) =>
              `<circle cx="${(j / (n - 1) - 0.5) * 446}" cy="${(a - 0.5) * 446}" r="${(200 / n) * (1 - ((1 - a) * v) / 100)}"/>`,
          )
          break
        case 6: {
          const y = a * 340 - 170,
            h = d * 80
          g = `<path d="M-240 ${y}h${126 + h}l${v} -${v}H${220 - h}m6 0h12"/>`
          break
        }
      }
      return `<g transform="translate(${z} ${(rand() - 0.5) * l.jitter}) scale(${Math.max(0.03, 1 + (i * l.growth) / 100)})">${g}</g>`
    }
    const data = `<g id="g${id}" fill="${filled ? (l.dots ? 'url(#dot' + id + ')' : color) : 'none'}" stroke="${l.stroke ? l.edge : filled ? 'none' : l.dots ? 'url(#dot' + id + ')' : color}" stroke-width="${weight}">${many(n, item)}</g>`
    return `<g transform="translate(${l.x / 2.5} ${l.y / 2.5}) rotate(${l.angle}) scale(${r / 600})" opacity="${l.opacity / 100}" style="mix-blend-mode:${l.blend}">
 <defs><pattern id="dot${id}" width="4" height="4" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.6" fill="${color}"/></pattern>
 ${l.grain ? `<filter id="grain${id}"><feTurbulence baseFrequency=".66" numOctaves="2" seed="${l.seed}"/><feColorMatrix type="saturate" values="0"/><feComposite in2="SourceGraphic" operator="in"/><feBlend in2="SourceGraphic" mode="multiply"/></filter>` : ''}</defs>
 <g ${l.grain ? `filter="url(#grain${id})"` : ''}>${data}${l.offset ? `<use href="#g${id}" x="4" y="-3" opacity=".35"/>` : ''}</g></g>`
  }
  function frame(k) {
    const ring = path(320, (t) => {
      const a = t * PI * 2,
        d = 254 + 1.3 * sin(5 * a) + 0.6 * cos(9 * a)
      return [d * cos(a), d * sin(a)]
    })
    return `<g fill="none" stroke="currentColor" stroke-width=".7" opacity=".38"><path d="M-318 0H318M0 -302V301M-296 232L298 -234M-205 -247V252M205 -248V260M-298 -197H300M-296 197H301M-296 -36V-214H-89M-307 -203H-158V-67M142 230H297V98M204 216H310"/><circle r="281" stroke-dasharray="2 6"/><circle r="266"/></g>
 <text x="-315" y="246" font-family="Georgia" font-size="173" letter-spacing="-14" fill="none" stroke="var(--blue)">0${k + 1}</text>
 <defs><pattern id="paperdots" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(22)"><circle cx="2" cy="2" r="1.1" fill="var(--blue)"/></pattern></defs><circle r="185" cx="38" cy="34" fill="url(#paperdots)" opacity=".65"/>
 <g fill="none" stroke="var(--blue)"><path d="${ring}" stroke-width="1.5"/><path d="${ring}" opacity=".5" transform="translate(2 -1)"/>${many(120, (i) => `<path transform="rotate(${3 * i})" d="M0 -254v${i % 10 ? (i % 5 ? 5 : 11) : 19}" stroke-width="${i % 10 ? 1 : 2.8}"/>`)}</g><text x="248" y="-221" font-size="14" font-family="Consolas" fill="var(--blue)">FIG. 0${k + 1}</text>`
  }
  return { list, schema, fresh, pattern, frame }
})()
