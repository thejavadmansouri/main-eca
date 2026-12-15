//! Room wall, column, opening, skewed-wall, and 3D extrusion geometry (mm -> m).
use crate::{fit_interval, wall_outline, wall_rect, Point, Rect, Side, DEFAULT_WALL_THICKNESS, INNER_Y};

pub const MM_TO_M: f64 = 0.001;
pub const MIN_COLUMN_DIM_MM: f64 = 50.0;
pub const MIN_COLUMN_HEIGHT_MM: f64 = 100.0;

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum RoomShape {
    Straight = 0,
    LShape = 1,
    UShape = 2,
}

#[derive(Clone, Copy, PartialEq, Debug)]
pub struct WallRects {
    pub back: Rect,
    pub left: Option<Rect>,
    pub right: Option<Rect>,
    pub wall_thickness_mm: f64,
    pub inner_y: f64,
}

fn sanitize_span(span: f64, fallback: f64) -> f64 {
    if span.is_finite() && span != 0.0 {
        span.max(600.0)
    } else {
        fallback
    }
}

/// Non-overlapping room wall rectangles measured from inside corner to end edge.
pub fn compute_wall_rects(
    shape: RoomShape,
    back_span_mm: f64,
    left_span_mm: f64,
    right_span_mm: f64,
    thickness_mm: f64,
) -> WallRects {
    let t = if thickness_mm.is_finite() && thickness_mm > 0.0 {
        thickness_mm
    } else {
        DEFAULT_WALL_THICKNESS
    };
    let back_span = sanitize_span(back_span_mm, 4200.0);
    let left_span = sanitize_span(left_span_mm, 2800.0);
    let right_span = sanitize_span(right_span_mm, 2800.0);
    let half = back_span / 2.0;
    let has_left = shape != RoomShape::Straight;
    let has_right = shape == RoomShape::UShape;

    let left_ext = if has_left { t } else { 0.0 };
    let right_ext = if has_right { t } else { 0.0 };
    let back = [
        -half - left_ext,
        INNER_Y - t,
        back_span + left_ext + right_ext,
        t,
    ];
    let left = has_left.then_some([-half - t, INNER_Y, t, left_span]);
    let right = has_right.then_some([half, INNER_Y, t, right_span]);

    WallRects {
        back,
        left,
        right,
        wall_thickness_mm: t,
        inner_y: INNER_Y,
    }
}

/// Clamped column dimensions and flush 2D plan rectangle:
/// `[fitted_offset, fitted_width, fitted_depth, height_mm, x, y, w, h]`.
#[allow(clippy::too_many_arguments)]
pub fn column_rect_clamped(
    side: Side,
    back_span_mm: f64,
    left_span_mm: f64,
    right_span_mm: f64,
    ceiling_mm: f64,
    offset_mm: f64,
    width_mm: f64,
    depth_mm: f64,
    height_mm: f64,
) -> [f64; 8] {
    let back_span = sanitize_span(back_span_mm, 4200.0);
    let left_span = sanitize_span(left_span_mm, 2800.0);
    let right_span = sanitize_span(right_span_mm, 2800.0);
    let span = match side {
        Side::Back => back_span,
        Side::Left => left_span,
        Side::Right => right_span,
    };
    let ceiling = if ceiling_mm.is_finite() && ceiling_mm > 0.0 {
        ceiling_mm.max(MIN_COLUMN_HEIGHT_MM)
    } else {
        2800.0
    };

    let req_width = if width_mm.is_finite() { width_mm } else { 350.0 };
    let min_width = req_width.max(MIN_COLUMN_DIM_MM);

    let req_depth = if depth_mm.is_finite() { depth_mm } else { 350.0 };
    let max_depth = match side {
        Side::Back => left_span.max(right_span),
        Side::Left | Side::Right => back_span,
    };
    let fitted_depth = req_depth.max(MIN_COLUMN_DIM_MM).min(max_depth);

    let req_offset = if offset_mm.is_finite() { offset_mm } else { 0.0 };
    let [fitted_offset, fitted_width] = fit_interval(req_offset, min_width, span);
    let [x, y, w, h] = wall_rect(side, back_span, fitted_offset, fitted_width, fitted_depth);

    let base_height = if height_mm.is_finite() && height_mm > 0.0 {
        height_mm
    } else {
        ceiling
    };
    let final_height = base_height.max(MIN_COLUMN_HEIGHT_MM).min(ceiling);

    [
        fitted_offset,
        fitted_width,
        fitted_depth,
        final_height,
        x,
        y,
        w,
        h,
    ]
}

