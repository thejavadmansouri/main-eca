import { parseArtcamHierarchicalDxf } from "./workshop-cnc-importer";
import { parseFreeformDxf } from "./freeform-nesting";
import { expect, it } from "vitest";
import { convertOrderPartsToFreeformParts } from "./cnc-order-parts";
import { optimizeFreeformNesting } from "./freeform-nesting";
import { projectSheetOperations } from "./sheet-operations";
import { buildFreeformSheetDxf } from "./sheet-dxf-exporter";

const op = {
  type: "CUSTOM_POLYGON", face: "FRONT", through: false, depthMm: 6,
  vertices: [{xMm:10,yMm:15},{xMm:70,yMm:15},{xMm:50,yMm:55}],
};
const input = {
  id:"A", name:"front", width:180, height:90, thickness:16, count:1, cncOps:[op],
};
function nest(width:number,height:number, count=1) {
  const {parts} = convertOrderPartsToFreeformParts([{...input,count}]);
  return optimizeFreeformNesting(parts,{sheetWidthMm:width,sheetHeightMm:height,edgeClearanceMm:10}).sheets[0];
}

it("maps the bottom left face into the actual rotated rectangle and preserves mm in DXF", async()=>{
  const sheet = nest(120,220);
  const p = sheet.parts[0];
  expect(p.rotationDeg).toBe(90);
  const {operations,skipped} = projectSheetOperations(sheet,[input]);
  expect(skipped).toEqual([]);
  expect(operations[0]).toMatchObject({depth:6,remaining:10,through:false});
  const v = operations[0].vertices[0];
  expect(v.x).toBeCloseTo(p.x + 15,3);
  expect(v.y).toBeCloseTo(p.y + 10,3);
  const file = await buildFreeformSheetDxf(sheet,{},operations);
  const lines = file.content.replace(/\r/g,"").split("\n").map(l => l.trim());
  expect(lines).toContain("OP_REVIEW_POCKET_6MM");
  expect(lines.filter(l => l === 'POLYLINE')).toHaveLength(2);
  expect(lines).not.toContain("SHEET_BORDER");
  const restored = parseArtcamHierarchicalDxf(file.content, file.filename);
  expect(restored.parts).toHaveLength(1);
  expect(restored.parts[0].designSnapshot?.geometry.primitives).toHaveLength(2);
  expect(() => parseFreeformDxf(file.content)).toThrow(/Machining layers/);
  const chunk = file.content.replace(/\r/g,"").split("\n0\nPOLYLINE\n").find(c=>c.startsWith("8\nOP_REVIEW_"))!;
  const parsed = [...chunk.matchAll(/\n10\n([^\n]+)\n20\n([^\n]+)/g)].map(m => [Number(m[1]), Number(m[2])]);
  expect(parsed).toHaveLength(3);
  for (const q of operations[0].vertices) {
    expect(parsed.some(([x,y]) => Math.hypot(x-q.x,y-(sheet.heightMm-q.y)) < 0.0001)).toBe(true);
  }
  expect((await buildFreeformSheetDxf(sheet)).content).not.toContain("REVIEW_POCKET");
});
it("maps each physical copy independently and distinguishes full cuts", async()=>{
  const sheet = nest(500,120,2);
  const {operations} = projectSheetOperations(sheet,[{...input,cncOps:[{...op,through:true,depthMm:16}]}]);
  expect(operations).toHaveLength(2);
  for (const [i,path] of operations.entries()) {
    expect(path.remaining).toBe(0);
    expect(path.vertices[0].x).toBeCloseTo(sheet.parts[i].x+10,3);
    expect(path.vertices[0].y).toBeCloseTo(sheet.parts[i].y+75,3);
  }
  expect((await buildFreeformSheetDxf(sheet,{},operations)).content).toContain("REVIEW_THROUGH_16MM");
});
it("refuses uncertain offsets, back faces, invalid geometry and ambiguous IDs without changing the input",()=>{
  const sheet = nest(500,120);
  for (const rows of [[input,input],[{...input,finishedWidth:185}],
    ...[{face:"BACK"},{depthMm:16},{depthMm:-1},{vertices:[...op.vertices,{xMm:200,yMm:80}]}]
      .map(change=>[{...input,cncOps:[{...op,...change}]}])]) {
    const before = JSON.stringify(rows);
    expect(projectSheetOperations(sheet,rows)).toEqual({operations:[],skipped:["front"]});
    expect(JSON.stringify(rows)).toBe(before);
  }
});

