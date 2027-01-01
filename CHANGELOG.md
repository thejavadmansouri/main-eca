# Changelog

## Unreleased

- Guard finished stock counts against intervening movements. Recount previously finished cards without a snapshot before applying. Require material issue before crediting finished goods, serialize installation completion and machine usage, and reject unknown installation states.

- Edit individual plan walls, split or merge straight runs and move cabinets across walls. Keep wall-relative openings, fitted forms, utilities and installation datums together. Pick a visible wall in 3D or Shift-click to move the selected object. Drag islands along both plan axes.

- Generate open carcass profiles from a closed STL or four front depths. Preview tilted fitting axes, axial depth, clearance and entry/end geometry. Export support remains subject to the workshop operation list.

- Fit room units into closed elevation profiles and through openings with a saved clearance. Wall-relative 3D service segments use swept clearances and slab-clipped backing profiles in the production plan.

- Room Studio exposes quick door and column entry, common workshop settings, wall service clearances and backing cutouts, editable coffee bar bays, per-part production steps and project estimates.

- Studio room cabinets support project calibration of measured stock, edge deductions, saw and CNC clearances, hinges, drawer slides and assembly gaps. Rebuilds are undoable. DXF and machining reports use raw stock coordinates when banding is deducted.

- Room design supports fractional wall and unit entry, edge snapping, linked row resizing, drawer clearances and edge-relative fittings. Cabinet offsets follow rebuilt panels. The parts package now compares the installed model with the cut list and includes drilling and stock CSV files alongside DXF drawings.

- Studio adds fronts with orthogonal double curvature and STL export. Unconfirmed press stock blocks cutting. Folding pairs and parallel lift arms share the 3D motion timeline with sampled interference checks. These checks use bounding volumes and do not certify real hardware clearances.

- Studio supports cylindrical single-layer fronts, separate installed and developed dimensions, a forming sheet, and motion previews. A searchable hardware catalog links selected templates to manufacturer documentation. Forming allowances, runner mounting and tool setup require shop verification.

- Studio adds mirrored L and diagonal cabinets, individual arched, elliptical, inverse and rounded door profiles, and part-level hardware hole patterns. Production geometry now includes profiled sheet parts and front/back drilling, with CSV, DXF and an operations manifest. Machine setup and hardware templates require workshop verification.

- Kardo Studio connects room plans, elevations, 3D cabinet placement and sheet nesting. Openings and unit positions are stored in the optional roomPlan on a v2 draft. Designers can distribute drawers, shelves, solid and glazed fronts across bays, reuse a layout, place islands and set worktop corner radii. The order summary distinguishes assembly dimensions from the count of sheet parts. Room geometry does not create stock. Existing free drawing, shape tabs and manufacturing views remain available.

- Studio adds Offset to the drawing board, advanced toolbar and context menu for supported flat faces. Press F, drag on the profile or enter a distance in millimetres. Save an editable guide, cut a pocket or opening, or enlarge an independent panel to the outside contour. Guides stay out of the cutting list and machining operations.

- Studio now applies Delete to the selected pieces in the drawing, 3D view and parts list. A single undo restores a multi-piece deletion and its selection. Surviving shelves retain their IDs and heights when the unit is rebuilt. Locked pieces and supporting shelves with dependent units block deletion with a reason.

- Studio now puts Add drawer in both the drawing board header and the advanced project toolbar. The command previews a new drawer unit, a change to the current drawer count or an installation in an available opening. The inside view explains how to edit a cabinet that already has drawers.

- Studio adds a combined 2D and 3D drawing view and a rotatable preview in eight board dialogs. The model shows shelf edits, assemblies, doors and nested drawer units before applying. Automatic framing follows visible parts and respects manual camera moves. Hinge cups, drawer slide bores and blind openings now cut into the displayed solid at their specified depths.

- Studio lets you pin the left edge, centre or right edge while resizing a panel or shelf. Board connections offer six faces, a clickable placement preview and millimetre offsets. Select an opening to add a shelf, doors, a cabinet or drawers. Supported units follow their base and keep their own cut pieces. Selecting an existing shelf opens its dimensions and placement for editing.

- Admins and managers can edit their own sent chat messages and captions on the web and Android. The messenger marks edits and keeps attachments, replies and read status. File selection accepts all extensions, up to five attachments per message and 10 MiB per file. Web and desktop users can also drop files into a conversation.

- Studio now shows actions for the clicked piece or its selected group. Ctrl-click or choose a second part from the context menu to inspect shelf and side contact, clearance and insertion in millimetres. An assembly keeps two cut pieces. Positive insertion is a design preview and blocks manufacturing because it does not generate a groove.
- Compatible flat panels can be previewed and merged into one connected cut piece. Quick-entry panels receive drawing positions when mounted, with a single undo step.

- Studio previews the 3D piece under the pointer with a thin yellow outline. The selected piece keeps its blue outline.

- Studio outlines the clicked 3D piece in blue while preserving its material. Click empty space or press Escape in the viewport to clear the outline.

- Studio now lists saved server projects from draft summaries, fetches each model on demand, and renders glass infill transparently in the assembled view.

- Streamlined the Persian Studio project screen, drawing palette, advanced workspace and cutting view. Selection no longer draws accidental rectangles. Returning from nesting restores the board zoom, pan, snapping preference and 2D or 3D mode. Empty projects now show one instruction in place of a manufacturing error.

- Freeform CNC nesting separates stock by material and thickness. Studio checks every sheet against the project piece list and offers a review-only ArtCAM ZIP with closed contours, machining layers and a per-sheet manifest. Manufacturing issues linked to a row now reopen that row for editing.

- Rectangular drawing board panels can snap to parallel edges and attach to six faces in 3D. Saved connections follow edits to the base panel. The preview highlights overlapping panel bounds and blocks conflicting connections. Missing references and collisions after edits appear in manufacturing checks.

- The drawing board now lays out editable hinge cups on rectangular panels and cabinet doors and paired slide holes on drawer sides. Finished dimensions drive the bore centers, 3D markers and machining records. The ArtCAM review DXF keeps bores as circles and labels front and back layers separately, viewed from the front without flipping. Check drilling dimensions against the actual fittings and workshop settings.

- Studio adds arched sheet parts, convex and concave bent panels, four-stave boxes, regular polygons and round-corner columns to the drawing board. The board and advanced Studio share cross-sections, face editing, project history and manufacturing rows. New four-stave boxes use the full finished width of each face. Pressing Enter and leaving a stave field no longer records a duplicate edit.

- Studio now builds standalone base cabinets and mixed interiors on the board. Arrange up to four bays with doors, open shelves or drawer stacks, inspect the inside without removing fronts, and add a stemware rack below the coffee bar display shelf. Dividers, drawers and shelves rebuild from the current carcass dimensions. The island back follows the offset body under the worktop.

- Studio's drawing board now assembles a shelf between two side panels, with generated or existing sides, additional shelves, an optional countertop and a front. Mounted groups stay together in 3D and retain independent machining and nesting rows. Missing parts and interference block manufacturing until repaired or detached.

- Loose sketches can become shelves, left or right sides, countertops or door fronts on the Studio board. The 3D properties panel uses the same part type and dimensions as the drawing, with local contours and machining preserved for nesting.

- Studio's drawing board now supports per-shape names, quantities, materials, finishes, grain and rectangular edge and hardware settings. Coffee bars and islands can be built from dimensions alongside loose panels, edited by part and face, viewed in 3D and sent to the shared nesting plan. New bodies use the selected stock thickness for the base, doors and plinth.

- Column staves and polygon faces share the door grid and expanded fields. Hardware, PVC, finish and cutting allowances apply to the selected panel while the assembly path stays intact.

- Studio quick entry now edits an individual column face or stave with the door design tools. Independent stave heights and face machining follow the selection through the cutting list and CNC plan.

- Studio keeps canvas selection and visible pieces synchronized during undo and redo. The sketch and combination previews have their own history in the top bar.

- Studio can draw circles, ellipses, semicircles and polygons on the board. The sketch tool suggests closed contours from drawn edges and lets users preview cuts before applying them.

