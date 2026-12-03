export interface VeneerPiece {
  id: string
  name: string
  width: number
  height: number
  /** Human-readable bed label. */
  group: string
  /** Stable compatibility key used for grouping; defaults to `group`. */
  groupKey?: string
  allowRotation: boolean
  /** Physical part barcode, when the source row provides one. */
  barcode?: string
}

export interface PressBed {
  width: number
  height: number
  margin: number
  gap: number
}

interface Rectangle {
  x: number
  y: number
  width: number
  height: number
}

interface Placement extends Rectangle {
  id: string
  name: string
  rotated: boolean
}

interface LoadedBed {
  group: string
  pieces: Placement[]
}

interface Candidate {
  free: Rectangle[]
  bed: LoadedBed
  index: number
  width: number
  height: number
  rotated: boolean
  shortSide: number
  longSide: number
}

const positive = (value: number) => Number.isFinite(value) && value > 0
const nonnegative = (value: number) => Number.isFinite(value) && value >= 0

export function planVeneer(pieces: readonly VeneerPiece[], bed: PressBed) {
  const beds: LoadedBed[] = []
  const unplaced: string[] = []
  const usableWidth = bed.width - 2 * bed.margin
  const usableHeight = bed.height - 2 * bed.margin
  if (!positive(usableWidth) || !positive(usableHeight) || !nonnegative(bed.margin) || !nonnegative(bed.gap)) {
    return { beds, unplaced: pieces.map(piece => piece.id) }
  }
  const groups = new Map<string, { bed: LoadedBed; free: Rectangle[] }[]>()
  const valid = pieces.filter(piece => {
    if (positive(piece.width) && positive(piece.height)) return true
    unplaced.push(piece.id)
    return false
  })
  valid.sort((a, b) => Math.max(b.width, b.height) - Math.max(a.width, a.height) ||
    Math.min(b.width, b.height) - Math.min(a.width, a.height))

  for (const piece of valid) {
    const orientations = [{ width: piece.width, height: piece.height, rotated: false }]
    if (piece.allowRotation && piece.width !== piece.height) {
      orientations.push({ width: piece.height, height: piece.width, rotated: true })
    }
    const fitting = orientations.filter(size => size.width <= usableWidth && size.height <= usableHeight)
    if (!fitting.length) {
      unplaced.push(piece.id)
      continue
    }
    const groupKey = piece.groupKey ?? piece.group
    const group = groups.get(groupKey) ?? []
    let best: Candidate | undefined
    // Try all existing free rectangles before adding another physical bed.
    for (let i = 0; i <= group.length; i++) {
      if (i === group.length) {
        if (best) break
        const fresh: LoadedBed = { group: piece.group, pieces: [] }
        beds.push(fresh)
        group.push({ bed: fresh, free: [{ x: bed.margin, y: bed.margin, width: usableWidth, height: usableHeight }] })
        groups.set(groupKey, group)
      }
      const current = group[i]
      for (const [index, space] of current.free.entries()) {
        for (const size of fitting) {
          const dw = space.width - size.width
          const dh = space.height - size.height
          if (dw < 0 || dh < 0) continue
          const shortSide = Math.min(dw, dh)
          const longSide = Math.max(dw, dh)
          if (!best || shortSide < best.shortSide || (shortSide === best.shortSide && longSide < best.longSide)) {
            best = { ...current, index, ...size, shortSide, longSide }
          }
        }
      }
    }
    if (!best) continue
    const { free, index, width, height, rotated } = best
    const [space] = free.splice(index, 1)
    best.bed.pieces.push({ id: piece.id, name: piece.name, x: space.x, y: space.y, width, height, rotated })
    const right = space.width - width - bed.gap
    const bottom = space.height - height - bed.gap
    // Keep the larger residual span continuous for subsequent pieces.
    if (right > 0) free.push({ x: space.x + width + bed.gap, y: space.y, width: right, height: right > bottom ? space.height : height })
    if (bottom > 0) free.push({ x: space.x, y: space.y + height + bed.gap, width: right > bottom ? width : space.width, height: bottom })
  }
  return { beds, unplaced }
}
