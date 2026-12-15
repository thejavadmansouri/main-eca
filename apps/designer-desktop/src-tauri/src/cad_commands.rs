use kardo_cad_core::export::{dxf_arc, dxf_circle, dxf_lwpolyline, gcode_linear_contour};
use kardo_cad_core::{
    arc_through, best_fit, split_guillotine, wall_outline, Point, Rect, DEFAULT_WALL_THICKNESS,
};
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;
use std::fmt::Write;

// ---------------------------------------------------------------------------
// Native Guillotine Nesting
// ---------------------------------------------------------------------------

#[derive(Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct NestPartInput {
    pub id: String,
    pub width: f64,
    pub height: f64,
    #[serde(default = "default_count")]
    pub count: usize,
    #[serde(default = "default_true")]
    pub allow_rotation: bool,
}

fn default_count() -> usize {
    1
}
fn default_true() -> bool {
    true
}

#[derive(Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct NestSheetsRequest {
    pub sheet_width: f64,
    pub sheet_height: f64,
    #[serde(default = "default_kerf")]
    pub kerf: f64,
    #[serde(default = "default_trim")]
    pub trim: f64,
    #[serde(default = "default_split_rule")]
    pub split_rule: String,
    #[serde(default)]
    pub parts: Vec<NestPartInput>,
}

