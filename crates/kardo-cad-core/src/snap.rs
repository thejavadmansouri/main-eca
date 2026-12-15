//! OSNAP target selection, parallel polyline offsetting, and AABB overlap checks.
use crate::{Point, Rect};

/// Select the best OSNAP target within `tolerance_mm`.
/// Kind priority: `0 = end < 1 = inter < 2 = center < 3 = mid` (unknown kinds rejected).
/// Tie-break on equal priority and equal distance keeps the first target.
pub fn find_best_snap(
    raw: Point,
    targets: &[(Point, u8)],
    tolerance_mm: f64,
) -> Option<(usize, Point, u8)> {
    if !raw[0].is_finite()
        || !raw[1].is_finite()
        || !tolerance_mm.is_finite()
        || tolerance_mm < 0.0
    {
        return None;
    }
    let mut best: Option<(usize, Point, u8, f64)> = None;
    for (i, &(pt, kind)) in targets.iter().enumerate() {
        if kind > 3 || !pt[0].is_finite() || !pt[1].is_finite() {
            continue;
        }
        let d = (pt[0] - raw[0]).hypot(pt[1] - raw[1]);
        if d <= tolerance_mm {
            let better = match best {
                None => true,
                Some((_, _, best_kind, best_d)) => {
                    kind < best_kind || (kind == best_kind && d < best_d)
                }
            };
            if better {
                best = Some((i, pt, kind, d));
            }
        }
    }
    best.map(|(i, pt, kind, _)| (i, pt, kind))
}

/// Parallel offset of an open or closed polyline toward `ref_pt`, with `3.5 * dist` miter clamp.
pub fn offset_polyline(
    points: &[Point],
    closed: bool,
    distance_mm: f64,
    ref_pt: Point,
) -> Option<Vec<Point>> {
    let dist = distance_mm.abs();
    if points.len() < 2
        || !dist.is_finite()
        || dist == 0.0
        || !ref_pt[0].is_finite()
        || !ref_pt[1].is_finite()
        || !points.iter().all(|p| p[0].is_finite() && p[1].is_finite())
    {
        return None;
    }

    let is_closed = closed && points.len() >= 3;
    let seg_count = if is_closed {
        points.len()
    } else {
        points.len() - 1
    };

    let mut best_seg_dist = f64::INFINITY;
    let mut side_sign = 1.0_f64;
    for i in 0..seg_count {
        let a = points[i];
        let b = points[(i + 1) % points.len()];
        let dx = b[0] - a[0];
        let dy = b[1] - a[1];
        let len = dx.hypot(dy);
        if len < 1.0 {
            continue;
        }
        let nx = -dy / len;
        let ny = dx / len;
        let t = (((ref_pt[0] - a[0]) * dx + (ref_pt[1] - a[1]) * dy) / (len * len)).clamp(0.0, 1.0);
        let px = a[0] + t * dx;
        let py = a[1] + t * dy;
        let d = (ref_pt[0] - px).hypot(ref_pt[1] - py);
        if d < best_seg_dist {
            best_seg_dist = d;
            side_sign = if (ref_pt[0] - px) * nx + (ref_pt[1] - py) * ny >= 0.0 {
                1.0
            } else {
                -1.0
            };
        }
    }

    let mut edges: Vec<[Point; 2]> = Vec::with_capacity(seg_count);
    for i in 0..seg_count {
        let a = points[i];
        let b = points[(i + 1) % points.len()];
        let dx = b[0] - a[0];
        let dy = b[1] - a[1];
        let len = dx.hypot(dy).max(1.0);
        let nx = (-dy / len) * dist * side_sign;
        let ny = (dx / len) * dist * side_sign;
        edges.push([[a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny]]);
    }

    let intersect_lines = |e1: [Point; 2], e2: [Point; 2]| -> Point {
        let [x1, y1] = e1[0];
        let [x2, y2] = e1[1];
        let [x3, y3] = e2[0];
        let [x4, y4] = e2[1];
        let denom = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4);
        if denom.abs() < 1e-4 {
            return e1[1];
        }
        let det1 = x1 * y2 - y1 * x2;
        let det2 = x3 * y4 - y3 * x4;
        let ix = (det1 * (x3 - x4) - (x1 - x2) * det2) / denom;
        let iy = (det1 * (y3 - y4) - (y1 - y2) * det2) / denom;
        if (ix - e1[1][0]).hypot(iy - e1[1][1]) > dist * 3.5 {
            [(e1[1][0] + e2[0][0]) / 2.0, (e1[1][1] + e2[0][1]) / 2.0]
        } else {
            [ix, iy]
        }
    };

    let mut shifted = Vec::with_capacity(points.len());
    for idx in 0..points.len() {
        if !is_closed && idx == 0 {
            shifted.push(edges[0][0]);
        } else if !is_closed && idx == points.len() - 1 {
            shifted.push(edges[edges.len() - 1][1]);
        } else {
            let prev_e = edges[(idx + edges.len() - 1) % edges.len()];
            let next_e = edges[idx % edges.len()];
            shifted.push(intersect_lines(prev_e, next_e));
        }
    }
    Some(shifted)
}

/// Find all `(unit_idx, column_idx)` pairs with strictly positive overlap (> 1e-6 mm on both axes).
pub fn find_rect_overlaps(units: &[Rect], columns: &[Rect]) -> Vec<[usize; 2]> {
    let mut hits = Vec::new();
    for (ui, u) in units.iter().enumerate() {
        if u[2] <= 0.0 || u[3] <= 0.0 || !u.iter().all(|v| v.is_finite()) {
            continue;
        }
        for (ci, c) in columns.iter().enumerate() {
            if c[2] <= 0.0 || c[3] <= 0.0 || !c.iter().all(|v| v.is_finite()) {
                continue;
            }
            let overlap_x = (u[0] + u[2]).min(c[0] + c[2]) - u[0].max(c[0]);
            let overlap_y = (u[1] + u[3]).min(c[1] + c[3]) - u[1].max(c[1]);
            if overlap_x > 1e-6 && overlap_y > 1e-6 {
                hits.push([ui, ci]);
            }
        }
    }
    hits
}