- Studio supports free rotation on the simple canvas and for the second shape during combination. Panel stock and machining coordinates stay local to the part.

- Studio combines two flat panels with a live preview, exchanges closed shapes with the advanced editor and records the outer contour separately from the rectangular stock for DXF review.

- Studio supports editable curved grooves, rectangular pockets, through cuts and raised pads on a panel. Shape tabs show their own tools and dimensions.

- Studio opens new projects on a simple panel canvas with drag, resize, millimetre entry, clipboard commands, undo and redo. Advanced tools and editable samples remain available. Shape drags now record a single undo step.

- Removed the floating design preview toolbar on desktop and mobile. Saved appearance preferences and read-only notifications remain active.

- Studio — interactive Cafe Bar starter, searchable projects and samples, quick focus and project switching, on-demand nesting, and closed DXF contours for ArtCAM review.
- CRM — allow a no-call task when the only calls happened before the lead entered its current stage.
- HR — coordinated salary voucher reversals for administrators and local comparison of payroll exports with configurable bank response columns and statuses.

- Payroll — separate salary and advance voucher sources, guard manual reversals, reconcile eligibility at finalization, settle zero-net slips and require confirmation for overlapping Paya exports and log each issued file.

- CRM — sales tasks, stage history, pipelines, goals, reports, inquiry forms and optional coaching. No-call reminders check activity since entry into the current stage.

- Studio — isolate template and sample projects, guard unsaved work, count physical blanks, show blocking DFM issues before nesting and export a part-local machining review report.

- Studio S7 — Render on demand with preview finishes, lighting, shadows and downloadable PNG.

- Studio S6 — Build and resize linear kitchen runs with base units, wall units, doors and shelves.

- Studio S5 — Draw a custom arch in its own tab and place it on a resizable Cafe Bar.

- Studio S4 — Persist profile dimensions and safely rebuild anchored fronts after resizing.

- Studio S3 — Attach profiles to the front with explicit edge anchors and flush joints.

- Studio S2 — Extrude closed relief profiles and single polygon pockets with a solid floor.

- Studio S1 — start an empty counter with three dimensions. Open sample projects on demand.

- Studio — fit the 2D blueprint to the available viewport and give the canvas more room in fresh default layouts.

- Studio — panel paste uses the existing surface converter for curved profiles, with explicit through or blind depth and separate project part actions. New sessions start with an empty shape clipboard.

- Studio — edit dimensions, material and inspector sections in compact right-click submenus.

- Studio — top-bar fullscreen and part-specific settings from the context menu.

- Studio — compact submenu headers with minimize, maximize, restore, close and individual workspace display preferences.

- Studio — grouped View and Settings controls, per-workspace menu order and overflow, optional manufacturing defaults bar.

- Studio — dockable panel groups, floating windows, panel recovery, Canvas Focus, user layouts and validated workspace import/export.

- Studio groups project actions, workspace views and manufacturing defaults into three top bars. Project settings and the sample project are in File. Undo and redo follow the active editor.

- Studio now has a collapsible labeled tool dock, cross-category model search, direct blank assembly creation and shortcuts to inspector sections.

- Studio M2 adds blank parametric assemblies and nested furniture editing. Composite merges retain quantities and edge options. Rebuilds preserve manual joints, constraints and dimension overrides, and removed dependencies require review before production.

- HR now supports attendance-based payroll defaults, period finalization, treasury-backed salary and advance payments, employee payslip printing and a five-sheet period workbook.
- Workshop tools and machines now support archival, equipment links, assigned-user reminders and repair orders. Added an admin opening fixed-asset register with monthly straight-line depreciation and scrap vouchers. Apply the equipment, fixed-asset and payroll attendance migrations before deployment.

- Studio M0 validates sheet inputs and placements, fits curved presets to their requested bounds, and preserves DXF bulges during freeform nesting import.
- Studio M1 binds manager approval to the compiled plan and revision, revokes stale links on edits, and requires manager approval for agent-created drafts. Apply migration 20261229031500_studio_approval_plan before deployment. Reopen and approve previously locked, unconverted manager drafts before conversion.

- Fix public appointment responses, booking lead time, cancellation delivery, SMTP TLS and CRM refresh. Add calendar resource, reminder and email settings, manual Google pull, watch renewal, daily CRM actions, Kanban drag and drop, and after-sales assignment. Add customer CRM summaries, upcoming portal appointments, scoped reminder links, optional Google auto-sync and paginated CRM APIs. Standalone public bookings require migration 20261229100000_public_booking_resources.

- Studio 2D blueprint adds temporary distance, angle and rectangular area measurements with snapping and axis locking.

## v0.1

- Initial Project

---

## v0.2

- Voice Inventory MVP
- Barcode Scan
- Inventory Engine

---

## v0.3

- Warehouse Schema
- Supplier Foundation
- Product Pricing
- Transfer
- Inventory Logs
- Multi Location

---

## Unreleased

### ترمیم تاریخچه Migrationهای Prisma و آماده‌سازی محیط ابری Codespaces (2026-12-28)

- افزودن مایگریشن جبرانی idempotent در `apps/api/prisma/migrations/20261014000000_erp_core_modules_catchup` برای ۵۳ جدول، ۵ enum، ۱۹ ستون و ایندکس‌ها/کلیدهای خارجی جاافتاده بین `20261013` و `20261119` (از جمله `ProductionOrder` و `WoodOffcut`) به‌گونه‌ای که هم روی دیتابیس کاملاً خالی (`prisma migrate deploy`) بدون خطای `P3018` اجرا شود و هم روی نصب‌های موجود بدون تداخل و از دست رفتن داده اعمال گردد.
- افزودن مایگریشن `20261228000000_cheque_status_and_machine_index_catchup` برای همگام‌سازی مقادیر `ChequeStatus` (`PASSED`, `RETURNED`, `CANCELLED`) و ایندکس `Machine_code_idx`.
- بازطراحی `.devcontainer/devcontainer.json` همراه با `.devcontainer/docker-compose.yml` (PostgreSQL 17 ایزوله)، `.devcontainer/post-create.sh` (تولید امن `JWT_SECRET`، اجرای `prisma migrate deploy` و سید امن `seed.ts` + `seed-dev.ts`)، پورت‌های خصوصی `3000`/`3001` و بهینه‌سازی حافظه برای Codespace با ۲ هسته و ۸ گیگابایت رم.
- افزودن پشتیبانی دامنه‌های پیش‌نمایش Codespaces (`*.app.github.dev`, `*.github.dev`) در `apps/web/next.config.ts` (`allowedDevOrigins`) و `apps/api/src/main.ts` (CORS مشروط به `CODESPACES=true`) و مستندسازی گردش کار چندایجنتی و همگام‌سازی امن لوکال در `docs/CLOUD_WORKFLOW.md`.

### استودیو طراحی شکل و ترکیب حجمی (Shape & Volumetric Studio) در `wood-engine` و `DoorFacadeStudio` (2026-12-21)

