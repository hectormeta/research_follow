const fs = require('node:fs');
const crypto = require('node:crypto');
const {execFileSync} = require('node:child_process');
const file = 'news/college.json';
let password = process.env.COLLEGE_PASSWORD;
if (!password) throw Error('Missing COLLEGE_PASSWORD');
function derive(salt) {
  return crypto.pbkdf2Sync(password, salt, 600000, 32, 'sha256');
}
const [oldSalt, oldIv, encrypted] = JSON.parse(fs.readFileSync(file,'utf8')).map(s => Buffer.from(s,'base64'));
delete process.env.COLLEGE_PASSWORD;
const fresh = JSON.parse(execFileSync('python3', ['scripts/fetch_college.py'], {encoding:'utf8',maxBuffer:8388608}));
if (!fresh.length) throw Error('No portal notices received. Keeping the previous archive.');
console.log('Portal notices received:', fresh.length);
function unlock(value) {
  const key = crypto.pbkdf2Sync(value, oldSalt, 600000, 32, 'sha256');
  const decipher = crypto.createDecipheriv('aes-256-gcm',key,oldIv);
  decipher.setAuthTag(encrypted.subarray(-16));
  return JSON.parse(Buffer.concat([decipher.update(encrypted.subarray(0,-16)),decipher.final()]).toString());
}
let previous;
try {
  previous = unlock(password);
} catch (error) {
  if (password === password.trim()) throw error;
  previous = unlock(password.trim());
  password = password.trim();
}
const records = new Map(previous.map(item => [item.k,item]));
for (const item of fresh) records.set(item.k,item);
const items = [...records.values()].sort((a,b)=>b.ts-a.ts).slice(0,200);
if (JSON.stringify(items) !== JSON.stringify(previous)) {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm',derive(salt),iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(items)),cipher.final(),cipher.getAuthTag()]);
  fs.writeFileSync(file+'.tmp',JSON.stringify([salt,iv,body].map(buf=>buf.toString('base64'))));
  fs.renameSync(file+'.tmp',file);
}
console.log('College notices fetched:',fresh.length);
