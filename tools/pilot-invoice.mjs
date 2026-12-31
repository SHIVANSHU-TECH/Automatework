// Private operator utility. Invoice details travel over stdin, never to a remote service.
import {readFileSync} from 'node:fs';
const row = JSON.parse(readFileSync(0, 'utf8'));
const esc = key => {
  if (typeof row[key] !== 'string' || !row[key].trim()) throw Error('Missing ' + key);
  return row[key].trim().replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
};
function amount(key) {
  if (!Number.isFinite(row[key]) || row[key] < 0 || row[key] > 100000000) throw Error('Invalid '+key);
  return Math.round(row[key]*100);
}
const price = amount('fee'), tax = amount('tax'), cost = amount('cost');
if (!price) throw Error('A non-zero fee is required');
const money = n => (n/100).toLocaleString('en-IN',{style:'currency',currency:'INR'});
const issue=esc('issue'), due=esc('due');
for(const day of [issue,due]) {
  if(!/^\d{4}-\d\d-\d\d$/.test(day)||new Date(day).toISOString().slice(0,10)!==day) throw Error('Use YYYY-MM-DD');
}
if(due<issue) throw Error('Due date precedes issue date');
console.error('Private estimate | Gross profit '+money(price-cost)+' | Gross margin '+((price-cost)/price*100).toFixed(1)+'%');
console.log(`<!DOCTYPE html><html lang="en"><meta charset="UTF-8"><title>Invoice ${esc('number')}</title>
<style>body{max-width:720px;margin:6vh auto;padding:30px;color:#142c35;font:16px/1.6 system-ui}h1{letter-spacing:-.05em}h2{font-size:17px;color:#205e62}p{white-space:pre-line;overflow-wrap:anywhere}div{display:flex;justify-content:space-between;gap:2em;border-top:1px solid #ccd5df;padding:1em 0}footer{border-top:2px solid #205e62;margin-top:3em}</style>
<h1>Invoice ${esc('number')}</h1><div>Issued ${issue}<b>Due ${due}</b></div>
<h2>From</h2><p>${esc('seller')}<br>shivanshushukla2022@gmail.com</p>
<h2>Bill to</h2><p>${esc('client')}</p><h2>Automate Work · Pilot</h2><p>${esc('scope')}</p>
<div>Fee <b>${money(price)}</b></div><div>Tax <b>${money(tax)}</b></div>
<div><b>Total due</b><b>${money(price+tax)}</b></div><footer><h2>Payment instructions</h2><p>${esc('instructions')}</p></footer></html>`);