- افزودن ماژول هندسی `@warehouse-os/wood-engine/src/geometry/shape-composer/` شامل موتور Polyarc (`shape-library.ts`)، بانک **۶۰ شکل استاندارد کابینت‌سازی و CNC** در ۷ دسته با اصطلاحات استاندارد فارسی، ابزارهای ویرایش گره/قوس/فیلت محدب و مقعر (`applyVertexFillet`, `splitPolyarcSegment`, `mirrorPolyarc`) و حل‌گر ترکیب حجمی (`shape-boolean-solver.ts`) با پشتیبانی از `SUBTRACT` / `ADD` / `INTERSECT` / `FRAME` / `INDEPENDENT`، کسر هوشمند عمق یونیت جزیره، عرض طبقات کافی‌بار، عرض کابینت‌های کناری هود، بررسی فنی DFM، خروجی واقعی DXF با کد قوس `42` (Bulge) و تبدیل مستقیم به `StudioRow`.
- افزودن محیط چندتبی `ShapeStudioWorkspace` هم‌سبک گرافیک `CAD_THEME` استودیوی طراحی کاردو (`#18191c` / `#28292d` / `#303237` / `#2f7fe0`) با ۵ تب پیش‌فرض (`بوم طراحی شکل`، `کافی‌بار`، `جزیره آشپزخانه`، `باکس بالای گاز`، `درب و نمای CNC`)، امکان ایجاد تب جدید و باز کردن از پروژه‌های دیگر، کپی/پیست بین تب‌ها (`Ctrl+C`/`Ctrl+V`) همراه با دیالوگ انتخاب عملیات پیست، پنل لایه‌های غیرتخریبی با `Undo`/`Redo`، پیش‌نمایش هم‌زمان دوبعدی و سه‌بعدی، لیست برش و دانلود DXF.
- اتصال بدون بازگشت (Zero-Regression) از نوار بالا، منوی `ابزار` و نوار ابزار سمت راست `DoorFacadeStudio` بدون تغییر در رفتار قبلی استودیو.
- افزودن تست‌های واحد در `packages/wood-engine/test/shape-composer.test.mjs` و `apps/web/src/components/wood/door-facade-studio/__tests__/shape-studio.test.tsx`.

### بازطراحی ورود سریع استودیو: تکمیل خصایص درون‌ردیفی، عرض هوشمند و منوی راست‌کلیک زمینه‌محور (2026-12-21)

- افزودن ویرایش درون‌ردیفی خصایص (`پوشش`، `رنگ RAL`، `مدل`، `PVC` چهارلبه، `فارسی‌بر ۴۵°`، `گازور`، `دستگیره`، `جهت رگه` و تمام گزینه‌های قابل ارتقا) با ناوبری کامل کیبوردی (`Tab`، `Space`، جهت‌ها، `Enter` برای ثبت و حرکت به سلول بعدی، `1..9`، `0/Backspace`، `Ctrl+C/V/D` و `Alt+Q`).
- افزودن سیستم مدیریت، کم‌وزیاد و جابه‌جایی ستون‌ها (`ستون‌ها`) و پنجره `تنظیمات` کنار `+ درج`، عرض هوشمند و فیت بدون اسکرول افقی با محافظت کف عددی (`colgroup` + `table-layout: fixed` + تغییر عرض RTL و Auto-Fit با دابل‌کلیک) و حذف `(mm)` از سرستون‌ها به‌صورت پیش‌فرض.
- افزودن کنترل تعداد اضلاع و طراحی آبشاری مستقل هر ضلع ستون در پنل بازشونده زیر ردیف (`RowExpandedSpecsDrawer`) به‌همراه نگه‌داشت کامل BOM و کنترل‌های قید داخلی.
- بهینه‌سازی `StudioContextMenu` به ۵ حالت مجزا (هدر ستون، سلول خصیصه، ضلع/لت ستون، ردیف، و بوم) و انتقال تمام عملیات کپی/پیست/جابه‌جایی/اعمال گروهی به منوی راست‌کلیک و میانبرهای کیبوردی، و اصلاح کلیدهای `edge.bandsMm`، `hardware.hingeSide` و `edge.miter` در نوار ویرایش گروهی.
- تکمیل فاز دوم ورود سریع استودیو: افزودن کنترل **بستن بالا و پایین ستون** (`سقف`/`کف` در زیرمنوی تکمیلی، ستون انتخابی `سقف/کف` و راست‌کلیک با کپی/پیست)، دکمه‌های سریع **`+ صفحه / کانتر`** و **`+ تاج / پاخور`** (`LINEAR_TRIM`)، انتخاب‌گر **بسته‌بندی کل سفارش**، پریست‌های ستون **`دکور`** و **`صفحه`**، ویرایشگر کامل **برش سینک/گاز/پریز/سوراخ گرد/کنج L** و **نوار استیل دقیق** (عرض، نصب و فاصله) به‌همراه ۴ گزینه رجیستری (`hardware.hingeCount`، `finish.backRalColor`، `surface.miterTiming`، `edge.thicknessMm`) و ۴ ستون `spec.*` بدون آلوده کردن `row.options`.
- افزودن پنل تشخیص و رفع دقیق خطا/هشدار DFM در دیالوگ آزادسازی سفارش (`OrderStageReleaseDialog`) و آزادسازی اعتباری قرارداد (`ProjectContractModal`) به‌همراه چک‌باکس تأیید صریح هشدارها (`acknowledgeDfmWarnings`)، لینک مستقیم به استودیو و حذف نمایش اشتباه دکمه تأمین کسری انبار هنگام خطای DFM؛ ارتقای مرکز DFM استودیو (`InspectorDfmRevisionsTab`) با سوییچ خودکار روی «کل سفارش» هنگام وجود هشدار سطح سفارش، دکمه پرش به ردیف و کلیک‌پذیر کردن شمارنده‌های خطا/هشدار نوار پایین (`StudioBottomBar`).
- افزودن جدول خلاصه سفارش قابل چاپ A4 (`StudioOrderSummaryTable` و `StudioOrderSummaryDialog`) با ابعاد `dir="ltr"`، نمایش کامل پوشش/رنگ/مدل/خصایص و وضعیت DFM در نوار پایین استودیو (`خلاصه و پرینت`)، صفحه چیدمان (`studio-preview-nesting-view`)، دیالوگ تبدیل به سفارش تولید و دیالوگ تأیید ثبت نهایی ویزارد سفارش.
- رفع ۷ باگ بررسی‌شده: پشتیبانی `?orderId=` و `?openDfm=1` در `studio-preview` برای باز کردن مستقیم پروژه متصل به سفارش و کشوی DFM، جلوگیری از ربوده شدن کلیدهای عددی/جهتی/Backspace داخل ورودی‌ها و `select`های پاپ‌اور `سقف/کف ستون`، فیلتر کردن خصایص نامربوط و عبور از `applyRowOptionPatch` در پیست ردیفی راست‌کلیک، اصلاح `fill-down` و یکسان‌سازی کلیپ‌بورد `column.caps` در منوی راست‌کلیک، پاک‌سازی خودکار `STEEL_STRIP` هنگام بازنشانی `decor.steelStrip` به `ندارد`، افزودن `dir="ltr"` و tooltip فرمول به ستون برش جدول اصلی، و نمایش `placeholder="ارث"` به‌جای `0` در ضخامت سقف/کف ستون.

### ثبت باگ‌های روند تولید و محاسبه خودکار متراژ/ساعت کاری ماشین‌آلات و ابزارها از ایستگاه متصل (2026-12-21)
- ثبت ۱۶ باگ تأییدشدهٔ روند تولید (از آزادسازی تا تحویل نهایی، `F1`–`F16`) در `docs/BACKLOG.md`
- افزودن فیلد `Machine.metersPerHour` و کلید یکتای `sourceKey` روی `MachineEvent` و `ToolEvent` (همراه با مایگریشن افزایشی `20261221060000_machine_station_usage_tracking`)
- ایجاد ماژول `machine-usage-calculator.ts` جهت محاسبه دقیق متراژ قطعات در هر ایستگاه (`SAW`، `EDGE`، `CNC`، `MITER`، `VENEER_PRESS`/`VACUUM` و سایر ایستگاه‌ها) و تبدیل به متر یا ساعت کاری
- اتصال خودکار و ضددوباره‌شماری کنتور ماشین‌آلات فعال و ابزارهای نصب‌شده (همراه با تغییر وضعیت خودکار به `NEEDS_SHARPENING`) در تحویل بین‌ایستگاهی، اسکن بارکد و تغییر دستی مرحله
- افزودن `stationWorkload` زنده (متراژ و ساعت برآوردی صف ایستگاه، تعداد سفارش/قطعه، سهم ماشین‌های فعال، تفکیک کارکرد خودکار از دستی) به APIهای ماشین‌آلات و `linkedMachines` به `getWorkstations`
- به‌روزرسانی صفحات وب ماشین‌آلات (`/admin/machines`، `/admin/machines/new`، `/admin/machines/[id]`، `/admin/machines/report`)، دیالوگ مدیریت ایستگاه‌ها، نوار ابزار ایستگاه، تب ابزارها و `MachineDto.kt` در اندروید

