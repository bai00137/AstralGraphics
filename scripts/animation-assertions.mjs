/* global ImageDecoder, atob */
import assert from 'node:assert/strict'
export function unzip(data, names) {
  const frames = []
  let offset = 0
  while (data.readUInt32LE(offset) === 0x04034b50) {
    assert.equal(data.readUInt16LE(offset + 8), 0)
    const size = data.readUInt32LE(offset + 18)
    const header = offset + 30
    const end = header + data.readUInt16LE(offset + 26)
    assert.equal(
      data.toString('utf8', header, end),
      names ? names[frames.length] : 'frame-' + String(frames.length).padStart(4, '0') + '.png',
    )
    const start = end + data.readUInt16LE(offset + 28)
    offset = start + size
    frames.push(data.subarray(start, offset))
  }
  assert.equal(data.readUInt32LE(offset), 0x02014b50)
  if (names) assert.equal(frames.length, names.length)
  return frames
}

// Decode the browser downloads independently of the encoder, including frame disposal and timing.
async function compare({ sequence, apng, fps }) {
  async function decoder(base64) {
    const d = new ImageDecoder({
      type: 'image/png',
      data: Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)),
    })
    await d.tracks.ready
    return d
  }
  async function pixels(d, frameIndex) {
    const { image } = await d.decode({ frameIndex })
    const bytes = new Uint8Array(image.allocationSize())
    await image.copyTo(bytes)
    const duration = image.duration
    image.close()
    return { bytes, duration }
  }
  const animation = await decoder(apng)
  if (animation.tracks.selectedTrack.frameCount !== sequence.length) throw Error('Frame count')
  for (const [i, base64] of sequence.entries()) {
    const png = await decoder(base64)
    const a = await pixels(animation, i)
    const b = await pixels(png, 0)
    if (Math.abs(a.duration - 1000000 / fps) > 1000) throw Error('Delay at ' + i)
    if (a.bytes.length !== b.bytes.length || a.bytes.some((v, j) => v !== b.bytes[j]))
      throw Error('Mismatch at ' + i)
    png.close()
  }
  animation.close()
}

export function compareAnimation(page, sequence, apng, fps) {
  return page.evaluate(compare, {
    sequence: sequence.map((frame) => frame.toString('base64')),
    apng: apng.toString('base64'),
    fps,
  })
}