it("uses only verified symmetric face insets before rotating and still checks the finished face", () => {
  const sheet = nest(120,220);
  const part = sheet.parts[0];
  const blank = {...input, finishedWidth:160, finishedHeight:70, faceInsetMm:10};
  const {operations} = projectSheetOperations(sheet,[blank]);
  expect(operations[0].vertices[0].x).toBeCloseTo(part.x + 25,3);
  expect(operations[0].vertices[0].y).toBeCloseTo(part.y + 20,3);
  expect(projectSheetOperations(sheet,[{...blank,faceInsetMm:8}]).operations).toHaveLength(0);
  const offFace = {...op,vertices:[...op.vertices.slice(0,2),{xMm:50,yMm:75}]};
  expect(projectSheetOperations(sheet,[{...blank,cncOps:[offFace]}]).operations).toHaveLength(0);
});

it("rotates a finished outer trim with its blank and rejects an inconsistent outline", async () => {
  const sheet = nest(120,220);
  const piece = sheet.parts[0];
  const trim = {
    type:"PANEL_OUTLINE", face:"FRONT", through:true, depthMm:16,
    vertices:[{xMm:0,yMm:0},{xMm:180,yMm:0},{xMm:180,yMm:40},
      {xMm:120,yMm:40},{xMm:120,yMm:90},{xMm:0,yMm:90}],
  };
  const {operations,skipped} = projectSheetOperations(sheet,[{...input,cncOps:[trim]}]);
  expect(skipped).toEqual([]);
  expect(operations[0]).toMatchObject({external:true, depth:16, remaining:0});
  for (const [i,v] of trim.vertices.entries()) {
    expect(operations[0].vertices[i].x).toBeCloseTo(piece.x+v.yMm,3);
    expect(operations[0].vertices[i].y).toBeCloseTo(piece.y+v.xMm,3);
  }
  const file = await buildFreeformSheetDxf(sheet,{},operations);
  expect(file.content).toContain("OP_REVIEW_OUTLINE_16MM");
  expect(() => parseFreeformDxf(file.content)).toThrow(/Machining layers/);
  trim.vertices = trim.vertices.map(p => ({...p, xMm:p.xMm/2}));
  expect(projectSheetOperations(sheet,[{...input,cncOps:[trim]}]).operations).toEqual([]);
});

it('keeps drill circles on the front datum and distinguishes back bores in the review file', async () => {
  const sheet = nest(120,220);
  const drill = { type:'CIRCULAR_HOLE', hardware:'hinge', face:'BACK', centerXMm:25, centerYMm:35,
    diameterMm:35, through:false, depthMm:12 };
  const project = (hole: typeof drill) => projectSheetOperations(sheet,[{ ...input, cncOps:[hole] }]);
  const {operations,skipped} = project(drill);
  expect(skipped).toEqual([]);
  const center = operations[0].drill!.center;
  expect(center.x).toBeCloseTo(sheet.parts[0].x + 35,3);
  expect(center.y).toBeCloseTo(sheet.parts[0].y + 25,3);
  expect(operations[0].remaining).toBe(4);
  const file = await buildFreeformSheetDxf(sheet,{},operations);
  const entities = file.content.replace(/\r/g,'').split('\n0\n');
  const circle = entities.find(e => e.startsWith('CIRCLE\n'))!;
  expect(circle).toContain('OP_REVIEW_DRILL_BACK_12MM');
  expect(circle).toContain('40\n17.5');
  expect(circle).toContain('10\n' + center.x + '\n20\n' + (sheet.heightMm-center.y));
  for (const patch of [{centerXMm:17.5},{depthMm:16},{diameterMm:NaN},{face:'unknown'}])
    expect(project({...drill,...patch})).toEqual({operations:[],skipped:['front']});
});
