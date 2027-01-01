'use strict';
const assert=require('node:assert/strict');
module.exports=async({db,report,build,events,op,warehouseId,raw,counts})=>{
 const hr=build('hr/hr','HrService');
 const summary=build('hr/hr-summary','HrSummaryService',build('office-automation/office-automation','OfficeAutomationService'));
 const wood=build('wood-industry/wood-industry','WoodIndustryService',undefined,events,op);
 const actor={role:'ADMIN',permissions:['*'],userId:(await db.user.create({data:{username:'lab',role:'ADMIN',password:'disabled',fullName:'LAB'}})).id};
 const cases=report.cases={};
 async function check(name,fn){
  try{cases[name]={status:'pass',detail:await fn()}}
  catch(e){cases[name]={status:'fail',detail:e.message.slice(-450)};report.findings.push({id:name,actual:cases[name].detail});console.log(name,cases[name])}
 }
 await check('random-shelves',async()=>{
  const type=await db.locationType.create({data:{name:'Shelf',warehouseId,depth:1}});
  let seed=1405;const random=()=>((seed=seed*16807%2147483647)/2147483647);
  const locs=[];
  for(let i=0;i<32;i++){
   const code='S-'+i;
   const loc=await db.location.create({data:{code,name:code,barcode:code,path:code,depth:1,typeId:type.id,warehouseId}});
   await op.execute({type:'IN',locationId:loc.id,productId:raw.id,quantity:20});
   locs.push(loc);
  }
  const rows=[];
  for(let i=0;i<12;i++){
   const loc=locs.splice(Math.floor(random()*locs.length),1)[0];
   const session=await db.inventorySession.create({data:{warehouseId}});
   const card=await counts.create({sessionId:session.id,locationId:loc.id});
   const diff=i%3-1;
   for(const n of [10,10+diff]) await counts.addItem(card.id,{productId:raw.id,name:raw.name,goodQuantity:n});
   await counts.finish(card.id);
   const attempts=await Promise.allSettled([counts.apply(card.id),counts.apply(card.id)]);
   assert.equal(attempts.filter(x=>x.status==='fulfilled').length,1);
   assert.equal(attempts.find(x=>x.status==='rejected').reason.getStatus(),409);
   assert.equal((await db.inventory.findFirstOrThrow({where:{locationId:loc.id}})).quantity,20+diff);
   rows.push([loc.code,diff]);
  }
  return rows;
 });
 await check('machine-PM',async()=>{
  const machine=await wood.createMachine({name:'LAB-SAW',code:'LAB-SAW',stationCode:'SAW',hasOwnWorkstation:false});
  const plan=await wood.createMachineServicePlan(machine.id,{title:'LAB',kind:'INSPECTION',intervalType:'USAGE',intervalAmount:100,checklist:['LAB']});
  for(let m=1;m<=12;m++){
   await wood.recordMachineUsage(machine.id,{addedHoursOrMeters:100});
   await wood.completeMachineService(plan.id,machine.id,{checkedSteps:[0],technician:'LAB'});
  }
  assert.equal(await db.machineServiceRun.count(),12);
  await Promise.all([1,2].map(()=>wood.recordMachineUsage(machine.id,{addedHoursOrMeters:1})));
  const meter=(await db.machine.findUniqueOrThrow({where:{id:machine.id}})).currentUsage;
  if(meter!==1202)report.findings.push({id:'MACHINE_CONCURRENT_USAGE',expected:1202,actual:meter});
  return {services:12,meter};
 });
 const start=Date.parse('2026-03-21T00:00:00Z'),at=d=>new Date(start+86400000*d).toISOString();
 const staff=[];
 await check('hire-and-contract',async()=>{
  for(let i=0;i<3;i++){
   const employee=await hr.createEmployee({personnelCode:'LAB-'+i,firstName:'LAB',lastName:'STAFF'+i,nationalId:'LAB-ID-'+i,mobile:'LAB-'+i,jobTitle:'LAB',hireDate:at(i*31),maritalStatus:i?'MARRIED':'SINGLE',childrenCount:i});
   await hr.createContract({employeeId:employee.id,contractNumber:'TEST-'+i,startDate:at(i*31),baseDailySalary:8000000,baseMonthlySalary:240000000,housingAllowance:10000000,groceryAllowance:15000000,childAllowancePerChild:3000000,maritalAllowance:5000000,seniorityAllowance:2000000,responsibilityAllowance:1000000,specialAllowance:1000000});
   staff.push(employee.id);
  }
  return staff.length;
 });
 if(staff.length!==3){cases.payroll={status:'blocked',detail:'contracts'};return}
 const employeeId=staff[0];
 await check('attendance',async()=>{
  const statuses=['PRESENT','LATE','EARLY_LEAVE','LEAVE','UNPAID_LEAVE','UNAUTHORIZED_ABSENCE','HOLIDAY','OFF'];
  for(let d=0;d<365;d++){
   const status=statuses[d%31]||'PRESENT';
   const data={employeeId,status,workDate:at(d),workedMinutes:['PRESENT','LATE','EARLY_LEAVE'].includes(status)?480:0,overtimeMinutes:d%31===0?60:0,delayMinutes:status==='LATE'?15:0};
   await summary.upsertAttendance(actor,data);
   if(d%31===0)await summary.upsertAttendance(actor,data);
  }
  assert.equal(await db.employeeAttendance.count(),365);return statuses;
 });
 await check('advance',async()=>{
  await assert.rejects(hr.createSalaryAdvance({}),e=>e.getStatus?.()===410);
  const data={employeeId,amount:1000000,periodMonth:3,periodYear:1405,paymentMethod:'CASH',reason:'LAB',idempotencyKey:'LAB-ADVANCE-1405'};
  const first=await summary.submitAdvanceWithWorkflow(actor,data);
  const again=await summary.submitAdvanceWithWorkflow(actor,data);
  assert.equal(first.advance.id,again.advance.id);
  assert.equal(await db.salaryAdvance.count(),1);return first.advance.status;
 });
 await check('payroll',async()=>{
  const rows=[];
  for(let month=1;month<=12;month++){
   if(month===8)await hr.updateEmployee(staff[2],{isActive:false,terminationDate:at(210)});
   const period=await hr.createPayrollPeriod(1405,month);
   await assert.rejects(hr.createPayrollPeriod(1405,month),e=>e.getStatus?.()===400);
   for(let i=0;i<staff.length;i++){
    const data={employeeId:staff[i],periodId:period.id,...(i?{workingDays:24,overtimeHours:2,holidayHours:3,nightShiftHours:4,missionAllowance:1000000,bonusAndPerks:2000000,delayHours:1,leaveDays:1,absenceDays:1,loanDeductions:500000,otherDeductions:200000}:{})};
    if(month<=i||i===2&&month>=8){await assert.rejects(hr.calculatePayrollSlip(data),e=>e.getStatus?.()===400);continue}
    await hr.calculatePayrollSlip(data);
    const slip=await db.payrollSlip.findFirstOrThrow({where:{employeeId:staff[i],periodId:period.id}});
    assert.ok(Math.abs(slip.netPayable-(slip.totalGrossSalary-slip.totalDeductions))<1);
    rows.push([month,i,slip.netPayable]);
   }
  }
  assert.equal(rows.length,28);
  return rows;
 });
};
