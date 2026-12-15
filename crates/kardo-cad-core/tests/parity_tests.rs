use kardo_cad_core::*;

const TOL: f64 = 1e-9;

fn approx(a: f64, b: f64, label: &str) {
    assert!(
        (a - b).abs() <= TOL,
        "{label}: expected {b}, got {a} (diff={})",
        (a - b).abs()
    );
}

fn parse_nums(s: &str) -> Vec<f64> {
    s.split(',')
        .map(|tok| tok.trim().parse::<f64>().expect("valid f64"))
        .collect()
}

fn parse_opt_rect(slice: &[&str]) -> Option<Rect> {
    if slice[0] == "none" {
        None
    } else {
        Some([
            slice[0].parse().unwrap(),
            slice[1].parse().unwrap(),
            slice[2].parse().unwrap(),
            slice[3].parse().unwrap(),
        ])
    }
}

fn decode_side(id: usize) -> Side {
    match id {
        0 => Side::Back,
        1 => Side::Left,
        2 => Side::Right,
        _ => panic!("invalid side id {id}"),
    }
}

fn decode_shape(id: usize) -> RoomShape {
    match id {
        0 => RoomShape::Straight,
        1 => RoomShape::LShape,
        2 => RoomShape::UShape,
        _ => panic!("invalid shape id {id}"),
    }
}

