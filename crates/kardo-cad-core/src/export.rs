//! Native DXF (ARC, LWPOLYLINE, CIRCLE) and G-Code linear contour emitters.
use crate::Point;
use std::fmt::Write;

fn fmt_num(v: f64) -> String {
    let clean = if v.abs() < 1e-9 { 0.0 } else { v };
    let s = format!("{:.4}", clean);
    let trimmed = s.trim_end_matches('0').trim_end_matches('.');
    if trimmed == "-0" || trimmed.is_empty() {
        "0".to_string()
    } else {
        trimmed.to_string()
    }
}

/// Emit a real DXF `ARC` entity with start/end angles normalized to `[0, 360)`.
pub fn dxf_arc(
    layer: &str,
    cx: f64,
    cy: f64,
    radius: f64,
    start_deg: f64,
    end_deg: f64,
) -> String {
    if ![cx, cy, radius, start_deg, end_deg]
        .into_iter()
        .all(f64::is_finite)
        || radius <= 0.0
    {
        return String::new();
    }
    let start = start_deg.rem_euclid(360.0);
    let end = end_deg.rem_euclid(360.0);
    format!(
        "0\nARC\n100\nAcDbEntity\n8\n{layer}\n100\nAcDbCircle\n10\n{}\n20\n{}\n30\n0\n40\n{}\n100\nAcDbArc\n50\n{}\n51\n{}\n",
        fmt_num(cx),
        fmt_num(cy),
        fmt_num(radius),
        fmt_num(start),
        fmt_num(end),
    )
}

/// Emit a real DXF `LWPOLYLINE` entity (group 90 vertex count, group 70 closed flag).
pub fn dxf_lwpolyline(layer: &str, points: &[Point], closed: bool) -> String {
    if points.len() < 2 || !points.iter().all(|p| p[0].is_finite() && p[1].is_finite()) {
        return String::new();
    }
    let flag = if closed { 1 } else { 0 };
    let mut out = format!(
        "0\nLWPOLYLINE\n100\nAcDbEntity\n8\n{layer}\n100\nAcDbPolyline\n90\n{}\n70\n{flag}\n",
        points.len(),
    );
    for p in points {
        let _ = writeln!(out, "10\n{}\n20\n{}", fmt_num(p[0]), fmt_num(p[1]));
    }
    out
}

/// Emit a real DXF `CIRCLE` entity.
pub fn dxf_circle(layer: &str, cx: f64, cy: f64, radius: f64) -> String {
    if ![cx, cy, radius].into_iter().all(f64::is_finite) || radius <= 0.0 {
        return String::new();
    }
    format!(
        "0\nCIRCLE\n100\nAcDbEntity\n8\n{layer}\n100\nAcDbCircle\n10\n{}\n20\n{}\n30\n0\n40\n{}\n",
        fmt_num(cx),
        fmt_num(cy),
        fmt_num(radius),
    )
}

/// Emit a deterministic G0/G1 linear contour G-Code block (mm).
pub fn gcode_linear_contour(
    points: &[Point],
    cut_depth_mm: f64,
    safe_z_mm: f64,
    feed_xy: f64,
    feed_z: f64,
    closed: bool,
) -> String {
    if points.len() < 2
        || ![cut_depth_mm, safe_z_mm, feed_xy, feed_z]
            .into_iter()
            .all(f64::is_finite)
        || feed_xy <= 0.0
        || feed_z <= 0.0
        || !points.iter().all(|p| p[0].is_finite() && p[1].is_finite())
    {
        return String::new();
    }
    let z_cut = -cut_depth_mm.abs();
    let safe_z = fmt_num(safe_z_mm);
    let f_xy = fmt_num(feed_xy);
    let f_z = fmt_num(feed_z);
    let p0 = points[0];

    let mut out = String::new();
    let _ = writeln!(out, "G0 Z{safe_z}");
    let _ = writeln!(out, "G0 X{} Y{}", fmt_num(p0[0]), fmt_num(p0[1]));
    let _ = writeln!(out, "G1 Z{} F{f_z}", fmt_num(z_cut));
    for p in &points[1..] {
        let _ = writeln!(out, "G1 X{} Y{} F{f_xy}", fmt_num(p[0]), fmt_num(p[1]));
    }
    if closed {
        let _ = writeln!(out, "G1 X{} Y{} F{f_xy}", fmt_num(p0[0]), fmt_num(p0[1]));
    }
    let _ = writeln!(out, "G0 Z{safe_z}");
    out
}
