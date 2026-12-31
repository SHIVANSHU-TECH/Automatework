// Simulate proposal sharing without a network or a live database.
const fs = require('node:fs');
const ts = require('typescript');
const assert = require('node:assert/strict');
const rows = new Map();
const db = {
  paths: {proposal:(user,id)=>user+'/'+id},
  dbGet:async key=>rows.get(key),
  dbSet:async (key,value)=>{rows.set(key,value)}
};
function controller(name, method, path) {
  let handler;
  const router = new Proxy({}, {get:(_,verb)=>(route,...args)=>{
    if (verb===method && route===path) handler=args.at(-1);
  }});
  const imports = {
    express:{Router:()=>router}, uuid:{v4:require('node:crypto').randomUUID},
    '../modules/database/database':db, '../modules/auth/middleware':{}
  };
  const js = ts.transpile(fs.readFileSync('apps/api/src/controllers/'+name+'.controller.ts','utf8'),
    {target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS});
  Function('exports','require',js)({},key=>imports[key]);
  return handler;
}
async function check() {
  const create = controller('url-shortener','post','/');
  const view = controller('proposal','get','/shared/:id');
  const res = {set(){},status(code){this.code=code;return this},json(body){this.body=body}};
  const request = {userId:'owner',body:{originalUrl:'https://example.org/proposals/one',proposalId:'one'}};
  await create(request,res);
  assert.equal(res.code,404);
  rows.set('owner/one',{title:'Offer',pricing:'500',metadata:{margin:10},userId:'owner'});
  await create(request,res);
  assert.equal(res.code,201);
  assert(rows.has('shared_proposals/one'));
  await view({params:{id:'one'}},res);
  assert.deepEqual(JSON.parse(JSON.stringify(res.body)),{proposal:{title:'Offer',pricing:'500'}});
  db.dbSet=async()=>{throw new Error('offline')};
  await create(request,res);
  assert.equal(res.code,500);
  console.log('Missing, published and failed snapshots and client fields passed');
}
check().catch(error=>{console.error(error);process.exitCode=1});
