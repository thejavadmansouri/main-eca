import { describe, expect, it } from "vitest"
import { planVeneer, type VeneerPiece } from "./veneer-layout"

const bed = { width: 110, height: 60, margin: 5, gap: 2 }
const piece = (id: string, changes: Partial<VeneerPiece> = {}): VeneerPiece =>
  ({ id, name: "door", width: 49, height: 50, group: "oak", allowRotation: false, ...changes })

describe("veneer press layout", () => {
  it("uses the available area up to the exact margin and gap", () => {
    const result = planVeneer([piece("a"), piece("b"), piece("c")], bed)
    expect(result.beds.map(b => b.pieces.map(p => [p.id, p.x, p.y]))).toEqual([
      [["a", 5, 5], ["b", 56, 5]], [["c", 5, 5]],
    ])
  })

  it("honors grain rotation and material groups", () => {
    const tall = { width: 48, height: 65 }
    const result = planVeneer([piece("a", tall), piece("b", { ...tall, allowRotation: true }), piece("c", { group: "ash" })], bed)
    expect(result.unplaced).toEqual(["a"])
    expect(result.beds.map(b => b.group)).toEqual(["oak", "ash"])
    expect(result.beds[0].pieces[0]).toMatchObject({ width: 65, height: 48, rotated: true })
  })

  it("reports invalid stock and parts", () => {
    for (const change of [{ width: Infinity }, { margin: -1 }, { gap: NaN }, { height: 10 }]) {
      expect(planVeneer([piece("a")], { ...bed, ...change })).toEqual({ beds: [], unplaced: ["a"] })
    }
    expect(planVeneer([piece("a", { width: NaN }), piece("b", { height: 0 })], bed).unplaced).toEqual(["a", "b"])
  })

  it("places 600 physical copies deterministically", () => {
    const input = Array.from({ length: 600 }, (_, i) => piece(String(i)))
    const result = planVeneer(input, bed)
    expect(result.unplaced).toEqual([])
    expect(result.beds).toHaveLength(300)
    expect(result.beds.flatMap(b => b.pieces.map(p => p.id))).toEqual(input.map(p => p.id))
    expect(planVeneer(input, bed)).toEqual(result)
  })
})
