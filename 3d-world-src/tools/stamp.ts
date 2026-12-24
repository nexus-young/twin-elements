// Puts a version on the links to the shared files in home/, so that a browser never pairs a new page with an old file.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const root = new URL('../../', import.meta.url), at = (file: string) => new URL(file, root);
/** `as` is how the page writes the file's address, if that is not from the top folder. */
const stamp = (page: string, file: string, as = file) => {
  const version = createHash('sha256').update(readFileSync(at(file))).digest('hex').slice(0, 8), before = readFileSync(at(page), 'utf8');
  const after = before.replace(new RegExp(`(["'(]${as.replaceAll('.', '\\.')})(\\?v=\\w+)?(?=["')])`, 'g'), `$1?v=${version}`);
  if (after !== before) writeFileSync(at(page), after);
};
stamp('home/home.css', 'home/landing.webp', 'landing.webp');
stamp('home/home.css', 'landing-tall.webp', '../landing-tall.webp');
stamp('index.html', 'home/landing.webp');
stamp('index.html', 'landing-tall.webp');
stamp('home/home-button.js', 'home/account.js');
stamp('index.html', 'home/account.js');
stamp('index.html', 'home/home.css');
stamp('3d-world-src/index.html', 'home/account.js', '../home/account.js');