fn default_kerf() -> f64 {
    4.0
}
fn default_trim() -> f64 {
    10.0
}
fn default_split_rule() -> String {
    "shorterAxis".to_string()
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PlacedPart {
    pub id: String,
    pub copy_index: usize,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    pub rotated: bool,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct NestedSheet {
    pub index: usize,
    pub sheet_width: f64,
    pub sheet_height: f64,
    pub placed: Vec<PlacedPart>,
    pub utilization_pct: f64,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct UnplacedPart {
    pub id: String,
    pub copy_index: usize,
    pub width: f64,
    pub height: f64,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct NestSheetsResponse {
    pub sheets: Vec<NestedSheet>,
    pub unplaced: Vec<UnplacedPart>,
    pub utilization_pct: f64,
}

struct OpenSheet {
    free_rects: Vec<Rect>,
    placed: Vec<PlacedPart>,
    placed_area: f64,
}

pub fn native_nest_sheets_core(req: &NestSheetsRequest) -> NestSheetsResponse {
    let sheet_w = if req.sheet_width.is_finite() && req.sheet_width > 0.0 {
        req.sheet_width
    } else {
        2440.0
    };
    let sheet_h = if req.sheet_height.is_finite() && req.sheet_height > 0.0 {
        req.sheet_height
    } else {
        1220.0
    };
    let kerf = if req.kerf.is_finite() && req.kerf >= 0.0 {
        req.kerf
    } else {
        4.0
    };
    let trim = if req.trim.is_finite() && req.trim >= 0.0 {
        req.trim
    } else {
        10.0
    };
    let rule_id = match req.split_rule.as_str() {
        "shorterAxis" => 0,
        "longerAxis" => 1,
        _ => 2,
    };

    let usable_w = (sheet_w - 2.0 * trim).max(0.0);
    let usable_h = (sheet_h - 2.0 * trim).max(0.0);

    let mut expanded: Vec<(String, usize, f64, f64, bool)> = Vec::new();
    for part in &req.parts {
        let copies = part.count.max(1);
        for copy_idx in 0..copies {
            expanded.push((
                part.id.clone(),
                copy_idx,
                part.width,
                part.height,
                part.allow_rotation,
            ));
        }
    }
    // Place largest-area parts first for deterministic high utilization.
    expanded.sort_by(|a, b| {
        let area_a = if a.2.is_finite() && a.3.is_finite() { a.2 * a.3 } else { 0.0 };
        let area_b = if b.2.is_finite() && b.3.is_finite() { b.2 * b.3 } else { 0.0 };
        area_b
            .partial_cmp(&area_a)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| a.0.cmp(&b.0))
            .then_with(|| a.1.cmp(&b.1))
    });

    let mut open_sheets: Vec<OpenSheet> = Vec::new();
    let mut unplaced: Vec<UnplacedPart> = Vec::new();

    for (id, copy_index, w, h, allow_rot) in expanded {
        if !w.is_finite() || !h.is_finite() || w <= 0.0 || h <= 0.0 || usable_w <= 0.0 || usable_h <= 0.0 {
            unplaced.push(UnplacedPart {
                id,
                copy_index,
                width: w,
                height: h,
            });
            continue;
        }

        let mut target: Option<(usize, usize, bool)> = None;
        for (s_idx, sheet) in open_sheets.iter().enumerate() {
            let dims: Vec<[f64; 2]> = sheet.free_rects.iter().map(|r| [r[2], r[3]]).collect();
            if let Some((rect_idx, rotated)) = best_fit(&dims, [w, h], allow_rot) {
                target = Some((s_idx, rect_idx, rotated));
                break;
            }
        }

        if target.is_none() {
            if let Some((_, rotated)) = best_fit(&[[usable_w, usable_h]], [w, h], allow_rot) {
                let s_idx = open_sheets.len();
                open_sheets.push(OpenSheet {
                    free_rects: vec![[trim, trim, usable_w, usable_h]],
                    placed: Vec::new(),
                    placed_area: 0.0,
                });
                target = Some((s_idx, 0, rotated));
            }
        }

        match target {
            Some((s_idx, rect_idx, rotated)) => {
                let sheet = &mut open_sheets[s_idx];
                let rect = sheet.free_rects.swap_remove(rect_idx);
                let (pw, ph) = if rotated { (h, w) } else { (w, h) };
                sheet.placed.push(PlacedPart {
                    id,
                    copy_index,
                    x: rect[0],
                    y: rect[1],
                    width: pw,
                    height: ph,
                    rotated,
                });
                sheet.placed_area += pw * ph;
                let splits = split_guillotine(rect, [pw, ph], kerf, rule_id);
                sheet.free_rects.extend(splits);
            }
            None => {
                unplaced.push(UnplacedPart {
                    id,
                    copy_index,
                    width: w,
                    height: h,
                });
            }
        }
    }

    let sheet_area = sheet_w * sheet_h;
    let mut total_placed_area = 0.0;
    let sheets: Vec<NestedSheet> = open_sheets
        .into_iter()
        .enumerate()
        .map(|(index, s)| {
            total_placed_area += s.placed_area;
            let util = if sheet_area > 0.0 {
                (s.placed_area / sheet_area) * 100.0
            } else {
                0.0
            };
            NestedSheet {
                index,
                sheet_width: sheet_w,
                sheet_height: sheet_h,
                placed: s.placed,
                utilization_pct: (util * 100.0).round() / 100.0,
            }
        })
        .collect();

    let total_sheet_area = sheet_area * (sheets.len() as f64);
    let utilization_pct = if total_sheet_area > 0.0 {
        ((total_placed_area / total_sheet_area) * 100.0 * 100.0).round() / 100.0
    } else {
        0.0
    };

    NestSheetsResponse {
        sheets,
        unplaced,
        utilization_pct,
    }
}

// ---------------------------------------------------------------------------
// Native AC1021 DXF Document Export
// ---------------------------------------------------------------------------

#[derive(Deserialize, Clone, Debug)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum DxfEntityInput {
    Arc {
        #[serde(default)]
        layer: Option<String>,
        #[serde(default)]
        cx: Option<f64>,
        #[serde(default)]
        cy: Option<f64>,
        #[serde(default)]
        radius: Option<f64>,
        #[serde(default, rename = "startDeg")]
        start_deg: Option<f64>,
        #[serde(default, rename = "endDeg")]
        end_deg: Option<f64>,
        #[serde(default)]
        x1: Option<f64>,
        #[serde(default)]
        y1: Option<f64>,
        #[serde(default)]
        mx: Option<f64>,
        #[serde(default)]
        my: Option<f64>,
        #[serde(default)]
        x2: Option<f64>,
        #[serde(default)]
        y2: Option<f64>,
    },
    Polyline {
        #[serde(default)]
        layer: Option<String>,
        points: Vec<Point>,
        #[serde(default)]
        closed: bool,
    },
    Wall {
        #[serde(default)]
        layer: Option<String>,
        x1: f64,
        y1: f64,
        x2: f64,
        y2: f64,
        #[serde(default, rename = "thicknessMm")]
        thickness_mm: Option<f64>,
    },
    Rect {
        #[serde(default)]
        layer: Option<String>,
        x: f64,
        y: f64,
        width: f64,
        height: f64,
    },
    Circle {
        #[serde(default)]
        layer: Option<String>,
        cx: f64,
        cy: f64,
        #[serde(alias = "r")]
        radius: f64,
    },
    Line {
        #[serde(default)]
        layer: Option<String>,
        x1: f64,
        y1: f64,
        x2: f64,
        y2: f64,
    },
}

#[derive(Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ExportDxfRequest {
    #[serde(default)]
    pub entities: Vec<DxfEntityInput>,
    #[serde(default = "default_dxf_layer")]
    pub default_layer: String,
}

fn default_dxf_layer() -> String {
    "CAD_PANELS".to_string()
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ExportDxfResponse {
    pub dxf: String,
    pub entity_count: usize,
}

pub fn native_build_dxf_document(req: &ExportDxfRequest) -> ExportDxfResponse {
    let fallback_layer = if req.default_layer.trim().is_empty() {
        "CAD_PANELS"
    } else {
        req.default_layer.trim()
    };

    let mut layers: BTreeSet<String> = BTreeSet::new();
    layers.insert(fallback_layer.to_string());
    let mut entities_body = String::new();
    let mut entity_count = 0usize;

    for ent in &req.entities {
        let snippet = match ent {
            DxfEntityInput::Arc {
                layer,
                cx,
                cy,
                radius,
                start_deg,
                end_deg,
                x1,
                y1,
                mx,
                my,
                x2,
                y2,
            } => {
                let lyr = layer.as_deref().unwrap_or(fallback_layer);
                layers.insert(lyr.to_string());
                if let (Some(cx), Some(cy), Some(r), Some(s), Some(e)) =
                    (cx, cy, radius, start_deg, end_deg)
                {
                    dxf_arc(lyr, *cx, *cy, *r, *s, *e)
                } else if let (Some(x1), Some(y1), Some(mx), Some(my), Some(x2), Some(y2)) =
                    (x1, y1, mx, my, x2, y2)
                {
                    match arc_through([*x1, *y1], [*mx, *my], [*x2, *y2]) {
                        Some([acx, acy, r, start_rad, sweep_rad]) => {
                            let s_deg = start_rad.to_degrees();
                            let e_deg = (start_rad + sweep_rad).to_degrees();
                            if sweep_rad >= 0.0 {
                                dxf_arc(lyr, acx, acy, r, s_deg, e_deg)
                            } else {
                                dxf_arc(lyr, acx, acy, r, e_deg, s_deg)
                            }
                        }
                        None => dxf_lwpolyline(lyr, &[[*x1, *y1], [*x2, *y2]], false),
                    }
                } else {
                    String::new()
                }
            }
            DxfEntityInput::Polyline {
                layer,
                points,
                closed,
            } => {
                let lyr = layer.as_deref().unwrap_or(fallback_layer);
                layers.insert(lyr.to_string());
                dxf_lwpolyline(lyr, points, *closed)
            }
            DxfEntityInput::Wall {
                layer,
                x1,
                y1,
                x2,
                y2,
                thickness_mm,
            } => {
                let lyr = layer.as_deref().unwrap_or("CAD_WALLS");
                layers.insert(lyr.to_string());
                let t = thickness_mm
                    .filter(|v| v.is_finite() && *v > 0.0)
                    .unwrap_or(DEFAULT_WALL_THICKNESS);
                match wall_outline([*x1, *y1], [*x2, *y2], t) {
                    Some(poly) => dxf_lwpolyline(lyr, &poly, true),
                    None => String::new(),
                }
            }
            DxfEntityInput::Rect {
                layer,
                x,
                y,
                width,
                height,
            } => {
                let lyr = layer.as_deref().unwrap_or(fallback_layer);
                layers.insert(lyr.to_string());
                if *width > 0.0 && *height > 0.0 {
                    let corners = [
                        [*x, *y],
                        [*x + *width, *y],
                        [*x + *width, *y + *height],
                        [*x, *y + *height],
                    ];
                    dxf_lwpolyline(lyr, &corners, true)
                } else {
                    String::new()
                }
            }
            DxfEntityInput::Circle {
                layer,
                cx,
                cy,
                radius,
            } => {
                let lyr = layer.as_deref().unwrap_or(fallback_layer);
                layers.insert(lyr.to_string());
                dxf_circle(lyr, *cx, *cy, *radius)
            }
            DxfEntityInput::Line {
                layer,
                x1,
                y1,
                x2,
                y2,
            } => {
                let lyr = layer.as_deref().unwrap_or(fallback_layer);
                layers.insert(lyr.to_string());
                dxf_lwpolyline(lyr, &[[*x1, *y1], [*x2, *y2]], false)
            }
        };

        if !snippet.is_empty() {
            entities_body.push_str(&snippet);
            entity_count += 1;
        }
    }

    let mut doc = String::new();
    doc.push_str("0\nSECTION\n2\nHEADER\n9\n$ACADVER\n1\nAC1021\n9\n$INSUNITS\n70\n4\n0\nENDSEC\n");
    doc.push_str("0\nSECTION\n2\nTABLES\n0\nTABLE\n2\nLAYER\n");
    let _ = writeln!(doc, "70\n{}", layers.len());
    for lyr in &layers {
        let _ = write!(
            doc,
            "0\nLAYER\n100\nAcDbSymbolTableRecord\n100\nAcDbLayerTableRecord\n2\n{lyr}\n70\n0\n62\n7\n6\nCONTINUOUS\n"
        );
    }
    doc.push_str("0\nENDTAB\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n");
    doc.push_str(&entities_body);
    doc.push_str("0\nENDSEC\n0\nEOF\n");

    ExportDxfResponse {
        dxf: doc,
        entity_count,
    }
}

// ---------------------------------------------------------------------------
// Native CNC G-Code Program Export
// ---------------------------------------------------------------------------

#[derive(Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct GcodeContourInput {
    pub points: Vec<Point>,
    #[serde(default = "default_true")]
    pub closed: bool,
}

#[derive(Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ExportGcodeRequest {
    #[serde(default)]
    pub contours: Vec<GcodeContourInput>,
    #[serde(default = "default_cut_depth")]
    pub cut_depth_mm: f64,
    #[serde(default = "default_safe_z")]
    pub safe_z_mm: f64,
    #[serde(default = "default_feed_xy")]
    pub feed_xy: f64,
    #[serde(default = "default_feed_z")]
    pub feed_z: f64,
    #[serde(default = "default_spindle")]
    pub spindle_rpm: u32,
}

