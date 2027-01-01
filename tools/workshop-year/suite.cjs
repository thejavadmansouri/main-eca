'use strict';
const assert=require('node:assert/strict');
module.exports=async ({db,mode,service})=>{
 const build=(part,name,...args)=>new (service(part)[name])(db,...args);
 const events={broadcast(){}};
 const op=build('inventory-operation/inventory-operation','InventoryOperationService',events);
 const sys=new (service('inventory/system-locations').SystemLocationsService)();
 const incoming=build('inbound-receipts/inbound-receipts','InboundReceiptsService',op,sys);
 const counts=build('inventory-count/inventory-count','InventoryCountService',op,build('inventory/reservation','ReservationService'));
 const wh=await db.warehouse.create({data:{code:'LAB',name:'LAB'}}), warehouseId=wh.id;
 const product=sku=>db.product.create({data:{name:sku,sku}});
 const raw=await product('MDF'), good=await product('CABINET');
 const receipt=async (quantity,tag)=>{
   const r=await incoming.createInboundReceipt({supplierName:'LAB',driverName:'TEST',truckPlate:'LAB-'+tag,warehouseId,items:[{name:raw.name,productId:raw.id,quantity}]});
   const verify=()=>incoming.verifyInboundReceipt(r.id,{status:'VERIFIED',verifiedBy:'LAB'});
   await verify(); await verify();
 };
 await receipt(12,0);
 const locationId=await sys.workshop(db,warehouseId);
 const balance=async productId=>(await db.inventory.findUnique({where:{productId_locationId:{locationId,productId}}}))?.quantity||0;
 assert.equal(await balance(raw.id),12);
 const count=async (n,intervene)=>{
   const cycle=await counts.startCycle({warehouseId,count:1,excludeDays:14});
   const card=await db.inventoryCount.findFirstOrThrow({where:{sessionId:cycle.sessionId,locationId}});
   await counts.addItem(card.id,{name:raw.name,productId:raw.id,goodQuantity:n,badQuantity:1});
   await counts.finish(card.id);
   if(intervene)await intervene();
   if(intervene){
    const logs=await db.inventoryLog.count();
    await assert.rejects(counts.apply(card.id),e=>e.getStatus?.()===409 && e.getResponse().error==='COUNT_STALE');
    assert.equal((await db.inventoryCount.findUniqueOrThrow({where:{id:card.id}})).status,'FINISHED');
    assert.equal(await db.inventoryLog.count(),logs);return;
   }
   const [result]=await counts.apply(card.id);
   await assert.rejects(counts.apply(card.id),e=>e.getStatus?.()===409);
   return result;
 };
 const out=(p,q,type='OUT')=>op.execute({productId:p.id,locationId,type,quantity:q});
 await out(raw,2);
 await assert.rejects(out(raw,11),e=>[400,409].includes(e.getStatus?.()));
 assert.equal(await balance(raw.id),10);
 assert.equal((await count(9)).diff,-1);
 await out(raw,1,'RETURN');
 assert.equal(await balance(raw.id),10);
 const report={mode,slice:{receipt:12,issued:2,counted:9,returned:1,balance:10,logs:await db.inventoryLog.count()},findings:[]};
 console.log('slice',report.slice);
 if(mode==='people')await require('./people.cjs')({db,report,build,events,op,warehouseId,raw,counts});
 else if(mode!=='slice')await require('./year.cjs')({db,mode,report,build,events,op,warehouseId,raw,good,receipt,locationId,balance,out,count});
 return report;
};
