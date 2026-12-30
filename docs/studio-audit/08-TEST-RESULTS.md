# ۰۸ • دفتر آزمون‌ها و پذیرش

مبنای شناسه‌ها همین اجراست. عنوان انگلیسی عین test name است تا جست‌وجو در فایل ممکن باشد. هر ردیف یک test ثبت‌شده است. تعداد assertion، سناریوی کامل مشتری و تعداد قابلیت‌ها با آن یکی نیست.

|مجموعه|موفق|شکست|شرایط|
|---|---:|---:|---|
|wood-engine|283|0|کپی موقت source، ساخت ESM و CJS، node --test --test-concurrency=2، 32.214 ثانیه|
|studio-agent-core|12|0|کپی موقت و build با همان موتور، 3.111 ثانیه|
|MCP|1|0|پردازش مستقل Node، تنظیمات bridge، 1.560 ثانیه|
|API|47|0|شش فایل Jest با mock و loopback، runInBand و no-cache، 51.496 ثانیه|
|web|327|1|Vitest با jsdom و maxWorkers=1، فیلتر door-facade-studio dxf-importer nesting-regressions|
|جمع|670|1|گزارش اولین اجرای کامل هر مجموعه پس از رفع مانع محیط|

برای MCP کپی اولیه SDK نداشت. اجرای تست bridge از مسیر repo با dependency نصب‌شده موفق شد. در API اولین اجرای چهار فایل ۱۶ خطای EACCES روی loopback داشت. اجرای مجاز دوم هر شش suite را گذراند. خروجی PowerShell برای لوله stderr کد ۱ بود ولی فایل JSON خود Jest مقدار success=true و ۴۷ قبولی داشت. وب و API با dependencyهای محلی اجرا شدند، فقط موتور و core از کپی تازه ساخته شدند. تغییرات موجود در working tree از جمله BlueprintMeasure و bridge بخشی از محیط هستند.

v63 در golden-acceptance.test.tsx:370 منتظر studio-viewer-3d بود و آن را پیدا نکرد. دو اجرای مستقل همان فایل هر بار ۸ از ۸ موفق شدند. شمارش بالا با retry جایگزین نشده است. پیام نبود HTMLCanvasElement.getContext در jsdom ثبت شد. رابطه علّی آن با شکست مشخص نیست. آزمون مرورگر واقعی apps/web/e2e/kardo-studio-v2.e2e.mjs به تنظیمات اتصال، ایجاد کاربر آزمایش و نوشتن screenshot نیاز دارد. محیط مستقل PostgreSQL و نشست مرورگر تأیید نشد، بنابراین این مسیر، اثر واقعی روی موجودی و GPU نامعلوم‌اند. تست زنده LLM یا دستگاه انجام نشد.

## سفرهای هدف

|سفر و شرط قبولی|شواهد|نتیجه و مانع|
|---|---|---|
|آشپزخانه خالی تا نصب کنج و بازشو|v290، v58، s3|UNVERIFIED، هیچ اجرای یکپارچه نصب|
|کافی‌بار با قوس، کشو، در و LED|w207، s5، w249|PARTIAL، شواهد جدا، خروجی یک سفارش مشترک لازم است|
|کاور هود با قفل سمت چپ|w251، w253|PASS در دامنه حل و تبدیل|
|ستون شیاردار شش‌وجهی|w217، v63|FLAKY در هماهنگی سه نما|
|کمد نامتقارن با محفظه قابل تغییر|v60، w89|UNVERIFIED، fixture کامل کمد لازم است|
|میز MDF با مهار|w29|UNVERIFIED، مرجع بار و مهار موجود نیست|
|جزیره با رویه منحنی|s2، w95، w250|PARTIAL، کنترل کانتور و رویه مشترک لازم است|
|قطعه سفارشی پارامتریک|w29، v60|PASS برای customParts در builder و inspector|
|تغییر طول پس از طراحی|w84، w100|PASS دامنه نمونه|
|تغییر ضخامت دیواره|w83|PASS در KS10|
|حذف و افزودن مهار باربر|w15|UNVERIFIED، پلیت جای آزمون بار نیست|
|طبقه بدون تکیه‌گاه|E02|UNVERIFIED، معیار تجربی معتبر لازم است|
|برخورد یراق در حرکت|D26، D27|UNVERIFIED، مدل کورس لازم است|
|فرمول نامعتبر و چرخه|p6 تا p9|چرخه ALIGN رد شد، محاسبه عبارت تعریف نشده است|
|BOM و DXF یکسان با نقشه|w212، p12، p13|FAIL برای بازخوانی قوس، تطبیق سراسری BOM نامعلوم|
|تبدیل تأییدشده به سفارش و ارسال تکراری|a1، a2، a24|PASS با mock، تأیید وابسته به نسخه و تراکنش واقعی نامعلوم|
|بازگشایی طرح پیچیده|w275، v180|PASS برای snapshot و وضعیت، سرویس واقعی نامعلوم|
|نگهداری ویرایش دستی|w100، w213|PASS در تغییرات آزموده|
|بازاستفاده الگوی شخصی|a10، a33، a38|PASS در API mock|
|AI تا اعتبارسنجی موتور|s5، a42، a43|PARTIAL، فراخوانی ابزار و نه فهم متن زنده|
|فشار و رگرسیون|w63، w214، v137، r1|PASS برای شاخص‌های اندازه‌گیری‌شده در ۰۹|

## بررسی‌های مستقیم در حافظه

در p1 تا p5 تابع packPartsOntoSheets با ورق ۲۲۰×۱۱۰، margin=0، kerf=4، پایه یک قطعه MDF با ضخامت ۱۸ و ابعاد ۱۰۰×۱۰۰ اجرا شد. در p6 تا p9، constraints نمونه buildKardoSampleRow('KS10','probe').spec جایگزین، با parametricAssemblySpecSchema بررسی و در صورت موفقیت solveParametricAssembly فراخوانی شد. REJECT یعنی رد سازگار با schema فعلی، نه پشتیبانی آن قابلیت. این آزمایش‌ها فایل تست جدید به کد محصول اضافه نکرده‌اند.

شناسه | ورودی | مشاهده | نتیجه
---|---|---|---
p1|دو قطعه ۱۰۰×۱۰۰ با MDF ضخامت ۱۸ و HDF ضخامت ۳|یک ورق، x=0 و 104|FAIL
p2|عرض −۵۰|placement با ضریب استفاده −0.2066|FAIL
p3|quantity=1.5|یک قطعه بدون اعلام خطا|FAIL
p4|عرض صفر|قطعه با مساحت صفر پذیرفته شد|FAIL
p5|دو قطعه یکسان، kerf=−5|x=0 و 95، همپوشانی ۵|FAIL
p6|KS10 دو ALIGN متقابل طرفین روی xMm|CONSTRAINT_CYCLE|PASS
p7|ارجاع ALIGN به ghost|MISSING_REFERENCE_PART|PASS
p8|expression برابر 1/0 در قید|unrecognized_keys، بدون ارزیابی عبارت|REJECT
p9|نوع FORMULA|invalid_value|REJECT
p10|segment شامل bulge و degree و knots|safeParse.success=false|REJECT
p11|افزودن parameters شامل W=30 به KS10|safeParse.success=false|REJECT
p12|arch_semi در STRETCH با ارتفاع ۷۰۰ و عرض‌های ۷۰۰، ۱۱۰۰، ۱۶۰۰|ارتفاع ۶۸۶، ۸۸۶ و ۱۱۳۶|FAIL
p13|DXF نمونه دوم p12 به parseFreeformDxf|چهار گوشه مستطیل ۱۱۰۰×۳۳۶، قوس حذف شد|FAIL
p14|۶۰ شکل، آستانه تجاوز از ابعاد ۰٫۱ میلی‌متر در ۱۱۰۰×۷۰۰، ۷۰۰×۱۱۰۰، ۷۰۰×۷۰۰|به ترتیب ۱۶، ۱۴ و ۹ تجاوز از حد در حالت پیش‌فرض، شناسه‌ها در ۰۳|FLAG
r1|مقایسه BOM در چهار اندازه|چهار تطابق، جدول ۰۹|PASS

## نشانی دقیق تست‌ها

- T1 `packages/wood-engine/test/cabinet-calc-parametric.test.mjs`
- T2 `packages/wood-engine/test/column-chain.test.mjs`
- T3 `packages/wood-engine/test/column-plates.test.mjs`
- T4 `packages/wood-engine/test/columns.test.mjs`
- T5 `packages/wood-engine/test/complex-architectural-studio.test.mjs`
- T6 `packages/wood-engine/test/contracts.test.mjs`
- T7 `packages/wood-engine/test/curve-arch.test.mjs`
- T8 `packages/wood-engine/test/dimensions.test.mjs`
- T9 `packages/wood-engine/test/e08-fuzz.test.mjs`
- T10 `packages/wood-engine/test/face-canvas.test.mjs`
- T11 `packages/wood-engine/test/gate2-challenger-regressions.test.mjs`
- T12 `packages/wood-engine/test/gate2-m1-challenger.test.mjs`
- T13 `packages/wood-engine/test/gate2-regressions.test.mjs`
- T14 `packages/wood-engine/test/kardo-studio-t01-t20.test.mjs`
- T15 `packages/wood-engine/test/linear-trim-phase11.test.mjs`
- T16 `packages/wood-engine/test/linear-trim-phase12.test.mjs`
- T17 `packages/wood-engine/test/linear-trim-phase14.test.mjs`
- T18 `packages/wood-engine/test/linear-trim-phase15.test.mjs`
- T19 `packages/wood-engine/test/offcut-matching.test.mjs`
- T20 `packages/wood-engine/test/options-registry.test.mjs`
- T21 `packages/wood-engine/test/parametric-coffee-bar-custom.test.mjs`
- T22 `packages/wood-engine/test/phase0-bugs.test.mjs`
- T23 `packages/wood-engine/test/phase2-acceptance.test.mjs`
- T24 `packages/wood-engine/test/phase2-benchmark.test.mjs`
- T25 `packages/wood-engine/test/phase2-wave0.test.mjs`
- T26 `packages/wood-engine/test/positive-negative-volumes.test.mjs`
- T27 `packages/wood-engine/test/r1-baseline.test.mjs`
- T28 `packages/wood-engine/test/rect-filleted.test.mjs`
- T29 `packages/wood-engine/test/seam-dfm.test.mjs`
- T30 `packages/wood-engine/test/shape-composer.test.mjs`
- T31 `packages/wood-engine/test/stage2-engineering.test.mjs`
- T32 `packages/wood-engine/test/studio-draft.test.mjs`
- T33 `packages/wood-engine/test/surface-and-manufacturing.test.mjs`
- T34 `packages/wood-engine/test/w2-domain04-fixes.test.mjs`
- T35 `packages/wood-engine/test/workshop-machine-limits.test.mjs`
- T36 `packages/studio-agent-core/test/composite-project-agent.test.mjs`
- T37 `packages/studio-agent-core/test/studio-agent-core.test.mjs`
- T38 `packages/kardo-studio-mcp/test/bridge.test.mjs`
- T39 `apps/api/src/wood-industry/kardo-studio-v2.spec.ts`
- T40 `apps/api/src/wood-industry/studio-redesign.spec.ts`
- T41 `apps/api/src/wood-industry/studio-audit-fixes.spec.ts`
- T42 `apps/api/src/wood-industry/studio-templates.spec.ts`
- T43 `apps/api/src/studio-agent/studio-agent.spec.ts`
- T44 `apps/api/src/studio-agent/mcp.controller.spec.ts`
- T45 `apps/web/src/components/wood/door-facade-studio/BlueprintMeasure.test.tsx`
- T46 `apps/web/src/components/wood/test-blum/dxf-importer.test.ts`
- T47 `apps/web/src/components/wood/test-blum/nesting-regressions.test.ts`
- T48 `apps/web/src/components/wood/door-facade-studio/__tests__/cabinet-calc-settings.test.tsx`
- T49 `apps/web/src/components/wood/door-facade-studio/__tests__/cad-presets-and-bugs.test.tsx`
- T50 `apps/web/src/components/wood/door-facade-studio/__tests__/cad-redesign-workbench.test.tsx`
- T51 `apps/web/src/components/wood/door-facade-studio/__tests__/column-plates-production-integration.test.ts`
- T52 `apps/web/src/components/wood/door-facade-studio/__tests__/column-plates-ui-and-3d.test.tsx`
- T53 `apps/web/src/components/wood/door-facade-studio/__tests__/complex-composer-and-presets.test.tsx`
- T54 `apps/web/src/components/wood/door-facade-studio/__tests__/golden-acceptance.test.tsx`
- T55 `apps/web/src/components/wood/door-facade-studio/__tests__/linear-trim-phase13.test.tsx`
- T56 `apps/web/src/components/wood/door-facade-studio/__tests__/linear-trim-phase14.test.tsx`
- T57 `apps/web/src/components/wood/door-facade-studio/__tests__/linear-trim-phase15.test.tsx`
- T58 `apps/web/src/components/wood/door-facade-studio/__tests__/m3-studio-capabilities.test.tsx`
- T59 `apps/web/src/components/wood/door-facade-studio/__tests__/m4-e2e-and-benchmark.test.tsx`
- T60 `apps/web/src/components/wood/door-facade-studio/__tests__/option-ui-and-store.test.ts`
- T61 `apps/web/src/components/wood/door-facade-studio/__tests__/paste-size.test.ts`
- T62 `apps/web/src/components/wood/door-facade-studio/__tests__/phase0-bugs.test.tsx`
- T63 `apps/web/src/components/wood/door-facade-studio/__tests__/phase1-multi-select-and-bulk-bar.test.tsx`
- T64 `apps/web/src/components/wood/door-facade-studio/__tests__/phase1-pair-connect.test.tsx`
- T65 `apps/web/src/components/wood/door-facade-studio/__tests__/phase1-trustworthy-controls.test.tsx`
- T66 `apps/web/src/components/wood/door-facade-studio/__tests__/phase10-material-bank.test.tsx`
- T67 `apps/web/src/components/wood/door-facade-studio/__tests__/phase2-e2e.test.tsx`
- T68 `apps/web/src/components/wood/door-facade-studio/__tests__/phase2-scene-visibility.test.tsx`
- T69 `apps/web/src/components/wood/door-facade-studio/__tests__/phase3-outliner.test.tsx`
- T70 `apps/web/src/components/wood/door-facade-studio/__tests__/phase4-tabless-inspector.test.tsx`
- T71 `apps/web/src/components/wood/door-facade-studio/__tests__/phase5-single-part-editor.test.tsx`
- T72 `apps/web/src/components/wood/door-facade-studio/__tests__/phase6-face-joint-edge.test.tsx`
- T73 `apps/web/src/components/wood/door-facade-studio/__tests__/phase7-3d-rendering.test.tsx`
- T74 `apps/web/src/components/wood/door-facade-studio/__tests__/phase8-column-curve-polish.test.tsx`
- T75 `apps/web/src/components/wood/door-facade-studio/__tests__/phase9-workshop-settings.test.tsx`
- T76 `apps/web/src/components/wood/door-facade-studio/__tests__/positive-negative-volumes.test.tsx`
- T77 `apps/web/src/components/wood/door-facade-studio/__tests__/quick-entry-inline-specs.test.tsx`
- T78 `apps/web/src/components/wood/door-facade-studio/__tests__/r1-bugs-repro.test.tsx`
- T79 `apps/web/src/components/wood/door-facade-studio/__tests__/shape-studio.test.tsx`
- T80 `apps/web/src/components/wood/door-facade-studio/__tests__/studio-grid-and-shell.test.tsx`
- T81 `apps/web/src/components/wood/door-facade-studio/__tests__/studio-inspector.test.tsx`
- T82 `apps/web/src/components/wood/door-facade-studio/__tests__/studio-number-input.test.tsx`
- T83 `apps/web/src/components/wood/door-facade-studio/__tests__/studio-redesign-ui.test.tsx`
- T84 `apps/web/src/components/wood/door-facade-studio/__tests__/studio-stage-2d.test.tsx`
- T85 `apps/web/src/components/wood/door-facade-studio/__tests__/studio-viewer-3d.test.tsx`
- T86 `apps/web/src/components/wood/door-facade-studio/__tests__/surface-and-fillet-ui.test.tsx`
- T87 `apps/web/src/components/wood/door-facade-studio/__tests__/w2-domain04-fixes.test.tsx`
- T88 `apps/web/src/components/wood/door-facade-studio/__tests__/wizard-studio-integration.test.tsx`

## نتایج تفصیلی

