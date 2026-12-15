//! Synchronous ABI shared by the browser and the desktop WebView. Each instance owns
//! its scratch buffers. The caller copies results before issuing another operation.
use super::*;
use std::cell::RefCell;

thread_local! {
    static RESULT: RefCell<Vec<f64>> = const { RefCell::new(Vec::new()) };
    static SPACES: RefCell<Vec<Point>> = const { RefCell::new(Vec::new()) };
    static POINTS: RefCell<Vec<f64>> = const { RefCell::new(Vec::new()) };
}
fn result(values: impl IntoIterator<Item = f64>) -> usize {
    RESULT.with_borrow_mut(|out| {
        out.clear();
        out.extend(values);
        out.len()
    })
}
#[no_mangle]
pub extern "C" fn result_ptr() -> *const f64 {
    RESULT.with_borrow(|out| out.as_ptr())
}
#[no_mangle]
pub extern "C" fn inner_y() -> f64 {
    INNER_Y
}
#[no_mangle]
pub extern "C" fn default_wall_thickness() -> f64 {
    DEFAULT_WALL_THICKNESS
}
#[no_mangle]
pub extern "C" fn outline(ax: f64, ay: f64, bx: f64, by: f64, width: f64) -> usize {
    result(
        wall_outline([ax, ay], [bx, by], width)
            .into_iter()
            .flatten()
            .flatten(),
    )
}
#[no_mangle]
pub extern "C" fn offset(ax: f64, ay: f64, bx: f64, by: f64, distance: f64) -> usize {
    result(
        offset_segment([ax, ay], [bx, by], distance)
            .into_iter()
            .flatten()
            .flatten(),
    )
}
#[no_mangle]
pub extern "C" fn intersection(
    ax: f64,
    ay: f64,
    bx: f64,
    by: f64,
    cx: f64,
    cy: f64,
    dx: f64,
    dy: f64,
) -> usize {
    result(
        segment_intersection([ax, ay], [bx, by], [cx, cy], [dx, dy])
            .into_iter()
            .flatten(),
    )
}
#[no_mangle]
pub extern "C" fn arc(ax: f64, ay: f64, mx: f64, my: f64, bx: f64, by: f64) -> usize {
    result(
        arc_through([ax, ay], [mx, my], [bx, by])
            .into_iter()
            .flatten(),
    )
}
#[no_mangle]
pub extern "C" fn segment_count(radius: f64, sweep: f64, tolerance: f64) -> usize {
    curve_segments(radius, sweep, tolerance)
}
#[no_mangle]
pub extern "C" fn wall_rect_mm(side: u32, back: f64, offset: f64, width: f64, depth: f64) -> usize {
    let side = match side {
        0 => Side::Back,
        1 => Side::Left,
        2 => Side::Right,
        _ => return 0,
    };
    result(wall_rect(side, back, offset, width, depth))
}
#[no_mangle]
pub extern "C" fn fit(offset: f64, width: f64, span: f64) -> usize {
    result(fit_interval(offset, width, span))
}
#[no_mangle]
pub extern "C" fn difference(
    x: f64,
    y: f64,
    w: f64,
    h: f64,
    cx: f64,
    cy: f64,
    cw: f64,
    ch: f64,
) -> usize {
    result(
        subtract_rect([x, y, w, h], [cx, cy, cw, ch])
            .into_iter()
            .flatten(),
    )
}
#[no_mangle]
pub extern "C" fn reserve_spaces(count: usize) -> *mut Point {
    SPACES.with_borrow_mut(|s| {
        s.resize(count, [0., 0.]);
        s.as_mut_ptr()
    })
}
#[no_mangle]
pub extern "C" fn select_fit(w: f64, h: f64, rotate: bool) -> usize {
    SPACES.with_borrow(|s| {
        result(
            best_fit(s, [w, h], rotate)
                .map(|(i, r)| [i as f64, u8::from(r) as f64])
                .into_iter()
                .flatten(),
        )
    })
}
#[no_mangle]
pub extern "C" fn split(
    x: f64,
    y: f64,
    w: f64,
    h: f64,
    pw: f64,
    ph: f64,
    kerf: f64,
    rule: u32,
) -> usize {
    result(
        split_guillotine([x, y, w, h], [pw, ph], kerf, rule)
            .into_iter()
            .flatten(),
    )
}

#[no_mangle]
pub extern "C" fn reserve_points(len: usize) -> *mut f64 {
    POINTS.with_borrow_mut(|p| {
        p.resize(len, 0.0);
        p.as_mut_ptr()
    })
}

fn decode_side(side: u32) -> Option<Side> {
    match side {
        0 => Some(Side::Back),
        1 => Some(Side::Left),
        2 => Some(Side::Right),
        _ => None,
    }
}

