// Run with Node 18+ from the repository root. Uses only built-in modules.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const data = require('../data/deals.json');
const archive = require('../data/history.json');
const index = fs.readFileSync('index.html', 'utf8');
const ids = new Set([...index.matchAll(/\bid="([\w-]+)"/g)].map(m=>m[1]));
const flags = {};
const context = {
  window:{}, document:{querySelector: name=>({checked:!!flags[name]})},
  URL, console, encodeURIComponent
};
const code = fs.readFileSync('assets/app.js','utf8');
const end = code.lastIndexOf("  if (document.readyState");
assert(end > 0);
vm.runInNewContext(code.slice(0,end) + `
  window.test = {state, cardHTML, modalHTML, payable, getStatus, visibleDeals,
    dealLabel, isAllTimeLow, shipping, usualDrop, resolveUrl, reached, goals,
    setArchive: function (rows) {archive = rows;}};
})();`, context);
const api = context.window.test;
const {state} = api;
state.data = data;
state.deals = data.deals;
api.setArchive(archive);
for (const id of ['freeOnly','under10','lowOnly','todayOnly','quickQuery','myRecent','myGoals']) assert(ids.has(id),id);
assert.equal(data.meta.totalDeals,data.deals.length);
assert.equal(new Set(data.deals.map(d=>d.id)).size,data.deals.length);
let graphs = 0;
for (const d of data.deals) {
  const record = archive[d.id];
  assert(record && record[0]===d.url && record[1]===d.spec, d.id+' history mismatch');
  const points = record[2];
  assert.equal(points.at(-1)[1], d.price);
  assert.equal(Date.parse(points.at(-1)[0]), Date.parse(data.meta.updatedAt));
  assert(points.every(([t,v],i)=>v>0 && (!i || Date.parse(t)>Date.parse(points[i-1][0]))));
  if ('shippingFee' in d) assert(Number.isSafeInteger(d.shippingFee) && d.shippingFee>=0);
  assert(Number.isSafeInteger(d.price) && d.price>0);
  assert(d.priceNote && d.checkedAt && 'deadline' in d, d.id+' priceNote/checkedAt/deadline missing');
  assert(!d.deadline || Date.parse(d.deadline)>Date.now(), d.id+' expired deadline kept');
  assert.equal(new URL(api.resolveUrl(d)).protocol,'https:');
  const card = api.cardHTML(d), modal = api.modalHTML(d);
  assert(!/NaN|undefined|config\.js/.test(card+modal),d.id);
  assert(modal.includes('issues/new?') && modal.includes('goalPrice'));
  assert(card.includes(api.payable(d).toLocaleString('ko-KR')+'원'));
  if (points.length>1) { assert(modal.includes('<polyline')); graphs++; }
  if (!d.discountRate) assert(!card.includes('0% ↓'));
  if (api.isAllTimeLow(d) && d.priceHistory?.lowPrice) assert.equal(d.priceHistory.lowPrice,d.price,d.id);
}
for (const [flag,predicate] of Object.entries({
  under10:d=>d.price+(d.shippingFee||0)<=10000,
  freeOnly:d=>d.shippingFee===0,
  todayOnly:d=>{const st=api.getStatus(d);return !st.ended && st.endedAt-Date.now()<=86400000;},
  lowOnly:d=>api.isAllTimeLow(d)
})) {
  flags['#'+flag] = true;
  assert.equal(api.visibleDeals().length,data.deals.filter(predicate).length);
  assert(api.visibleDeals().every(predicate));
  flags['#'+flag] = false;
}
for (const sort of ['priceAsc','priceDesc','usual','discount','recommend','deadline']) {
  state.sort=sort;
  const list=api.visibleDeals();
  assert.equal(list.length, data.deals.length);
  const live=list.filter(d=>!api.getStatus(d).ended);
  if (sort==='priceAsc'||sort==='priceDesc') assert(live.every((d,i)=>!i ||
    (api.payable(d)-api.payable(live[i-1]))*(sort==='priceAsc'?1:-1)>=0));
  if (sort==='usual') assert(live.every((d,i)=>!i || api.usualDrop(d)<=api.usualDrop(live[i-1])));
}
const sample={id:'test',price:4900,shippingFee:3000,originalPrice:18800,discountRate:74};
assert.equal(api.payable(sample),7900);
api.goals.set(sample.id,7899);
assert(!api.reached(sample));
api.goals.set(sample.id,7900);
assert(api.reached(sample));
assert(!api.reached({...sample,stock:'soldout'}));
assert(api.getStatus({...sample,deadline:'2000-01-01T00:00:00+09:00'}).ended);
console.log('PASS', data.deals.length, 'deals,',graphs,'graphs, 4 filters, 6 sort modes, goal & expiry boundaries');
