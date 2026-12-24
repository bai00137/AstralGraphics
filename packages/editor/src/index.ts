import {
  followsCount,
  isEqualStep,
  MAX_LAYERS,
  MAX_KEYS,
  DEFAULT_TIMELINE,
  validateTimeline,
  validateKeys,
  validateLinks,
  sampleScene,
  type Keyframe,
  type Link,
  type Timeline,
  createParameterFile,
  validateParameterFile,
  type Project,
  type Layer,
  type Scene,
  type ParameterFile,
} from '@astral/exporters'

function fresh(id: string) {
  return createParameterFile(id, {}, 1024, { width: 1600, height: 1600, scale: 2.5 })
}
function matchFrame(file: ParameterFile, base: ParameterFile) {
  return { ...file, frame: { ...base.frame, color: file.frame.color } }
}
function layer(file: ParameterFile): Layer {
  return { file, locked: false, visible: true }
}

function withLinks(scene: Scene, links: Link[]): Scene {
  const next = { ...scene }
  if (links.length) next.links = links
  else delete next.links
  return next
}

// Moves, deletions and generator swaps retain only the surviving layer identities.
function remapLayers(scene: Scene, layers: Layer[], index: number): Scene {
  const next = { ...scene, layers, index }
  if (!scene.links) return next
  const positions = scene.layers.map((item) => layers.indexOf(item))
  const links: Link[] = []
  for (const link of scene.links) {
    const from = positions[link.from.layer]!
    const to = positions[link.to.layer]!
    if (from < 0 || to < 0) continue
    links.push({ ...link, from: { ...link.from, layer: from }, to: { ...link.to, layer: to } })
  }
  return withLinks(next, links)
}

// Each edit replaces only the changed layer. Earlier scenes can share untouched layers.
export class Draft {
  scene: Scene
  frame = 0
  past: Scene[] = []
  future: Scene[] = []
  private merging = false
  constructor(
    readonly id: string,
    scene?: Scene,
  ) {
    this.scene = scene ?? { layers: [layer(fresh(id))], index: 0 }
  }
  get timeline() {
    return this.scene.timeline ?? DEFAULT_TIMELINE
  }
  private show(next: Scene) {
    this.frame = Math.min(this.frame, (next.timeline ?? DEFAULT_TIMELINE).frames - 1)
    this.scene = next
  }
  get active() {
    return this.scene.layers[this.scene.index]!
  }
  endEdit() {
    this.merging = false
  }
  commit(next: Scene, merge = false) {
    if (!this.merging || !merge) {
      this.past.push(this.scene)
      if (this.past.length > 70) this.past.shift()
    }
    this.merging = merge
    this.future = []
    this.show(next)
  }
  history(redo = false) {
    this.endEdit()
    const from = redo ? this.future : this.past
    const to = redo ? this.past : this.future
    const next = from.pop()
    if (next) {
      to.push(this.scene)
      this.show(next)
    }
  }
  select(index: number) {
    this.endEdit()
    if (this.scene.layers[index]) this.scene = { ...this.scene, index }
  }
  replace(file: ParameterFile, merge = false, keys?: Keyframe[], fixedStep = false) {
    if (this.active.locked) return
    const layers = this.scene.layers.slice()
    const next = layer(matchFrame(file, layers[0]!.file))
    next.visible = this.active.visible
    if (keys?.length) next.keys = keys
    // Only an explicit step equal to the base spacing needs a disambiguating flag.
    if (fixedStep && isEqualStep(file)) next.fixedStep = true
    layers[this.scene.index] = next
    const scene =
      file.generatorId === this.active.file.generatorId
        ? { ...this.scene, layers }
        : remapLayers(this.scene, layers, this.scene.index)
    if (keys?.length) scene.timeline = this.timeline
    this.commit(scene, merge)
  }
  insert(copy?: Layer) {
    if (this.scene.layers.length >= MAX_LAYERS) return false
    const next = copy
      ? { ...copy, locked: false }
      : layer(matchFrame(fresh(this.active.file.generatorId), this.scene.layers[0]!.file))
    const layers = [...this.scene.layers, next]
    this.commit({ ...this.scene, layers, index: layers.length - 1 })
    return true
  }
  remove(i: number) {
    const { layers, index } = this.scene
    if (layers.length <= 1 || !layers[i] || layers[i].locked) return
    const remaining = layers.filter((_, k) => k !== i)
    const selected = Math.min(index - (i < index ? 1 : 0), layers.length - 2)
    this.commit(remapLayers(this.scene, remaining, selected))
  }
  move(i: number, delta: number) {
    const layers = this.scene.layers.slice()
    const item = layers[i],
      target = i + delta
    if (!item || item.locked || !layers[target] || layers[target].locked || !delta) return
    layers.splice(i, 1)
    layers.splice(target, 0, item)
    this.commit(remapLayers(this.scene, layers, layers.indexOf(this.active)))
  }
  toggle(i: number, key: 'visible' | 'locked') {
    const layers = this.scene.layers.slice()
    const item = layers[i]
    if (!item) return
    layers[i] = { ...item, [key]: !item[key] }
    this.commit({ ...this.scene, layers })
  }
}

