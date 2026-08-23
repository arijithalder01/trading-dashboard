// headless harness: stub just enough DOM to run the dashboard logic
const fs = require('fs');
const src = fs.readFileSync('_check.js', 'utf8');

function fakeEl() {
  const e = {
    textContent: '', innerHTML: '', className: '', value: '', style: {},
    dataset: {}, files: [], clientWidth: 1400, selectionStart: 0,
    classList: { add() {}, remove() {}, contains: () => false },
    addEventListener() {}, appendChild() {}, remove() {}, click() {},
    focus() {}, setSelectionRange() {}, setAttribute() {}, getAttribute: () => null,
    querySelector: () => fakeEl(), querySelectorAll: () => [],
    closest: () => null, getBoundingClientRect: () => ({ left: 0, top: 0, width: 1400, height: 420 }),
    parentElement: null, scrollTop: 0, tagName: 'DIV'
  };
  return e;
}
const store = {};
global.localStorage = {
  getItem: k => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = v; },
  removeItem: k => { delete store[k]; }
};
global.document = {
  querySelector: () => fakeEl(), createElement: () => fakeEl(),
  addEventListener() {}
};
global.window = { addEventListener() {} };
global.FileReader = class { readAsText() {} };
global.setTimeout = setTimeout;
global.clearTimeout = clearTimeout;

// expose internals for assertions
const wrapped = src + '\n;module.exports={S,stats,scoped,monthKeys,inMonth,mkey,dkey,fmtR,pct,buildDemo,byDay,weeksOfMonth,ingest,extractRecords,parseDate,parseNum,recordToTrade,streaks,maxDrawdown,dowIdx,sum,projectionRows,parseGood,parseOutcome};';
const mod = { exports: {} };
new Function('module', 'exports', 'require', wrapped)(mod, mod.exports, require);
module.exports = mod.exports;