### دستیار هوشمند: کلید از پنل، پاسخ سریع رایگان، و گزارش هزینه به تومان (2026-12-17)
- افزودن مدیریت گرافیکی کلید API و مدل هوش مصنوعی در پنل تنظیمات (رمزنگاری AES-256-GCM، نمایش ۴ رقم آخر، تست اتصال زنده، دریافت لیست مدل‌ها، نرخ دلار به تومان، سقف بودجه ماهانه و جدول قابل ویرایش تعرفه مدل‌ها)
- رفع سازگاری Gemini 3.x (`x-goog-api-key`، حفظ `thoughtSignature` و `functionCall.id` در چرخه ابزار و محاسبه `thoughtsTokenCount`) و تنظیم مدل‌های پیش‌فرض `gemini-3.5-flash-lite` (عمومی) و `gemini-3.5-flash` (طراحی دقیق)
- افزودن موتور قطعی ۱۱ سوال آماده فارسی بدون مصرف API (`QuickIntentRouterService`) با کنترل دسترسی نقش و تبدیل خودکار مبالغ به تومان
- غنی‌سازی کانتکست حالت طراحی (`mode='design'`) با اسنپ‌شات فشرده پیش‌نویس و ردیف‌های انتخاب‌شده + فرم «توضیح پروژه» (`[PROJECT_BRIEF]`)
- افزودن ثبت کامل مصرف و هزینه API (`AiUsageLog`)، برچسب هزینه تومانی زیر هر پیام، هزینه کل هر طراحی در استودیو و صفحه گزارش `/admin/settings/ai-usage`

### Kardo Studio Agent, Floating Chat & Universal MCP Server (2026-12-17)

- افزودن پکیج `@warehouse-os/studio-agent-core` و پل `stdio` (`packages/kardo-studio-mcp`) برای طراحی و ویرایش درب و نما روی `WoodOrderDraft` بدون دسترسی خودکار به خط تولید.
- پیاده‌سازی ماژول `StudioAgentModule` در `apps/api`: چت SSE (`/studio-agent/chat`) با ارائه‌دهنده قابل تعویض (OpenAI، OpenAI-compatible، Gemini، Anthropic، Webhook)، سرور استاندارد MCP (`/mcp`) با توکن `kardo_pat_...`، و زیرساخت غیرفعال ربات تلگرام.
- پیاده‌سازی چت‌باکس شناور (`Ctrl+/`), همگام‌سازی زنده استودیو (`?draftId=`), گیت تأیید کارفرما (`/portal/studio-approval/[token]`) و تأیید/قفل مدیر در استودیو، صفحه تنظیمات و مستندات جامع در `docs/studio-agent/`.

### Shelf roll labels: real PDF like 100200_big (2026-10-10)

- تحقیق TSPL/TTP-244 + هندسهٔ `100200_big` در `docs/label-printing.md`.
- رول قفسه دیگر HTML-با-پسوند-pdf نیست: PDF واقعی با MediaBox ۱۰۴×ارتفاع.
- عرض تکهٔ رول ۱۰۴mm (نه ۱۰۰)؛ سلول‌ها مساوی تقسیم می‌شوند؛ کاربر فقط
  اندازهٔ برچسب را از preset انتخاب می‌کند.
- چاپ لیبل قفسه: کامل یا انتخابی (`GET /labels/location/:id/subtree` + picker
  در موقعیت‌ها و تب انبار/قفسه). چاپ لیبل کالای یک قفسه هم همه/انتخابی.
- چاپ مستقیم حرارتی از مرورگر و اپ ویندوزی: `GET /labels/printers`،
  `POST /labels/location/print-direct`، winspool RAW روی سرور؛ دیالوگ چاپ
  پرینتر را نشان می‌دهد و دکمهٔ اصلی «چاپ مستقیم روی پرینتر» است.

### Putaway photo → shop (watermark pipeline) (2026-10-04)

- کارگر هنگام چیدن (بعد از اسکن قفسه) می‌تواند عکس بگیرد؛
  `POST /uploads/work-task-item/:id/photo` → فشرده + promote WebP با واترمارک
  فروشگاه → `PRODUCT_IMAGE` برای سایت / ترب / دیجیکالا.
- گالری فروشگاه: تصویر اصلی `object-contain` روی سفید + بندانگشتی کنار/زیر
  (الگوی رایج دیجیکالا و فروشگاه‌های RTL قطعه‌ای).

### Admin sidebar RTL rewrite (2026-10-04)

- منوی راست بر اساس الگوی رایج پنل‌های فارسی بازنویسی شد: `dir=rtl` صریح،
  آیکن/متن راست‌چین، نوار فعال روی لبه‌ی شروع، سرتیتر بخش به‌صورت برچسب کوچک،
  تورفتگی زیرمنو از راست، فلش جمع/باز متناسب با منوی راست.

### Customers / RTL table alignment (2026-10-04)

- ستون «شماره» و مبلغ‌ها در فهرست مشتری، انتخابگر مشتری POS، چک‌ها و
  تأمین‌کنندگان: تلفن با `dir=ltr` دیگر چپِ ستون نمی‌نشیند (`text-end`) و زیر
  هدر RTL قرار می‌گیرد؛ ارقام فارسی (`toFa`)؛ هدر/سلول مبلغ هم‌تراز `text-end`.

### Documents hub: purchases + suppliers + keyboard entry (2026-10-04)

- منوی «اسناد» زیرمنو شد: فروش، فاکتور خرید، تأمین‌کنندگان (فاکتور خرید از
  انبار برداشته شد).
- صفحهٔ تأمین‌کنندگان: فهرست شرکت‌ها، فاکتورهای هر کدام، کلیک → اقلام سند.
- فاکتور خرید مثل POS: `DocumentShell`، نوار اسکن، پیشنهاد زنده، جدول
  `pos-lines`؛ کالای نبوده با Enter همان لحظه ساخته و به فاکتور اضافه می‌شود؛
  Enter خالی = ثبت (F2).
- بدون رفرش: بعد از ثبت خرید و ساخت کالا در POS، کش/`invalidate` همان لحظه
  تازه می‌شود؛ کالای جدید وارد کاتالوگ محلی صندوق می‌شود.
- تأمین‌کننده در فاکتور خرید اجباری است؛ پروندهٔ تأمین‌کننده آدرس، رابط، بانک،
  مهلت پرداخت و نحوهٔ تسویه دارد؛ روی فاکتور هم `payMethod` و `dueDate` ثبت
  می‌شود (قرینهٔ فروش به مشتری).
- ارسال کارِ چیدن به کارگر دیگر خودکار نیست: از فاکتور خرید / Excel یا بعداً
  از جزئیات سند (`POST /purchases/:id/putaway`).
- انتخاب چند کارگر با تیک کنار اسم — یک Task مشترک؛ هر قلم را اولی که چید
  تیک می‌زند (`WorkTaskAssignee` + ادعای اتمیک قلم).

### Blank invoice (فاکتور سفید) desk create + solid UI (2026-10-04)

- ساخت فاکتور سفید از پنل (`POST /sales/blank-quotations`) علاوه بر گوشی.
- ویرایش کامل برگه‌های گوشی/سیستم: قیمت، تعداد، وصل کالا، افزودن/حذف قلم.
- ظاهر فهرست و جزئیات solid‌تر (نوار تب، جدول `pos-lines`، نوار ذخیره/تبدیل).
- برچسب UI گوشی: «فاکتور سفید».

### Purchase price date on ProductPrice (2026-10-04)

- `ProductPrice.purchasePriceAt`: تاریخ اثر قیمت خرید (تاریخ فاکتور خرید یا
  انتخاب دستی). روی ایجاد کالا، ثبت قیمت، و تأیید فاکتور خرید پر می‌شود؛
  تاریخچه و نوار قیمت و زمینهٔ ردیف خرید آن را نشان می‌دهند.