fn default_cut_depth() -> f64 {
    18.0
}
fn default_safe_z() -> f64 {
    15.0
}
fn default_feed_xy() -> f64 {
    2400.0
}
fn default_feed_z() -> f64 {
    600.0
}
fn default_spindle() -> u32 {
    18000
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ExportGcodeResponse {
    pub gcode: String,
    pub line_count: usize,
}

pub fn native_build_gcode_program(req: &ExportGcodeRequest) -> ExportGcodeResponse {
    let cut_depth = if req.cut_depth_mm.is_finite() && req.cut_depth_mm > 0.0 {
        req.cut_depth_mm
    } else {
        18.0
    };
    let safe_z = if req.safe_z_mm.is_finite() && req.safe_z_mm > 0.0 {
        req.safe_z_mm
    } else {
        15.0
    };
    let feed_xy = if req.feed_xy.is_finite() && req.feed_xy > 0.0 {
        req.feed_xy
    } else {
        2400.0
    };
    let feed_z = if req.feed_z.is_finite() && req.feed_z > 0.0 {
        req.feed_z
    } else {
        600.0
    };
    let rpm = if req.spindle_rpm > 0 {
        req.spindle_rpm
    } else {
        18000
    };

    let mut out = String::new();
    out.push_str("%\n");
    out.push_str("(Kardo Design Native CNC Program)\n");
    out.push_str("G21\n");
    out.push_str("G90\n");
    out.push_str("G17\n");
    let _ = writeln!(out, "M3 S{rpm}");

    for (idx, contour) in req.contours.iter().enumerate() {
        let block = gcode_linear_contour(
            &contour.points,
            cut_depth,
            safe_z,
            feed_xy,
            feed_z,
            contour.closed,
        );
        if !block.is_empty() {
            let _ = writeln!(out, "(Contour {})", idx + 1);
            out.push_str(&block);
        }
    }

    out.push_str("M5\n");
    out.push_str("M30\n");
    out.push_str("%\n");

    let line_count = out.lines().count();
    ExportGcodeResponse {
        gcode: out,
        line_count,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::dialog::write_utf8_atomic;

    #[test]
    fn nest_multi_part_zero_overlap_rotation_and_kerf() {
        let req = NestSheetsRequest {
            sheet_width: 2440.0,
            sheet_height: 1220.0,
            kerf: 4.0,
            trim: 10.0,
            split_rule: "shorterAxis".to_string(),
            parts: vec![
                NestPartInput {
                    id: "side_panel".to_string(),
                    width: 720.0,
                    height: 560.0,
                    count: 4,
                    allow_rotation: true,
                },
                NestPartInput {
                    id: "shelf".to_string(),
                    width: 800.0,
                    height: 500.0,
                    count: 3,
                    allow_rotation: false,
                },
                NestPartInput {
                    id: "too_large".to_string(),
                    width: 3000.0,
                    height: 1500.0,
                    count: 1,
                    allow_rotation: true,
                },
            ],
        };

        let res = native_nest_sheets_core(&req);
        assert!(!res.sheets.is_empty());
        assert_eq!(res.unplaced.len(), 1);
        assert_eq!(res.unplaced[0].id, "too_large");
        assert!(res.utilization_pct > 0.0 && res.utilization_pct <= 100.0);

        let total_placed: usize = res.sheets.iter().map(|s| s.placed.len()).sum();
        assert_eq!(total_placed, 7);

        // Verify zero overlaps and sheet-trim bounds on every sheet
        for sheet in &res.sheets {
            for (i, a) in sheet.placed.iter().enumerate() {
                assert!(a.x >= 10.0 - 1e-6 && a.y >= 10.0 - 1e-6);
                assert!(a.x + a.width <= 2430.0 + 1e-6);
                assert!(a.y + a.height <= 1210.0 + 1e-6);
                if a.id == "shelf" {
                    assert!(!a.rotated, "grain-locked part must not rotate");
                }
                for b in &sheet.placed[i + 1..] {
                    let ox = (a.x + a.width).min(b.x + b.width) - a.x.max(b.x);
                    let oy = (a.y + a.height).min(b.y + b.height) - a.y.max(b.y);
                    assert!(
                        ox <= 1e-6 || oy <= 1e-6,
                        "parts {} and {} overlap by ({ox}, {oy})",
                        a.id,
                        b.id
                    );
                }
            }
        }
    }

    #[test]
    fn dxf_document_ac1021_arc_wall_polyline_circle_and_eof() {
        let req = ExportDxfRequest {
            default_layer: "CAD_PANELS".to_string(),
            entities: vec![
                DxfEntityInput::Arc {
                    layer: Some("CAD_ARCS".to_string()),
                    cx: Some(100.0),
                    cy: Some(200.0),
                    radius: Some(75.0),
                    start_deg: Some(0.0),
                    end_deg: Some(180.0),
                    x1: None,
                    y1: None,
                    mx: None,
                    my: None,
                    x2: None,
                    y2: None,
                },
                DxfEntityInput::Wall {
                    layer: None,
                    x1: 0.0,
                    y1: -320.0,
                    x2: 2000.0,
                    y2: -320.0,
                    thickness_mm: Some(40.0),
                },
                DxfEntityInput::Polyline {
                    layer: Some("CAD_PANELS".to_string()),
                    points: vec![[0.0, 0.0], [600.0, 0.0], [600.0, 560.0], [0.0, 560.0]],
                    closed: true,
                },
                DxfEntityInput::Circle {
                    layer: Some("CAD_DRILL".to_string()),
                    cx: 50.0,
                    cy: 50.0,
                    radius: 17.5,
                },
            ],
        };

        let res = native_build_dxf_document(&req);
        assert_eq!(res.entity_count, 4);
        assert!(res.dxf.contains("0\nSECTION\n2\nHEADER\n9\n$ACADVER\n1\nAC1021\n"));
        assert!(res.dxf.contains("0\nARC\n100\nAcDbEntity\n8\nCAD_ARCS\n"));
        assert!(res.dxf.contains("0\nLWPOLYLINE\n100\nAcDbEntity\n8\nCAD_WALLS\n"));
        assert!(res.dxf.contains("0\nLWPOLYLINE\n100\nAcDbEntity\n8\nCAD_PANELS\n"));
        assert!(res.dxf.contains("0\nCIRCLE\n100\nAcDbEntity\n8\nCAD_DRILL\n"));
        assert!(res.dxf.ends_with("0\nENDSEC\n0\nEOF\n"));
    }

    #[test]
    fn gcode_program_contains_header_contour_and_footer() {
        let req = ExportGcodeRequest {
            contours: vec![GcodeContourInput {
                points: vec![[0.0, 0.0], [600.0, 0.0], [600.0, 400.0], [0.0, 400.0]],
                closed: true,
            }],
            cut_depth_mm: 18.0,
            safe_z_mm: 15.0,
            feed_xy: 2400.0,
            feed_z: 600.0,
            spindle_rpm: 18000,
        };
        let res = native_build_gcode_program(&req);
        assert!(res.line_count >= 12);
        assert!(res.gcode.contains("G21\nG90\nG17\nM3 S18000\n"));
        assert!(res.gcode.contains("G1 Z-18 F600\n"));
        assert!(res.gcode.contains("G1 X600 Y400 F2400\n"));
        assert!(res.gcode.contains("M5\nM30\n%\n"));
    }

    #[test]
    fn atomic_utf8_write_roundtrip_and_overwrite() {
        let dir = std::env::temp_dir().join(format!("kardo_designer_test_{}", std::process::id()));
        let file = dir.join("project.json");
        let v1 = r#"{"schema":"kardo.project","version":2,"title":"پروژه اول"}"#;
        let v2 = r#"{"schema":"kardo.project","version":2,"title":"پروژه دوم"}"#;

        write_utf8_atomic(&file, v1).expect("first atomic write");
        assert_eq!(std::fs::read_to_string(&file).unwrap(), v1);

        write_utf8_atomic(&file, v2).expect("overwrite atomic write");
        assert_eq!(std::fs::read_to_string(&file).unwrap(), v2);

        let _ = std::fs::remove_dir_all(&dir);
    }
}
