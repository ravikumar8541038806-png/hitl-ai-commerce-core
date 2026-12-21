import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { setImmediate } from 'node:timers/promises';

const source = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
async function preview(deals, extra = {}) {
  const grid = {addEventListener() {}};
  const note = {};
  const search = {value: '', disabled: true, addEventListener(event, handler) { this[event] = handler; }};
  const controls = { 'offer-search': search, 'deals-grid': grid, 'deals-note': note, ...extra };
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

const starter = {addEventListener(event, fn) { this[event] = fn; }};
const form = {service_type:{value:''}, request_details:{value:''}, consent:{checked:false}, addEventListener() {}};
await preview([], {'starter-quote':starter, 'order-form':form});
starter.click();
assert.equal(form.service_type.value, 'Design & Content');
assert.match(form.request_details.value, /^Promo Starter/);
assert.equal(form.consent.checked, false);
form.request_details.value = 'Existing brief';
starter.click();
assert.equal(form.request_details.value, 'Existing brief');
form.service_type.value = 'B2B Automation';
form.request_details.value = '';
starter.click();
assert.equal(form.service_type.value, 'B2B Automation');
assert.equal(form.request_details.value, '');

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
