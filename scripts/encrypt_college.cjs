const fs = require('node:fs');
const crypto = require('node:crypto');
const {execFileSync} = require('node:child_process');
const file = 'news/college.json';
let password = process.env.COLLEGE_ARCHIVE_KEY;
if (!password) throw Error('Missing COLLEGE_ARCHIVE_KEY');
function derive(salt) {
  return crypto.pbkdf2Sync(password, salt, 600000, 32, 'sha256');
}
const [oldSalt, oldIv, encrypted] = JSON.parse(fs.readFileSync(file,'utf8')).map(s => Buffer.from(s,'base64'));
console.log('Archive SHA256:', crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'));
function unlock(value) {
  const key = crypto.pbkdf2Sync(value, oldSalt, 600000, 32, 'sha256');
  const decipher = crypto.createDecipheriv('aes-256-gcm',key,oldIv);
  decipher.setAuthTag(encrypted.subarray(-16));
  return JSON.parse(Buffer.concat([decipher.update(encrypted.subarray(0,-16)),decipher.final()]).toString());
}
let previous;
const candidates = new Set([password, password.trim(), password.trim().normalize('NFKC')]);
for (const candidate of candidates) {
  try {
    previous = unlock(candidate);
    password = candidate;
    break;
  } catch (error) {
    if (error.code !== 'ERR_OSSL_BAD_DECRYPT' && !error.message.includes('authenticate data')) throw error;
  }
}
if (!previous) throw Error('COLLEGE_ARCHIVE_KEY could not unlock the checked-out archive');
console.log('Archive unlocked:', previous.length);
delete process.env.COLLEGE_ARCHIVE_KEY;
const fresh = JSON.parse(execFileSync('python3', ['scripts/fetch_college.py'], {encoding:'utf8',maxBuffer:8388608}));
if (!fresh.length) throw Error('No portal notices received. Keeping the previous archive.');
console.log('Portal notices received:', fresh.length);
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
