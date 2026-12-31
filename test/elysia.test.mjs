import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { fixture, off } from './helpers.mjs';

function server(t) {
  const p = fixture(t);
  p.config(off);
  p.put('src/index.ts', "import { app } from './app'; export default { fetch: app.fetch }");
  p.put(
    'src/app.ts',
    "import { Elysia } from 'elysia'; import { api } from './routes/user'; export const app = new Elysia().use(api)"
  );
  const feature = (path, text) => p.put('src/routes/' + path + '.ts', text);
  const controller = (routes, imports = '') =>
    feature(
      'user/index',
      "import { Elysia as API, t } from 'elysia';\n" +
        imports +
        "\nexport const api = new API({prefix:'/users'})" +
        routes
    );
  function violations(...ids) {
    const { diagnostics } = p.run(1, 'check');
    assert.deepEqual(
      diagnostics.map((d) => d.ruleId).sort(),
      ids.sort(),
      JSON.stringify(diagnostics)
    );
    return diagnostics;
  }
  return { ...p, feature, controller, violations };
}

test('E01/E02/E16: Worker entry, optional feature helpers, schema-free text, misplaced routes and listener', (t) => {
  const p = server(t);
  p.controller(".get('/health', () => 'ok')");
  p.feature('user/permissions', 'export const canRead=true');
  p.run(0, 'check');
  p.put(
    'src/app.ts',
    "import API from 'elysia'; new API().get('/hello', () => 'hello').listen(8080)"
  );
  p.violations('ELY001', 'ELY001');
  p.put('src/app.ts', "import * as E from 'elysia'; export const app = new E.Elysia()");
  p.feature('other/service', 'export function answer(){return true}');
  p.violations('ELY001');
});

test('E03/E04/E05: services own queries, controllers do not pass complete contexts or use repositories', (t) => {
  const p = server(t);
  p.put(
    'src/libs/db/index.ts',
    "import {drizzle} from 'drizzle-orm/postgres-js'; export const db=drizzle()"
  );
  p.feature(
    'user/service',
    "import {db} from '../../libs/db'; export const read=(id:string)=>db.select(id)"
  );
  p.controller(
    ".get('/:id',ctx=>read(ctx.params.id),{params:Params,response:User})",
    "import {read} from './service.js'; import type {db} from '../../libs/db'"
  );
  p.run(0, 'check');
  p.controller(".get('/',ctx=>read(ctx),{response:User})", "import {read} from './service.js'");
  p.violations('ELY003');
  p.controller(".get('/',ctx=>svc.read(ctx),{response:User})", "import * as svc from './service'");
  p.violations('ELY003');
  p.feature(
    'user/service',
    "import type {Context as Web} from 'elysia'; export function read(ctx:Web){return ctx.path}"
  );
  p.controller(".get('/',()=>db.select(),{response:User})", "import {db} from '../../libs/db'");
  p.violations('ELY002', 'ELY003');
  p.feature(
    'user/service',
    "import type {HTTPError} from 'elysia'; export const read=(x:HTTPError)=>x"
  );
  p.feature('user/repository', 'export const read=()=>({id:1})');
  p.controller(".get('/',()=>read(),{response:User})", "import {read} from './repository'");
  p.feature('user/model', "import {db} from '../../libs/db'; export const query=db.select()");
  p.violations('ELY002', 'ELY002');
});

test('E06–E10: public contracts across aliases and re-exports, internal dependencies and runtime cycles', (t) => {
  const p = server(t);
  p.put('tsconfig.json', '{ // paths\n "compilerOptions":{"paths":{"@/*":["./src/*"],},},}');
  p.controller(
    ".get('/',()=>({id:'ok'}),{response:Profile})",
    "import { Profile } from '@/routes/profile/model'"
  );
  p.feature(
    'user/service',
    "import { load } from '@/routes/profile/service'; export const read=()=>load()"
  );
  p.feature('profile/index', 'export const profile=true');
  p.feature('profile/model', "export { Profile } from './contracts'");
  p.feature('profile/contracts', 'export const Profile = t.Object({id:t.String()})');
  p.feature(
    'profile/service',
    "import type { read } from '../user/service'; export const load=()=>1"
  );
  p.run(0, 'check');
  p.feature('profile/service', "export { read as load } from '../user/service'");
  assert.ok(p.violations('ELY004')[0].related.length >= 2);
  p.feature('profile/repository', 'export const db=1');
  p.feature('user/service', "export { db } from '@/routes/profile/repository'");
  p.violations('ELY004');
});

test('E11: Elysia 1 and 2 options, missing request data and status maps for explicit errors and success', (t) => {
  const p = server(t);
  const handler =
    "({body,query,status})=>query.fail ? status(409,{code:'TAKEN'}) : {name:body.name}";
  p.controller(
    ".post('/'," + handler + ',{body:Body,query:Query,response:{200:OK,409:ErrorSchema}})'
  );
  p.run(0, 'check');
  p.controller(
    ".post('/',{body:Body,query:Query,response:{200:OK,409:ErrorSchema}}," + handler + ')'
  );
  p.run(0, 'check');
  p.controller(".post('/'," + handler + ',{response:{200:OK}})');
  assert.match(p.violations('ELY005')[0].message, /body, query, response 409/);
  p.controller(".post('/',{body:Body,query:Query,response:{409:ErrorSchema}}," + handler + ')');
  assert.match(p.violations('ELY005')[0].message, /response 200/);
  p.controller(".get('/:id',ctx=>({id:ctx.params.id}))");
  assert.match(p.violations('ELY005')[0].message, /params, response/);
});

