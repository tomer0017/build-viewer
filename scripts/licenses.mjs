// Collects the licenses of everything that is shipped to the browser into public/licenses.txt, which the library page links to.
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
const shipped = Object.entries(lock.packages).filter(([where, p]) => where && !p.dev && !p.optional && !p.devOptional).map(([where]) => where).sort();
const parts = [];
for (const where of shipped) {
  const folder = path.join(root, where);
  if (!fs.existsSync(path.join(folder, 'package.json'))) continue;
  const { name, version, license, repository } = JSON.parse(fs.readFileSync(path.join(folder, 'package.json'), 'utf8'));
  const text = fs.readdirSync(folder).filter((f) => /^(licen[cs]e|notice|copying)/i.test(f) && fs.statSync(path.join(folder, f)).isFile()).map((f) => fs.readFileSync(path.join(folder, f), 'utf8').trim()).join('\n\n');
  const source = (typeof repository === 'string' ? repository : repository?.url ?? '').replace(/^git\+/, '').replace(/\.git$/, '');
  parts.push(`${name} ${version}\nLicense: ${typeof license === 'string' ? license : license?.type ?? 'see below'}\nSource: ${source || `https://www.npmjs.com/package/${name}`}\n\n${text}`);
}
const rule = `\n\n${'='.repeat(78)}\n\n`;
fs.mkdirSync(path.join(root, 'public'), { recursive: true });
fs.writeFileSync(path.join(root, 'public', 'licenses.txt'), `BuildArtLab is built with these open-source packages. They are used unchanged; the source of each one is at the address given.${rule}${parts.join(rule)}\n`);
console.log(`licenses: ${parts.length} packages`);