#[test]
fn parity_vectors_tsv_all_match() {
    let raw = include_str!("parity_vectors.tsv");
    let mut ran = 0usize;

    for (line_no, line) in raw.lines().enumerate() {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            continue;
        }
        let cols: Vec<&str> = trimmed.split('\t').collect();
        assert_eq!(cols.len(), 4, "line {}: expected 4 tab columns", line_no + 1);
        let (op, name, inp, exp) = (cols[0], cols[1], cols[2], cols[3]);
        let ctx = format!("{op}/{name} (line {})", line_no + 1);

        match op {
            "WALLS" => {
                let v = parse_nums(inp);
                let got = compute_wall_rects(decode_shape(v[0] as usize), v[1], v[2], v[3], v[4]);
                let toks: Vec<&str> = exp.split(',').collect();
                assert_eq!(toks.len(), 12, "{ctx}");
                let exp_back = parse_opt_rect(&toks[0..4]).unwrap();
                let exp_left = parse_opt_rect(&toks[4..8]);
                let exp_right = parse_opt_rect(&toks[8..12]);
                for i in 0..4 {
                    approx(got.back[i], exp_back[i], &format!("{ctx} back[{i}]"));
                }
                assert_eq!(got.left.is_some(), exp_left.is_some(), "{ctx} left presence");
                if let (Some(gl), Some(el)) = (got.left, exp_left) {
                    for i in 0..4 {
                        approx(gl[i], el[i], &format!("{ctx} left[{i}]"));
                    }
                }
                assert_eq!(got.right.is_some(), exp_right.is_some(), "{ctx} right presence");
                if let (Some(gr), Some(er)) = (got.right, exp_right) {
                    for i in 0..4 {
                        approx(gr[i], er[i], &format!("{ctx} right[{i}]"));
                    }
                }
            }
            "COLUMN" => {
                let v = parse_nums(inp);
                let got = column_rect_clamped(
                    decode_side(v[0] as usize),
                    v[1], v[2], v[3], v[4], v[5], v[6], v[7], v[8],
                );
                let e = parse_nums(exp);
                for i in 0..8 {
                    approx(got[i], e[i], &format!("{ctx}[{i}]"));
                }
            }
            "OPENING" => {
                let v = parse_nums(inp);
                let got = opening_rect_clamped(
                    decode_side(v[0] as usize),
                    v[1] != 0.0,
                    v[2], v[3], v[4], v[5], v[6], v[7], v[8], v[9],
                );
                let e = parse_nums(exp);
                for i in 0..8 {
                    approx(got[i], e[i], &format!("{ctx}[{i}]"));
                }
            }
            "TRIANGLE" => {
                let v = parse_nums(inp);
                let got = solve_corner_triangle(v[0], v[1], v[2]);
                if exp == "none" {
                    assert!(got.is_none(), "{ctx}: expected None, got {got:?}");
                } else {
                    let g = got.expect(&format!("{ctx}: expected Some"));
                    let e = parse_nums(exp);
                    for i in 0..5 {
                        approx(g[i], e[i], &format!("{ctx}[{i}]"));
                    }
                }
            }
            "EXTRUDE" => {
                let v = parse_nums(inp);
                let got = extrude_rect_meters([v[0], v[1], v[2], v[3]], v[4], v[5]);
                let e = parse_nums(exp);
                for i in 0..6 {
                    approx(got[i], e[i], &format!("{ctx}[{i}]"));
                }
            }
            "SNAP" => {
                let parts: Vec<&str> = inp.split(';').collect();
                let head = parse_nums(parts[0]);
                let targets: Vec<(Point, u8)> = parts[1..]
                    .iter()
                    .map(|p| {
                        let t = parse_nums(p);
                        ([t[0], t[1]], t[2] as u8)
                    })
                    .collect();
                let got = find_best_snap([head[0], head[1]], &targets, head[2]);
                if exp == "none" {
                    assert!(got.is_none(), "{ctx}: expected None, got {got:?}");
                } else {
                    let (idx, pt, kind) = got.expect(&format!("{ctx}: expected Some"));
                    let e = parse_nums(exp);
                    assert_eq!(idx, e[0] as usize, "{ctx} idx");
                    approx(pt[0], e[1], &format!("{ctx} x"));
                    approx(pt[1], e[2], &format!("{ctx} y"));
                    assert_eq!(kind, e[3] as u8, "{ctx} kind");
                }
            }
            "OFFSET_POLY" => {
                let parts: Vec<&str> = inp.split(';').collect();
                let head = parse_nums(parts[0]);
                let pts: Vec<Point> = parts[1..]
                    .iter()
                    .map(|p| {
                        let c = parse_nums(p);
                        [c[0], c[1]]
                    })
                    .collect();
                let got = offset_polyline(&pts, head[0] != 0.0, head[1], [head[2], head[3]]);
                if exp == "none" {
                    assert!(got.is_none(), "{ctx}: expected None, got {got:?}");
                } else {
                    let g = got.expect(&format!("{ctx}: expected Some"));
                    let e: Vec<Point> = exp
                        .split(';')
                        .map(|p| {
                            let c = parse_nums(p);
                            [c[0], c[1]]
                        })
                        .collect();
                    assert_eq!(g.len(), e.len(), "{ctx} len");
                    for i in 0..g.len() {
                        approx(g[i][0], e[i][0], &format!("{ctx} pt[{i}].x"));
                        approx(g[i][1], e[i][1], &format!("{ctx} pt[{i}].y"));
                    }
                }
            }
            "ARC" => {
                let v = parse_nums(inp);
                let got = arc_through([v[0], v[1]], [v[2], v[3]], [v[4], v[5]]);
                if exp == "none" {
                    assert!(got.is_none(), "{ctx}: expected None");
                } else {
                    let g = got.expect(&format!("{ctx}: expected Some"));
                    let e = parse_nums(exp);
                    for i in 0..5 {
                        approx(g[i], e[i], &format!("{ctx}[{i}]"));
                    }
                }
            }
            "INTERSECT" => {
                let v = parse_nums(inp);
                let got = segment_intersection([v[0], v[1]], [v[2], v[3]], [v[4], v[5]], [v[6], v[7]]);
                if exp == "none" {
                    assert!(got.is_none(), "{ctx}: expected None");
                } else {
                    let g = got.expect(&format!("{ctx}: expected Some"));
                    let e = parse_nums(exp);
                    approx(g[0], e[0], &format!("{ctx}.x"));
                    approx(g[1], e[1], &format!("{ctx}.y"));
                }
            }
            "CURVE_SEGS" => {
                let v = parse_nums(inp);
                let got = curve_segments(v[0], v[1], v[2]);
                let e: usize = exp.parse().unwrap();
                assert_eq!(got, e, "{ctx}");
            }
            "SUBTRACT_RECT" => {
                let parts: Vec<&str> = inp.split(';').collect();
                let a = parse_nums(parts[0]);
                let b = parse_nums(parts[1]);
                let got = subtract_rect([a[0], a[1], a[2], a[3]], [b[0], b[1], b[2], b[3]]);
                if exp == "none" {
                    assert!(got.is_empty(), "{ctx}: expected empty");
                } else {
                    let e: Vec<Rect> = exp
                        .split(';')
                        .map(|r| {
                            let c = parse_nums(r);
                            [c[0], c[1], c[2], c[3]]
                        })
                        .collect();
                    assert_eq!(got.len(), e.len(), "{ctx} len");
                    for i in 0..got.len() {
                        for j in 0..4 {
                            approx(got[i][j], e[i][j], &format!("{ctx} rect[{i}][{j}]"));
                        }
                    }
                }
            }
            "BEST_FIT" => {
                let parts: Vec<&str> = inp.split(';').collect();
                let head = parse_nums(parts[0]);
                let spaces: Vec<[f64; 2]> = parts[1..]
                    .iter()
                    .map(|p| {
                        let c = parse_nums(p);
                        [c[0], c[1]]
                    })
                    .collect();
                let got = best_fit(&spaces, [head[0], head[1]], head[2] != 0.0);
                if exp == "none" {
                    assert!(got.is_none(), "{ctx}: expected None");
                } else {
                    let (idx, rot) = got.expect(&format!("{ctx}: expected Some"));
                    let e = parse_nums(exp);
                    assert_eq!(idx, e[0] as usize, "{ctx} idx");
                    assert_eq!(rot, e[1] != 0.0, "{ctx} rot");
                }
            }
            "SPLIT_GUILL" => {
                let v = parse_nums(inp);
                let got = split_guillotine(
                    [v[0], v[1], v[2], v[3]],
                    [v[4], v[5]],
                    v[6],
                    v[7] as u32,
                );
                if exp == "none" {
                    assert!(got.is_empty(), "{ctx}: expected empty");
                } else {
                    let e: Vec<Rect> = exp
                        .split(';')
                        .map(|r| {
                            let c = parse_nums(r);
                            [c[0], c[1], c[2], c[3]]
                        })
                        .collect();
                    assert_eq!(got.len(), e.len(), "{ctx} len");
                    for i in 0..got.len() {
                        for j in 0..4 {
                            approx(got[i][j], e[i][j], &format!("{ctx} rect[{i}][{j}]"));
                        }
                    }
                }
            }
            "OVERLAPS" => {
                let parts: Vec<&str> = inp.split(';').collect();
                let u_count: usize = parts[0].parse().unwrap();
                let rects: Vec<Rect> = parts[1..]
                    .iter()
                    .map(|r| {
                        let c = parse_nums(r);
                        [c[0], c[1], c[2], c[3]]
                    })
                    .collect();
                let got = find_rect_overlaps(&rects[..u_count], &rects[u_count..]);
                if exp == "none" {
                    assert!(got.is_empty(), "{ctx}: expected empty");
                } else {
                    let e: Vec<[usize; 2]> = exp
                        .split(';')
                        .map(|p| {
                            let c = parse_nums(p);
                            [c[0] as usize, c[1] as usize]
                        })
                        .collect();
                    assert_eq!(got, e, "{ctx}");
                }
            }
            other => panic!("unknown op {other} in {ctx}"),
        }
        ran += 1;
    }
    assert!(ran >= 40, "expected >= 40 parity vectors, ran {ran}");
}

