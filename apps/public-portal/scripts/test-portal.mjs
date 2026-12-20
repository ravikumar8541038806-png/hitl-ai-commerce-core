import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { setImmediate } from 'node:timers/promises';

const source = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
async function preview(deals) {
  const grid = {addEventListener() {}};
  const note = {};
  const search = {value: '', disabled: true, addEventListener(event, handler) { this[event] = handler; }};
  const controls = { 'offer-search': search, 'deals-grid': grid, 'deals-note': note };
  runInNewContext(source, {
    document: {getElementById: id => controls[id]},
    window: {crypto: {}}, URL, setTimeout() {},
    fetch: async url => {
      assert.equal(url, '/api/deals');
      return {ok: !!deals, json: async () => ({deals})};
    }
  });
  await setImmediate();
  return {grid, note, search};
}

const fixture = {category:'Audio', product_name:'<test>', avg_price:100, cheapest_price:80, affiliate_url:'javascript:invalid'};
const {grid, search, note} = await preview([fixture, {...fixture, expires:1, product_name:'expired'}]);
assert.equal(search.disabled, false);
assert.match(grid.innerHTML, /&lt;test&gt;/);
assert.match(grid.innerHTML, /Save 20%/);
assert.doesNotMatch(grid.innerHTML, /expired|javascript:invalid/);
search.value = 'office';
search.input();
assert.equal(note.textContent, 'No matching offers.');
search.value = 'AUDIO';
search.input();
assert.match(grid.innerHTML, /Audio/);
assert.match((await preview([])).note.textContent, /No published/);
assert.match((await preview(null)).note.textContent, /could not load/);
console.log('Portal fixture tests passed');
