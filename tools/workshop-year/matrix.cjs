'use strict';
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(process.argv[2]||'.'),out=path.resolve(process.argv[3]||'results');
const ts=require(path.join(root,'node_modules/typescript'));
fs.mkdirSync(out,{recursive:true});
const rows=[],counts={};
const add=(layer,label,evidence,status='untested')=>{
 const key=layer+' '+status; counts[key]=(counts[key]||0)+1;
 rows.push([layer,label,status,evidence].map(s=>String(s).replace(/[\r\n\t]+/g,' ').replace(/^[=+@-]/,"'$&")).join('\t'));
};
const read=f=>fs.readFileSync(f,'utf8');
function scan(dir){
 if(!fs.existsSync(path.join(root,dir)))return;
 for(const ent of fs.readdirSync(path.join(root,dir),{withFileTypes:true})){
  if(ent.name.startsWith('.')||['node_modules','build','target','dist','__tests__','test','coverage'].includes(ent.name))continue;
  const f=dir+'/'+ent.name;
  if(ent.isDirectory()){scan(f);continue}
  if(!/\.(tsx?|jsx?|kt|rs)$/.test(f)||/\.(spec|test|d)\./.test(f))continue;
  if(/\/page\.[jt]sx?$/.test(f))add('screen',f.split('/app/').pop().replace(/page\.[jt]sx?$/,''),f);
  if(f.endsWith('.module.ts'))add('module',ent.name,f);
  const src=read(path.join(root,f));
  if(/\.(kt|rs)$/.test(f)){
   src.split('\n').forEach((l,i)=>{if(/@(?:GET|PUT|POST|DELETE|PATCH)|fun \w+Screen\(|\b(?:Button|Switch|Checkbox|DropdownMenuItem)\(|#\[tauri::command/.test(l))add('native',l.trim().slice(0,110),f+':'+(i+1))});
   continue;
  }
  const file=ts.createSourceFile(f,src,ts.ScriptTarget.Latest,true);
  const loc=n=>f+':'+(file.getLineAndCharacterOfPosition(n.getStart()).line+1);
  const text=n=>n?.getText(file)?.slice(0,125)||'';
  const decorators=n=>(ts.getDecorators(n)||[]).map(text);
  function visit(n){
   if(ts.isMethodDeclaration(n)){
    const route=decorators(n).find(x=>/^@(Get|Put|Post|Patch|Delete|All|Head|Options)\(/.test(x));
    if(route)add('route',[decorators(n.parent).find(x=>x.startsWith('@Controller')),route,text(n.name)].join(' '),loc(n));
    if(f.endsWith('.service.ts'))add('service',text(n.parent.name)+'.'+text(n.name),loc(n));
   }
   if(ts.isPropertyDeclaration(n)&&/dto/i.test(f)){
    const name=text(n.parent.name)+'.'+text(n.name);
    add('option',name,loc(n));
    for(const d of decorators(n))add('validation',name+' '+d,loc(n));
   }
   if(ts.isThrowStatement(n)&&f.includes('apps/api/src/'))add('guard',text(n),loc(n));
   if(ts.isEnumMember(n))add('enum',text(n.parent.name)+'.'+text(n.name),loc(n));
   if(ts.isJsxOpeningElement(n)||ts.isJsxSelfClosingElement(n)){
    const tag=text(n.tagName),a=n.attributes.properties;
    const attr=k=>text(a.find(x=>text(x.name)===k)?.initializer);
    if(/button|input|option|select|textarea|switch|checkbox|menuitem|tabstrigger|radio|slider|toggle/i.test(tag)||attr('onClick')){
     const title=attr('aria-label')||attr('title')||attr('placeholder')||text(n.parent.children?.[0])||attr('name')||attr('value')||attr('onClick')||attr('onChange');
     add('control',tag+' '+title,loc(n));
    }
   }
   ts.forEachChild(n,visit);
  }
  visit(file);
 }
}
for(const d of ['apps/api/src','apps/web/src','apps/site/src','apps/desktop/src','apps/desktop/src-tauri/src','apps/android/app/src/main/java','packages/wood-engine/src','packages/studio-agent-core/src','packages/kardo-studio-mcp/src','test blum/src','storefront/src'])scan(d);
const schema=read(path.join(root,'apps/api/prisma/schema.prisma'));
for(const m of schema.matchAll(/^enum (\w+) \{([^}]+)\}/gm))for(const v of m[2].matchAll(/^\s*(\w+)/gm))add('db-enum',m[1]+'.'+v[1],'apps/api/prisma/schema.prisma');
for(const suite of ['api','appointments','tracking','postgres','web','engine','slice','people','probes','year']){
 const file=path.join(out,suite),exists=x=>fs.existsSync(file+x),get=x=>read(file+x);
 if(exists('.status'))add('suite',suite,suite+'.log',get('.status').trim());
 else if(!exists('.json'))add('suite',suite,'no completed run','blocked');
 if(exists('.test.json')){
  const data=JSON.parse(get('.test.json'));
  for(const s of data.testResults){
   if(!s.assertionResults?.length)add(suite,s.name,suite+'.log','blocked');
   for(const a of s.assertionResults||[])add(suite,a.fullName||a.title,suite+'.test.json '+s.name.replace(root,''),({passed:'pass',failed:'fail'})[a.status]||'untested');
  }
 }
 if(suite==='engine'&&exists('.log'))for(const m of get('.log').matchAll(/^(not )?ok (\d+) - (.+)$/gm))add('engine',m[3],'engine.log #'+m[2],m[3].includes('# SKIP')?'untested':m[1]?'fail':'pass');
 if(exists('.json')){
  const r=JSON.parse(get('.json'));
  if(r.slice)for(const label of ['receipt replay','shortage rollback','count apply replay','return balance'])add('service+PG',label,suite+'.json slice','pass');
  for(const [k,v] of Object.entries(r.cases||{}))add('service+PG',k,suite+'.json cases.'+k,v.status);
  for(const f of r.findings)add('service+PG',f.id,suite+'.json findings '+JSON.stringify(f),'fail');
  for(const m of r.months||[])add('service+PG','stock ledger month '+m.m,suite+'.json months','pass');
  for(const t of Object.keys(r.totals?.types||{}))add('service+PG','appointment create '+t,suite+'.json totals.types','pass');
 }
}
fs.writeFileSync(path.join(out,'matrix.tsv'),'\uFEFFlayer\titem\tstatus\tevidence\n'+rows.join('\n')+'\n');
fs.writeFileSync(path.join(out,'summary.json'),JSON.stringify(counts,null,2));
console.log(counts);