export class Editor {
  readonly drafts: Draft[]
  plate = 0
  constructor(ids: readonly string[]) {
    if (!ids.length) throw new Error('图录不能为空')
    this.drafts = ids.map((id) => new Draft(id))
  }
  get project(): Project {
    return { active: this.draft.id, plates: this.drafts.map(({ id, scene }) => ({ id, scene })) }
  }
  // Imports can finish after another plate was edited or the project was restored.
  isCurrentProject(snapshot: Project) {
    return (
      snapshot.active === this.draft.id &&
      snapshot.plates.length === this.drafts.length &&
      this.drafts.every(
        ({ id, scene }, i) => snapshot.plates[i]?.id === id && snapshot.plates[i]?.scene === scene,
      )
    )
  }
  // Only parsed data crosses the file boundary. Match stable IDs before changing any draft.
  restore(project: Project) {
    const scenes = new Map(project.plates.map(({ id, scene }) => [id, scene]))
    const index = this.drafts.findIndex((draft) => draft.id === project.active)
    if (index < 0 || scenes.size !== this.drafts.length || scenes.size !== project.plates.length)
      throw new TypeError('工程与图录不匹配')
    const drafts = this.drafts.map(({ id }) => {
      const scene = scenes.get(id)
      if (!scene) throw new TypeError('工程缺少图版')
      return new Draft(id, scene)
    })
    this.drafts.splice(0, this.drafts.length, ...drafts)
    this.plate = index
  }
  get draft() {
    return this.drafts[this.plate]!
  }
  get active() {
    return this.draft.active
  }
  get layers() {
    return this.draft.scene.layers
  }
  get index() {
    return this.draft.scene.index
  }
  get timeline(): Timeline {
    return this.draft.timeline
  }
  get frame() {
    return this.draft.frame
  }
  get sampled(): Scene {
    const { scene } = this.draft
    return scene.timeline || scene.links ? sampleScene(scene, this.frame) : scene
  }
  get links(): Link[] {
    return this.draft.scene.links ?? []
  }
  isDriven(key: string, layer = this.index): boolean {
    return this.links.some(({ to }) => to.layer === layer && to.key === key)
  }
  private checkTarget(links: Link[], i: number) {
    const link = links[i]
    if (!Number.isInteger(i) || !link) throw new RangeError('连接序号无效')
    if (this.layers[link.to.layer]!.locked) throw new Error('目标图层已锁定')
  }
  previewLink(link: Link, index?: number) {
    if (index !== undefined) this.checkTarget(this.links, index)
    const candidate = this.links.slice()
    const target = index ?? candidate.length
    candidate[target] = link
    const links = validateLinks(candidate, this.layers)
    this.checkTarget(links, target)
    return links
  }
  connect(link: Link) {
    this.draft.commit(withLinks(this.draft.scene, this.previewLink(link)))
  }
  updateLink(i: number, link: Link) {
    this.draft.commit(withLinks(this.draft.scene, this.previewLink(link, i)))
  }
  disconnect(i: number) {
    this.checkTarget(this.links, i)
    const links = this.links.filter((_, j) => j !== i)
    this.draft.commit(withLinks(this.draft.scene, links))
  }
  seek(frame: number) {
    if (!Number.isInteger(frame) || frame < 0 || frame >= this.timeline.frames)
      throw new RangeError('播放位置超出时间轴')
    this.endEdit()
    this.draft.frame = frame
  }
  setTimeline(input: Timeline) {
    const timeline = validateTimeline(input)
    if (timeline.frames === this.timeline.frames && timeline.fps === this.timeline.fps) return
    if (this.layers.some((l) => l.keys?.some((k) => k.frame >= timeline.frames)))
      throw new RangeError('请先移除超出新长度的关键帧')
    this.draft.commit({ ...this.draft.scene, timeline })
  }
  private putKey(next: Keyframe, merge = false) {
    const keys = this.active.keys?.slice() ?? []
    const index = keys.findIndex((k) => k.frame === next.frame && k.key === next.key)
    if (index < 0) {
      if (keys.length >= MAX_KEYS) throw new RangeError('每层最多 ' + MAX_KEYS + ' 个关键帧')
      keys.push(next)
      keys.sort((a, b) => a.frame - b.frame)
    } else {
      keys[index] = next
    }
    const file = this.active.file
    this.draft.replace(file, merge, validateKeys(keys, file, this.timeline), this.active.fixedStep)
  }
  pasteKey(source: Keyframe) {
    if (this.active.locked || this.isDriven(source.key)) return
    if (this.active.keys?.some((k) => k.key === source.key && k.frame === this.frame))
      throw new RangeError('目标帧已有关键帧')
    this.putKey({ ...source, frame: this.frame })
  }
  moveKey(key: string, from: number, to: number) {
    if (this.active.locked || this.isDriven(key) || from === to) return
    const { keys, file, fixedStep } = this.active
    const source = keys?.find((k) => k.key === key && k.frame === from)
    if (!keys || !source) return
    if (keys.some((k) => k.key === key && k.frame === to)) throw new RangeError('目标帧已有关键帧')
    const moved = keys
      .map((k) => (k === source ? { ...k, frame: to } : k))
      .sort((a, b) => a.frame - b.frame)
    this.draft.replace(file, false, validateKeys(moved, file, this.timeline), fixedStep)
    this.seek(to)
  }
  toggleKey(key: string) {
    if (this.active.locked || this.isDriven(key)) return
    if (!Object.hasOwn(this.active.file.parameters, key))
      throw new TypeError('请选择生成器数值参数')
    const keys = this.active.keys ?? []
    const frame = this.frame
    const at = keys.find((k) => k.frame === frame && k.key === key)
    if (!at) {
      const value = this.sampled.layers[this.index]!.file.parameters[key]!
      this.putKey({ key, frame, value, easing: 'linear' })
      return
    }
    const remaining = keys.filter((k) => k !== at)
    // When removing the final key of a track, keep its current value as the static value.
    const file = this.active.file
    if (remaining.some((k) => k.key === key))
      return this.draft.replace(file, false, remaining, this.active.fixedStep)
    const parameters = { ...file.parameters, [key]: at.value }
    const fixedStep = this.updateSpacing(key, parameters)
    this.draft.replace({ ...file, parameters }, false, remaining, fixedStep)
  }
  setEasing(key: string, easing: Keyframe['easing']) {
    if (this.active.locked || this.isDriven(key)) return
    const at = this.active.keys?.find((k) => k.key === key && k.frame === this.frame)
    if (!at) throw new RangeError('请先选择关键帧')
    if (at.easing !== easing) this.putKey({ ...at, easing })
  }
  browse(i: number) {
    this.endEdit()
    this.plate = ((i % this.drafts.length) + this.drafts.length) % this.drafts.length
  }
  endEdit() {
    this.draft.endEdit()
  }
  undo() {
    this.draft.history()
  }
  redo() {
    this.draft.history(true)
  }
  select(i: number) {
    this.draft.select(i)
  }
  toggle(i: number, key: 'visible' | 'locked') {
    this.draft.toggle(i, key)
  }
  move(i: number, delta: number) {
    this.draft.move(i, delta)
  }
  remove(i: number) {
    this.draft.remove(i)
  }
  add() {
    return this.draft.insert()
  }
  duplicate(i: number) {
    return !!this.layers[i] && this.draft.insert(this.layers[i])
  }
  choose(id: string) {
    if (id !== this.active.file.generatorId) this.draft.replace(fresh(id))
  }
  apply(file: ParameterFile) {
    this.draft.replace(validateParameterFile(file))
  }
  reset() {
    this.draft.replace(fresh(this.active.file.generatorId))
  }
  private updateSpacing(key: string, parameters: ParameterFile['parameters']) {
    if (key === 'step') return true
    if (key !== 'count' || this.active.file.generatorId !== 'radial-array')
      return this.active.fixedStep
    if (!this.isDriven('step') && followsCount(this.active)) {
      parameters.step = 360 / parameters.count!
      return false
    }
    return this.active.fixedStep || !isEqualStep(this.active.file)
  }
  edit(key: string, value: number | string, merge = false) {
    if (this.active.locked || this.isDriven(key)) return
    const keys = this.active.keys
    // An explicit equal step would otherwise be mistaken for automatic radial spacing.
    const independentStep =
      key === 'step' &&
      this.active.file.generatorId === 'radial-array' &&
      (this.isDriven('count') || keys?.some((k) => k.key === 'count')) &&
      typeof value === 'number' &&
      isEqualStep(this.active.file, value)
    if (independentStep || keys?.some((k) => k.key === key)) {
      if (typeof value !== 'number') throw new TypeError('关键帧数值无效')
      const frame = this.frame
      const at = keys?.find((k) => k.key === key && k.frame === frame)
      if (at?.value !== value)
        this.putKey({ key, frame, value, easing: at?.easing ?? 'linear' }, merge)
      return
    }
    const { generatorId, seed, frame, parameters } = this.active.file
    if (
      key === 'color'
        ? frame.color === value
        : key === 'seed'
          ? seed === value
          : parameters[key] === value
    )
      return
    const next = { ...parameters }
    if (key !== 'seed' && key !== 'color') {
      if (typeof value !== 'number' || !Object.hasOwn(next, key))
        throw new TypeError('未知数值参数')
      next[key] = value
    }
    const fixedStep = this.updateSpacing(key, next)
    const file = createParameterFile(
      generatorId,
      next,
      key === 'seed' ? Number(value) : seed,
      key === 'color' ? { ...frame, color: String(value) } : frame,
    )
    this.draft.replace(file, merge, keys, fixedStep)
  }
}
