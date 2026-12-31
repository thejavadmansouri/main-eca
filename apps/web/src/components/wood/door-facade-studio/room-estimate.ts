import type {
  CanonicalBomItem,
  Station,
  StudioProduction,
} from "@warehouse-os/wood-engine";
export const productionDefaults = (): StudioProduction => ({
  materials: [],
  stations: [],
  markup: 0,
  extras: 0,
  routes: [],
});
export function estimate(items: CanonicalBomItem[], p: StudioProduction) {
  const materials = new Map<string, { label: string; area: number }>();
  const stations = new Map<Station, number>();
  let quantity = 0,
    other = 0;
  for (const x of items) {
    if (x.partKind === "SUB_ASSEMBLY" || x.bomKind === "CONSUMABLE") continue;
    quantity += x.quantity;
    if (x.sheetNestable && !x.materialCostExempt) {
      const id = JSON.stringify([x.materialId, x.thicknessMm]);
      const m = materials.get(id) ?? {
        label: x.materialType + " · " + x.thicknessMm + " mm",
        area: 0,
      };
      m.area += (x.cutDims.widthMm * x.cutDims.heightMm * x.quantity) / 1e6;
      materials.set(id, m);
    } else other += x.quantity;
    for (const s of x.route.stations)
      stations.set(s, (stations.get(s) ?? 0) + x.quantity);
  }
  let subtotal = p.extras,
    missing = 0;
  for (const [id, m] of materials) {
    const rate = p.materials.find((x) => x.id === id)?.rate;
    if (rate === undefined) missing++;
    else subtotal += m.area * rate;
  }
  for (const [id, n] of stations) {
    const rate = p.stations.find((x) => x.id === id)?.rate;
    if (rate === undefined) missing++;
    else subtotal += n * rate;
  }
  return {
    quantity,
    materials,
    stations,
    missing,
    other,
    subtotal: Math.round(subtotal),
    total: Math.round(subtotal * (1 + p.markup / 100)),
  };
}