### Persian alef unify + faster phone search + Apple-like UI (2026-10-04)

- Normalize `آ/أ/إ` → `ا` (and related) on phone + API so «ارم…اراد» matches
  «آرم…آراد» without re-download; index re-normalizes stored tokens.
- Offline catalog: light pre-normalized index + longest-token filter (heavy
  inverted postings removed — OOM crash on A12-class phones).
- Search no longer loads all ~33k rows into RAM: SQLite candidates by longest
  token, then rank; Locate uses the same local search and fills stock via
  `stock-batch` (empty results on A12 were OOM/online-only, not missing data).
- Operator UI: iOS HIG–inspired colors (system blue, grouped gray), capsule
  buttons, flatter cards.

### Locate by label scan + home polish (2026-10-04)

- **یافتن کالا:** primary path is CameraX label/barcode scan (SKU/barcode →
  shelf locations); typing remains secondary. Result cards show stock chips and
  clearer shelf rows.
- Shift home title shows Warehouse OS; locate tile subtitle mentions scan.

### Faster Android voice + multi-photo capture (2026-10-04)

- In-app CameraX still capture (no system camera hop); up to 4 photos per
  stock-in; compress at shutter; confirm enqueues stock immediately and queues
  photos in the background.
- Voice loop: skip catalog-loading beat; primary action is «ثبت N تا»; mic
  auto-restarts after save; photos optional / addable later from the shelf list
  or saved notice. Photo Wi-Fi uploads run with concurrency 3.
- Offline STT (Vosk) deferred — keeps APK size down.

### Site product pages from worker photos (2026-10-04)

- Shop settings: configurable image watermark (`watermarkEnabled` / text /
  opacity / position) and `autoPublishOnline`.
- Worker inventory photos can be promoted to SEO WebP site images
  (`POST /admin/product-images/promote/:productId`); after approve, promote
  runs automatically. Publishing sets `showOnline` when photo + printed label
  + stock are ready (`POST .../publish/:productId`).
- Admin page **صفحهٔ سایت کالاها** (`/admin/site-products`): list readiness,
  prepare photos, publish. Public URL remains `/shop/product/:id`.

### Product label print queue with PC confirm (2026-10-04)

- After manager approves a worker stock-in (`/admin/review`), a `PRODUCT_LABEL`
  print job is enqueued with `copies = quantity` — nothing prints yet.
- New PC confirm flow: `GET /print-jobs?type=PRODUCT_LABEL&status=PENDING` and
  `POST /print-jobs/:id/confirm` send TSPL to the configured network/Windows
  label printer; cancel is also available.
- Admin page **لیبل‌ها / بارکدها** (`/admin/labels`, also in sidebar): confirm
  queue, unprinted products, and per-shelf labeled/unlabeled coverage
  (`GET /products/labels/coverage`, `GET /products/labels/at/:locationId`).
- **MANAGER/ADMIN on the Android app:** `POST /sync/operations` auto-approves
  stock-in (and COUNT status) when product+location are known — no web review
  queue; label jobs still wait for PC confirm. New-product requests from those
  roles auto-approve with unique `sku`/`internalBarcode` via `nextSku`, apply
  stock, and enqueue labels. STAFF path unchanged (pending review).
- **My Work enriched:** `GET /mobile/my-work` returns location, SKU, photo count,
  and label print status (`QUEUED`/`PRINTED`/…); managers also see ops they
  reviewed today. Android «کارهای من» shows the fuller timeline. Staff can
  fetch their own operation photos via `GET /uploads/photo/:id`.

### SaleInvoice.total is now net of credit returns (2026-09-20)

- Bug: a credit return decremented `SaleInvoice.dueAmount` but never `total`,
  so every consumer of `total` — the payment-recompose dialog header, the
  invoice detail page, the list — showed a stale, inflated amount. Customer
  ۰۰۰'s invoice 69 displayed 40,000,000 for what was really a 20,000,000
  invoice after a return and a correction.
- Fix: `returns.service` now decrements `total` alongside `dueAmount` for
  CREDIT returns, guarded by `WHERE total >= amount` so the field can never
  go negative. CASH/CARD refunds still touch only `dueAmount` — the money
  went back over the counter, the payable amount is unchanged.
- Every display-side compensation was removed: `effectiveTotal` in
  payments-recompose, `total − returns` in findAll and adjustments.service,
  and `LedgerService.invoiceReturnTotals` itself. Leaving any of them in
  place would now double-subtract. `InvoiceEffectsService.deltaByInvoice`
  (statements/open-accounts) counts only CASH/CARD refunds, since CREDIT
  refunds now sit inside `total`.
- Migration `20260920120000_invoice_total_net_of_credit_returns` rewrites
  existing invoices' `total` from their own RETURN ledger rows once
  (`GREATEST(0, …)` guard), so the update kit fixes shipped data too.
  Verified against all 10 affected invoices before migrating: 0 display
  deltas between the old formula (`total − all returns`) and the new one
  (`total` minus CASH/CARD only).
- Regression tests lock the write rule (returns.service.spec: credit
  decrements both fields, cash writes nothing, over-refund floors at zero;
  invoice-effects.service.spec: the delta query excludes credit refunds).
  API jest 329/329, web vitest 252/252.

### The update kit now carries its own Prisma CLI (2026-09-16)

- Found during the pre-flash check of the kit: `apply-update.ps1` runs
  `prisma generate` and `prisma migrate deploy`, and `Find-PrismaCli` looked only
  at the install (`app\api\node_modules`), a global `prisma` command, and the
  dev-repo path. No Setup payload and no previous kit shipped the CLI, so on the
  shop both steps could not run — the migrations of this very kit were
  undeliverable, and the pre-update CHECK failed with "Prisma CLI not found".
- `tools/build-prisma-cli-kit.ps1` (new) builds a standalone closure
  (`prisma` + `@prisma/client` 6.19.3, download caches and sourcemaps pruned,
  proven with `--version` and a read-only `migrate status` before it is
  accepted) into `tools/prisma-cli-kit/node_modules` — gitignored npm output,
  168 MB.
- `build-update-kit.ps1` copies that closure into the kit as
  `api\node_modules` and says so; if the closure is missing the kit still builds
  but the gap is written into `kit-contents.txt` instead of hiding.
- `apply-update.ps1` — three changes: `Find-PrismaCli` also looks inside the kit
  (so the CHECK passes *before* any file is touched and the migration check can
  actually authenticate against the database); the kit's `api\node_modules` is
  **merged** into `app\api\node_modules`, never replaced (a wholesale replace
  would delete the installed `@prisma/client` the running API imports); and the
  two prisma steps lower `ErrorActionPreference` around the call, because the
  CLI writes its deprecation chatter to stderr and under EAP=Stop a redirected
  stderr line becomes a NativeCommandError that kills a successful command.
- Kit grew from 42 MB to 202 MB (6787 files) with the CLI inside; CHECK on the
  dev machine is now green end-to-end (CLI found in the kit, database
  authenticated, 0 pending migrations).

### Post-shop-update delta — **none of this is installed in the shop** (2026-09-15)

The last installer that exists is `WarehouseOS-Setup-0.4.0.exe` (2026-09-06), and the
last thing actually applied on the shop machine is the `seller-print-fix` package plus
`apply-update.ps1` / `run-update.bat` in `deploy/windows/updates/` (2026-09-07 → 09).
Everything below happened *after* that and has not been delivered anywhere.

Caveat on the evidence: this tree has **no git history** (see
`docs/ANDROID_READINESS.md` §3.3), so this list was reconstructed from file
modification times. It is complete for source files and proves nothing.
`deploy/windows/payload/app/desktop/warehouse-seller.exe` was rebuilt on 2026-09-08
but the tree holds no record of it being pushed to the shop.

#### Direct thermal label printing (2026-09-09)

- `deploy/windows/updates/gen-labels.cjs` — offline generator for the TSC TTP-244 Pro:
  SKUs harvested from a supplier PDF, names pulled from the app database, Persian names
  rasterised with sharp into `BITMAP` commands, 2-up on a 105 mm roll (two 51×32 mm
  die-cut labels), output `kardo-labels.prn` for the spooler. Built because the
  barcode/name layout had to be provable before committing it to the app.
