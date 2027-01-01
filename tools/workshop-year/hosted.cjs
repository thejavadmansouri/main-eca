'use strict';
// Used only inside the disposable GitHub runner provisioned by workshop-year.yml.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const url='postgresql://crmtest@127.0.0.1:56423/workshop_year';
assert.equal(process.env.DATABASE_URL,url);
assert.equal(process.env.GITHUB_ACTIONS,'true');
assert.equal(process.env.NODE_ENV,'test');
const mode=process.argv[2];
assert.ok(['slice','year','probes','people'].includes(mode));
require('ts-node').register({transpileOnly:true,project:'apps/api/tsconfig.json'});
const {PrismaClient}=require('@prisma/client');
const db=new PrismaClient({datasourceUrl:url});
global.fetch=()=>{throw Error('outbound fetch blocked')};
async function main(){
 const [identity]=await db.$queryRawUnsafe("SELECT inet_server_port() AS port,current_user as usr,current_database() as db");
 assert.deepEqual(identity,{port:56423,usr:'crmtest',db:'workshop_year'});
 assert.equal(await db.user.count(),0);assert.equal(await db.product.count(),0);
 const service=name=>require(path.resolve('apps/api/src',name+'.service.ts'));
 const report=await require('./suite.cjs')({db,service,mode});
 fs.writeFileSync('results/'+mode+'.json',JSON.stringify(report,null,2));
 console.log(report);
 if(report.findings.length)process.exitCode=1;
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>db.$disconnect());
