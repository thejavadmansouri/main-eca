'use strict';
const assert=require('node:assert/strict');
module.exports=async ctx=>{
 const {db,mode,report,build,events,op,warehouseId,raw,good,receipt,locationId,balance,out,count}=ctx;
 const total=mode==='year'?2500:4, clients=Math.min(total,1500);
 const crm=build('crm/crm','CrmService');
 const club=build('customer-club/customer-club','CustomerClubService');
 const after=build('crm/after-sales','AfterSalesService',club,crm);
 const wood=build('wood-industry/wood-industry','WoodIndustryService',undefined,events,op,undefined,undefined,after);
 const mo=build('manufacturing/manufacturing','ManufacturingService',op,wood);
 const visits=build('appointments/appointments','AppointmentsService',{async scheduleForAppointment(){},async cancelQueuedForAppointment(){}},events);
 const finding=(id,expected,actual)=>{if(expected!==actual)report.findings.push({id,expected,actual})};
 await visits.ensureDefaults();
 const types=(await visits.listTypes()).sort((a,b)=>a.code.localeCompare(b.code));
 const resource=await db.appointmentResource.create({data:{name:'LAB-visits'}});
 const cat=async name=>(await db.customerCategory.create({data:{name}})).id;
 const retail=await cat('B2C'),trade=await cat('B2B');
 const people=Array.from({length:clients},(_,i)=>({id:'LAB-C'+i,firstName:'LAB'+i,categoryId:i%3?retail:trade,smsOptOut:true}));
 await db.customer.createMany({data:people});
 const bom=await mo.createBom({code:'KIT',name:'LAB',productId:good.id,items:[{materialId:raw.id,quantity:2}]});
 const RealDate=Date, start=Date.parse('2026-03-21T05:00:00Z');
 let clock=start;
 // Advance service time. PostgreSQL defaults retain the database's own timestamps.
 global.Date=class extends RealDate{constructor(...args){super(...(args.length?args:[clock]))}static now(){return clock}};
 const fmt=new Intl.DateTimeFormat('en-US-u-ca-persian',{year:'numeric',month:'numeric',day:'numeric',timeZone:'Asia/Tehran'});
 const monthOf=t=>Number(fmt.formatToParts(t).find(p=>p.type==='month').value);
 report.from=fmt.format(start);report.until=fmt.format(start+364*86400000);
 const totals=report.totals={projects:0,bookings:0,cancelled:0,installed:0,returns:0,partial:0,dissatisfied:0,types:{}};
 report.months=[];
 let expected=10, index=0;
 const newOrder=code=>mo.createOrder({code,bomId:bom.id,productId:good.id,targetQuantity:1,warehouseId,targetWarehouseId:warehouseId});
 const complete=id=>mo.completeOrder(id,{completedQuantity:1,targetLocationId:locationId});
 const install=(id,status)=>wood.updateInstallationStatus(id,{status});
 for(let m=1;m<=(mode==='year'?12:1);m++){
  const first=Array.from({length:365},(_,i)=>i).find(i=>monthOf(start+i*86400000)===m);
  clock=start+first*86400000;
  const n=mode==='year'?Math.floor(m*total/12)-index:total;
  await receipt(2*n,m);expected+=2*n;
  const begin=totals.installed;
  for(let j=0;j<n;j++){
   const i=index++, c=people[i%clients], code='LAB-P'+i, type=types[i%types.length];
   clock=start+(first+Math.floor(j/8))*86400000+(j%8)*3600000;
   const lead=await crm.createLead({title:code,contactPhone:'LAB-'+i,contactName:c.firstName,customerId:c.id});
   const order=await newOrder(code);totals.projects++;
   // Manufacturing DTO has no customer link. Attach the fixture explicitly.
   await db.productionOrder.update({where:{id:order.id},data:{customerId:c.id,projectTitle:code}});
   const ap={title:code,customerId:c.id,productionOrderId:order.id,crmLeadId:lead.id,typeId:type.id,resourceIds:[resource.id],startTime:new Date().toISOString(),endTime:new Date(clock+1800000).toISOString(),idempotencyKey:code};
   const visit=await visits.create(ap);
   totals.bookings++; totals.types[type.code]=(totals.types[type.code]||0)+1;
   if(!j){
    assert.equal((await visits.create(ap)).id,visit.id);
    await assert.rejects(visits.create({...ap,idempotencyKey:code+'-conflict'}),e=>e.getStatus?.()===409);
    await assert.rejects(visits.cancel(visit.id,{version:visit.version+1}),e=>e.getStatus?.()===409);
   }
   if(i%25===3){
    await visits.cancel(visit.id,{version:visit.version,reason:'LAB'});
    totals.cancelled++;continue; // order stays planned
   }
   const release=await mo.startOrder(order.id);
   assert.equal(release.status,'IN_PROGRESS');
   const consume=()=>mo.issueMaterials(order.id,{issues:[{materialId:raw.id,quantity:2,locationId,unitCost:100}]});
   await consume();expected-=2;
   if(!j){
    await assert.rejects(consume(),e=>e.getStatus?.()===400);
    await mo.recordQualityCheck(order.id,{passed:false,defects:'LAB'});
    await assert.rejects(complete(order.id),e=>e.getStatus?.()===400);
   }
   await mo.recordQualityCheck(order.id,{passed:true});
   await complete(order.id);
   if(!j)await assert.rejects(complete(order.id),e=>e.getStatus?.()===400);
   await out(good,1);
   if(i%50===1){await out(good,1,'RETURN');await out(good,1);totals.returns++}
   const inst=await wood.createInstallationOrder({productionOrderId:order.id,customerId:c.id,customerName:c.firstName,contactPhone:'LAB',projectAddress:code,driverName:'LAB',installerLead:'TEAM'+(i%5),scheduledDate:new Date(clock+3600000).toISOString()});
   for(const state of ['LOADED','IN_TRANSIT','INSTALLING'])await install(inst.id,state);
   if(i%40===2){await install(inst.id,'PARTIALLY_DELIVERED');totals.partial++}
   if(i===0)await Promise.all([install(inst.id,'COMPLETED'),install(inst.id,'COMPLETED')]);
   else await install(inst.id,'COMPLETED');
   totals.installed++;
   const survey=await db.afterSalesFollowUp.findFirstOrThrow({where:{installationOrderId:inst.id,type:'POST_INSTALL_SATISFACTION'}});
   const low=i%20===1;
   await after.submitSatisfaction(survey.id,{satisfactionScore:low?2:5,notes:'LAB'},'CRM_CALL','LAB');
   if(low){totals.dissatisfied++;assert.ok((await db.afterSalesFollowUp.findUnique({where:{id:survey.id}})).autoTicketId)}
   if(i===0){
    await Promise.all([install(inst.id,'COMPLETED'),install(inst.id,'COMPLETED')]);
    assert.equal(await db.afterSalesFollowUp.count({where:{installationOrderId:inst.id,type:'POST_INSTALL_SATISFACTION'}}),1);
    assert.equal(await db.productionStageUpdate.count({where:{productionOrderId:order.id,stationCode:'INSTALLED'}}),1);
    finding('INSTALL_REPEAT',1,await db.productionScanLog.count({where:{productionOrderId:order.id,stationCode:'INSTALL'}}));
    finding('INSTALL_INVALID_STATE','REJECTED',await install(inst.id,'INVALID_LAB').then(x=>x.status,e=>e.getStatus?.()===400?'REJECTED':Promise.reject(e)));
   }
  }
  clock=start+(first+(m<=6?30:m===12?28:29))*86400000;
  const delta=m%2?-1:1;
  assert.equal(await balance(raw.id),expected);
  assert.equal((await count(expected+delta)).diff,delta);expected+=delta;
  const logs=await db.inventoryLog.groupBy({by:['productId','action'],_sum:{quantity:true}});
  const net=p=>logs.filter(x=>x.productId===p.id).reduce((s,x)=>s+x._sum.quantity*(['OUT','SALE'].includes(x.action)?-1:1),0);
  assert.equal(net(raw),expected);assert.equal(net(good),0);
  assert.equal(await balance(good.id),0);
  report.months.push({m,projects:n,installed:totals.installed-begin,raw:expected,delta});
  console.log('month',m,totals.projects,totals.installed);
 }
 assert.equal(await db.customer.count(),clients);
 assert.equal(await db.productionOrder.count(),total);
 assert.equal(await db.appointment.count({where:{status:'CANCELLED'}}),totals.cancelled);
 assert.equal(await db.productionOrder.count({where:{status:'COMPLETED'}}),totals.installed);
 totals.customerB2B=await db.customer.count({where:{categoryId:trade}});totals.customerB2C=clients-totals.customerB2B;
 totals.logs=await db.inventoryLog.count();
 await count(expected,()=>out(raw,1));
 finding('COUNT_STALE',expected-1,await balance(raw.id));
 const bypass=await newOrder('LAB-no-material');
 await mo.startOrder(bypass.id);await mo.recordQualityCheck(bypass.id,{passed:true});
 finding('FINISH_WITHOUT_ISSUE',0,await complete(bypass.id).then(()=>balance(good.id),e=>e.getStatus?.()===400?0:Promise.reject(e)));
 assert.equal((await db.productionOrder.findUniqueOrThrow({where:{id:bypass.id}})).status,'QUALITY_CHECK');
 const lateIssue=()=>mo.issueMaterials(bypass.id,{issues:[{materialId:raw.id,quantity:1,locationId,unitCost:100}]});
 await lateIssue();
 await assert.rejects(complete(bypass.id),e=>e.getStatus?.()===400 && e.message.includes('حواله مصرف'));
 await lateIssue();
 await complete(bypass.id);
 assert.equal(await balance(good.id),1);
 assert.equal(await balance(raw.id),expected-3);
 assert.equal(await db.productionScanLog.count({where:{stationCode:'INSTALL'}}),totals.installed);
 assert.equal(await db.afterSalesFollowUp.count({where:{type:'POST_INSTALL_SATISFACTION',satisfactionScore:{not:null}}}),totals.installed);
 assert.equal(await db.crmLead.count(),total);
 assert.equal(await db.installationOrder.count({where:{status:'COMPLETED'}}),totals.installed);
 report.regressions=['INSTALL_REPEAT','INSTALL_INVALID_STATE','COUNT_STALE','FINISH_WITHOUT_ISSUE','PARTIAL_ISSUE','LATE_ISSUE'];
 global.Date=RealDate;
};