- `deploy/windows/updates/print-test.cjs` — print smoke test for the same path.

#### POS cart tabs that survive a refresh (2026-09-11 → 12)

- `apps/web/src/app/admin/pos/_lib/carts-persist.ts` — the invoice tabs used to live
  only in React memory: they survived navigation but a full refresh (or a browser crash
  or a shop power cut) burned every half-finished invoice at exactly the moment the
  customer was standing at the counter. Now written to `localStorage`.
- Safety rules are the point, not the serialisation: versioned shape, a **compatible**
  old version is still read (a mid-sale cart must not be sacrificed to an update),
  reading never throws (corrupt JSON ⇒ empty cart, not a broken POS), writing never
  throws (quota/serialisation errors are swallowed — persistence must not compete with
  selling), and every restored shape is lightly validated so tampered data cannot reach
  state. Covered by `carts.test.ts`.

#### Payment recomposition — «اصلاح نحوهٔ پرداخت» (2026-09-12)

- `POST` route + `sales/payments-recompose.service.ts` (557 lines) + `dto/`. The real
  counter scenario: a 100m invoice was rung up entirely on card, then it turns out 30m
  was cash and 70m نسیه. Nothing accepted that before — a correction rejected a
  zero-total change, and settling a difference found no difference.
- It recomposes instead of recording a delta: per-method difference between the current
  and requested split ⇒ offsetting negative rows plus real positive rows, all still
  `Payment` rows so cash/card reports and صورتحساب totals are right with **no other code
  change**. One ledger row and one auto-voucher «قبل: … · بعد: …»; if only cash/card
  swapped (نسیه unchanged) no money moved and no voucher is written — an empty voucher
  only clutters the journal.
- `apps/api/src/sales/line-lock.ts` — `SELECT … FOR UPDATE` on the invoice. Two
  concurrent operations on the *same* invoice (two returns, two corrections, or one of
  each) each read the refundable cap from `lineBalances`; without the lock both can see
  the same remaining balance and both overshoot — e.g. 10 sold units returned twice.
  Locking the invoice serialises every race on its rows while stock keeps the project's
  fixed `inLockOrder`.
- `apps/api/src/common/tehran-day.ts` — the shop's day boundary. Timestamps are UTC but
  the shop is in Tehran and its working night ends at Tehran midnight, so "today" from
  UTC shows the night shift (20:30–24:00) its own 11 pm invoice as "yesterday". Iran has
  had no DST since 1401 and is always +3:30, so the conversion is exact and needs no
  timezone library. Also the rule that a cashier may only recompose *today's* invoices.
- New POS UI: `payment-recompose-dialog.tsx`, `open-accounts.tsx`,
  `customer-invoices.tsx`, plus `invoices/[id]/page.tsx` and three test files.

#### Journal labels, statements and live updates (2026-09-12)

- `apps/api/src/vouchers/labels.ts` — Persian labels for `FixedAccount` and
  `VoucherSourceType` (صندوق، چک‌های دریافتی، برگشت از فروش، …) for the manager's journal
  screen and the reconciliation report; `components/voucher-card.tsx` renders them.
- `admin/print/statement/[id]/page.tsx` + `customers/[id]/_components/statement-table.tsx`
  — printable customer statement (صورتحساب) built from the same ledger rows the invoice
  uses, so the two can never disagree.
- `apps/api/src/realtime/realtime.events.ts` + `apps/web/src/lib/use-live-events.ts` +
  `sales.controller.ts`/`sales.module.ts` — realtime contract. Golden rule, stated in the
  file: these events are **notifications, not payloads**. No price, cost or sensitive
  field goes over the socket — only what happened plus a few light ids, so the client
  refetches through the same guarded REST endpoint. That way the realtime channel can
  never become a role-scoped data leak.
- `admin/print/_components/invoice-sheet.tsx` — the printed invoice sheet.

#### Roll labels for shelf locations (2026-09-09 → 12)

- `apps/api/src/labels/{labels.controller.ts,labels.service.ts,label-template.ts}` +
  `admin/labels/page.tsx`, `components/labels/label-print-dialog.tsx`, `lib/api.ts` —
  location labels can now be printed as thermal **roll** output: each PDF page is one
  piece of the roll (`@page size: mediaWidth × height`) carrying
  `floor(mediaWidth / widthMm)` QR-first labels side by side, big QR (`height − 4` mm)
  with the location code in bold next to it. Why `@page` at the roll size: a thermal
  printer emits a page as one roll piece, so a PDF in any other size gets scaled or
  truncated by the driver — the same failure that used to put a tiny label in the middle
  of an A4 sheet.
- **The settings already express the 3-up layout**: media width 104 mm, label
  width 34 mm, height 25 mm ⇒ three 34×25 mm labels per piece with a ~21 mm QR. No code
  change is needed for that; note only that `widthMm` is rounded, so 35 gives 2-up while
  34 gives 3-up.
- `apps/web/src/lib/tspl.ts` — client-side TSPL builder for «چاپ مستقیم (حرارتی)» from
  inside the seller app, a faithful port of `apps/api/src/labels/tspl.service.ts` (same
  dimensions, layout and bitmap packing). It has to be client-side: the thermal printer
  is attached to the machine running the seller app, not to the API server. The web app
  only builds the commands and hands them to the desktop bridge, which writes them with
  `datatype=RAW` so the driver stays out of the way.

#### Android operator app (2026-09-12)

- Auth/session hardening on top of Epics 2–3, now covered by unit tests:
  `AuthRepository.kt` (login/logout/start routing that does **not** throw a valid session
  away just because the LAN server is unreachable), `SettingsStore.kt`, the encrypted
  token store, `LoginViewModel.kt` (Persian wording that separates wrong credentials from
  a dead LAN from a server error), `StartupViewModel.kt`, `RepositoryModule.kt`.
- `WorkTaskWatcherService.kt` — the pick-task watcher now starts only after a successful
  login, so a logged-out phone stops polling.
- `deploy/android/setup-android.ps1` + `build-android.ps1` — user-scope JDK 17 + Android
  SDK toolchain and a build/install script, so the app can be built without Android
  Studio, admin rights or an emulator. Full inventory and the remaining gaps (no release
  keystore, no device verification, no git): `docs/ANDROID_READINESS.md`.

#### Docs

- `docs/ANDROID_READINESS.md` (new) — toolchain inventory with exact paths, working
  commands, the three real blockers, and what the app actually contains.
- `docs/task-cards/android-operator-app-checklist.md` — prerequisites section added ahead
  of Epic 0; Epics 0–3 marked verified, 4–12 written-but-unverified on a device.
- `docs/AUTO_VOUCHER_ROADMAP.md` — automatic-voucher plan updated.

#### One invoice across two warehouses (2026-09-15)

- `apps/api/src/sales/sales.service.ts` — the `LOCATION_NOT_IN_WAREHOUSE` rejection is
  gone: a sale line may come from a shelf in another warehouse. It existed for a real
  reason (a client-supplied `locationId` could decrement another warehouse's shelf, and
  because sales run with `allowNegative` it went silently negative), but it was the wrong
  shape for this shop: the warehouses sit behind one counter, and the POS picks the shelf
  from the **most-stocked** location automatically — so ordinary sales were refused with
  «مکان انتخاب‌شده در این انبار نیست» without anyone doing anything unusual.
- `apps/api/src/sales/sale-locations.ts` (new) — the remaining line-location policy in one
  pure, tested place: a line without a shelf is the system location's business; a
  deactivated/deleted shelf stays sellable; a shelf with no row at all is accepted only if
  that product actually sits on it. The module deliberately takes no warehouse input, and
  `sale-locations.spec.ts` fails if the old rule is ever reintroduced.