شناسه | فایل | نتیجه | عنوان
---|---|---|---
w1|T1|PASS|cabinetCalc presets, deep merge, and JSON export/import round-trip cleanly
w2|T1|PASS|solveCabinetBoxUnit reflects EVERY cabinetCalc setting group measurably
w3|T1|PASS|buildParametricFurnitureAssembly and compileStudioDraftToOrderPlan honor cabinetCalc end-to-end
w4|T2|PASS|M1: 2-stave L column with 45-deg miter resolves orthogonal 2D/3D chain kinematics
w5|T2|PASS|M1: U-3 (400+800+400) in ASSEMBLY_OUTER 800x400 with MITER vs BUTT and EQUAL_SPLIT
w6|T2|PASS|M1: Closed 4-sided BOX_4 generates bulkheads and exact orthogonal walls
w7|T2|PASS|M1: 6-stave customer sample (100,150,200,200,150,100) exact convex vs re-entrant miters, 2D plan, and 3D transforms
w8|T2|PASS|M1: RAW_CUT back-computation, MANUAL_WITH_LOCKS delta distribution, and zero silent clamping BLOCKED cases
w9|T2|PASS|M1: BLOCKED validation for closure error, self-intersection, bevel feasibility, bulkhead collapse, and duplicate counts
w10|T2|PASS|M1 E2E: studio-draft compile -> Snapshot v3 round-trip -> BOM/cutlist -> Nesting -> 3D placements & ESM/CJS parity
w11|T3|PASS|1. Legacy baseline compatibility across all 5 column families + zero Z protrusion in 3D/snapshot
w12|T3|PASS|2. 8-sided exact geometry math: bulkhead 363mm, flush overlay cap 400mm, overhang +10mm cap 420mm, and rounded RECT_FILLETED cap
w13|T3|PASS|3. 5-level field-by-field inheritance updates color/finish live while keeping overridden thickness
w14|T3|PASS|4. Role, material, and offcut policy are independent + EDGE and PAINT stations activate automatically
w15|T3|PASS|5. Stable persistent IDs: removing bh-2 leaves bh-4 custom properties untouched on bh-4
w16|T3|PASS|6. Height modes: FIXED_TOTAL_HEIGHT vs FIXED_BODY_HEIGHT + OVERLAY cap thickness BLOCKED check
w17|T3|PASS|7. Auto bulkhead deduplication when INSET caps are active + Z-overlap warning
w18|T3|PASS|8. Polygon N-edge banding total linear mm, cutlist signature split, side-count drop warning, and curved/mitered warning
w19|T3|PASS|9. 3D &lt;-> BOM unique partId parity + heterogeneous STAVE_CHAIN thicknesses + batchUpdateColumnBulkheads
w20|T3|PASS|10. evaluateOffcutFit enforces allowOffcut === false even for HIDDEN_SUBSTRUCTURE
w21|T4|PASS|REGULAR 8-sided 600mm golden benchmark: INSCRIBED 248.53mm, CIRCUMSCRIBED 229.61mm, bulkheads & bevels
w22|T4|PASS|REGULAR odd side counts (3, 5, 7) and inward collapse rejection
w23|T4|PASS|RECT_CHAMFERED asymmetric 80x120 chamfers, overlap BLOCKED, and inward collapse BLOCKED
w24|T4|PASS|CUSTOM_POLYGON closure, self-intersection, miter feasibility, inward collapse, and implicit triangle
w25|T4|PASS|CUSTOMER_CUTLIST preserves dimensions verbatim and expands 3 columns x 13 parts = 39 pieces
w26|T4|PASS|PARAMETRIC_ASSEMBLY joint deductions, closed-loop bulkheads vs open 2-strip no bulkheads
w27|T4|PASS|solveColumnSpec dispatch and ESM/CJS parity
w28|T5|PASS|COMPOSITE_PROJECT compiles PARAMETRIC_ASSEMBLY + RECT_FILLETED COLUMN + CURVE_ARCH + LINEAR_TRIM without BLOCKED issues and computes snap transforms
w29|T5|PASS|PARAMETRIC_ASSEMBLY generates curved wall ribs, volumetric column return staves/bulkheads, arch soffit skin, waterfall miter45, and customParts
w30|T6|PASS|snapshots are detached, immutable and revisioned, with no re-evaluation on read
w31|T6|PASS|legacy objects round-trip without edits or invented defaults
w32|T6|PASS|identity depends on stable keys, not ordering or dimensions
w33|T6|PASS|physical assembly relationships cannot double-occupy, cycle or bill another sheet
w34|T6|PASS|thickness evidence, roles and DFM severity are validated at runtime
w35|T6|PASS|explicit route sequence is retained and TRIM must precede QC
w36|T6|PASS|nested canvas, chamfers, free vertices and explicit composite modes
w37|T6|PASS|skin methods, supported seams and workshop limits
w38|T6|PASS|1A.1 calibration metadata tags initial defaults as DEFAULT and supports verified material limits
w39|T6|PASS|1A.1 FaceZone lockMode supports MM/PERCENT/FLEX and rejects contradictions
w40|T6|PASS|1A.1 column specs accept bookmatchGroup, grainSequence, HIDDEN_WALL and bulkhead options
w41|T6|PASS|1A.1 Snapshot v3 round-trips manufacturingSnapshot and rejects legacy v1/v2 engine envelopes
w42|T7|PASS|Golden Benchmark: concave semicircle R=300 5+3 -> rib 308mm, backing 959.76mm, face 947.19mm, delta 12.57mm
w43|T7|PASS|5+3 adhesive, veneer, trim allowance, and convex directionality + RADIUS_BELOW_SKIN_STACK
w44|T7|PASS|3+3+3 develops 3 independent 3mm layers with distinct radii and arc lengths
w45|T7|PASS|Kerf 16+3 computes groove depth, pitch, count, X coords, and rejects KERF_PITCH_TOO_TIGHT
w46|T7|PASS|SEGMENTED_FACETED computes convex & concave stave widths, miter angles, and polygon vertices
w47|T7|PASS|All 6 curve forms, DOUBLE_EDGE mirror/override, and curveStartMm/totalPanelLengthMm tangent legs
w48|T7|PASS|Material-to-slot coupling and post-approval revalidateSlotCouplings invalidation
w49|T7|PASS|ESM and CJS exports produce identical solveCurveArch output
w50|T8|PASS|ESM/CJS – plain
w51|T8|PASS|ESM/CJS – press per side
w52|T8|PASS|ESM/CJS – legacy per side
w53|T8|PASS|ESM/CJS – new press supersedes legacy
w54|T8|PASS|ESM/CJS – explicit zero supersedes legacy
w55|T8|PASS|ESM/CJS – press and CNC are additive
w56|T8|PASS|ESM/CJS – single width edge
w57|T8|PASS|ESM/CJS – asymmetric bands
w58|T8|PASS|ESM/CJS – band and trim
w59|T8|PASS|ESM/CJS – round half up once
w60|T8|PASS|legacy CNC sizes always mean per side
w61|T8|PASS|reject invalid dimensions, deductions and allowances, including before oversize
w62|T8|PASS|a pre-deducted draft is preserved exactly, even when standards change
w63|T9|PASS|E08: Seeded reproducible fuzz test (>=100 valid dim/thickness combos + invalid combos + shrink/restore)
w64|T10|PASS|Golden Benchmark: 900x750 vertical split FLEX -> 780x220, and FIXED_MM lock on resize 750->850 -> 220 & 320
w65|T10|PASS|FIXED_PERCENT vs FIXED_MM on PERCENT zones during height resize
w66|T10|PASS|HORIZONTAL split, weighted FLEX, legacy MM/PERCENT locked, and deterministic micrometer distribution
w67|T10|PASS|Recursive nested zones resolve exact coordinates and dividers across depths
w68|T10|PASS|offset, datumAlign, mirror reflection, and symmetric warning behavior
w69|T10|PASS|Infeasible layouts return BLOCKED with exact codes and zero silent clamping
w70|T10|PASS|ESM and CJS exports produce identical solveFaceCanvas output
w71|T11|PASS|Regression Bug 1: STEPPED_N ASSEMBLY_OUTER scales multi-step Y depths to exact outerDepthMm instead of overwriting every Y stave
w72|T11|PASS|Regression Bug 2: RECT_FILLETED CONTINUOUS_SHELL with back semicircle retains left & right straight tangent lengths
w73|T11|PASS|Regression Bug 3: Oversized MONOLITHIC_BLANK is evaluated by DFM against sheetLimits and cncBedLimits
w74|T11|PASS|Regression Bug 4a: compileStudioDraftIncremental invalidates RECT_FILLETED COLUMN rows when studSpacingMm / ribSpacingMm change
w75|T11|PASS|Regression Bug 4b: computeRowEngineeringHash ignores nested stave surface.appliedTemplateSnapshot metadata
w76|T12|PASS|Gate 2 Regression (Bug 2A): Asymmetric top/bottom thicknesses must not cause BACK panel to overlap TOP or BOTTOM in KS12/KS13/KS11
w77|T12|PASS|Gate 2 Regression (Bug 2B): KS12 innerSpanMm.widthMm must account for curved/volumetric wall occupiedWidthMm (1750mm, not 2143mm)
w78|T13|PASS|Gate 2 regression: placeCurveSeams finds valid 3-layer staggered seams on 360deg R=700 cylinder
w79|T13|PASS|Gate 2 regression: extractDecorCodes and offcut matchers do not confuse A12 with A12-B
w80|T13|PASS|Gate 2 regression: evaluateOffcutFit and doesOffcutMatchMaterial agree when RAL code is in materialType vs colorCode
w81|T13|PASS|Gate 2 regression: extractDecorCodes ignores thickness units like MDF 16mm and preserves parity with MDF 16 میل
w82|T14|PASS|T01: KS10 reference carcass 1200x450x900 with 2 shelves (420mm) and zero clearance
w83|T14|PASS|T02: KS10 left wall thickness 18 -> 32 updates 4 inner parts to 1150 and revert restores T01
w84|T14|PASS|T03: Parametric propagation 2000 -> left 32 -> total 2200 -> clearance 2/side while standalone row stays unchanged
w85|T14|PASS|T04: Full-width top/bottom 1200x450 gives sides 864x450 and reversing joints never double-deducts
w86|T14|PASS|T05: Inset 2-leaf equal doors inside 1000x720 with 2mm gaps -> 497x716 each, sum = 1000
w87|T14|PASS|T06: Equal-split 3 fronts with 4x3=12mm gaps for 720 -> 236x3 and 721 -> [237, 236, 236]
w88|T14|PASS|T07: KS10 back panel INSET -> GROOVED (6mm engagement) -> NONE removes back & auto grooves
w89|T14|PASS|T08: 2 shelves (18mm) in 864mm free height above 18mm bottom -> gaps 276, undersides 294 & 588, top 606
w90|T14|PASS|T09: KS02 panel 456x576; KS03 opening 376x776 and separate non-nestable glass 372x772
w91|T14|PASS|T10: KS04 28 flutes -> last center 570, margin 27, length 820, total 22960; pitch 25 -> BLOCKED
w92|T14|PASS|T11: KS07 hole & cutout bounds, x=20 blocks export with 10mm protrusion, back view keeps physical coords
w93|T14|PASS|T12: KS06 top corners R40 -> straight top 720, sides 360; R450 -> BLOCKED with no self-intersection
w94|T14|PASS|T13: KS12 chord 1400, sagitta 250 -> arc reference radius 1105 distinct from developed skin arc length
w95|T14|PASS|T14: KS13 overhangs 50/50/30/270 -> carcass 2100x600x764; top 40 -> carcass height 760
w96|T14|PASS|T15: Two recessed liners 800+1200 + hardware rack -> 2m, 2 grooves, 1 hardware; switching 800 to surface -> 1 groove (1200) & 2m unchanged
w97|T14|PASS|T16: Vacuum bed 1200x2400, no rotation, oversize 5/edge -> 1190x2390 passes, 1191x2390 fails, non-vacuum omits error
w98|T14|PASS|T17: Sheet 1000x500, margin=0, kerf=4, no rotate, zeroGap=false -> 2x 498x500 fit on 1 sheet, 2x 499x500 need 2
w99|T14|PASS|T18: KS09 horizontal vs vertical beam preserves axial cut length, local bulkheads 300 & 1500, piece counts, and rotates bottom face/grain
w100|T14|PASS|T20: KS11 custom shelf design/ops preserved on widen + save/reload; idempotent regeneration
w101|T14|PASS|KS01-KS14: All 14 built-in samples compile cleanly and produce deterministic SVG previews
w102|T14|PASS|R2 & R3 Engine Guards: schema version, material NEEDS_MAPPING, thickness check, cycles, locks, collisions, duplication, layer hide
w103|T14|PASS|G-M1-01: checkCncExporterSupport wires into FLAT_PANEL, COLUMN, COMPOSITE_PROJECT, and PARAMETRIC_ASSEMBLY compilation
w104|T14|PASS|G-M1-02: generateSampleSvgPreview produces deterministic real internal geometry (>1 primitive) for all KS01-KS14
w105|T14|PASS|G-M1-03: compileStudioDraftIncremental matches compileStudioDraftToOrderPlan on 100 rows and is faster on single-row edits
w106|T14|PASS|Gate 2 Regression 1: compileStudioDraftIncremental invalidates vacuum-bed checks when workshopStandards.vacuumBedLimits changes
w107|T14|PASS|Gate 2 Regression 2: projectSettings selectedSheetId, selectedCncToolId, concealedParts, and KS11 COFFEE_BAR wall-thickness propagation preserve manual overrides
w108|T15|PASS|01. Doubling NONE returns single cuttable layer with exact finished/raw dims and no glue
w109|T15|PASS|02. Doubling FULL_LAMINATION 2-layer (16+16=32mm) adds trim oversize & uses separate concealed core material
w110|T15|PASS|03. Doubling FULL_LAMINATION 3-layer (16+16+16=48mm) emits 1 face + 2 core layers
w111|T15|PASS|04. Doubling EDGE_STRIP produces face + strip layers and warns if stripWidth >= span
w112|T15|PASS|05. Doubling MITER_FOLD marks both face and return strips with hasMiter45
w113|T15|PASS|06. Doubling remaining-web DFM enforces OK vs REMAINING_WEB_BELOW_MIN vs REMAINING_WEB_EXHAUSTED
w114|T15|PASS|07. T21: 15m x 100mm THREE_STEP crown without topCap/backer on 2400mm cap -> 6x2400 + 1x600 & exact sheet area
w115|T15|PASS|08. T22a: Crown with DOUBLED_PROCESSED 32mm topCap + MITER_45 backer + -20mm setback under MAIN_BODY heightBasis
w116|T15|PASS|09. T22b: OVERALL_FACE heightBasis subtracts topCap (32mm) from bodyCutHeightMm (100 - 32 = 68mm)
w117|T15|PASS|10. OVERALL_FACE height &lt;= topCap + underCrown triggers TRIM_BODY_HEIGHT_NON_POSITIVE BLOCKED
w118|T15|PASS|11. Forward setback +20mm without underCrown emits TRIM_EXPOSED_UNDERSIDE WARNING
w119|T15|PASS|12. Enabling underCrown SEPARATE_STRIP or COMBINED_L_BACKER clears underside warning & adjusts overallFaceHeightMm
w120|T15|PASS|13. EQUAL_STICKS splits ordered length into equal balanced sticks &lt;= cap
w121|T15|PASS|14. ROUND_UP_FULL_STICKS with cornerCount90 includes corner allowance and rounds up full sticks
w122|T15|PASS|15. EXPLICIT_SEGMENTS splits segments > maxStickLengthMm and sets internal seam flags
w123|T15|PASS|16. T23a: PVC_MEMBRANE crown with topCap overhang emits TRIM_VACUUM_UNDERCUT_SPLIT and routes SEPARATE_BEFORE_COATING
w124|T15|PASS|17. T23b: POLYURETHANE multi-part crown compiles ASSEMBLED_BEFORE_PAINT with GLUE -> ASSM -> SANDING -> PAINT
w125|T15|PASS|18. buildTrimCrossSection2D emits closed 4+ point polygons and accurate overall bounds
w126|T15|PASS|19. T24a: Plinth with EDGE_STRIP doubling + recessed LIGHT_LINER emits CONSUMABLE and CNC_GROOVE
w127|T15|PASS|20. T24b: Plinth with surface liner + PVC_FOAM waterproof seal emits both CONSUMABLES with zero CNC groove ops
w128|T15|PASS|21. Full compileStudioDraftToOrderPlan excludes SUB_ASSEMBLY and CONSUMABLE from nestingParts & computeBomTotalRawSheetAreaSqM, and round-trips snapshot
w129|T15|PASS|22. compileStudioDraftIncremental reuses cached unrelated rows and invalidates LINEAR_TRIM on spec or bed-limit change
w130|T15|PASS|23. studioDraftSchema.parse & duplicateStudioRow clone LINEAR_TRIM rows cleanly
w131|T16|PASS|01. T25a: UNDER_LIGHT_STRIP vertical apron (16/40/60mm) with RAW edgeBandThicknessMm=2 activates EDGE station & L1/L2 edgeBandsMm
w132|T16|PASS|02. T25b: UNDER_LIGHT_STRIP vertical profiled with MITER_45 backer under POLYURETHANE compiles ASSEMBLED_BEFORE_PAINT
w133|T16|PASS|03. T25c: UNDER_LIGHT_STRIP HORIZONTAL_STRIP (18x50mm) with recessed LIGHT_LINER emits CNC_GROOVE + consumable + horizontal crossSection2D
w134|T16|PASS|04. T26a: UNDER_LIGHT_COVER 4200mm split into 2 sticks with seamContinuous=true + endMargin=40 spans open at internal seam (2360 + 1760 = 4.12m)
w135|T16|PASS|05. T26b: UNDER_LIGHT_COVER with seamContinuous=false keeps endMarginMm=40 on both ends of every stick (2320 + 1720 = 4.04m)
w136|T16|PASS|06. T26c: UNDER_LIGHT_COVER FLANGED_FLUSH emits 2 stepped CNC_GROOVE ops per stick and 8-point stepped polygon
w137|T16|PASS|07. T26d: FLANGED_FLUSH validates flangeWidthMm > widthMm and flangeDepthMm &lt; depthMm
w138|T16|PASS|08. T26e: wireExitHole with seamContinuous=true emits ONLY on outer ends (RIGHT->stick2, LEFT->stick1, BOTH->stick1L+stick2R)
w139|T16|PASS|09. T26f: wireExitHole with seamContinuous=false emits hole on EVERY stick
w140|T16|PASS|10. T26g: Remaining-web DFM on 16/18/25mm cover panel (12/16->MARGINAL WARNING, 14/16->BLOCKED, 10/18->OK, 12/25->OK)
w141|T16|PASS|11. UNDER_LIGHT_COVER frontFlushMode (FLUSH_CARCASS/FLUSH_DOOR/OFFSET) + backClearanceMm & TRIM_COVER_DEPTH_TOO_SMALL BLOCKED
w142|T16|PASS|12. UNDER_LIGHT_COVER anchorRef resolves FROM_FRONT, FROM_BACK, and CENTER accurately into CNC_GROOVE yMm
w143|T16|PASS|13. UNDER_LIGHT_COVER liner boundary checks emit TRIM_LINER_OUT_OF_BOUNDS (BLOCKED) and TRIM_LINER_EDGE_CLEARANCE_LOW (WARNING)
w144|T16|PASS|14. UNDER_LIGHT_COVER with frontReturnLipMm=35 + frontReturnJoin=MITER_45 emits FRONT_RETURN sheetPart & 2D polygon
w145|T16|PASS|15. UNDER_LIGHT_COVER with frontReturnLipMm=35 under PVC_MEMBRANE triggers TRIM_VACUUM_UNDERCUT_SPLIT & SEPARATE_BEFORE_COATING
w146|T16|PASS|16. UNDER_LIGHT_COVER unitWidthsMm [800, 900, 600, 800] groups cleanly into sticks &lt;= 2400mm (2300mm + 800mm)
w147|T16|PASS|17. UNDER_LIGHT_COVER ANGLED_45 liner builds slanted 4-point polygon in crossSection2D and sets sectionKind=ANGLED_45
w148|T16|PASS|18. Doubled 16+16=32mm cover panel accommodates 16mm deep recessed groove with remainingWebMm=16mm OK
w149|T16|PASS|19. Coating route matrix distinguishes RAW, NATURAL_VENEER, PVC_MEMBRANE, and POLYURETHANE on multi-part LINEAR_TRIM
w150|T16|PASS|20. CROWN COMBINED_L_BACKER crossSection2D.overallFaceHeightMm equals solved.overallFaceHeightMm (116mm parity)
w151|T16|PASS|21. Full compileStudioDraftToOrderPlan for UNDER_LIGHT_COVER (4200mm, flanged, wire hole, front return) exports CNC ops cleanly & round-trips Snapshot v3
w152|T16|PASS|22. Mixed 3-row LINEAR_TRIM order (Crown + Plinth w/ seal + Under-light Cover) computes exact BOM counts, consumables & raw sheet area
w153|T17|PASS|01. Built-in TRIM_STYLE sample KS15 builds LINEAR_TRIM row, compiles non-BLOCKED, and renders SVG preview
w154|T17|PASS|02. Built-in TRIM_STYLE sample KS16 builds LINEAR_TRIM row, compiles non-BLOCKED, and renders SVG preview
w155|T17|PASS|03. Built-in TRIM_STYLE sample KS17 builds LINEAR_TRIM row, compiles non-BLOCKED, and renders SVG preview
w156|T17|PASS|04. Built-in TRIM_STYLE sample KS18 builds LINEAR_TRIM row, compiles non-BLOCKED, and renders SVG preview
w157|T17|PASS|05. Built-in TRIM_STYLE sample KS19 builds LINEAR_TRIM row, compiles non-BLOCKED, and renders SVG preview
w158|T17|PASS|06. Built-in TRIM_STYLE sample KS20 builds LINEAR_TRIM row, compiles non-BLOCKED, and renders SVG preview
w159|T17|PASS|07. appliedTemplateSnapshotSchema accepts TRIM_STYLE category & templateType
w160|T17|PASS|08. computeLinearTrimCostSummary on KS15 (15m simple crown) computes exact per-meter & total costs
w161|T17|PASS|09. computeLinearTrimCostSummary on KS16 (doubled classic crown + miter backer) includes doublingLaborCost & miterJoinCost
w162|T17|PASS|10. computeLinearTrimCostSummary on KS18 (plinth + liner + waterproof seal) prices both consumables
w163|T17|PASS|11. computeLinearTrimCostSummary respects custom LinearTrimCostRates & marginPct=40
w164|T17|PASS|12. computeLinearTrimCostSummary on RAW unprofiled flat strip produces zero CNC, doubling, miter & coating cost
w165|T17|PASS|13. buildParametricFurnitureAssembly attachedTrims.crown (FRONT_ONLY) uses perimeter = L and adds crown on layer-facade
w166|T17|PASS|14. buildParametricFurnitureAssembly attachedTrims.crown (THREE_SIDED) computes perimeter L + 2*D & 2 corners
w167|T17|PASS|15. computeTrimPerimeterMm handles FRONT_AND_LEFT and FRONT_AND_RIGHT = L + D
w168|T17|PASS|16. buildParametricFurnitureAssembly attachedTrims.plinthTrim emits recessed liner & waterproof seal metadata
w169|T17|PASS|17. buildParametricFurnitureAssembly attachedTrims.underLight (COVER_PANEL, flangedFlush) attaches cover panel cleanly
w170|T17|PASS|18. Full compileStudioDraftToOrderPlan on PARAMETRIC_ASSEMBLY with all 3 attachedTrims compiles with zero PART_COLLISION
w171|T17|PASS|19. buildParametricFurnitureAssembly without attachedTrims omits attachedTrims metadata cleanly (zero breaking change)
w172|T17|PASS|20. AppliedTemplateSnapshot (category=TRIM_STYLE) on LINEAR_TRIM row preserves template metadata & ignores it in rowEngineeringHash
w173|T18|PASS|01. STATION_CODES exposes PLANER and MOLDER after SAW; sequencer orders SAW->PLANER->MOLDER->SANDING->PAINT
w174|T18|PASS|02. workshopStandardsSchema accepts molderPlanerLimits while keeping CALIBRATION_KEYS at 11
w175|T18|PASS|03. MOLDER_CUTTERHEAD_CATALOG registers 7 base cutterhead profiles with envelopes
w176|T18|PASS|04. MOLDER_PLANER + SOLID_WOOD crown uses 3000mm stock sticks, PLANER+MOLDER (no CNC), and planer allowances
w177|T18|PASS|05. MOLDER_PLANER + SOLID_WOOD computes exact solidWoodVolumeM3 and sets totalRawSheetAreaSqM to 0
w178|T18|PASS|06. MOLDER_PLANER + SOLID_WOOD compiles INDEPENDENT_PART in OrderPlan, excluded from nesting & sheet area, routed SAW->PLANER->MOLDER
w179|T18|PASS|07. MOLDER_PLANER + SHEET_STRIP emits nestable SHEET_PART routed SAW->MOLDER (no PLANER, no CNC)
w180|T18|PASS|08. Stick length &lt; 400mm under MOLDER_PLANER emits TRIM_MOLDER_BELOW_MIN_FEED_LENGTH BLOCKED
w181|T18|PASS|09. Custom workshopStandards.molderPlanerLimits.minFeedLengthMm=500 blocks 450mm stick (standards-driven)
w182|T18|PASS|10. Profile width > maxWidthMm (e.g. 250mm crown or 320mm UNDER_LIGHT_COVER) emits TRIM_MOLDER_EXCEEDS_MAX_WIDTH BLOCKED
w183|T18|PASS|11. Thickness > maxThicknessMm (90mm > 80mm) emits TRIM_MOLDER_EXCEEDS_MAX_THICKNESS BLOCKED
w184|T18|PASS|12. Unknown molderCutterCode emits TRIM_MOLDER_UNKNOWN_CUTTERHEAD WARNING while valid catalog code succeeds
w185|T18|PASS|13. MOLDER_PLANER + SOLID_WOOD + recessed LIGHT_LINER activates both MOLDER and CNC for liner groove + consumable
w186|T18|PASS|14. MOLDER_PLANER + multi-part crown under POLYURETHANE compiles ASSEMBLED_BEFORE_PAINT with PLANER->MOLDER->MITER->GLUE->ASSM->SANDING->PAINT
w187|T18|PASS|15. MOLDER_PLANER + PVC_MEMBRANE caps sticks to vacuum bed and routes VACUUM -> TRIM (no PAINT)
w188|T18|PASS|16. MOLDER_PLANER PLINTH SOLID_WOOD + plinthWaterproofSeal emits INDEPENDENT_PART & WATERPROOF_SEAL consumable
w189|T18|PASS|17. computeLinearTrimCostSummary on MOLDER_PLANER SOLID_WOOD prices timber volume & molder labor without sheet cost
w190|T18|PASS|18. computeLinearTrimCostSummary on MOLDER_PLANER SHEET_STRIP prices sheet material & molder pass cleanly
w191|T18|PASS|19. compileStudioDraftIncremental invalidates LINEAR_TRIM on molderPlanerLimits change while reusing FLAT_PANEL
w192|T18|PASS|20. Full MOLDER_PLANER OrderPlan round-trips Snapshot v3 preserving PLANER and MOLDER stations
w193|T19|PASS|exact normalized color-code matching prevents A12 from matching A123 while preserving Persian color families
w194|T19|PASS|core material separation strictly prevents particleboard from matching structural MDF
w195|T19|PASS|3 independent roles: VISIBLE_FACADE, HIDDEN_SUBSTRUCTURE, and LAMINATION_CORE
w196|T19|PASS|thickness verification rejects UNVERIFIED / missing thickness and enforces requireCaliperVerified
w197|T19|PASS|rotation, clearance, and ESM/CJS parity
w198|T20|PASS|2.1A OptionRegistry: tree-aware inheritance across WorkshopStandard -> ProjectDefaults -> Row -> partEdges -> Face -> faceEdges -> Zone -> nested zones -> zoneEdges
w199|T20|PASS|2.1A OptionRegistry: validateOptionsAgainstRegistry enforces conflictsWith, requires, scope, appliesTo, and schemaVersion
w200|T20|PASS|2.1A OptionRegistry: bidirectional legacy DoorControlSpecs adapter preserves EXPLICIT_ZERO and DISABLED
w201|T20|PASS|2.1A OptionRegistry wires into compileStudioDraftToOrderPlan (hash, cncOps, route, dfm, cutDims) and strict FaceCanvas schema
w202|T20|PASS|Gate 2 m1: INHERITED on spec/projectDefaults legacy fields does not shadow row.options / projectDefaults.options
w203|T20|PASS|Gate 2 m2: OptionRegistry cncOpsBuilder, routeStations, dfmRules, and faceCanvas/faceEdges/zoneEdges validation wire into COLUMN and CURVE_ARCH
w204|T20|PASS|Gate 2 m3: filterProjectOptionsForRowKind propagates facade.doorModelCode and facade.cornerRadiusMm to COLUMN while scoping out FLAT_PANEL/CURVE_ARCH-only options
w205|T20|PASS|Dual-side 4-edge MiterConfig validation, normalization, CNC emission, and PROJECT defaults
w206|T20|PASS|edge.doubling supports FULL_LAMINATION & per-edge heterogeneous EDGE_STRIP with per-layer thicknesses and BUTT/MITER_45 corner joints
w207|T21|PASS|builds bespoke 900x500x2000 coffee bar with 0 plinth, 4 arch ribs, custom stemware height, positioned colored drawer, 2 lower cabinets, and LED liners
w208|T22|PASS|Bug 1: row.quantity = 3 compiles 3 sub-assemblies and 3 * N pieces; columnCount is rejected
w209|T22|PASS|Bug 4: production-sequencer enforces MITER before ASSM and coating/miter timing invariants
w210|T22|PASS|Bug 5a: snapshots.ts accepts RECT_FILLETED and SOLID_MACHINED/SOLID_LAMINATED at schemaVersion = 3
w211|T22|PASS|Bug 5b: computeRowEngineeringHash changes for every real engineering parameter and ignores rowOrder & appliedTemplateSnapshot
w212|T23|PASS|Acceptance 1-6: Combined 6-row mixed order compiles cleanly with full BOM, Nesting, 3D Placement, Snapshot v2 & ESM/CJS parity
w213|T23|PASS|Acceptance Inheritance Isolation: pressOversizePerSideMm updates inherited Door while preserving EXPLICIT_ZERO Drawer, and ribSpacingMm leaves FLAT_PANEL hashes untouched
w214|T24|PASS|Benchmark 215-row order: cold compile, single-row incremental edit, project-default scoped recompute, and fresh compile parity
w215|T25|PASS|P1: pressOversizePerSideMm 10 -> 15mm updates cutDims (920 -> 930mm) and rowEngineeringHash across 50 inherited doors
w216|T25|PASS|P1: unrelated workshopStandards & projectDefaults + rowOrder/appliedTemplateSnapshot do NOT invalidate FLAT_PANEL hashes
w217|T25|PASS|P4: all 4 column kinds compile independent per-face FaceCanvas, cncOps, material/finish/bookmatch, route, DFM, cncCrossSectionMetrics, and Snapshot v2
w218|T25|PASS|P5: AssemblyPlacement3D emits RIGHT_HANDED_Y_UP_MM / XYZ / frontFaceNormal / grainAxis / explosionVector and DETACHED_PARTS for CUSTOMER_CUTLIST
w219|T25|PASS|P7a: 3 curve geometry input modes, edge cases (s &lt;= 0, c > 2R, minor/major, semicircle), and round-trip invariance
w220|T25|PASS|P8a: compileStudioDraftIncremental reuses unchanged rows, invalidates cross-row datumAlign dependents, and matches fresh compile
w221|T26|PASS|T-VOL-01: RAISED_PAD (GLUE_PRESS & SCREW_HIDDEN) emits 1 SHEET_PART with GLUE station
w222|T26|PASS|T-VOL-02: RAISED_PAD (MITER_BOX) emits 3 grouped SHEET_PARTs (total 5 pieces) with hasMiter45: true
w223|T26|PASS|T-VOL-03: APPLIED_MOLDING emits 4 mitered bars (2x horiz, 2x vert) and accurate linearMeters, BLOCKED when collapsed
w224|T26|PASS|T-VOL-04: POSITIVE_SLATS supports auto count and explicit count for VERTICAL & HORIZONTAL
w225|T26|PASS|T-VOL-05: Front-vs-Back Remaining Web guard catches piercing overlap (BLOCKED), safe non-overlap (OK), and thin web (WARNING)
w226|T26|PASS|T-VOL-06: POSITIVE_OVER_THROUGH_CUTOUT warns when positive pad sits over a through cutout
w227|T26|PASS|T-VOL-07: TOOL_RADIUS_EXCEEDS_CORNER warns when blind pocket corner radius &lt; tool radius
w228|T26|PASS|T-VOL-08: hidden: true keeps BOM parts and DFM intact while flagging solved regions hidden
w229|T26|PASS|T-VOL-09: Positive volumes out of bounds return BLOCKED POSITIVE_VOLUME_OUT_OF_BOUNDS
w230|T26|PASS|T-VOL-10: Positive volumes compile into BOM on COLUMN and PARAMETRIC_ASSEMBLY parts
w231|T27|PASS|R1 Contract: COMPOSITE_STRIPS preserves FROM/TO/NEITHER verbatim and rejects PREV/CURR
w232|T27|PASS|R1 Contract: COMPOSITE_STRIPS conversion between CUSTOMER_CUTLIST and PARAMETRIC_ASSEMBLY compiles cleanly
w233|T27|PASS|R1 Contract: STAVE_CHAIN preserves PREV/CURR/NEITHER verbatim and rejects FROM/TO
w234|T27|PASS|R1 Baseline S1-S8: normalized order plan outputs match Stage 0 baseline
w235|T28|PASS|M2 Golden Scenario 7a: 800x400 R20 with 5+3 is BLOCKED with alternatives while geometric preview still resolves
w236|T28|PASS|M2 Golden Scenario 7b: 800x400 R20 with AUTO selects valid method from workshopStandards (SOLID_LAMINATED / SOLID_MACHINED)
w237|T28|PASS|M2 Golden Scenario 7c: 800x400 R100 SEPARATE_PIECES vs CONTINUOUS_SHELL + placeCurveSeams + 4 independent corners with CHAMFER
w238|T28|PASS|M2 Golden Scenario 7d: 800x400 R400 exact 180-deg semicircle omits 0mm flat tangents and wires to developCurveSkin + placeCurveSeams
w239|T28|PASS|M2 Geometric invariants: FILLET_SUM_EXCEEDS_EDGE, THICKNESS_COLLAPSE, OPEN_BACK_CORNER_FILLET_INVALID, BULKHEAD_COLLAPSE
w240|T28|PASS|M2 Standards-driven validation (NO hardcoded 40mm): mutating workshopStandards.materialLimits changes validation & CALIBRATION_KEYS remains 11/11
w241|T28|PASS|M2 Dispatch, 3D placements, Snapshot v3 round-trip, OptionRegistry & ESM/CJS parity
w242|T28|PASS|M6 E2E compileStudioDraftToOrderPlan: 800x400 RECT_FILLETED at R20 (5+3 BLOCKED vs AUTO OK), R100, and R400 semicircle
w243|T29|PASS|placeCurveSeams staggers across 220mm studs (>= 300mm / 440mm rib jump) and inserts AUXILIARY_DOUBLE_STUD
w244|T29|PASS|placeCurveSeams handles 3-layer 3+3+3 stagger, 299mm WARNING, and infeasible BLOCKED
w245|T29|PASS|evaluateDfm enforces all 3-state DFM rules including independent sheet vs CNC bed limits
w246|T29|PASS|Full Phase 1A pipeline integrates cleanly into Snapshot v2 + CJS parity
w247|T30|PASS|CABINET_SHAPES_LIBRARY has exactly 60 valid standard cabinetry shapes
w248|T30|PASS|Polyarc geometry math: eval, split, mirror, normalize, vertex fillet
w249|T30|PASS|solveShapeDocument: COFFEE_BAR arch subtraction trims shelves and generates soffit skin
w250|T30|PASS|solveShapeDocument: ISLAND deep subtract reduces drawer unit depth and blocks DFM
w251|T30|PASS|solveShapeDocument: HOOD fixedOverallWidth deducts unlocked side cabinets and respects locks
w252|T30|PASS|exportShapeDocumentDxf emits real LWPOLYLINE with bulge group code 42
w253|T30|PASS|convertShapeDocumentToStudioRow compiles cleanly through compileStudioDraftToOrderPlan
w254|T30|PASS|35mm blind hinge pockets preserve diameter, depth, face, layer IDs, and web DFM guards
w255|T30|PASS|rotated cuts (45deg, 30deg arch, 90deg) compile accurately into CNC features without loss
w256|T30|PASS|ADD, SUBTRACT, FRAME, INTERSECT, INDEPENDENT, SHAPE_CANVAS & materials compile and round-trip losslessly on save/reload
w257|T30|PASS|backward compatibility: legacy StudioRows without shapeDocument reconstruct and compile cleanly
w258|T31|PASS|D9: roundToCutPrecisionMm rounds half-up to 0.1mm and rejects invalid/non-positive dimensions
w259|T31|PASS|D2 & S6: SEGMENTED_FACETED emits staves with unrounded-derived rawCutBlankWidthMm, independent bevels, and grain
w260|T31|PASS|D4 & S5: Golden tangent + trim (2470mm > 2400mm) triggers seam partitioning and enforces conservation law (3200 + 2*2*5 = 3220)
w261|T31|PASS|D5 & S4: resolveLayerUsefulSheetSpan handles bendability, bendDirection, grain, rotation fallback, trim, and SHEET_LIMIT_MISSING
w262|T31|PASS|D3: DOUBLE_EDGE solves two asymmetric arcs independently and snapshots validate under strict v2 schema
w263|T32|PASS|D10: 4-state OptionValue resolution short-circuits EXPLICIT_ZERO and DISABLED
w264|T32|PASS|D10 & D8: duplicateStudioRow clones spec cleanly, strips instance refs, and canonicalPayloadHash is deterministic
w265|T32|PASS|D1-D7, D9-D10, S4-S7: 6-row combined StudioDraft compiles deterministically into CanonicalOrderPlan and valid Snapshot v2
w266|T32|PASS|D6 & S7: workshopStandards changes propagate identically to engineering outputs and Snapshot v2
w267|T32|PASS|S1 & D9: invalid dimensions or missing sheet limit produce BLOCKED DFM with zero silent clamping
w268|T32|PASS|Gate 2 regression: Polygon COLUMN rejects non-positive or fractional row.quantity and legacy columnCount
w269|T32|PASS|Gate 2 regression: SEGMENTED_FACETED CURVE_ARCH rejects negative or non-finite seamJointAllowancePerSideMm / trimAllowances with BLOCKED INVALID_ALLOWANCE
w270|T33|PASS|M3 Golden Scenario 6: 4-Layer Surface DOOR_FRAME asymmetric margins (60,100,100,140), FLUTED capital clearance, KAF_TARASH 1-4 segments & FaceCanvas reconciliation
w271|T33|PASS|M3 Golden Scenario 8 & Surface Elements DFM: FLUTED + LIGHT_LINER (18/8/10 OK vs 15 BLOCKED), refEdge, bounds, bevel interference, overlap & accessories
w272|T33|PASS|M3 Golden Scenario 4 & assembly-groups.ts error codes (CONFLICTING_GROUP_*, MONOLITHIC_BLANK_*)
w273|T33|PASS|M3 Golden Scenario 5 & 16-station DAG + customWorkflowSteps validation/normalization
w274|T33|PASS|M3 3-Layer Blank Planner (MONOLITHIC_BLANK zero double-count) & column-bom exact cutlist aggregation
w275|T33|PASS|M3 Phase 8 COMPOSITE_PROJECT (Coffee Bar) compiles multi-part assembly, shifts 3D transforms, updates rowEngineeringHash & Snapshot v3 round-trips
w276|T34|PASS|04.02-F01: edge.thicknessMm numeric value drives edgeBandsMm, cutDims, totalEdgeBandLengthMm & EDGE station; invalid string blocks
w277|T34|PASS|04.02-F03: ZONE, FACE_EDGE, and ZONE_EDGE options compile into cncOps, routeStations, and dfmIssues, keeping same-named zones independent
w278|T34|PASS|04.02-F04: finish.backRalColor is registered and every affectsBom/recomputesCutDims option produces a measurable CanonicalOrderPlan difference
w279|T35|PASS|workshopStandardsSchema validates multi-CNC, multi-Vacuum, multi-Veneer, Paint, Saw, EdgeBander, and Molder limits
w280|T35|PASS|multi-CNC routing passes when at least one active machine fits and blocks when disabled
w281|T35|PASS|multi-Vacuum respects oversize, rotation, and grain-lock across presses
w282|T35|PASS|checkWorkshopMachineLimits enforces Veneer Press, Paint Booth, Panel Saw, and Edge Bander limits
w283|T35|PASS|backward compatibility: legacy/empty standards produce zero false-positive machine limit errors
s1|T36|PASS|buildParametricFurnitureDraft supports double-sided island, cutouts, attachedTrims and customParts with 0 BLOCKED
s2|T36|PASS|buildCompositeProjectDraft CAPSULE_ISLAND compiles parametric center + 2 half-round staves with 0 BLOCKED
s3|T36|PASS|buildCompositeProjectDraft L_SHAPE and ROW_X compile cleanly with 0 BLOCKED
s4|T36|PASS|voice-simulated CAPSULE_ISLAND without explicit materialId or sub-IDs compiles mixed 18mm/36mm thicknesses with 0 BLOCKED
s5|T36|PASS|user spoken prompt: 260x55x240 composite coffee bar with 6-stave column, arch + 4 ribs + 8mm soffit, plinth=0, 16mm polyurethane back, DN 2035 doors, white drawer at 750mm, top shelf, and 5-rail stemware compiles with 0 BLOCKED
s6|T37|PASS|STUDIO_TOOL_DEFINITIONS exports 12 valid JSON schemas without write-to-production tools
s7|T37|PASS|buildStudioDraftFromSpec creates valid StudioDraft that compiles and summarizes cleanly
s8|T37|PASS|applyDoorPatch updates color/design/dimensions and adds rows while keeping schema valid
s9|T37|PASS|low-height shaker drawer 600x140 compiles cleanly without BLOCKED
s10|T37|PASS|buildParametricFurnitureDraft + applyParametricFurniturePatch + applySurfaceVolumesPatch work seamlessly and compile without BLOCKED
s11|T37|PASS|user regression: 900x500x2000 Coffee Bar (two 450mm cabinets, elevated 900mm drawer, 150mm stemware, hinged Shaker doors) produces 0 BLOCKED issues
s12|T37|PASS|studio-agent-core builders honor workshopStandards.cabinetCalc settings end-to-end
m1|T38|PASS|resolveBridgeConfig uses defaults and trims env values
a1|T39|PASS|Kardo Studio V2 Backend (M2-Part 2: E02, E07, E10, KS01-KS14) E02: Free-Entry Draft Lifecycle, Assign-Customer, Atomic Convert & RBAC creates free-entry draft without customer, enforces meta validation & concurrency, assigns customer with 0 orders, and converts atomically on double-submit
a2|T39|PASS|Kardo Studio V2 Backend (M2-Part 2: E02, E07, E10, KS01-KS14) E02: Free-Entry Draft Lifecycle, Assign-Customer, Atomic Convert & RBAC rolls back cleanly on mid-transaction failure leaving draft intact with convertedOrderId = null
a3|T39|PASS|Kardo Studio V2 Backend (M2-Part 2: E02, E07, E10, KS01-KS14) E02: Free-Entry Draft Lifecycle, Assign-Customer, Atomic Convert & RBAC supports newCustomer assignment (0 orders/vouchers/stock) and extracts doorFacadeStudioDraft & draft payloads on convert-to-order
a4|T39|PASS|Kardo Studio V2 Backend (M2-Part 2: E02, E07, E10, KS01-KS14) E02: Free-Entry Draft Lifecycle, Assign-Customer, Atomic Convert & RBAC accepts optional projectTitle in ConvertDraftToOrderDto under strict ValidationPipe and applies it on convert-to-order
a5|T39|PASS|Kardo Studio V2 Backend (M2-Part 2: E02, E07, E10, KS01-KS14) E07: Server studio-compile vs @warehouse-os/wood-engine Parity matches engine BOM parts, hardware, glass, per-part dimensions, and deterministic experimental pricing across repeated runs
a6|T39|PASS|Kardo Studio V2 Backend (M2-Part 2: E02, E07, E10, KS01-KS14) E10: Material Bank, Versioned Settings, Calibration RBAC & Diff Preview seeds default experimental materials idempotently without overwriting manager-mapped profiles, joins Product, and preserves NEEDS_MAPPING
a7|T39|PASS|Kardo Studio V2 Backend (M2-Part 2: E02, E07, E10, KS01-KS14) E10: Material Bank, Versioned Settings, Calibration RBAC & Diff Preview enforces RBAC (403 for STAFF/SALES) on settings mutation & calibration, versions immutably, and previews standards diff without mutating draft
a8|T39|PASS|Kardo Studio V2 Backend (M2-Part 2: E02, E07, E10, KS01-KS14) StudioTemplate Extensions, KS01-KS14 Idempotent Seed & PII Stripping upserts KS01-KS14 idempotently without duplicates and never overwrites USER_PERSONAL templates
a9|T39|PASS|Kardo Studio V2 Backend (M2-Part 2: E02, E07, E10, KS01-KS14) StudioTemplate Extensions, KS01-KS14 Idempotent Seed & PII Stripping strips customer PII (customerId, customerName, customerPhone, deliveryAddress) whenever saving a StudioTemplate
a10|T39|PASS|Kardo Studio V2 Backend (M2-Part 2: E02, E07, E10, KS01-KS14) StudioTemplate Extensions, KS01-KS14 Idempotent Seed & PII Stripping seeds KS01-KS20 with canonical { studioRow } payloads, preserves metadata, and round-trips through studio-compile
a11|T39|PASS|Kardo Studio V2 Backend (M2-Part 2: E02, E07, E10, KS01-KS14) StudioTemplate Extensions, KS01-KS14 Idempotent Seed & PII Stripping accepts wrapped { studioRow } and unwrapped payloads for PARAMETRIC_ASSEMBLY, COMPOSITE_PROJECT, CURVE_PRESET, DOOR_STYLE, FACE_CANVAS, and COLUMN_PRESET while stripping PII
a12|T39|PASS|Kardo Studio V2 Backend (M2-Part 2: E02, E07, E10, KS01-KS14) StudioTemplate Extensions, KS01-KS14 Idempotent Seed & PII Stripping accepts optional supportedCncExportOps in workshop engineering settings
a13|T39|PASS|Kardo Studio V2 Backend (M2-Part 2: E02, E07, E10, KS01-KS14) StudioTemplate Extensions, KS01-KS14 Idempotent Seed & PII Stripping accepts expectedVersion in UpdateWorkshopEngineeringSettingsDto under strict ValidationPipe, returns 409 on stale version, and forces isExperimental=true on DEFAULT settings
a14|T39|PASS|Kardo Studio V2 Backend (M2-Part 2: E02, E07, E10, KS01-KS14) StudioTemplate Extensions, KS01-KS14 Idempotent Seed & PII Stripping enforces horizontal RBAC (403) on order-drafts lock, restore, bulk-delete, and bulk-restore
a15|T40|PASS|Phase 7 Studio Redesign API Integration (M6-API) enforces clean v3 snapshot & dynamic engineSchemaVersion: 3 across compile, delete, and readOrderSnapshot
a16|T40|PASS|Phase 7 Studio Redesign API Integration (M6-API) persists assemblyGroupId, miterTiming, blankId, surfaceSummary, cncOps, and VENEER_PRESS -> MITER -> ASSM route in CuttingListItem.designSnapshot and releases cleanly
a17|T40|PASS|Phase 7 Studio Redesign API Integration (M6-API) invalidates studioRowEngineeringHash & recreates cutting items on stave/joint/miter/margin/groove/liner/group/fillet/method changes, while ignoring rowOrder & appliedTemplateSnapshot
a18|T40|PASS|Phase 7 Studio Redesign API Integration (M6-API) routes consumables (LIGHT_LINER, STEEL_STRIP) and accessories (CAPITAL, SHELF, STEMWARE_RACK) into BOM, inventory shortages, and costing without entering sheet-panel counts
a19|T40|PASS|Phase 7 Studio Redesign API Integration (M6-API) rejects removed dto.columnCount on ExpandPhase1SpecDto and accepts dto.quantity + COMPOSITE_PROJECT StudioTemplate
a20|T41|PASS|Studio & Draft Security / Concurrency Audit Fixes (Bugs 1..10) Bug 1: enforces atomic revision CAS on concurrent updateOrderDraft so second writer gets 409 instead of silent overwrite
a21|T41|PASS|Studio & Draft Security / Concurrency Audit Fixes (Bugs 1..10) Bug 2: requires expectedRevision on all mutating draft & studio-order endpoints while exempting autosave
a22|T41|PASS|Studio & Draft Security / Concurrency Audit Fixes (Bugs 1..10) Bug 3: blocks lock stealing and rejects update/convert with 409 DRAFT_LOCKED while another user holds a live lock (unless manager uses force: true)
a23|T41|PASS|Studio & Draft Security / Concurrency Audit Fixes (Bugs 1..10) Bug 4: fails closed in assertDraftAccess and listOrderDrafts when currentUser or role is missing
a24|T41|PASS|Studio & Draft Security / Concurrency Audit Fixes (Bugs 1..10) Bug 5: refuses client-supplied studioDraft override on convert-to-order and always compiles stored draft.payload
a25|T41|PASS|Studio & Draft Security / Concurrency Audit Fixes (Bugs 1..10) Bug 6: rejects drafts without studioDraft and forbids EXPERIMENTAL materials by default unless allowExperimentalMaterials === true
a26|T41|PASS|Studio & Draft Security / Concurrency Audit Fixes (Bugs 1..10) Bug 7: validates materials & active workshop settings in compile-studio-draft and enforces order ownership on revisions & engine-snapshot
a27|T41|PASS|Studio & Draft Security / Concurrency Audit Fixes (Bugs 1..10) Bug 8: prevents duplicate autosave creation on concurrent requests and never resurrects soft-deleted autosaves
a28|T41|PASS|Studio & Draft Security / Concurrency Audit Fixes (Bugs 1..10) Bug 9: requires expectedVersion in updateWorkshopEngineeringSettings, maps concurrent P2002 race to 409, and scrubs stale calibration markers
a29|T41|PASS|Studio & Draft Security / Concurrency Audit Fixes (Bugs 1..10) Bug 10: strips free-text notes keys, phone numbers, and customer honorific attributions from template labels without harming design names
a30|T42|PASS|StudioTemplates (Wave 1 Milestone 2.1B) DTO ValidationPipe strictness rejects spoofed ownerUserId on CreateStudioTemplateDto and immutable fields on UpdateStudioTemplateDto
a31|T42|PASS|StudioTemplates (Wave 1 Milestone 2.1B) 3-Level RBAC Enforcement rejects creating, updating, or deleting KARDO_DEFAULT even for ADMIN
a32|T42|PASS|StudioTemplates (Wave 1 Milestone 2.1B) 3-Level RBAC Enforcement restricts WORKSHOP_SHARED mutations to ADMIN and MANAGER (403 for STAFF and SALES)
a33|T42|PASS|StudioTemplates (Wave 1 Milestone 2.1B) 3-Level RBAC Enforcement forces ownerUserId on USER_PERSONAL creation and limits mutation to owner or ADMIN
a34|T42|PASS|StudioTemplates (Wave 1 Milestone 2.1B) 3-Level RBAC Enforcement returns NotFoundException for non-existent template and ConflictException for duplicate code
a35|T42|PASS|StudioTemplates (Wave 1 Milestone 2.1B) 3-Level RBAC Enforcement controller enforces authenticated actor and delegates CRUD cleanly
a36|T42|PASS|StudioTemplates (Wave 1 Milestone 2.1B) Wood-Engine Zod Payload Validation accepts valid payloads for all 6 categories including STAVE_CHAIN, RECT_FILLETED, PARAMETRIC_COLUMN_V1, and COMPOSITE_PROJECT
a37|T42|PASS|StudioTemplates (Wave 1 Milestone 2.1B) Wood-Engine Zod Payload Validation rejects malformed payloads per category with BadRequestException
a38|T42|PASS|StudioTemplates (Wave 1 Milestone 2.1B) Immutable appliedTemplateSnapshot persistence across template edits persists row.appliedTemplateSnapshot into CuttingListItem.designSnapshot and remains unchanged when the template is later edited
a39|T43|PASS|StudioAgentModule exposes only safe draft-level tools and never any production conversion/authorization tools
a40|T43|PASS|StudioAgentModule accepts long multi-paragraph kitchen design messages over 10,000 characters in StudioAgentChatDto
a41|T43|PASS|StudioAgentModule creates a valid StudioDraft, rejects revision conflict, and blocks locked drafts
a42|T43|PASS|StudioAgentModule creates a bespoke Coffee Bar parametric draft and applies live surface volumes via StudioToolsService
a43|T43|PASS|StudioAgentModule creates a CAPSULE_ISLAND composite project draft via studio_create_composite_project
a44|T43|PASS|StudioAgentModule strips internal pricing fields in getPublicApprovalByToken
a45|T43|PASS|StudioAgentModule rejects revoked or expired AgentAccessTokens
a46|T43|PASS|StudioAgentModule returns 404 for Telegram webhook when TELEGRAM_BOT_ENABLED is not true
a47|T44|PASS|McpController (Streamable HTTP runtime integration) handles initialize, tools/list (11 tools), tools/call, scope enforcement, and missing auth (401)
v1|T45|PASS|measures with Y positive up and converts area quadratically
v2|T45|PASS|prioritizes midpoint and exact ends over grid
v3|T45|PASS|maps two clicks into panel coordinates, locks axis and exits
v4|T46|PASS|Blum DXF Importer for Kardo AI correctly parses DXF group codes
v5|T46|PASS|Blum DXF Importer for Kardo AI parses the standard Blum test cabinet DXF with all units and CNC holes
v6|T46|PASS|Blum DXF Importer for Kardo AI feeds imported DXF parts directly into Kardo AI nesting engine and workflow generator
v7|T46|PASS|Blum DXF Importer for Kardo AI handles empty or corrupt DXF gracefully with warning
v8|T46|PASS|counts closed CUT_OUTER line contours independently of the sheet border
v9|T46|PASS|keeps the real LWPOLYLINE contour order in the imported part snapshot
v10|T46|PASS|traces CUT_OUTER LINE entities in connected order instead of an unordered DFS
v11|T46|PASS|DXF importer & DxfImportCard fixes parses classic POLYLINE + VERTEX + SEQEND contours cleanly (ignoring header dummy 0,0 point)
v12|T46|PASS|DXF importer & DxfImportCard fixes includes pb.circles (35mm hinge holes) as DRILL/HOLE primitives in designSnapshot.geometry and aligns materialIds with materials.ts
v13|T46|PASS|DXF importer & DxfImportCard fixes decodes Windows-1256 and UTF-16 DXF bytes cleanly in decodeWorkshopTextBytes
v14|T46|PASS|DXF importer & DxfImportCard fixes clamps selectedPartIdx when toggling includeTestFiles and renders Contract #2 append vs replace actions
v15|T46|PASS|DXF importer & DxfImportCard fixes auto-detects curved/non-rectangular contours, Ø35mm hinges, Ø5mm shelf pins, inner pockets, internal grooves, and zero-CNC flat doors
v16|T47|PASS|preserves the custom workflow and independent step state for each nested copy
v17|T47|PASS|uses the existing default workflow for absent and empty custom steps
v18|T47|PASS|reports only the free space after the final placement
v19|T47|PASS|keeps different thicknesses on separate sheets for the same material ID
v20|T47|PASS|fills earlier sheets before opening another
v21|T47|PASS|carries the 3 mm DXF backing board thickness into the sheet layout
v22|T47|PASS|deducts top/bottom PVC from width and left/right PVC from length/height per canonical axis
v23|T47|PASS|skips PVC deduction when edgeDeducted is true and supports edgeThicknessBySide when default edgeThickness &lt; 0.5
v24|T47|PASS|nests 2200x500 locked-grain tall doors cleanly along sheet X axis (2440x1220) with zero unplaced
v25|T47|PASS|keeps distinct colors, materials, and WMS products separated and normalizes catalog aliases
v26|T47|PASS|emits sub-kerf edge trim cuts and aligns exclusionZones sheetIndex with sheetNumberLabel when offcuts come first
v27|T47|PASS|matches offcuts by normalized Persian material text, colorCode, and ±0.5mm thickness while blocking color/type conflicts
v28|T47|PASS|enforces unified 3-role offcut parity with wood-engine (A12 !== A123, UNVERIFIED rejection, core separation, caliper & bendability)
v29|T47|PASS|excludes SUB_ASSEMBLY / materialCostExempt parts from sheet nesting and total used area
v30|T48|PASS|CabinetCalcSettingsPanel inside WorkshopSettingsDrawer applies Kabinetkar preset, switches cm/mm unit display, updates live preview cleanly, imports JSON, and saves
v31|T49|PASS|CAD Studio Presets & Bogus Error Fixes compiles all 17 STUDIO_PRESETS (Hood Arches, Coffee-Bar Arches, Island/Corner/Kerf, Columns, Doors) with dfmStatus OK and zero row errors
v32|T49|PASS|CAD Studio Presets & Bogus Error Fixes shows 0 errors and 0 warnings in StudioBottomBar on an empty default draft & wizard draft
v33|T49|PASS|CAD Studio Presets & Bogus Error Fixes does not trigger /revisions fetch on preview/draft orderIds and preview page includes 3D viewer tab
v34|T49|PASS|CAD Studio Presets & Bogus Error Fixes creates a Hood Arch row via StudioToolDockRight, switches 2D view to seam_plan, and auto-opens column_curve in StudioInspector
v35|T49|PASS|CAD Studio Presets & Bogus Error Fixes requests true browser fullscreen to hide browser tabs and exits cleanly via Escape or fullscreenchange
v36|T49|PASS|CAD Studio Presets & Bogus Error Fixes removes Arsham completely from catalog picker and renders PlusChoob door designs + facade glass/slat overlays live on 2D Blueprint
v37|T49|PASS|CAD Studio Presets & Bogus Error Fixes activates row when focusing table inputs, renders 11 calibration labels in single-column grid, supports 3D vertical_arch orientation, and auto-syncs curveEndMm on radius change
v38|T49|PASS|CAD Studio Presets & Bogus Error Fixes aligns curved skins, back ribs, and centered vertical studs on the exact same side in 3D for both CONCAVE and CONVEX curves
v39|T49|PASS|CAD Studio Presets & Bogus Error Fixes opens NestingPanel from StudioPreviewPage when clicking ورود به چیدمان and returns cleanly to studio
v40|T49|PASS|CAD Studio Presets & Bogus Error Fixes resizes Left Inspector dock with mouse drag and resets on double click
v41|T49|PASS|CAD Studio Presets & Bogus Error Fixes deletes individual composite strips cleanly (including middle strip & PARAMETRIC_ASSEMBLY), blocks deleting last strip, and avoids duplicate IDs
v42|T49|PASS|CAD Studio Presets & Bogus Error Fixes supports quick-entry type selector + keyword detection, inline row type conversion, and Enter -> qty -> Tab back to quick-entry loop
v43|T49|PASS|CAD Studio Presets & Bogus Error Fixes manages column internal bulkheads (+/- & off/on) in BOM sub-rows, jumps directly to face editing on BOM edit click, and provides custom right-click context menu
v44|T49|PASS|CAD Studio Presets & Bogus Error Fixes supports CUSTOM_POLYGON with 0 default hidden faces, 1-click 7-sided builder + edge-width editing, unified bulkhead toggle, and per-face visibility/edit manager
v45|T49|PASS|CAD Studio Presets & Bogus Error Fixes toggles per-face miter independently (F1 ON, F3 OFF) across BOM, Unrolled 2D, and 3D scene graphics
v46|T49|PASS|CAD Studio Presets & Bogus Error Fixes renders miter bevel graphics on flat door across 2D Blueprint, 2D CNC Section, and 3D scene and supports explicit save in Left Inspector
v47|T50|PASS|AutoCAD / Photoshop / Cabinet-CAD Studio Workbench Redesign renders the desktop menu bar, opens dropdown menus, and switches to SPLIT 2D+3D viewport with ViewCube
v48|T50|PASS|AutoCAD / Photoshop / Cabinet-CAD Studio Workbench Redesign supports grain direction toggle in Option Bar and Photoshop History panel in Inspector
v49|T50|PASS|AutoCAD / Photoshop / Cabinet-CAD Studio Workbench Redesign renders interactive 4-side PVC schematic, RAL swatches grid, and SVG profile thumbnails in Inspector
v50|T50|PASS|AutoCAD / Photoshop / Cabinet-CAD Studio Workbench Redesign allows dragging, stepping, maximizing, resetting, collapsing and pulling up the bottom drawer
v51|T51|PASS|Column Plates Production Integration (Web Nesting, Routing & Wizard) forwards polygonEdgeSpecs, totalEdgeBandLengthMm, allowOffcut, plateKind, and EDGE route through nesting & wizard adapters
v52|T51|PASS|Column Plates Production Integration (Web Nesting, Routing & Wizard) round-trips DB CuttingListItem designSnapshot and detects polygon vs unbanded edges safely
v53|T52|PASS|Deliverable 2: Real 3D ExtrudeGeometry, 2D Top Plan, Visibility & ColumnPlatesManager UI builds ExtrudeGeometry (not BoxGeometry) with exact 420/363 bounds for 8-sided caps & bulkheads and handles display-only hide/isolate/xray
v54|T52|PASS|Deliverable 2: Real 3D ExtrudeGeometry, 2D Top Plan, Visibility & ColumnPlatesManager UI renders bulkhead and overhanging cap contours in Stage2DTopPlanSvg
v55|T52|PASS|Deliverable 2: Real 3D ExtrudeGeometry, 2D Top Plan, Visibility & ColumnPlatesManager UI supports top/bottom caps, heightMode, 1-click inherit body, multi-select batch thickness edit, and persistent IDs in InspectorColumnCurveTab
v56|T52|PASS|Deliverable 2: Real 3D ExtrudeGeometry, 2D Top Plan, Visibility & ColumnPlatesManager UI shows xray-body control in StudioViewer3D for COLUMN rows without crashing
v57|T53|PASS|Complex Architectural Composer, Parametric UI & 9 Cabinet/Island Presets compiles all 9 new island/coffee-bar/cabinet presets with 0 BLOCKED issues and renders 3D scenes cleanly
v58|T53|PASS|Complex Architectural Composer, Parametric UI & 9 Cabinet/Island Presets supports store composite sub-item CRUD, snap align, and multi-row merge into COMPOSITE_PROJECT
v59|T53|PASS|Complex Architectural Composer, Parametric UI & 9 Cabinet/Island Presets renders InspectorCompositeProjectTab with add, duplicate, delete and snap controls
v60|T53|PASS|Complex Architectural Composer, Parametric UI & 9 Cabinet/Island Presets exposes curved wall, countertop corner radius/cutouts/bar tier, double-sided zones, attachedTrims and customParts in InspectorParametricAssemblyTab
v61|T54|PASS|M6-Web Golden Acceptance Suite (All 8 Scenarios + Phase 7 Adapters) Scenario 1: 2-stave L column (MITER 1-edge on each stave) -> compile -> Snapshot v3 round-trip -> 3D orthogonal placement -> cutlist/nesting
v62|T54|PASS|M6-Web Golden Acceptance Suite (All 8 Scenarios + Phase 7 Adapters) Scenario 2: 3-stave U column (400 + 800 + 400 mm, ASSEMBLY_OUTER 800x400) -> exact outer dimensions & 3D U-shape
v63|T54|FAIL|M6-Web Golden Acceptance Suite (All 8 Scenarios + Phase 7 Adapters) Scenario 3: 6-stave customer column (100,150,200,200,150,100 mm; FLAT/FLUTED/DOOR_FRAME) -> zero leakage + synchronized 3-view UI highlight
v64|T54|PASS|M6-Web Golden Acceptance Suite (All 8 Scenarios + Phase 7 Adapters) Scenario 4: 5-stave column with 3 connected staves in Group A + 2 SEPARATE staves -> 1 SUB_ASSEMBLY + 2 independent COMPONENT BOM items & grouped PDF card
v65|T54|PASS|M6-Web Golden Acceptance Suite (All 8 Scenarios + Phase 7 Adapters) Scenario 5: VENEER + miterTiming AFTER_COATING -> route VENEER_PRESS -> ... -> MITER -> ASSM -> TRIM -> QC_PACK + station tablet & reprint label badges
v66|T54|PASS|M6-Web Golden Acceptance Suite (All 8 Scenarios + Phase 7 Adapters) Scenario 6: Stave with PlusChoob door frame + asymmetric margins 60, 100, 100, 140 mm (6, 10, 10, 14 cm) -> direct canvas margin edit updates ResolvedFaceCanvas & CNC ops
v67|T54|PASS|M6-Web Golden Acceptance Suite (All 8 Scenarios + Phase 7 Adapters) Scenario 7: 800x400 RECT_FILLETED at R20 (BLOCKED for 5+3 + suggested alternatives), R100 (corners + bulkheads), and R400 (180 deg semicircle + developCurveSkin & placeCurveSeams + 0mm tangents omitted)
v68|T54|PASS|M6-Web Golden Acceptance Suite (All 8 Scenarios + Phase 7 Adapters) Scenario 8: FLUTED stave + LIGHT_LINER (widthMm 18, depthMm 8, offsetMm 10) -> valid CNC ops, consumable BOM excluded from nesting, remaining-web check (10>=4 OK, 3&lt;4 BLOCKED), plus MONOLITHIC_BLANK child exclusion
v69|T55|PASS|Phase 13 — Linear Trim Studio UI, 2D Section SVG, 3D Extruded + Exploded View 01. translates all 13 LINEAR_TRIM & doubling DFM codes into Persian titles and actionable fixes
v70|T55|PASS|Phase 13 — Linear Trim Studio UI, 2D Section SVG, 3D Extruded + Exploded View 02. STUDIO_PRESETS exposes all 5 linear_trim presets and each compiles without BLOCKED errors
v71|T55|PASS|Phase 13 — Linear Trim Studio UI, 2D Section SVG, 3D Extruded + Exploded View 03. StudioToolDockRight renders linear-trim tool button, opens flyout, and adds LINEAR_TRIM preset row
v72|T55|PASS|Phase 13 — Linear Trim Studio UI, 2D Section SVG, 3D Extruded + Exploded View 04. Stage2DTrimSectionSvg renders CROWN unit ghost, main-body, top-cap, backer, overall dim & sticks summary
v73|T55|PASS|Phase 13 — Linear Trim Studio UI, 2D Section SVG, 3D Extruded + Exploded View 05. Stage2DTrimSectionSvg renders UNDER_LIGHT_COVER with 8-point FLANGED_FLUSH liner polygon and front-return-lip
v74|T55|PASS|Phase 13 — Linear Trim Studio UI, 2D Section SVG, 3D Extruded + Exploded View 06. Stage2DTrimSectionSvg renders PLINTH with waterproof seal and light liner consumable badges
v75|T55|PASS|Phase 13 — Linear Trim Studio UI, 2D Section SVG, 3D Extruded + Exploded View 07. StudioStage2D automatically shows Stage2DTrimSectionSvg when active row is LINEAR_TRIM
v76|T55|PASS|Phase 13 — Linear Trim Studio UI, 2D Section SVG, 3D Extruded + Exploded View 08. StudioInspector displays linear_trim section expanded by default for LINEAR_TRIM rows
v77|T55|PASS|Phase 13 — Linear Trim Studio UI, 2D Section SVG, 3D Extruded + Exploded View 09. InspectorLinearTrimTab switches trimCategory from CROWN to PLINTH and UNDER_LIGHT_COVER
v78|T55|PASS|Phase 13 — Linear Trim Studio UI, 2D Section SVG, 3D Extruded + Exploded View 10. InspectorLinearTrimTab updating totalLengthMm updates stick count & sheet area live
v79|T55|PASS|Phase 13 — Linear Trim Studio UI, 2D Section SVG, 3D Extruded + Exploded View 11. InspectorLinearTrimTab toggling heightBasis MAIN_BODY -> OVERALL_FACE adjusts bodyCutHeightMm
v80|T55|PASS|Phase 13 — Linear Trim Studio UI, 2D Section SVG, 3D Extruded + Exploded View 12. InspectorLinearTrimTab configuring topCap DOUBLED_PROCESSED & CLASSIC_BIT emits doubled topCap BOM items
v81|T55|PASS|Phase 13 — Linear Trim Studio UI, 2D Section SVG, 3D Extruded + Exploded View 13. InspectorLinearTrimTab setting setback +20 emits TRIM_EXPOSED_UNDERSIDE and underCrown SEPARATE_STRIP clears it
v82|T55|PASS|Phase 13 — Linear Trim Studio UI, 2D Section SVG, 3D Extruded + Exploded View 14. InspectorLinearTrimTab switching to EXPLICIT_SEGMENTS and adding a wall segment updates compiled sticks
v83|T55|PASS|Phase 13 — Linear Trim Studio UI, 2D Section SVG, 3D Extruded + Exploded View 15. InspectorLinearTrimTab enabling FULL_LAMINATION doubling increases effective thickness & BOM core layers
v84|T55|PASS|Phase 13 — Linear Trim Studio UI, 2D Section SVG, 3D Extruded + Exploded View 16. InspectorLinearTrimTab UNDER_LIGHT_COVER toggles cover thickness, liner section, seamContinuous & wireExitHole
v85|T55|PASS|Phase 13 — Linear Trim Studio UI, 2D Section SVG, 3D Extruded + Exploded View 17. InspectorLinearTrimTab toggling coatingMode to PVC_MEMBRANE triggers TRIM_VACUUM_UNDERCUT_SPLIT on overhang
v86|T55|PASS|Phase 13 — Linear Trim Studio UI, 2D Section SVG, 3D Extruded + Exploded View 18. InspectorLinearTrimTab toggling plinthWaterproofSeal adds and removes WATERPROOF_SEAL consumable in BOM
v87|T55|PASS|Phase 13 — Linear Trim Studio UI, 2D Section SVG, 3D Extruded + Exploded View 19. StudioOutliner renders LINEAR_TRIM row with Persian kind label, child parts, and working eye-hide toggle
v88|T55|PASS|Phase 13 — Linear Trim Studio UI, 2D Section SVG, 3D Extruded + Exploded View 20. buildStudioScene builds ExtrudeGeometry 3D meshes for LINEAR_TRIM with finite bounding box
v89|T55|PASS|Phase 13 — Linear Trim Studio UI, 2D Section SVG, 3D Extruded + Exploded View 21. buildStudioScene exploded mode offsets top-cap upward & forward and backer backward relative to finished mode
v90|T55|PASS|Phase 13 — Linear Trim Studio UI, 2D Section SVG, 3D Extruded + Exploded View 22. StudioCommandGrid displays LINEAR_TRIM row badge and edits total length cleanly without corrupting spec
v91|T56|PASS|Phase 14 — TRIM_STYLE Library & Linear-Meter Costing UI 01. InspectorLinearTrimTab renders live linear-meter cost & suggested sale price readout
v92|T56|PASS|Phase 14 — TRIM_STYLE Library & Linear-Meter Costing UI 02. StudioTemplatePickerDialog supports TRIM_STYLE category and filters built-in KS15–KS20 trim samples
v93|T57|PASS|Phase 15 — MOLDER_PLANER Production Line & Web Controls 01. translates all 4 TRIM_MOLDER_* DFM codes into Persian titles, details, and fixes
v94|T57|PASS|Phase 15 — MOLDER_PLANER Production Line & Web Controls 02. InspectorLinearTrimTab switches CNC_SHEET -> MOLDER_PLANER, shows cutterhead selector & activates PLANER + MOLDER
v95|T57|PASS|Phase 15 — MOLDER_PLANER Production Line & Web Controls 03. Switching molderStockKind to SOLID_WOOD excludes item from nestingParts while retaining BOM
v96|T57|PASS|Phase 15 — MOLDER_PLANER Production Line & Web Controls 04. Entering totalLengthMm=300 under MOLDER_PLANER surfaces TRIM_MOLDER_BELOW_MIN_FEED_LENGTH BLOCKED
v97|T58|PASS|M3 Web CAD Studio Capabilities T19: shorthand parser supports explicit Flat vs Volume mode, rejects non-positive/NaN/Infinity, and flags ambiguity
v98|T58|PASS|M3 Web CAD Studio Capabilities T17 & T16: nesting engine keeps grain=NONE + allowRotation=false un-transposed, respects trim=0, and scopes vacuum limit to vacuum-routed parts
v99|T58|PASS|M3 Web CAD Studio Capabilities MaterialPicker renders mapping status, validates thickness mismatch, and does not coerce unknown IDs to MDF
v100|T58|PASS|M3 Web CAD Studio Capabilities DesignLayersPanel supports add, hide (scene only), lock, and non-empty delete reassignment
v101|T58|PASS|M3 Web CAD Studio Capabilities InspectorJointsTab renders live SVG cross-section schematic, deduction formula, back-panel modes, and constraint diagnostics
v102|T58|PASS|M3 Web CAD Studio Capabilities InspectorParametricAssemblyTab edits 12-component CoffeeBar/Island/Column orientation live
v103|T58|PASS|M3 Web CAD Studio Capabilities renders FaceFeatureOp cutouts/holes in 2D SVG and native Three.js Shape.holes ExtrudeGeometry
v104|T58|PASS|M3 Web CAD Studio Capabilities DoorFacadeStudio inline header title commits on Enter, rejects empty, and cancels on Escape
v105|T58|PASS|M3 Web CAD Studio Capabilities registers all KS01..KS14 built-in samples in BUILTIN_KARDO_DEFAULT_TEMPLATES
v106|T58|PASS|M3 Web CAD Studio Capabilities supports part-to-layer reassignment and blocks Stage2D margin drag on locked layer
v107|T58|PASS|M3 Web CAD Studio Capabilities InspectorJointsTab excludes invalid BOTH option, edits clearance/groove params, and adds a new joint
v108|T58|PASS|M3 Web CAD Studio Capabilities InspectorParametricAssemblyTab edits 12-component back panel, zones, equal shelves, dividers, and stemware
v109|T58|PASS|M3 Web CAD Studio Capabilities InspectorFaceCanvasTab supports CUSTOM_POLYGON vertex editing with min-3 guard and Persian labels
v110|T58|PASS|M3 Web CAD Studio Capabilities supports PARAMETRIC_ASSEMBLY template save with metadata and WorkshopSettingsDrawer sheet/tool/vacuum controls
v111|T58|PASS|M3 Web CAD Studio Capabilities translates all 6 face-features.ts DFM codes to Persian and renders StudioStage2D PARAMETRIC_ASSEMBLY + Persian DFM badge
v112|T58|PASS|M3 Web CAD Studio Capabilities enforces lock checks on deleteRows, updatePolygonVertices, updateCurveGeometry, applyTemplateSnapshot, updateParametricBackPanel, addParametricConstraint, and removeParametricConstraint
v113|T58|PASS|M3 Web CAD Studio Capabilities translates all 46 additional engine DFM codes (including CANVAS_MARGINS_EXCEED_FACE) without generic fallback
v114|T58|PASS|M3 Web CAD Studio Capabilities blocks deleteRows when only 1 part in KS11 is locked, and blocks selectiveCopyRow & setColumnStaveCount on locked rows
v115|T59|PASS|M4 Acceptance & Challenge Suite (E01, E03, E04, E09) E01: sample KS01 (درب سادهٔ مات) compiles cleanly, builds 3D scene, edits without mutating built-in template
v116|T59|PASS|M4 Acceptance & Challenge Suite (E01, E03, E04, E09) E01: sample KS02 (درب قاب‌دار شیکر) compiles cleanly, builds 3D scene, edits without mutating built-in template
v117|T59|PASS|M4 Acceptance & Challenge Suite (E01, E03, E04, E09) E01: sample KS03 (درب ویترینی شیشه‌خور) compiles cleanly, builds 3D scene, edits without mutating built-in template
v118|T59|PASS|M4 Acceptance & Challenge Suite (E01, E03, E04, E09) E01: sample KS04 (نمای فلوت عمودی) compiles cleanly, builds 3D scene, edits without mutating built-in template
v119|T59|PASS|M4 Acceptance & Challenge Suite (E01, E03, E04, E09) E01: sample KS05 (پنل نامتقارن) compiles cleanly, builds 3D scene, edits without mutating built-in template
v120|T59|PASS|M4 Acceptance & Challenge Suite (E01, E03, E04, E09) E01: sample KS06 (نمای فیلت‌دار) compiles cleanly, builds 3D scene, edits without mutating built-in template
v121|T59|PASS|M4 Acceptance & Challenge Suite (E01, E03, E04, E09) E01: sample KS07 (پنل پشت تأسیسات) compiles cleanly, builds 3D scene, edits without mutating built-in template
v122|T59|PASS|M4 Acceptance & Challenge Suite (E01, E03, E04, E09) E01: sample KS08 (ستون عمودی چهاروجه) compiles cleanly, builds 3D scene, edits without mutating built-in template
v123|T59|PASS|M4 Acceptance & Challenge Suite (E01, E03, E04, E09) E01: sample KS09 (تیرک افقی دکور) compiles cleanly, builds 3D scene, edits without mutating built-in template
v124|T59|PASS|M4 Acceptance & Challenge Suite (E01, E03, E04, E09) E01: sample KS10 (بدنهٔ مرجع کتابخانه) compiles cleanly, builds 3D scene, edits without mutating built-in template
v125|T59|PASS|M4 Acceptance & Challenge Suite (E01, E03, E04, E09) E01: sample KS11 (کافی‌بار کلاسیک) compiles cleanly, builds 3D scene, edits without mutating built-in template
v126|T59|PASS|M4 Acceptance & Challenge Suite (E01, E03, E04, E09) E01: sample KS12 (کافی‌بار قوسی نامتقارن) compiles cleanly, builds 3D scene, edits without mutating built-in template
v127|T59|PASS|M4 Acceptance & Challenge Suite (E01, E03, E04, E09) E01: sample KS13 (جزیرهٔ آشپزخانه) compiles cleanly, builds 3D scene, edits without mutating built-in template
v128|T59|PASS|M4 Acceptance & Challenge Suite (E01, E03, E04, E09) E01: sample KS14 (دکور باز با شلف و جاگیلاسی) compiles cleanly, builds 3D scene, edits without mutating built-in template
v129|T59|PASS|M4 Acceptance & Challenge Suite (E01, E03, E04, E09) E01: sample KS15 (تاج سه‌پله ۱۰ سانت (۱۵ متر)) compiles cleanly, builds 3D scene, edits without mutating built-in template
v130|T59|PASS|M4 Acceptance & Challenge Suite (E01, E03, E04, E09) E01: sample KS16 (تاج کلاسیک روتاجی‌دوبل ۳۲ میل) compiles cleanly, builds 3D scene, edits without mutating built-in template
v131|T59|PASS|M4 Acceptance & Challenge Suite (E01, E03, E04, E09) E01: sample KS17 (تاج ممبران وکیوم PVC) compiles cleanly, builds 3D scene, edits without mutating built-in template
v132|T59|PASS|M4 Acceptance & Challenge Suite (E01, E03, E04, E09) E01: sample KS18 (پاخور دوبل لبه‌ای + لاینر + نوار آب‌بند) compiles cleanly, builds 3D scene, edits without mutating built-in template
v133|T59|PASS|M4 Acceptance & Challenge Suite (E01, E03, E04, E09) E01: sample KS19 (زیرچراغی تریشه‌ای ۵ سانت طرح‌دار) compiles cleanly, builds 3D scene, edits without mutating built-in template
v134|T59|PASS|M4 Acceptance & Challenge Suite (E01, E03, E04, E09) E01: sample KS20 (زیرچراغی کفی‌پوش لاینر فلت دوپله) compiles cleanly, builds 3D scene, edits without mutating built-in template
v135|T59|PASS|M4 Acceptance & Challenge Suite (E01, E03, E04, E09) E03: handles offline save error without fake 'ذخیره شد', ignores late responses, and isolates undo across project switches
v136|T59|PASS|M4 Acceptance & Challenge Suite (E01, E03, E04, E09) E04: layer hide affects scene only, lock blocks edits, duplicate remaps IDs, and constraint cycle/conflict reports named parts
v137|T59|PASS|M4 Acceptance & Challenge Suite (E01, E03, E04, E09) E09: 100-part scene compiles & updates incrementally within budget, preserves focus, and disposes 3D resources
v138|T60|PASS|2.1A Option UI Registry registers all 9 ROW_OPTION_DEFS groups plus hardware, allowances, edges, and catalog options
v139|T60|PASS|2.1A Option UI Registry filters visible options dynamically via visibleWhen predicates
v140|T60|PASS|2.1A Studio Store (Zustand + Incremental Compile + 50-Step Undo/Redo + Mixed Multi-Select) compiles incrementally on single-row edits and tracks recovery state
v141|T60|PASS|2.1A Studio Store (Zustand + Incremental Compile + 50-Step Undo/Redo + Mixed Multi-Select) supports Mixed multi-select aggregation and preserves differing options on bulk edit
v142|T60|PASS|2.1A Studio Store (Zustand + Incremental Compile + 50-Step Undo/Redo + Mixed Multi-Select) enforces 50-step command Undo/Redo, selectiveCopyRow, duplicateRow, reorderRows, and zero-bug edgeDeducted reset
v143|T60|PASS|2.1A Studio Store (Zustand + Incremental Compile + 50-Step Undo/Redo + Mixed Multi-Select) supports previewQuickFix (dry-run), 1-step undoable applyQuickFix, updateZone, and immutable applyTemplateSnapshot
v144|T61|PASS|preserves small and fractional dimensions
v145|T61|PASS|scales proportionally only on request
v146|T61|PASS|rejects invalid dimensions
v147|T62|PASS|Phase 0 Web Bugs (R3): columnCount removal, dim1 kind dispatch, and zero canvas leakage Bug 1: removes columnCount from presets, shorthand, conversion, and preview sample; StudioCommandGrid updates row.quantity exclusively
v148|T62|PASS|Phase 0 Web Bugs (R3): columnCount removal, dim1 kind dispatch, and zero canvas leakage Bug 2: StudioCommandGrid dim1/dim2 dispatches by columnSpec.kind without injecting diameterMm onto non-REGULAR columns
v149|T62|PASS|Phase 0 Web Bugs (R3): columnCount removal, dim1 kind dispatch, and zero canvas leakage Bug 3: resolveRowFaceCanvas, extractRawFaceCanvas, and Stage2DBlueprintSvg return null for F2 when only F1 has a canvas
v150|T63|PASS|Phase 1 Multi-Part Control, Draggable HUD & Monochrome Icon Bulk Bar allows dragging HUD position, persists to localStorage, resets on double-click, and minimizes
v151|T63|PASS|Phase 1 Multi-Part Control, Draggable HUD & Monochrome Icon Bulk Bar supports 3+ Ctrl+Click parametric parts with bulk thickness, equal X distribution, lock, and chip removal
v152|T63|PASS|Phase 1 Multi-Part Control, Draggable HUD & Monochrome Icon Bulk Bar applies chain 45° miter joinery when 3+ column staves are Ctrl+Clicked
v153|T63|PASS|Phase 1 Multi-Part Control, Draggable HUD & Monochrome Icon Bulk Bar supports Shift+Click contiguous row range selection and monochrome icon-first bulk actions in StudioCommandGrid
v154|T63|PASS|Phase 1 Multi-Part Control, Draggable HUD & Monochrome Icon Bulk Bar portals ProjectDefaultsBar MaterialPicker dropdown to document.body above navbars and closes on Escape
v155|T63|PASS|Phase 1 Multi-Part Control, Draggable HUD & Monochrome Icon Bulk Bar displays dark CAD hover tooltip when hovering over icon-only controls and hides on mouseLeave
v156|T64|PASS|Phase 1: Universal Ctrl+Click Part-to-Part Pairing, Joinery & Live Collision pairs Stemware Rack (جاگیلاسی) and Side Wall via Ctrl+Click in Outliner, applies safe gap & updates joint in-place
v157|T64|PASS|Phase 1: Universal Ctrl+Click Part-to-Part Pairing, Joinery & Live Collision detects live 3D collisions between overlapping parametric parts and exposes warning in panel & 3D toolbar
v158|T64|PASS|Phase 1: Universal Ctrl+Click Part-to-Part Pairing, Joinery & Live Collision pairs adjacent Column Staves in 2D Top Plan via Ctrl+Click and resolves Overlap A / B + Miter regardless of click order
v159|T64|PASS|Phase 1: Universal Ctrl+Click Part-to-Part Pairing, Joinery & Live Collision pairs two standalone FLAT_PANEL rows via Outliner Ctrl+Click and applies overlap deduction & common-edge miter
v160|T64|PASS|Phase 1: Universal Ctrl+Click Part-to-Part Pairing, Joinery & Live Collision supports Tool Dock pair_connect mode banner and cancels cleanly with Escape
v161|T65|PASS|Phase 1 — trustworthy studio controls snap grid for 2D drag (snapDragOffsetMm) snaps to the selected step and clamps inside the panel span
v162|T65|PASS|Phase 1 — trustworthy studio controls snap grid for 2D drag (snapDragOffsetMm) never produces floating-point noise or NaN
v163|T65|PASS|Phase 1 — trustworthy studio controls keyboard Undo / Redo Ctrl+Z undoes and Ctrl+Y / Ctrl+Shift+Z redo the last studio command
v164|T65|PASS|Phase 1 — trustworthy studio controls keyboard Undo / Redo works on the Persian keyboard layout (uses physical key code) and with Cmd on macOS
v165|T65|PASS|Phase 1 — trustworthy studio controls keyboard Undo / Redo does not hijack native text undo while typing in an input
v166|T65|PASS|Phase 1 — trustworthy studio controls keyboard Undo / Redo ignores plain Z / Alt+Z without Ctrl or Cmd
v167|T65|PASS|Phase 1 — trustworthy studio controls keyboard Undo / Redo removes the keyboard listener on unmount
v168|T65|PASS|Phase 1 — trustworthy studio controls inspector live-apply indicator (replaces fake save-piece button) has no fake save button and shows an honest applied state after an edit
v169|T65|PASS|Phase 1 — trustworthy studio controls converted order link points to the existing workshop deep link instead of the missing /orders/:id route
v170|T66|PASS|Phase 10 — Material Bank Create/Edit & Warehouse Product Mapping creates a material, maps and unlinks a warehouse product, and syncs live with MaterialPicker
v171|T66|PASS|Phase 10 — Material Bank Create/Edit & Warehouse Product Mapping enforces read-only RBAC for STAFF role
v172|T67|PASS|Wave 4 Milestone 2.6b — Combined 6-Row Acceptance E2E renders 6-row mixed draft in DoorFacadeStudio with exact summary, OK DFM status, and full Nesting parity excluding SUB_ASSEMBLY
v173|T67|PASS|Wave 4 Milestone 2.6b — Combined 6-Row Acceptance E2E ModernOrderWizard two-tier autosave (250ms local + 2000ms server) persists 6-row doorFacadeStudioDraft and studioRecovery
v174|T67|PASS|Wave 4 Milestone 2.6b — Combined 6-Row Acceptance E2E crash-safe submit and reload recovery on 6-row order: zero duplicate orders/rows, strict 6-key DTO without payloadHash, clears emergency draft only on full success
v175|T68|PASS|Phase 2 — unified eye & lock (2D / 3D / saved draft) row eye removes the row from the 3D scene and shows a notice in 2D
v176|T68|PASS|Phase 2 — unified eye & lock (2D / 3D / saved draft) hiding never changes BOM / compiled production output
v177|T68|PASS|Phase 2 — unified eye & lock (2D / 3D / saved draft) parametric part eye is stored on the part and hides it in the blueprint and 3D
v178|T68|PASS|Phase 2 — unified eye & lock (2D / 3D / saved draft) flat panel part eye maps to the row eye
v179|T68|PASS|Phase 2 — unified eye & lock (2D / 3D / saved draft) show-all clears every eye in a single undo step
v180|T68|PASS|Phase 2 — unified eye & lock (2D / 3D / saved draft) hidden / locked state survives save → reload (schema round-trip)
v181|T68|PASS|Phase 2 — unified eye & lock (2D / 3D / saved draft) locked row rejects edits until unlocked
v182|T68|PASS|Phase 2 — unified eye & lock (2D / 3D / saved draft) templates never capture hidden / locked display state
v183|T68|PASS|Phase 2 — unified eye & lock (2D / 3D / saved draft) command grid exposes eye and lock per row
v184|T69|PASS|Phase 3 — project outliner lists every row with eye and lock, and row eye/lock write to the shared store
v185|T69|PASS|Phase 3 — project outliner selection is two-way: outliner click sets the active row, and external selection highlights it
v186|T69|PASS|Phase 3 — project outliner parametric parts are grouped by layer with part eye, part lock, and layer eye
v187|T69|PASS|Phase 3 — project outliner non-parametric rows list their 3D parts and the part eye uses hiddenPartKeys
v188|T69|PASS|Phase 3 — project outliner search filters rows and parts; empty search result shows a message
v189|T69|PASS|Phase 3 — project outliner isolate keeps only the selected row in 3D; show-all restores everything
v190|T69|PASS|Phase 3 — project outliner bottom drawer no longer has a layers tab; layer manager lives inside the outliner
v191|T69|PASS|Phase 3 — project outliner the studio dock shows the outliner above the properties and can collapse it
v192|T70|PASS|Phase 4 — bug fixes + tabless context inspector & fixed DFM bar Part 1 — Phase 2/3 bug-fix regressions unhides a layer-hidden non-parametric row via store, outliner, and reflects state in command grid
v193|T70|PASS|Phase 4 — bug fixes + tabless context inspector & fixed DFM bar Part 1 — Phase 2/3 bug-fix regressions unhides a single parametric part inside a hidden layer without unhiding siblings
v194|T70|PASS|Phase 4 — bug fixes + tabless context inspector & fixed DFM bar Part 1 — Phase 2/3 bug-fix regressions toggleDesignLayerVisible is a single undo step and works even when locked
v195|T70|PASS|Phase 4 — bug fixes + tabless context inspector & fixed DFM bar Part 1 — Phase 2/3 bug-fix regressions setActiveRow clears stale activeFaceId on row change and keeps it when calling same row
v196|T70|PASS|Phase 4 — bug fixes + tabless context inspector & fixed DFM bar Part 1 — Phase 2/3 bug-fix regressions COMPOSITE_PROJECT synthesized sub-items respect hiddenPartKeys and row isolation in 3D
v197|T70|PASS|Phase 4 — bug fixes + tabless context inspector & fixed DFM bar Part 2 — Tabless Context-Aware Inspector & Fixed Bottom DFM Bar removes the 6-tab bar completely
v198|T70|PASS|Phase 4 — bug fixes + tabless context inspector & fixed DFM bar Part 2 — Tabless Context-Aware Inspector & Fixed Bottom DFM Bar filters sections by active row kind and opens only context defaults
v199|T70|PASS|Phase 4 — bug fixes + tabless context inspector & fixed DFM bar Part 2 — Tabless Context-Aware Inspector & Fixed Bottom DFM Bar toggles accordion sections independently with lazy mounting
v200|T70|PASS|Phase 4 — bug fixes + tabless context inspector & fixed DFM bar Part 2 — Tabless Context-Aware Inspector & Fixed Bottom DFM Bar opens matching accordion or DFM drawer on external store jumps
v201|T70|PASS|Phase 4 — bug fixes + tabless context inspector & fixed DFM bar Part 2 — Tabless Context-Aware Inspector & Fixed Bottom DFM Bar shows fixed bottom DFM bar with accurate pills and toggles DFM drawer
v202|T70|PASS|Phase 4 — bug fixes + tabless context inspector & fixed DFM bar Part 2 — Tabless Context-Aware Inspector & Fixed Bottom DFM Bar shows quick unlock button in header when active row is locked and unlocks on click
v203|T71|PASS|Phase 5 — single-part editing in parametric assembly (full chain + round-trip) selecting a part in StudioOutliner auto-opens the single-part editor in StudioInspector
v204|T71|PASS|Phase 5 — single-part editing in parametric assembly (full chain + round-trip) edits part dimensions (width/height/thickness), survives config rebuild, BOM, 3D and save/reload round-trip
v205|T71|PASS|Phase 5 — single-part editing in parametric assembly (full chain + round-trip) changes part material via MaterialPicker, survives rebuild & round-trip, and resets to inherited
v206|T71|PASS|Phase 5 — single-part editing in parametric assembly (full chain + round-trip) sets finish via RAL swatch & hex color picker -> updates BOM finish and 3D mesh color
v207|T71|PASS|Phase 5 — single-part editing in parametric assembly (full chain + round-trip) changes grain direction (LENGTHWISE / WIDTHWISE / NONE) in BOM, 3D and save/reload round-trip
v208|T71|PASS|Phase 5 — single-part editing in parametric assembly (full chain + round-trip) toggles visibility/build flags (excludeFromBuild, concealedStructure, hiddenInScene, exteriorVisible)
v209|T71|PASS|Phase 5 — single-part editing in parametric assembly (full chain + round-trip) locked part blocks property edits while allowing scene eye toggle; unlock re-enables edits
v210|T71|PASS|Phase 5 — single-part editing in parametric assembly (full chain + round-trip) reset-all clears every manual override in a single undoable step
v211|T72|PASS|Phase 6 — 4-face selector, joint delete, and shared edge selection 1. Parametric 4-face selector (FRONT / BACK / BOTTOM / INNER) switches faces independently across InspectorFaceCanvasTab, PartCard, store, blueprint, and BOM
v212|T72|PASS|Phase 6 — 4-face selector, joint delete, and shared edge selection 2. Joint delete & lock enforcement deletes a joint cleanly, saves on round-trip, and is undoable in one step
v213|T72|PASS|Phase 6 — 4-face selector, joint delete, and shared edge selection 2. Joint delete & lock enforcement blocks joint deletion and creation when either connected part is locked, and rejects self-joints
v214|T72|PASS|Phase 6 — 4-face selector, joint delete, and shared edge selection 3. Shared edge selection (L1 / L2 / W1 / W2) clicking a 2D edge syncs activeEdgeCode -> InspectorOptionsTab EDGE scope -> BOM edgeBandsMm & resets on row switch
v215|T73|PASS|Phase 7 — 3D Rendering Fixes (FLUTED, KAF_TARASH, CNC_GROOVE, STEMWARE_RACK, cornerRadiusMm) renders FLUTED_GROOVES for both VERTICAL and HORIZONTAL orientations, FLUTED_PERIMETER_FRAME, and coffee_bar_project_classic back-fluted-liner
v216|T73|PASS|Phase 7 — 3D Rendering Fixes (FLUTED, KAF_TARASH, CNC_GROOVE, STEMWARE_RACK, cornerRadiusMm) renders KAF_TARASH_POCKETS segments with accurate dimensions and distinct pocket centers
v217|T73|PASS|Phase 7 — 3D Rendering Fixes (FLUTED, KAF_TARASH, CNC_GROOVE, STEMWARE_RACK, cornerRadiusMm) renders CNC_GROOVE ops in 3D matching exact solved coordinates and dims
v218|T73|PASS|Phase 7 — 3D Rendering Fixes (FLUTED, KAF_TARASH, CNC_GROOVE, STEMWARE_RACK, cornerRadiusMm) renders STEMWARE_RACK with custom railCount (2, 3, 5) and pitchMm across face, COMPOSITE_PROJECT, PARAMETRIC_ASSEMBLY, and UI
v219|T73|PASS|Phase 7 — 3D Rendering Fixes (FLUTED, KAF_TARASH, CNC_GROOVE, STEMWARE_RACK, cornerRadiusMm) renders rounded-corner cutouts, rounded WINDOW_OPENING glass, rounded blind pockets, and safely clamps huge cornerRadiusMm
v220|T74|PASS|Phase 8 — Column & Curve Polish (axisOrientation, stave jointToPrev editor, curve rib/stud settings) moves axisOrientation to InspectorColumnCurveTab (STAVE_CHAIN only), updates 3D horizontal beam rotation & respects row lock, and removes it from InspectorParametricAssemblyTab
v221|T74|PASS|Phase 8 — Column & Curve Polish (axisOrientation, stave jointToPrev editor, curve rib/stud settings) edits stave jointToPrev (kind, angleDeg, deductFrom) with BOM finishedWidth effect, tree badge sync, and round-trip persistence
v222|T74|PASS|Phase 8 — Column & Curve Polish (axisOrientation, stave jointToPrev editor, curve rib/stud settings) controls curve ribSpacingMm, studSpacingMm, and generateSubstructure with compiled BOM & readout updates and round-trip
v223|T75|PASS|Phase 9 — Workshop Settings (CNC beds, multi-sheets, real calibration, version history) keeps CNC bed card visible when empty, supports quick/custom CNC beds, and manages multiple standard sheets synced with project selector
v224|T75|PASS|Phase 9 — Workshop Settings (CNC beds, multi-sheets, real calibration, version history) sends real target & caliperReadingMm on calibration, omits version=0, clears experimental banner, and manages version history
v225|T75|PASS|Phase 9 — Workshop Settings (CNC beds, multi-sheets, real calibration, version history) embeds the compact multi-machine & station limits panel inside WorkshopSettingsDrawer
v226|T76|PASS|± Volume Stack (Positive +Z & Negative -Z) + Live Z-Section Bar + 2D/3D quick-adds all 3 positive volumes and negative features into unified stack and real BOM
v227|T76|PASS|± Volume Stack (Positive +Z & Negative -Z) + Live Z-Section Bar + 2D/3D supports align center, front&lt;->back flip, lock guard, duplicate, delete, and display-only eye toggle
v228|T76|PASS|± Volume Stack (Positive +Z & Negative -Z) + Live Z-Section Bar + 2D/3D renders Stage2DLiveZSectionBar with accurate +Z/-Z/web telemetry and BLOCKED alert on front/back piercing collision
v229|T76|PASS|± Volume Stack (Positive +Z & Negative -Z) + Live Z-Section Bar + 2D/3D renders protruding 3D meshes and 2D SVG positive volumes cleanly
v230|T77|PASS|Studio Quick Entry inline specs, smart column sizing, waterfall faces & context menu navigates inline attributes with Tab/Space/ArrowDown/Enter and updates row options
v231|T77|PASS|Studio Quick Entry inline specs, smart column sizing, waterfall faces & context menu merges column manager into Settings → Fields tab and moves removed options into the expandable drawer
v232|T77|PASS|Studio Quick Entry inline specs, smart column sizing, waterfall faces & context menu keeps thickness compact and protects numeric columns from shrinking below their content floor
v233|T77|PASS|Studio Quick Entry inline specs, smart column sizing, waterfall faces & context menu controls column side count and renders cascading waterfall faces inside the expandable drawer
v234|T77|PASS|Studio Quick Entry inline specs, smart column sizing, waterfall faces & context menu shows context-specific right-click menus for column headers, option cells, rows, and preserves native inputs
v235|T77|PASS|Studio Quick Entry inline specs, smart column sizing, waterfall faces & context menu adds countertop & linear trim rows from toolbar and inherits project-level packing
v236|T77|PASS|Studio Quick Entry inline specs, smart column sizing, waterfall faces & context menu configures column top/bottom caps in drawer & right-click menu and generates TOP_CAP/BOTTOM_CAP BOM
v237|T77|PASS|Studio Quick Entry inline specs, smart column sizing, waterfall faces & context menu adds countertop cutouts & edits LINEAR_TRIM properties cleanly with zero OPTION_UNREGISTERED issues
v238|T77|PASS|Studio Quick Entry inline specs, smart column sizing, waterfall faces & context menu auto-switches DFM center to ALL scope for order-level warnings and opens from bottom bar pill
v239|T77|PASS|Studio Quick Entry inline specs, smart column sizing, waterfall faces & context menu renders printable StudioOrderSummaryTable with LTR dimensions and triggers print window
v240|T77|PASS|Studio Quick Entry inline specs, smart column sizing, waterfall faces & context menu fixes audit bugs: steelStrip cleanup, LTR cut dims, cap thickness placeholder, row paste filter, fill-down spec & popover input typing
v241|T77|PASS|Studio Quick Entry inline specs, smart column sizing, waterfall faces & context menu sets per-field defaults inside Settings → Fields and propagates them to rows
v242|T77|PASS|Studio Quick Entry inline specs, smart column sizing, waterfall faces & context menu toggles front and back 4-side miter edges graphically in the inline popover and compiles MITER_45
v243|T77|PASS|Studio Quick Entry inline specs, smart column sizing, waterfall faces & context menu supports Tab for next field, Enter & Next Piece button for next size, and Ctrl+Enter from option cell
v244|T77|PASS|Studio Quick Entry inline specs, smart column sizing, waterfall faces & context menu supports Left/Right arrow navigation immediately in open RAL color menu and enum menus
v245|T77|PASS|Studio Quick Entry inline specs, smart column sizing, waterfall faces & context menu configures edge & full doubling/tripling with per-layer thicknesses, per-edge overrides, project defaults, BOM, CNC section & 3D
v246|T78|PASS|R1 Bug Reproductions & Preserved Seams (M0) [Bug R1-1 repro] resizing a COMPOSITE_PROJECT row in StudioCommandGrid persists the new dimension and updates compiledPlan instead of reverting/no-op
v247|T78|PASS|R1 Bug Reproductions & Preserved Seams (M0) [Bug R1-2 repro] InspectorFaceCanvasTab & studio-store resolve and edit the real sub-part face inside COMPOSITE_PROJECT
v248|T78|PASS|R1 Bug Reproductions & Preserved Seams (M0) [Bug R1-3 repro] StudioPreviewPage generates a non-fixed project ID and preserves empty project without auto-refilling STUDIO-PREVIEW-1
v249|T78|PASS|R1 Bug Reproductions & Preserved Seams (M0) [Preserved Seam] InspectorColumnCurveTab supports COMPOSITE_STRIPS mode switch and FROM/TO/NEITHER joint editing
v250|T79|PASS|Shape & Volumetric Studio (Unified Multi-Tab CAD Workspace) does not crash when dragging/releasing pointer in ShapeStudioCanvas3D (yaw null-ref regression)
v251|T79|PASS|Shape & Volumetric Studio (Unified Multi-Tab CAD Workspace) renders a single unified document tab bar inside DoorFacadeStudio with main project + 5 shape tabs
v252|T79|PASS|Shape & Volumetric Studio (Unified Multi-Tab CAD Workspace) copies a shape from library tab, switches to Main Project tab, pastes via modal into useStudioStore
v253|T79|PASS|Shape & Volumetric Studio (Unified Multi-Tab CAD Workspace) opens another project directly as a new tab from the unified tab bar
v254|T79|PASS|Shape & Volumetric Studio (Unified Multi-Tab CAD Workspace) displays 60 standard shapes, filters by category, and supports Persian search in standalone mode
v255|T79|PASS|Shape & Volumetric Studio (Unified Multi-Tab CAD Workspace) moves, rotates, mirrors and copies a pasted cut with undo
v256|T79|PASS|Shape & Volumetric Studio (Unified Multi-Tab CAD Workspace) supports cross-tab Copy/Paste modal with Undo/Redo between shape tabs
v257|T80|PASS|Milestone 2.2: Shorthand Parser, Macros, Smart Paste, Grid & Split Studio Shell normalizes Persian digits and parses shorthand inputs across mm and cm units
v258|T80|PASS|Milestone 2.2: Shorthand Parser, Macros, Smart Paste, Grid & Split Studio Shell parses multi-line TSV/CSV Smart Paste and inserts rows in one undoable batch
v259|T80|PASS|Milestone 2.2: Shorthand Parser, Macros, Smart Paste, Grid & Split Studio Shell executes mirror split (Alt+M), drawer stack splitter, and column face copy macros in 1 undoable step each
v260|T80|PASS|Milestone 2.2: Shorthand Parser, Macros, Smart Paste, Grid & Split Studio Shell renders ProjectDefaultsBar controls: catalog, separated allowances, double-sided RAL, verification badge, mm/cm, Undo/Redo & autosave
v261|T80|PASS|Milestone 2.2: Shorthand Parser, Macros, Smart Paste, Grid & Split Studio Shell renders StudioCommandGrid with unified rows, BOM offcut roles + SUB_ASSEMBLY, DFM dots, Mixed multi-select, and safe shortcuts
v262|T80|PASS|Milestone 2.2: Shorthand Parser, Macros, Smart Paste, Grid & Split Studio Shell renders SelectiveCopyPopover and applies selected scope cleanly
v263|T80|PASS|Milestone 2.2: Shorthand Parser, Macros, Smart Paste, Grid & Split Studio Shell renders DoorFacadeStudio shell with 3 layout ratios, fullscreen toggle, 2D/3D tab toggle & StudioBottomBar
v264|T80|PASS|Milestone 2.2: Shorthand Parser, Macros, Smart Paste, Grid & Split Studio Shell formats uniform OptionValue states without [object Object] in bulk-edit-bar while keeping mixed badge
v265|T80|PASS|Milestone 2.2: Shorthand Parser, Macros, Smart Paste, Grid & Split Studio Shell syncs orderId in DoorFacadeStudio non-destructively without clearing undo/redo or activeFace/activeZone state
v266|T80|PASS|Milestone 2.2: Shorthand Parser, Macros, Smart Paste, Grid & Split Studio Shell does not throw SyntaxError when copying column face with no canvas yet or mirror-splitting a row without options
v267|T80|PASS|Milestone 2.2: Shorthand Parser, Macros, Smart Paste, Grid & Split Studio Shell renders projectTitle and customerName in Top Bar 1 when provided and hides the badge when absent
v268|T81|PASS|2.4 StudioInspector & 4 Engineering Tabs renders Options tab with scope switcher, visibleWhen, conflictsWith/requires, 4-state EXPLICIT_ZERO, Reset to INHERITED, and Mixed multi-select
v269|T81|PASS|2.4 StudioInspector & 4 Engineering Tabs edits FaceCanvas margins, nested splits, lock modes, copies to other rows, and applies/saves 3-level templates
v270|T81|PASS|2.4 StudioInspector & 4 Engineering Tabs supports all 4 Column modes, per-face HIDDEN_WALL overrides, 3 Curve Input Modes with live BLOCKED errors, and live BOM table
v271|T81|PASS|2.4 StudioInspector & 4 Engineering Tabs displays grouped BLOCKED/WARNING DFM issues with Before/After Quick Fix preview, WorkshopStandards status, and Revision history
v272|T81|PASS|2.4 StudioInspector & 4 Engineering Tabs renders Wave 2b standalone /admin/wood-industry/studio-preview page composing DoorFacadeStudio + StudioStage2D + StudioInspector
v273|T82|PASS|StudioNumberInput & studio numeric entry StudioNumberInput standalone behavior allows clearing and typing multi-digit numbers whose prefix is below min (e.g. 4 -> "" -> "1" -> "11")
v274|T82|PASS|StudioNumberInput & studio numeric entry StudioNumberInput standalone behavior clamps out-of-range values on blur/Enter and reverts invalid/empty drafts
v275|T82|PASS|StudioNumberInput & studio numeric entry StudioNumberInput standalone behavior supports decimals ("0." -> "0.5", "12." -> "12.0" -> "12.05"), negatives, Persian digits & decimal separators
v276|T82|PASS|StudioNumberInput & studio numeric entry StudioNumberInput standalone behavior updates displayed text on external value changes and mm&lt;->cm displayUnit switches
v277|T82|PASS|StudioNumberInput & studio numeric entry StudioNumberInput standalone behavior calls onClear on empty blur when provided
v278|T82|PASS|StudioNumberInput & studio numeric entry Design Studio integration InspectorColumnCurveTab: allows entering 11 and ۱۱ in تعداد وجه (۳ تا ۱۲), clamps out-of-range on blur, and updates BOM
v279|T82|PASS|StudioNumberInput & studio numeric entry Design Studio integration InspectorColumnCurveTab: allows clearing and typing multi-digit فاصله قید داخلی (min 50), decimal لقی قید (0..10), and keeps CUSTOM_POLYGON input mounted
v280|T82|PASS|StudioNumberInput & studio numeric entry Design Studio integration InspectorColumnCurveTab: allows typing 10 in SEGMENTED_FACETED segmentCount (min 2)
v281|T82|PASS|StudioNumberInput & studio numeric entry Design Studio integration StudioCommandGrid: clears and edits quantity ("1" -> "" -> "12") and reverts invalid dim1 blur cleanly
v282|T82|PASS|StudioNumberInput & studio numeric entry Design Studio integration ProjectDefaultsBar: supports clearing press oversize to empty before typing 15 and reflects external updates
v283|T82|PASS|StudioNumberInput & studio numeric entry Design Studio integration StudioInspector: Transform3D xMm supports negative ("-" -> "-120") and Persian digits ("۱۵۰")
v284|T83|PASS|M4 Web Studio Redesign UI — Progressive Disclosure, Staves Tree, 3-View Sync, Direct Margins & Templates defaults StudioInspector to closed, opens via "تکمیل خصایص" on a stave, exposes secondary accordion, and closes cleanly
v285|T83|PASS|M4 Web Studio Redesign UI — Progressive Disclosure, Staves Tree, 3-View Sync, Direct Margins & Templates renders Tree vs BOM bottom split tabs, supports Persian digits + cm&lt;->mm + Tab navigation, 1-click miter buttons, batch grouping, and route strip
v286|T83|PASS|M4 Web Studio Redesign UI — Progressive Disclosure, Staves Tree, 3-View Sync, Direct Margins & Templates synchronizes active stave highlight across Unrolled Elevation, Top Plan, 3D Viewer, and Stave Tree in 3-View mode
v287|T83|PASS|M4 Web Studio Redesign UI — Progressive Disclosure, Staves Tree, 3-View Sync, Direct Margins & Templates supports direct on-canvas 4-margin editing (6, 10, 10, 14 cm) without leaking across staves
v288|T83|PASS|M4 Web Studio Redesign UI — Progressive Disclosure, Staves Tree, 3-View Sync, Direct Margins & Templates applies PlusChoob models to both doors and column staves with pinned snapshot, compiles L/U/Box/6-stave presets cleanly, and saves/re-applies parametric COLUMN_PRESET
v289|T83|PASS|M4 Web Studio Redesign UI — Progressive Disclosure, Staves Tree, 3-View Sync, Direct Margins & Templates creates a STAVE_CHAIN column with "+ ستون لته‌ای", exposes quick count/form/coating/lock/delete controls, and renders direct margin blueprint immediately in 3-view mode
v290|T84|PASS|2.3 Live 2D Stage, Direct Editing, Unrolled Column, Seam Plan, CNC Section & Quick Fix Diff renders empty state when draft has no rows
v291|T84|PASS|2.3 Live 2D Stage, Direct Editing, Unrolled Column, Seam Plan, CNC Section & Quick Fix Diff renders 2D CAD Blueprint with finished vs cutDims (0.1mm), lock badges, hinge cups, and DFM anchor highlights
v292|T84|PASS|2.3 Live 2D Stage, Direct Editing, Unrolled Column, Seam Plan, CNC Section & Quick Fix Diff supports direct on-canvas inline width/height editing with Persian digits, unit conversion, and Undo/Redo
v293|T84|PASS|2.3 Live 2D Stage, Direct Editing, Unrolled Column, Seam Plan, CNC Section & Quick Fix Diff supports dragging FaceCanvas margin & divider handles validated via wood-engine with Undo
v294|T84|PASS|2.3 Live 2D Stage, Direct Editing, Unrolled Column, Seam Plan, CNC Section & Quick Fix Diff renders Unrolled Multi-Face Column Elevation (F1..F8) with Bookmatch, HIDDEN_WALL, and updates activeFaceId on click
v295|T84|PASS|2.3 Live 2D Stage, Direct Editing, Unrolled Column, Seam Plan, CNC Section & Quick Fix Diff renders Interactive Column Cross-Section with bulkheads, clickable faces, and live polygon vertex validation
v296|T84|PASS|2.3 Live 2D Stage, Direct Editing, Unrolled Column, Seam Plan, CNC Section & Quick Fix Diff renders Curve Seam Plan with ribs, studs, both DOUBLE_EDGE arcs, staggered seam markers, stagger ruler, auxiliary double studs & handle drag
v297|T84|PASS|2.3 Live 2D Stage, Direct Editing, Unrolled Column, Seam Plan, CNC Section & Quick Fix Diff renders CNC Thickness Cross-Section from wood-engine cncCrossSectionMetrics including Kerf profile
v298|T84|PASS|2.3 Live 2D Stage, Direct Editing, Unrolled Column, Seam Plan, CNC Section & Quick Fix Diff renders Before/After Quick Fix Diff Overlay via dry-run previewQuickFix and applies in 1 Undoable command
v299|T85|PASS|2.5 Lazy-Loaded Real Three.js 3D Viewer & Scene Builder builds Door (FLAT_PANEL) with 35mm HINGE_CUP cylinders on back face and CNC outlines from resolvedFaceCanvases
v300|T85|PASS|2.5 Lazy-Loaded Real Three.js 3D Viewer & Scene Builder builds 8-sided Column with F1..F8 independent faces, MITER markers, HIDDEN_WALL role, and bulkheads
v301|T85|PASS|2.5 Lazy-Loaded Real Three.js 3D Viewer & Scene Builder builds 13-pc CUSTOMER_CUTLIST Column in DETACHED_PARTS non-overlapping rack layout
v302|T85|PASS|2.5 Lazy-Loaded Real Three.js 3D Viewer & Scene Builder builds Curve/Arch 5+3 stacked skins + ribs + studs + aux double studs and DOUBLE_EDGE SEGMENTED_FACETED both arcs
v303|T85|PASS|2.5 Lazy-Loaded Real Three.js 3D Viewer & Scene Builder applies Exploded View offsets along explosionVector and Engineering wireframe/markers cleanly
v304|T85|PASS|2.5 Lazy-Loaded Real Three.js 3D Viewer & Scene Builder disposes every BufferGeometry, Material, and Texture via disposeThreeHierarchy
v305|T85|PASS|2.5 Lazy-Loaded Real Three.js 3D Viewer & Scene Builder renders StudioViewer3D with graceful WebGL fallback in jsdom, supports mode/explosion/camera/scope controls, and disposes on unmount
v306|T85|PASS|2.5 Lazy-Loaded Real Three.js 3D Viewer & Scene Builder renders StudioViewer3DLazy via next/dynamic without crashing
v307|T85|PASS|2.5 Lazy-Loaded Real Three.js 3D Viewer & Scene Builder preserves 3D camera across same-row edits, provides reset-view & box focus helpers, and only resets when context changes
v308|T86|PASS|M5 Web UI — RECT_FILLETED, Surface Drag&Drop, 4-Layer Surface, 3-Layer BOM & Composite Coffee Bar RECT_FILLETED: R20 blocked shows Persian DFM + 1-click SOLID_LAMINATED switch; R400 shows 180° semicircle badge; R100 builds 2D & 3D
v309|T86|PASS|M5 Web UI — RECT_FILLETED, Surface Drag&Drop, 4-Layer Surface, 3-Layer BOM & Composite Coffee Bar Phase 5 Drag & Drop Surface Objects + Scenario 8: LIGHT_LINER 18mm/8mm/10mm + FLUTED, pointer drag & remaining-web DFM
v310|T86|PASS|M5 Web UI — RECT_FILLETED, Surface Drag&Drop, 4-Layer Surface, 3-Layer BOM & Composite Coffee Bar 4-Layer InspectorFaceCanvasTab: PlusChoob catalog, KAF_TARASH 1-4 segments, LIGHT_LINER/STEEL_STRIP, and CAPITAL/SHELF/STEMWARE_RACK
v311|T86|PASS|M5 Web UI — RECT_FILLETED, Surface Drag&Drop, 4-Layer Surface, 3-Layer BOM & Composite Coffee Bar StudioBomTableTab: renders 3-layer blanks, finishedPieces, assemblyGroups, consumables & accessories
v312|T86|PASS|M5 Web UI — RECT_FILLETED, Surface Drag&Drop, 4-Layer Surface, 3-Layer BOM & Composite Coffee Bar Phase 8 COMPOSITE_PROJECT (Coffee Bar): tool dock preset insertion, command grid, inspector transform3D & 3D scene
v313|T87|PASS|04.02-F01: edge.thicknessMm UI numeric type & compile chain stores numeric 1 and 2 on chip click, preserves across JSON save/reload, and compiles without OPTION_VALUE_INVALID
v314|T87|PASS|04.02-F01: edge.thicknessMm UI numeric type & compile chain does NOT silently reset an invalid string edge.thicknessMm value and flags OPTION_VALUE_INVALID
v315|T87|PASS|04.02-F02: applyTemplateSnapshot contract across DOOR_STYLE, OPTION_BUNDLE, COMPOSITE_PROJECT & failure safety applies KD-DEFAULT-DOOR-NEOCLASSIC DOOR_STYLE cleanly without nesting spec.spec or spec.options, leaving non-target rows untouched
v316|T87|PASS|04.02-F02: applyTemplateSnapshot contract across DOOR_STYLE, OPTION_BUNDLE, COMPOSITE_PROJECT & failure safety applies DOOR_STYLE onto a COLUMN row face from payload.spec.canvas cleanly
v317|T87|PASS|04.02-F02: applyTemplateSnapshot contract across DOOR_STYLE, OPTION_BUNDLE, COMPOSITE_PROJECT & failure safety applies wrapped OPTION_BUNDLE { options, partEdges } cleanly without polluting row.options
v318|T87|PASS|04.02-F02: applyTemplateSnapshot contract across DOOR_STYLE, OPTION_BUNDLE, COMPOSITE_PROJECT & failure safety supports COMPOSITE_PROJECT in FaceCanvas schema and applyTemplateSnapshot, and never corrupts draft on invalid apply
v319|T87|PASS|04.02-F04: Full UI & ProjectDefaultsBar option registry parity verifies every key in OPTION_UI_REGISTRY and ProjectDefaultsBar is registered in ENGINEERING_OPTION_REGISTRY with valid choices
v320|T88|PASS|Milestone 2.6a — Wizard, Autosave, Crash-Safe Submit & Nesting Integration shouldDefaultToDoorFacadeStudio defaults DOOR/FACADE to studio and preserves legacy drafts
v321|T88|PASS|Milestone 2.6a — Wizard, Autosave, Crash-Safe Submit & Nesting Integration TestBlumStep2Container renders exact tab order, defaults to DoorFacadeStudio on DOOR, and preserves legacy quick_entry drafts
v322|T88|PASS|Milestone 2.6a — Wizard, Autosave, Crash-Safe Submit & Nesting Integration excludes SUB_ASSEMBLY parts from NestingPanel while retaining sheet-nestable COMPONENT parts
v323|T88|PASS|Milestone 2.6a — Wizard, Autosave, Crash-Safe Submit & Nesting Integration buildCompileStudioDraftPayload emits strictly the 6 whitelisted keys and NEVER includes payloadHash
v324|T88|PASS|Milestone 2.6a — Wizard, Autosave, Crash-Safe Submit & Nesting Integration StudioErrorBoundary catches render errors with Persian recovery UI and resets cleanly
v325|T88|PASS|Milestone 2.6a — Wizard, Autosave, Crash-Safe Submit & Nesting Integration crash-safe submit: sends cuttingRows: undefined, preserves pendingOrderId & emergency draft on compile failure, and skips createWoodProductionOrder on reload retry
v326|T88|PASS|Milestone 2.6a — Wizard, Autosave, Crash-Safe Submit & Nesting Integration blocks submission when DFM status is BLOCKED and requires explicit acknowledgment dialog when DFM status is WARNING
v327|T88|PASS|Milestone 2.6a — Wizard, Autosave, Crash-Safe Submit & Nesting Integration does not invoke optimizeMultiMaterial on Studio keystrokes in Step 2 door_facade_studio, and computes Nesting with SUB_ASSEMBLY excluded on nesting tab and Step 3
v328|T88|PASS|Milestone 2.6a — Wizard, Autosave, Crash-Safe Submit & Nesting Integration forwards projectTitle and customerName into DoorFacadeStudio top-right header badge
