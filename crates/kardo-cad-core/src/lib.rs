//! Model-space geometry. Distances are millimetres. Positive plan Y maps to scene Z.
//! Wall sides are measured from the inner back corner towards the end of the run.
pub type Point = [f64; 2];
/// Axis-aligned rectangle [x, y, width, height].
pub type Rect = [f64; 4];
pub const INNER_Y: f64 = -320.;
pub const DEFAULT_WALL_THICKNESS: f64 = 40.;
const EPS: f64 = 1e-10;

fn sub(a: Point, b: Point) -> Point {
    [a[0] - b[0], a[1] - b[1]]
}
fn cross(a: Point, b: Point) -> f64 {
    a[0] * b[1] - a[1] * b[0]
}
fn length(a: Point) -> f64 {
    a[0].hypot(a[1])
}
fn finite(a: Point) -> bool {
    a.into_iter().all(f64::is_finite)
}

pub fn offset_segment(a: Point, b: Point, distance: f64) -> Option<[Point; 2]> {
    let d = sub(b, a);
    let len = length(d);
    if !finite(a) || !finite(b) || !distance.is_finite() || len <= EPS {
        return None;
    }
    let n = [-d[1] / len * distance, d[0] / len * distance];
    Some([[a[0] + n[0], a[1] + n[1]], [b[0] + n[0], b[1] + n[1]]])
}

pub fn wall_outline(a: Point, b: Point, thickness_mm: f64) -> Option<[Point; 4]> {
    if thickness_mm <= 0. {
        return None;
    }
    let [p, q] = offset_segment(a, b, thickness_mm / 2.)?;
    let [r, s] = offset_segment(b, a, thickness_mm / 2.)?;
    Some([p, q, r, s])
}

/// One intersection of finite segments. Collinear overlap has no unique intersection.
pub fn segment_intersection(a: Point, b: Point, c: Point, d: Point) -> Option<Point> {
    let r = sub(b, a);
    let s = sub(d, c);
    let denom = cross(r, s);
    if !denom.is_finite() || denom.abs() <= EPS * length(r) * length(s) {
        return None;
    }
    let delta = sub(c, a);
    let t = cross(delta, s) / denom;
    let u = cross(delta, r) / denom;
    if !(-EPS..=1. + EPS).contains(&t) || !(-EPS..=1. + EPS).contains(&u) {
        return None;
    }
    Some([a[0] + t.clamp(0., 1.) * r[0], a[1] + t.clamp(0., 1.) * r[1]])
}

/// Center X/Y, radius, start and signed sweep (radians), passing through mid.
pub fn arc_through(a: Point, mid: Point, b: Point) -> Option<[f64; 5]> {
    let v = sub(mid, a);
    let w = sub(b, a);
    let det = 2. * cross(v, w);
    if !det.is_finite() || det.abs() <= EPS * length(v) * length(w) {
        return None;
    }
    let v2 = v[0] * v[0] + v[1] * v[1];
    let w2 = w[0] * w[0] + w[1] * w[1];
    let cx = a[0] + (w[1] * v2 - v[1] * w2) / det;
    let cy = a[1] + (v[0] * w2 - w[0] * v2) / det;
    let radial = |p: Point| (p[1] - cy).atan2(p[0] - cx);
    let start = radial(a);
    let turn = std::f64::consts::TAU;
    let angle = (radial(b) - start).rem_euclid(turn);
    let sweep = if (radial(mid) - start).rem_euclid(turn) <= angle {
        angle
    } else {
        angle - turn
    };
    Some([cx, cy, length([a[0] - cx, a[1] - cy]), start, sweep])
}

/// Counts for drawing a circular curve with a maximum sagitta in millimetres.
pub fn curve_segments(radius: f64, sweep: f64, tolerance: f64) -> usize {
    if radius <= 0.
        || tolerance <= 0.
        || ![radius, sweep, tolerance].into_iter().all(f64::is_finite)
    {
        return 0;
    }
    let step = 2. * (1. - (tolerance / radius).min(1.)).acos();
    ((sweep.abs() / step).ceil() as usize).clamp(2, 8192)
}

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Side {
    Back,
    Left,
    Right,
}

/// Rect of an object measured along a wall, with signed depth into the room.
pub fn wall_rect(side: Side, back: f64, offset: f64, width: f64, depth: f64) -> Rect {
    let x = back / 2.;
    match side {
        Side::Back => [-x + offset, INNER_Y + depth.min(0.), width, depth.abs()],
        Side::Left => [-x + depth.min(0.), INNER_Y + offset, depth.abs(), width],
        Side::Right => [x - depth.max(0.), INNER_Y + offset, depth.abs(), width],
    }
}

pub fn fit_interval(offset: f64, width: f64, span: f64) -> [f64; 2] {
    let width = width.clamp(0., span.max(0.));
    [offset.clamp(0., span - width), width]
}

/// Difference A minus B, as disjoint rectangles with strictly positive area.
pub fn subtract_rect(a: Rect, b: Rect) -> Vec<Rect> {
    let [x, y, w, h] = a;
    let (x0, y0) = (x.max(b[0]), y.max(b[1]));
    let (x1, y1) = ((x + w).min(b[0] + b[2]), (y + h).min(b[1] + b[3]));
    if w <= 0. || h <= 0. {
        return vec![];
    }
    if x0 >= x1 || y0 >= y1 {
        return vec![a];
    }
    [
        [x, y, w, y0 - y],
        [x, y1, w, y + h - y1],
        [x, y0, x0 - x, y1 - y0],
        [x1, y0, x + w - x1, y1 - y0],
    ]
    .into_iter()
    .filter(|r| r[2] > 0. && r[3] > 0.)
    .collect()
}

/// Select the first best short-side fit, preserving grain constraints and tie order.
pub fn best_fit(spaces: &[[f64; 2]], part: Point, allow_rotation: bool) -> Option<(usize, bool)> {
    if !finite(part) || part.iter().any(|d| *d <= 0.) {
        return None;
    }
    let mut best = None;
    let mut score = f64::INFINITY;
    for (i, &[w, h]) in spaces.iter().enumerate() {
        for rotated in [false, true] {
            if rotated && !allow_rotation {
                continue;
            }
            let [pw, ph] = if rotated { [part[1], part[0]] } else { part };
            let (dw, dh) = (w - pw, h - ph);
            if dw >= 0. && dh >= 0. && dw.min(dh) < score {
                best = Some((i, rotated));
                score = dw.min(dh);
            }
        }
    }
    best
}

pub fn split_guillotine(space: Rect, part: Point, kerf: f64, rule: u32) -> Vec<Rect> {
    let [x, y, w, h] = space;
    let [pw, ph] = part;
    let (right, bottom) = (w - pw - kerf, h - ph - kerf);
    let horizontal = match rule {
        0 => w < h,
        1 => w >= h,
        _ => right * h < bottom * w,
    };
    [
        [x + pw + kerf, y, right, if horizontal { ph } else { h }],
        [x, y + ph + kerf, if horizontal { w } else { pw }, bottom],
    ]
    .into_iter()
    .filter(|r| r[2] > 0. && r[3] > 0.)
    .collect()
}

pub mod export;
pub mod room;
pub mod snap;

pub use export::*;
pub use room::*;
pub use snap::*;

#[cfg(target_arch = "wasm32")]
mod wasm;