- What carries the truth now: each line is an `InventoryLog` with its own `locationId`, so
  the right shelf is decremented and returns restock to that same shelf
  (`returns.service.ts`). `SaleInvoice.warehouseId` stays as the header — the counter the
  sale was rung up at — and is what the invoice list filters on. The printed customer
  receipt shows no warehouse; the shelf `path` (which starts with the warehouse code)
  already shows it in the on-screen cart and in today's invoices.
- Verified end to end on a real database, not with mocks:
  `apps/api/prisma/smoke-multi-warehouse.ts` (new) sells one line from warehouse A and one
  from a second warehouse on a single invoice and asserts each shelf dropped by exactly
  one. It builds its own fixture and deletes it afterwards. QA `T017` and `T096` updated
  from "rejected" to the new expectation (their `warehouse_os_qa` guard means neither ever
  touches the live database).

#### Build stamp — /health now says which build is running (2026-09-15)

- `VERSION` (new, repo root) — the product version in one place. `installer.iss`
  still carries its own `AppVersion` (0.4.0) for the Setup route; the two should be
  bumped together at the next installer build.
- `apps/api/scripts/write-build-info.cjs` (new) + the `build` script in
  `apps/api/package.json` — `nest build` now ends by writing
  `dist/build-info.json` (`version`, `builtAt`). It refuses to write into a missing
  `dist` — so a build that never happened cannot leave a stamp behind — and it
  refuses to stamp an empty `VERSION`, because a version number that looks
  authoritative and is wrong sends people after the wrong cause.
- `apps/api/src/common/build-info.ts` (new, with `build-info.spec.ts`) — reads that
  stamp and always returns the same shape, reporting `version: "unknown"` when it
  is absent or malformed. It does *not* fall back to `package.json`'s `0.0.1`,
  which is not a version anybody ever shipped. The reader is deliberately
  unfussy: a missing metadata file must never turn `/health` into a 500.
- `apps/api/src/app.service.ts` — `/health` reports `version`, `builtAt`, `kit` and
  `packagedAt` instead of the meaningless `0.0.1` from `package.json`. Reason: after
  an update, `{"status":"ok"}` cannot distinguish a half-applied update, a file
  replaced by the wrong one, and a service that never restarted. These four fields
  can.
- `deploy/windows/updates/build-update-kit.ps1` — re-stamps its own copy with the
  kit name + packaging time (`kit`, `packagedAt`), prints the stamp in the build
  summary and self-test, records it in `kit-contents.txt`, and now **fails the
  self-test** when the stamp is missing or names a different kit than the folder.
- `deploy/windows/updates/apply-update.ps1` — at 95% the health step also calls
  `/health` and prints the running build, then compares it with the kit's own stamp
  (`MATCH` / `MISMATCH`). A mismatch is the one failure that otherwise looks like
  success: files replaced, old process still answering.
- `deploy/windows/updates/restore-update.ps1` — the same comparison against the
  stamp inside the backup being restored, plus a `build` line in `restored.txt`.
  `deploy/windows/health-watch.ps1` was left alone on purpose: it is installed by
  `Setup.exe`, not by this kit, so an edit there would not reach the shop.

#### Blank price sheet — «پیش‌فاکتور سفید» (2026-09-16)

The counter keeps meeting the same case: the worker knows what the customer wants
(«لنت پراید جلو») but the product either does not exist in the system yet or the
price is not the worker's to set. Until now the options were to create a product on
the spot or to write on paper. This adds a third path: a price sheet with **free
text lines** that the worker creates from the phone (by voice or by hand) and the
manager prices and turns into a real invoice from the panel.

Why a separate model instead of reusing `Quotation`: `QuotationLine.productId` is
mandatory and the whole existing flow (print, convert, reports) is built on the
product being there. Making it nullable would have put a "line without a product"
case into every one of those paths. `BlankQuotation`/`BlankQuotationLine` are new
and additive; nothing existing was reshaped.

**Stock and ledger are untouched until conversion.** Nothing in
`BlankQuotationsService` writes `InventoryLog`; the only writer is
`SalesService.createInvoice`, called from `convert()`.

- `apps/api/prisma/schema.prisma` + `20260916120000_blank_quotation` — additive:
one enum and two tables, no change to any existing table.
- `20260916130000_blank_quotation_line_position` — adds
`BlankQuotationLine.position` and replaces the single-column index with
`(blankQuotationId, position)`. Why it was needed: without it the line order of a
sheet was `ORDER BY id`, i.e. **the order of the uuid**, so "line 2" of a price
sheet was whatever line happened to sort second. `createdAt` could not fix it —
all lines of a sheet are written in one transaction, so `CURRENT_TIMESTAMP` is
identical for every one of them. The smoke test below is what caught it: it asserted
that the suggestions come back in the order the worker spoke them and they did not.
- `apps/api/src/sales/blank-quotations.service.ts` (new with spec) — create / list /
detail / `prices` / `suggestions` / `convert` / `cancel`.
- **Two prices, deliberately separate.** `suggestedPrice` is what the phone guessed
and `finalPrice`/`pricedAt` is what the manager decided. The suggested number never
enters a total, an invoice or a document — it is a hint next to the line, and the
ledger's arithmetic only ever sees `finalPrice`.
- **Idempotent from the phone.** `idempotencyKey = mobile-<clientRequestId>`, unique
at the database level. The phone is offline-first, so a retry must not create a
second sheet that the manager then prices twice.
- **Conversion key cannot be chosen by the client**: it is `blank-<id>`, built from
the sheet itself. Two concurrent converts with two different client keys would have
created two invoices and deducted stock twice — the mistake already recorded in
`QuotationsService.convert`.
- **The three locks on convert**: every line must be linked to a real product, every
line must be priced, and the sheet must not be expired. A half-priced sheet reaching
`createInvoice` is the one path that can move stock on a number nobody agreed to.
- `locationId` is optional on convert, exactly as `InvoiceLineDto` means it: absent
means "I don't know where it is" and the invoice lands on the system
"unregistered stock" location. It is never a silent default of a user-visible shelf.
- **Semi-automatic linking** reuses `ProductsService.searchWithStock` — the same
engine the POS and the panel already search with. No second string-similarity
implementation was written; the suggestion carries stock and shelf path so
"link + pick shelf" is one click.
- `apps/api/src/sales/sales.controller.ts` + `apps/api/src/mobile/mobile.controller.ts`
and their modules — manager routes under `sales/blank-quotations`
(ADMIN/MANAGER/SALES), phone route `mobile/blank-quotations` (STAFF/SALES).
- Phone side (`apps/android`): a card on `ShiftHomeScreen` **outside the shift gate**
(sellers still cannot open an inventory shift and this path never needs one), a
row-per-line form with a continuously re-arming mic that captures **name and
quantity only** — the price stays manual — and a new outbox type
`BLANK_QUOTATION` with its own drain branch. No Room migration: the outbox `type`
column is a string and `payload` already carried JSON.
- Manager side (`apps/web`): a «برگه‌ی سفید» bucket in the quotations page, and
`apps/web/src/app/admin/quotations/_lib/blank-quote.ts` (with tests) computing the
display state. «چند قلم بی‌قیمت و ناوصل مانده» is the number that matters, and the
convert button is disabled **with its reason written next to it** — a disabled
button with no explanation sends the manager back to the phone.
- Print: `apps/web/src/app/admin/print/blank-quotation/[id]` +
`blank-quotation-sheet.tsx`. Unpriced lines print **blank** so the manager can fill
them in by hand, and the total is labelled «جمع N قلم قیمت‌خورده» rather than
looking like a final amount.

- `apps/api/prisma/smoke-blank-quotation.ts` — end-to-end smoke test on the real
database (the convention the other `smoke-*.ts` scripts follow, self-cleaning):
phone create + retry with the same key, stock untouched until conversion, early
converts rejected, suggestion path, manager pricing, conversion (stock 40 → 37),
double conversion, cancel, expiry, list filters and line order. Run:
`npx ts-node --transpile-only prisma/smoke-blank-quotation.ts`.

