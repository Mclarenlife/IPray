import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

test('HTML assets, font and API URLs stay inside the mounted /ipray/ subsite',async()=>{
  const html=await readFile(new URL('../public/index.html',import.meta.url),'utf8');
  const app=await readFile(new URL('../public/app.js',import.meta.url),'utf8');
  const css=await readFile(new URL('../public/style.css',import.meta.url),'utf8');
  const refs=[...html.matchAll(/(?:href|src)="([^"#]+)"/g)].map(m=>m[1]).filter(x=>!x.startsWith('https://'));
  for(const ref of refs)assert.ok(new URL(ref,'https://example.com/ipray/').pathname.startsWith('/ipray/'),ref);
  assert.ok(css.includes("url('./fonts/"));
  assert.ok(app.includes('readResponse(`./api/geo?'));
  assert.ok(!app.includes('readResponse(`/api/'));
  assert.ok(html.includes('./source/ipray-source.tar.gz'));
  assert.ok(html.includes('./LICENSE'));
});
