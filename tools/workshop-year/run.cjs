'use strict';
// Windows, Node 24. Only a brand new loopback cluster is supported.
const fs=require('node:fs'), path=require('node:path'), crypto=require('node:crypto');
const {execFileSync}=require('node:child_process'), Module=require('node:module');
const root=path.resolve(process.argv[3]||'C:/warehouse-os'), mode=process.argv[2]||'slice';
if(!['slice','year','probes','people'].includes(mode)) throw Error('slice | year | probes | people');
const bin='C:/Program Files/PostgreSQL/18/bin', mods=path.join(root,'node_modules');
const schema=fs.readFileSync(path.join(root,'apps/api/prisma/schema.prisma'),'utf8');
const work=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'kardo-lab-'));
const port=crypto.randomInt(23000,45000), secret=crypto.randomBytes(24).toString('hex');
const url='postgresql://lab:'+secret+'@127.0.0.1:'+port+'/postgres?connection_limit=12';
const env={...Object.fromEntries(['SystemRoot','WINDIR','TEMP','TMP','PATH','USERPROFILE','LOCALAPPDATA','APPDATA','ComSpec','PATHEXT'].map(k=>[k,process.env[k]])),
 NODE_ENV:'test',TZ:'Asia/Tehran',DATABASE_URL:url,NODE_PATH:mods,PRISMA_GENERATE_SKIP_AUTOINSTALL:'1',
 PRISMA_HIDE_UPDATE_MESSAGE:'1',CHECKPOINT_DISABLE:'1',PRISMA_SCHEMA_ENGINE_BINARY:path.join(mods,'@prisma/engines/schema-engine-windows.exe'),
 PRISMA_QUERY_ENGINE_LIBRARY:path.join(mods,'@prisma/engines/query_engine-windows.dll.node')};
process.chdir(work);
for(const k in process.env) if(!(k in env)) delete process.env[k];
Object.assign(process.env,env);
Module._initPaths();
const run=(exe,args)=>execFileSync(exe,args,{env,windowsHide:true,stdio:['ignore','inherit','inherit']});
const pg=(name,...args)=>run(path.join(bin,name+'.exe'),args);
const cli=(...args)=>run(process.execPath,[path.join(mods,'prisma/build/index.js'),...args,'--schema','schema.prisma']);
let started=false,db;
async function main(){
 fs.writeFileSync('pw',secret+'\n');
 pg('initdb','-U','lab','-D','data','--pwfile=pw','--auth=scram-sha-256','--encoding=UTF8','--locale=C','--no-sync');
 fs.unlinkSync('pw');
 pg('pg_ctl','-D','data','-l','lab.log','-o','-h 127.0.0.1 -p '+port+' -F -c synchronous_commit=off -c jit=off','-w','start');
 started=true;
 fs.writeFileSync('schema.prisma',schema.replace('generator client {','generator client {\n output = "./client"'));
 cli('db','push','--skip-generate');
 fs.cpSync(path.join(mods,'@prisma/client'),'node_modules/@prisma/client',{recursive:true});
 cli('generate');
 const client=require(path.join(work,'client'));
 const old=Module._load;
 Module._load=function(id,...rest){return id==='@prisma/client'?client:old.call(this,id,...rest)};
 const ts=require('typescript');
 require.extensions['.ts']=(m,f)=>m._compile(ts.transpileModule(fs.readFileSync(f,'utf8'),{compilerOptions:{
 target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,experimentalDecorators:true,emitDecoratorMetadata:true,esModuleInterop:true}}).outputText,f);
 global.fetch=()=>{throw Error('external call blocked')};
 db=new client.PrismaClient({datasourceUrl:url});
 const [identity]=await db.$queryRawUnsafe("SELECT inet_server_port() AS port,current_user as usr,current_database() as db");
 if(identity.port!==port||identity.usr!=='lab'||identity.db!=='postgres'||await db.user.count()) throw Error('unexpected database');
 const service=(name)=>require(path.join(root,'apps/api/src',name+'.service.ts'));
 const result=await require('./suite.cjs')({db,mode,service,root,client});
 result.schemaSHA256=crypto.createHash('sha256').update(schema).digest('hex');
 fs.writeFileSync(path.join(__dirname,mode+'.json'),JSON.stringify(result,null,2)+'\n');
 console.log(JSON.stringify(result).slice(-1700));
 if(result.findings.length)process.exitCode=1;
}
main().catch(e=>{console.error(String(e.stack||e).replaceAll(secret,'***').slice(-2500));process.exitCode=1}).finally(async()=>{
 try{await db?.$disconnect()}finally{
 if(started) pg('pg_ctl','-D','data','-m','fast','-w','stop');
 process.chdir(__dirname);
 // Only remove the unique lab created by this process. Windows may lock Prisma's DLL until exit.
 if(path.dirname(work)===path.resolve(require('node:os').tmpdir())&&/^kardo-lab-[\w-]+$/.test(path.basename(work))){
  try{fs.rmSync(work,{recursive:true,force:true})}catch{console.warn('Temporary files retained:',work)}
 }
 }
});