Evidence: `apps/api` 42 suites / 323 tests green, `apps/web` 33 files / 252 tests
green, `apps/android` 12 classes / 102 tests green (`gradlew testDevDebugUnitTest`),
`npx tsc --noEmit` clean for api and web, and the smoke script above green on the
dev database (61 checks). Both migrations were applied to the local dev database
(`migrate deploy`, then `migrate status` → up to date) and are additive-only.
**Not verified: no phone, no emulator, and no dashboard click-through** — the Android
screen, the voice re-arming and the panel interactions were proven by unit tests and
types, not by a human looking at them. Nothing here has been installed anywhere.

Pre-existing and untouched: `apps/api/test/qa/harness.ts` and `pooltune.qa.ts` do not
compile (service constructors gained arguments), which was already true before this
change.

### Migration baseline fixed (2026-08-03)

- `20260803090000_baseline_catchup` — reconciles migration history with the dev DB
  state that had been applied via `db push` / raw SQL (`docs/NEXT_TASK.md` §8).
  Marked applied on dev via `migrate resolve`; runs for real only on a fresh DB.
  Verified: a database built purely from migrations now equals `schema.prisma`
  exactly, and `migrate dev` no longer asks to reset. Adds `CREATE EXTENSION
  pg_trgm` (Prisma does not manage extensions) and strips an invalid `ASC` from
  the `Product.searchTokens` GIN index that Prisma's diff emitted.

### Desktop shell for the seller app (Tauri v2)

- New `apps/desktop` — wraps the existing `apps/web` in a Windows desktop frame.
  The web app is not rewritten; the only real reason for desktop is ESC/POS
  receipt printing, which a browser cannot do.
- **Real raw printing** via winspool (`OpenPrinter` → `StartDocPrinter` with
  `datatype = "RAW"` → `WritePrinter`). Graphical printing would rasterize the
  receipt and destroy the ESC/POS cut/drawer/compressed-text commands.
  On non-Windows it returns an error and **never** succeeds silently — a print
  path that reports success while printing nothing is the worst failure mode.
- Config lives in the user config dir, not next to the `.exe`: `Program Files` is
  not writable without admin, so saving would fail silently there.
- The capability declares `remote.urls`. The page is served from the on-prem
  server, so the webview origin is remote; without this the page cannot `invoke`
  at all and printing could never be called.
- First-run bootstrap: with no server URL stored there is no page to show, so a
  bundled local `setup.html` opens instead — server address, connection test,
  printer picker and test print. Styled strictly from `DESIGN_SYSTEM.md`.
- F11 / Ctrl+R handled by an injected in-window key listener, not a global
  shortcut (a global one steals the key from all of Windows).
- ⚠️ Not compiled or tested — written on macOS with no Rust toolchain. The first
  `cargo build` on Windows may need small signature fixes in the `windows` crate
  calls. See `apps/desktop/README.md`.

### Pick tasks — send a location to a worker's phone

- `PickTask` + `pick-tasks/` module. The seller at the counter sends one or more
  products (with exact location `path` and barcode) to the warehouse worker; the
  worker sees them on the Android app and taps «آوردم».
- **Deliberately does not touch stock.** It is a task board only — deduction still
  happens exclusively at invoice time through `InventoryOperationService` (Rule 1).
  So a picked-but-not-sold item never corrupts a stock number. Verified: after a
  full pick cycle, quantity was unchanged and zero ledger rows were written.
- Delivery is **polling via the existing WorkManager sync, not FCM** — the server is
  on-prem LAN, so push would add an internet + Google Play Services dependency for
  no benefit.
- `markPicked` uses an atomic claim, so if two workers tap at once only one wins and
  the second is told who already fetched it — otherwise two people walk to the same
  shelf.
- Unassigned tasks are visible to every worker; assigning to a specific worker is
  optional.

### Customer phone bank + SMS groundwork

- `Customer` restructured: identity is `firstName`/`lastName`, so a customer can be
  registered with **no phone at all**. Safe to restructure — the table was empty.
- `CustomerPhone`: several numbers per customer (mobile + landline), stored in a
  **normalized** form that is unique at database level.
- `normalizePhone` (`common/phone.util.ts`): Persian/Arabic digits → ASCII,
  `+98`/`0098`/`98` → `0`, strips spaces/dashes. Fixes a real defect — `۰۹۱۲۱۱۱۲۲۳۳`,
  `0912-111-2233` and `+989121112233` previously created three separate customers,
  which would have fragmented profiles and sent one person three SMS. 6 unit tests.
- Customer search matches first name, last name and partial phone. A query with no
  digits no longer matches every customer (`contains: ''` bug, caught in testing).
- `SmsMessage` queue + `SmsTemplate` (template text is data, not code — same choice
  as the Excel export). Messages are recorded before sending, so when an SMS panel is
  chosen it plugs in as a sender over the queue and nothing else changes.
- No SMS provider is wired yet, by decision — the adapter slot is left open.

### Sale invoices — backend (فاز ۴)

- `sales/` module: `POST /sales/invoices` (multi-line, atomic), list/detail,
  `POST /sales/invoices/:id/cancel` (ADMIN/MANAGER only), customer CRUD.
  Invoice create/list is ADMIN/MANAGER/SALES.
- `InventoryOperationService.execute` takes an **optional** `txClient`. Without it
  behaviour is unchanged, so all 11 existing callers are untouched. With it, every
  invoice line runs in one transaction — otherwise a line-4 stock shortage would
  leave lines 1–3 already deducted. Verified by test.
- `RETURN` added to `execute` (increments stock, logs `action=RETURN`) so invoice
  cancellation can compensate instead of deleting ledger rows.
- `Payment` + `Cheque` models: an invoice can have several payment rows, so mixed
  settlement (part cash, part cheque) works without a special case. `CREDIT` =
  نسیه (records debt, no cash received) and requires a customer.
- Omitting `payments` defaults to a single full CASH payment — the walk-in counter
  sale must not require an explicit payment row.
- `profit` is computed and stored at sale time from the latest `purchasePrice`;
  `null` if any line lacks one (a half-correct number is worse than none).
- `idempotencyKey` is unique at the database level, so a retry returns the existing
  invoice instead of creating a duplicate.

### Sale invoices — schema

- `20260803074912_add_sale_invoice` — additive, no data loss.
- New `Customer` (optional on a sale) and `SaleInvoice` (+ `InvoiceStatus`).
- `InventoryLog.invoiceId` — invoice lines *are* ledger rows, so an invoice total
  can never drift from the real stock movement. No separate line table.
- Cancellation writes compensating `RETURN` rows; ledger stays append-only.

---

## Shift Checklists (چک‌لیست‌های شیفت)

- Added Prisma models (`ShiftChecklistTemplate`, `ShiftChecklistTemplateItem`, `ShiftChecklistTemplateAssignee`, `ShiftChecklistRun`, `ShiftChecklistRunItem`) and migration `20261221001500_shift_checklists` (soft delete + Tehran day key + shared-kiosk `actorKey` isolation).
- Added NestJS `ShiftChecklistsModule` (`/shift-checklists/*`) supporting `SHIFT_START`, `SHIFT_END`, `MID_SHIFT`, `CUSTOM` triggers, `ALL` or `CUSTOM` targeting (roles, stations, departments, job titles, specific workers), and realtime event `shift-checklist.changed`.
- Added Web Admin Inbox tab (`چک‌لیست‌های شیفت`) for managers and workers, `StationShiftChecklistBar` on the web station tablet (with auto-prompt on shift start and prompt on kiosk end-of-shift), and shift checklist integration on `/worker`.
- Added Android `ShiftChecklistRepository`, `ShiftChecklistsScreen`, `ShiftChecklistCompactBar`, and `ShiftChecklistModalDialog` wired into `ShiftHomeScreen` (phone), `WorkshopStationScreen`, `PaintStationScreen`, and `VeneerStationScreen` (station tablets) with start-of-shift auto-prompt and end-of-shift interception on logout/handover/end-turn.

---

## Next

v0.4

Authentication

v0.5

Image Upload

v0.6

Android

v0.7

Dashboard

v0.8

Accounting