#[no_mangle]
pub extern "C" fn compute_wall_rects_mm(
    shape: u32,
    back_span: f64,
    left_span: f64,
    right_span: f64,
    thickness: f64,
) -> usize {
    let shape = match shape {
        0 => RoomShape::Straight,
        1 => RoomShape::LShape,
        2 => RoomShape::UShape,
        _ => return 0,
    };
    let w = compute_wall_rects(shape, back_span, left_span, right_span, thickness);
    let left = w.left.unwrap_or([f64::NAN; 4]);
    let right = w.right.unwrap_or([f64::NAN; 4]);
    result([w.back, left, right].into_iter().flatten())
}

#[no_mangle]
#[allow(clippy::too_many_arguments)]
pub extern "C" fn column_rect_mm(
    side: u32,
    back_span: f64,
    left_span: f64,
    right_span: f64,
    ceiling: f64,
    offset: f64,
    width: f64,
    depth: f64,
    height: f64,
) -> usize {
    let Some(side) = decode_side(side) else {
        return 0;
    };
    result(column_rect_clamped(
        side, back_span, left_span, right_span, ceiling, offset, width, depth, height,
    ))
}

#[no_mangle]
#[allow(clippy::too_many_arguments)]
pub extern "C" fn opening_rect_mm(
    side: u32,
    is_door: u32,
    back_span: f64,
    left_span: f64,
    right_span: f64,
    ceiling: f64,
    offset: f64,
    width: f64,
    sill: f64,
    height: f64,
) -> usize {
    let Some(side) = decode_side(side) else {
        return 0;
    };
    result(opening_rect_clamped(
        side,
        is_door != 0,
        back_span,
        left_span,
        right_span,
        ceiling,
        offset,
        width,
        sill,
        height,
    ))
}

#[no_mangle]
pub extern "C" fn solve_corner_triangle_mm(a_mm: f64, b_mm: f64, diag_mm: f64) -> usize {
    result(
        solve_corner_triangle(a_mm, b_mm, diag_mm)
            .into_iter()
            .flatten(),
    )
}

#[no_mangle]
pub extern "C" fn extrude_rect_m(
    x: f64,
    y: f64,
    w: f64,
    h: f64,
    bottom_mm: f64,
    height_mm: f64,
) -> usize {
    result(extrude_rect_meters([x, y, w, h], bottom_mm, height_mm))
}

#[no_mangle]
pub extern "C" fn best_snap_target(
    raw_x: f64,
    raw_y: f64,
    count: usize,
    tolerance_mm: f64,
) -> usize {
    let Some(needed) = count.checked_mul(3) else {
        return 0;
    };
    POINTS.with_borrow(|buf| {
        if buf.len() < needed {
            return 0;
        }
        let mut targets = Vec::with_capacity(count);
        for chunk in buf[..needed].chunks_exact(3) {
            let k = chunk[2];
            let kind = if k.is_finite() && (0.0..=3.0).contains(&k) && k.fract() == 0.0 {
                k as u8
            } else {
                255
            };
            targets.push(([chunk[0], chunk[1]], kind));
        }
        result(
            find_best_snap([raw_x, raw_y], &targets, tolerance_mm)
                .map(|(idx, pt, kind)| [idx as f64, pt[0], pt[1], kind as f64])
                .into_iter()
                .flatten(),
        )
    })
}

#[no_mangle]
pub extern "C" fn offset_polyline_mm(
    count: usize,
    closed: u32,
    distance_mm: f64,
    ref_x: f64,
    ref_y: f64,
) -> usize {
    let Some(needed) = count.checked_mul(2) else {
        return 0;
    };
    POINTS.with_borrow(|buf| {
        if buf.len() < needed {
            return 0;
        }
        let pts: Vec<Point> = buf[..needed]
            .chunks_exact(2)
            .map(|c| [c[0], c[1]])
            .collect();
        result(
            offset_polyline(&pts, closed != 0, distance_mm, [ref_x, ref_y])
                .into_iter()
                .flatten()
                .flatten(),
        )
    })
}

#[no_mangle]
pub extern "C" fn check_rect_overlaps(unit_count: usize, col_count: usize) -> usize {
    let Some(total) = unit_count.checked_add(col_count) else {
        return 0;
    };
    let Some(needed) = total.checked_mul(4) else {
        return 0;
    };
    POINTS.with_borrow(|buf| {
        if buf.len() < needed {
            return 0;
        }
        let unit_end = unit_count * 4;
        let units: Vec<Rect> = buf[..unit_end]
            .chunks_exact(4)
            .map(|c| [c[0], c[1], c[2], c[3]])
            .collect();
        let cols: Vec<Rect> = buf[unit_end..needed]
            .chunks_exact(4)
            .map(|c| [c[0], c[1], c[2], c[3]])
            .collect();
        result(
            find_rect_overlaps(&units, &cols)
                .into_iter()
                .flat_map(|[ui, ci]| [ui as f64, ci as f64]),
        )
    })
}