#[test]
fn skew_wall_polygon_angled_and_guards() {
    let tri = solve_corner_triangle(3000.0, 2000.0, 3800.0).unwrap();
    let poly = skew_wall_polygon([-1500.0, INNER_Y], 2000.0, tri[0], DEFAULT_WALL_THICKNESS).unwrap();
    // Distance across opposite thickness edges equals 40 mm
    let thk = (poly[0][0] - poly[3][0]).hypot(poly[0][1] - poly[3][1]);
    approx(thk, DEFAULT_WALL_THICKNESS, "skew wall thickness");
    // Length along wall equals 2000 mm
    let len = (poly[1][0] - poly[0][0]).hypot(poly[1][1] - poly[0][1]);
    approx(len, 2000.0, "skew wall length");

    assert!(skew_wall_polygon([0.0, 0.0], 0.0, 0.5, 40.0).is_none());
    assert!(skew_wall_polygon([0.0, 0.0], 1000.0, 0.5, 0.0).is_none());
    assert!(skew_wall_polygon([f64::NAN, 0.0], 1000.0, 0.5, 40.0).is_none());
}

#[test]
fn export_dxf_arc_lwpolyline_circle_and_gcode() {
    let arc = dxf_arc("CAD_PANELS", 100.0, 200.0, 50.0, -90.0, 450.0);
    assert!(arc.contains("0\nARC\n100\nAcDbEntity\n8\nCAD_PANELS\n100\nAcDbCircle\n"));
    assert!(arc.contains("100\nAcDbArc\n"));
    assert!(arc.contains("50\n270\n"));
    assert!(arc.contains("51\n90\n"));
    assert!(dxf_arc("CAD_PANELS", 0.0, 0.0, 0.0, 0.0, 90.0).is_empty());

    let poly_closed = dxf_lwpolyline(
        "CAD_WALLS",
        &[[0.0, 0.0], [1000.0, 0.0], [1000.0, 40.0], [0.0, 40.0]],
        true,
    );
    assert!(poly_closed.contains("0\nLWPOLYLINE\n100\nAcDbEntity\n8\nCAD_WALLS\n100\nAcDbPolyline\n"));
    assert!(poly_closed.contains("90\n4\n70\n1\n"));
    assert!(poly_closed.contains("10\n1000\n20\n40\n"));

    let poly_open = dxf_lwpolyline("CAD_PANELS", &[[0.0, 0.0], [500.0, 0.0]], false);
    assert!(poly_open.contains("90\n2\n70\n0\n"));
    assert!(dxf_lwpolyline("CAD_PANELS", &[[0.0, 0.0]], false).is_empty());

    let circle = dxf_circle("CAD_DRILL", 50.0, 75.0, 17.5);
    assert!(circle.contains("0\nCIRCLE\n100\nAcDbEntity\n8\nCAD_DRILL\n100\nAcDbCircle\n"));
    assert!(circle.contains("40\n17.5\n"));
    assert!(dxf_circle("CAD_DRILL", 0.0, 0.0, -5.0).is_empty());

    let gcode = gcode_linear_contour(
        &[[0.0, 0.0], [600.0, 0.0], [600.0, 400.0], [0.0, 400.0]],
        18.0,
        15.0,
        2400.0,
        600.0,
        true,
    );
    let lines: Vec<&str> = gcode.lines().collect();
    assert_eq!(lines[0], "G0 Z15");
    assert_eq!(lines[1], "G0 X0 Y0");
    assert_eq!(lines[2], "G1 Z-18 F600");
    assert_eq!(lines[3], "G1 X600 Y0 F2400");
    assert_eq!(lines[4], "G1 X600 Y400 F2400");
    assert_eq!(lines[5], "G1 X0 Y400 F2400");
    assert_eq!(lines[6], "G1 X0 Y0 F2400");
    assert_eq!(lines[7], "G0 Z15");
    assert!(gcode_linear_contour(&[[0.0, 0.0]], 18.0, 15.0, 2400.0, 600.0, false).is_empty());
}