test('E12: common guards, named imports, plugins and nested callback scoping', (t) => {
  const p = server(t);
  p.put(
    'src/plugins/contracts.ts',
    "import { Elysia } from 'elysia'; export const guard = new Elysia().guard({ response: ResponseSchema }).as('global')"
  );
  p.controller(
    ".use(guard).get('/',()=>({ok:true}))",
    "import {guard} from '../../plugins/contracts'"
  );
  p.run(0, 'check');
  p.controller(
    ".group('/api',{response:OK},g=>g.get('/a',()=>({})).get('/b',()=>({}))).get('/c',()=>({}))"
  );
  assert.equal(p.violations('ELY005')[0].location.column > 80, true);
  p.controller(".guard({response:OK},api=>api.group('/a',g=>g.get('/b',()=>({}))))");
  p.run(0, 'check');
  p.controller(".guard({response:OK}).post('/',{body:Body},({body})=>({value:body.id}))");
  p.run(0, 'check');
});

test('E13: external handlers, streams, redirects, status-only and file responses have separate contracts', (t) => {
  const p = server(t);
  p.controller(
    ".mount(auth.handler).all('/api/auth/*',auth.handler).get('/go',({redirect})=>redirect('/')).get('/download/:name',ctx=>new Response(ctx.params.name)).get('/events',function*(){yield 'event'}).delete('/remove',({status})=>status(204))",
    "import {auth} from './auth-provider'"
  );
  p.run(0, 'check');
});

test('E14/E15: schema exposure follows local typebox/Zod aliases and public selections through a model', (t) => {
  const p = server(t);
  const schema =
    "import {createSelectSchema as select} from 'drizzle-orm/typebox'; const Raw=select(users); ";
  p.feature('user/model', schema + 'export const List={Response:{200:t.Array(Raw)}}');
  p.controller(".get('/',()=>[],{response:User.List.Response})", "import * as User from './model'");
  p.violations('ELY006');
  p.feature(
    'user/model',
    schema + "export const List={Response:{200:t.Array(t.Pick(Raw,['id']))}}"
  );
  p.run(0, 'check');
  p.feature(
    'user/model',
    "import {createInsertSchema} from 'drizzle-zod'; export const Body=createInsertSchema(users).omit({private:true})"
  );
  p.controller(
    ".post('/',{body:Body,response:OK},({body})=>({id:body.id}))",
    "import {Body} from './model'"
  );
  p.violations('ELY006');
  p.feature(
    'user/model',
    "import {createInsertSchema} from 'drizzle-zod'; export const Body=createInsertSchema(users).pick({id:true})"
  );
  p.run(0, 'check');
});

test('Response maps include inherited errors and leave imperative status assignment to runtime tests', (t) => {
  const p = server(t);
  const handler = "({status})=>failed ? status(409,{code:'TAKEN'}) : {id:1}";
  p.controller(".guard({response:{409:Conflict}}).post('/'," + handler + ',{response:{200:OK}})');
  p.run(0, 'check');
  p.controller(".post('/'," + handler + ',{response:t.Object({id:t.Number()})})');
  assert.match(p.violations('ELY005')[0].message, /response 409/);
  p.controller(".post('/',({set})=>{set.status=201;return {ok:true}},{response:{201:Created}})");
  p.run(0, 'check');
  p.controller(".get('/',()=>({}),{response:null})");
  p.violations('ELY005');
});

test('Model fields must be bounded for body-only handlers and spread copies', (t) => {
  const p = server(t);
  const imports =
    "import {createInsertSchema} from 'drizzle-orm/zod'; const raw=createInsertSchema(users)";
  p.controller(".post('/',({status})=>status(204),{body:z.object({...raw.shape})})", imports);
  p.violations('ELY006');
  p.controller(".post('/',({status})=>status(204),{body:z.object({id:raw.shape.id})})", imports);
  p.run(0, 'check');
  p.put(
    'src/app.ts',
    "import {Elysia} from 'elysia'; export const app = new Elysia().all('/auth/*',auth.handler)"
  );
  p.run(0, 'check');
});

test('Direct access follows injected clients and specific exports without treating services as clients', (t) => {
  const p = server(t);
  const file =
    "import {drizzle} from 'drizzle-orm/postgres-js'; export const connection=drizzle(sql); export const get=()=>connection.select().from(users)";
  p.feature('user/service', file);
  p.controller(".get('/',()=>get(),{response:Result})", "import {get} from './service'");
  p.run(0, 'check');
  p.controller(
    ".get('/',()=>db.select().from(users),{response:Result})",
    "import {connection as db} from './service'"
  );
  p.violations('ELY002');
  p.controller(
    ".get('/',({db:store})=>store.select().from(users),{response:Result}).get('/admin',ctx=>ctx.db.query.users.findMany(),{response:Result})"
  );
  p.violations('ELY002', 'ELY002');
  p.controller(".get('/',({store})=>store.select(),{response:Result})");
  p.run(0, 'check');
});
