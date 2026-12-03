import {expect,it} from "vitest";
import {planSheets} from "./wood-sheet-plan";
import {planDoorOperations} from "./wood-door-operations";

it("routes two same-name doors on one sheet separately, and a single patterned door directly to CNC",()=>{
  const base={name:"درب",partType:"DOOR",material:"MDF",widthMm:500,lengthMm:900,thicknessMm:18,count:1};
  const doors=[{...base,id:"a",facade:{style:"plain"}},{...base,id:"b",facade:{style:"lines"}}];
  const plan=planSheets(doors);
  expect(plan.sheets).toHaveLength(1);
  expect(planDoorOperations(doors,plan).map(op=>[op.partId,op.route])).toEqual([["a",["SAW"]],["b",["SAW","CNC"]]]);
  expect(planDoorOperations(doors.slice(1),planSheets(doors.slice(1)))[0].route).toEqual(["CNC"]);
  expect(plan.raw-plan.used-plan.saved-plan.scrap).toBe(0);
});