/// Clamped opening (door/window) bounds and 2D rect strictly inside wall thickness:
/// `[fitted_offset, fitted_width, bottom_mm, height_mm, x, y, w, h]`.
#[allow(clippy::too_many_arguments)]
pub fn opening_rect_clamped(
    side: Side,
    is_door: bool,
    back_span_mm: f64,
    left_span_mm: f64,
    right_span_mm: f64,
    ceiling_mm: f64,
    offset_mm: f64,
    width_mm: f64,
    sill_mm: f64,
    height_mm: f64,
) -> [f64; 8] {
    let back_span = sanitize_span(back_span_mm, 4200.0);
    let left_span = sanitize_span(left_span_mm, 2800.0);
    let right_span = sanitize_span(right_span_mm, 2800.0);
    let span = match side {
        Side::Back => back_span,
        Side::Left => left_span,
        Side::Right => right_span,
    };
    let ceiling = if ceiling_mm.is_finite() && ceiling_mm > 0.0 {
        ceiling_mm.max(100.0)
    } else {
        2800.0
    };

    let req_width = if width_mm.is_finite() && width_mm > 0.0 {
        width_mm.max(50.0)
    } else {
        1000.0
    };
    let req_offset = if offset_mm.is_finite() { offset_mm } else { 0.0 };
    let [fitted_offset, fitted_width] = fit_interval(req_offset, req_width, span);
    let [x, y, w, h] = wall_rect(
        side,
        back_span,
        fitted_offset,
        fitted_width,
        -DEFAULT_WALL_THICKNESS,
    );

    let bottom_mm = if is_door {
        0.0
    } else if sill_mm.is_finite() {
        sill_mm.max(0.0)
    } else {
        1100.0
    };

    let default_height = if is_door { 2100.0 } else { 1100.0 };
    let base_height = if height_mm.is_finite() && height_mm > 0.0 {
        height_mm
    } else {
        default_height
    };
    let max_height = (ceiling - bottom_mm).max(100.0);
    let final_height = base_height.max(100.0).min(max_height);

    [
        fitted_offset,
        fitted_width,
        bottom_mm,
        final_height,
        x,
        y,
        w,
        h,
    ]
}

/// Solve a 3-point out-of-square corner triangle (قناسی) using the law of cosines.
/// Returns `[angle_rad, angle_deg, angle_deg - 90.0, b_mm * cos(angle), b_mm * sin(angle)]`.
pub fn solve_corner_triangle(a_mm: f64, b_mm: f64, diag_mm: f64) -> Option<[f64; 5]> {
    if ![a_mm, b_mm, diag_mm]
        .into_iter()
        .all(|v| v.is_finite() && v > 0.0)
    {
        return None;
    }
    if a_mm + b_mm <= diag_mm || a_mm + diag_mm <= b_mm || b_mm + diag_mm <= a_mm {
        return None;
    }
    let cos_val = ((a_mm * a_mm + b_mm * b_mm - diag_mm * diag_mm) / (2.0 * a_mm * b_mm))
        .clamp(-1.0, 1.0);
    let angle_rad = cos_val.acos();
    let angle_deg = angle_rad.to_degrees();
    Some([
        angle_rad,
        angle_deg,
        angle_deg - 90.0,
        b_mm * angle_rad.cos(),
        b_mm * angle_rad.sin(),
    ])
}

/// Polygon of an angled/free wall starting at `origin` with given length, angle, and thickness.
pub fn skew_wall_polygon(
    origin: Point,
    length_mm: f64,
    angle_rad: f64,
    thickness_mm: f64,
) -> Option<[Point; 4]> {
    if !origin[0].is_finite()
        || !origin[1].is_finite()
        || !length_mm.is_finite()
        || length_mm <= 0.0
        || !angle_rad.is_finite()
        || !thickness_mm.is_finite()
    {
        return None;
    }
    let end = [
        origin[0] + length_mm * angle_rad.cos(),
        origin[1] + length_mm * angle_rad.sin(),
    ];
    wall_outline(origin, end, thickness_mm)
}

/// Extrude a 2D plan rectangle (mm) to 3D scene box center and size in metres:
/// `[cx, cy, cz, sx, sy, sz]` where scene Z = plan Y.
pub fn extrude_rect_meters(rect: Rect, bottom_mm: f64, height_mm: f64) -> [f64; 6] {
    let [x, y, w, h] = rect;
    [
        (x + w * 0.5) * MM_TO_M,
        (bottom_mm + height_mm * 0.5) * MM_TO_M,
        (y + h * 0.5) * MM_TO_M,
        w * MM_TO_M,
        height_mm * MM_TO_M,
        h * MM_TO_M,
    ]
}
