// Shows which functions of the page take the processor: node bench/page/profile.mjs <checkout>
import {mkdtempSync, readdirSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {rankFunctions, readChromium} from '../profile.mjs';
import {tellMeasured} from '../turns.mjs';
import {measurePage} from './run.mjs';

const [checkout] = process.argv.slice(2);

/** The page is one file. So a function gets its place in the sources from the text of its line, if only one line has this text. */
function findPlaces() {
  const places = new Map();
  for (const name of readdirSync(join(checkout, 'src'), {recursive: true})) {
    if (!/\.m?js$/.test(name)) continue;
    readFileSync(join(checkout, 'src', name), 'utf8').split('\n').forEach((line, index) => {
      const text = line.trim();
      places.set(text, places.has(text) ? undefined : `src/${name}:${index + 1}`);
    });
  }
  return places;
}

const folder = mkdtempSync(join(tmpdir(), 'profile-')), file = join(folder, 'page.json');
try {
  await measurePage(checkout, {PROFILE: file});
  const profile = JSON.parse(readFileSync(file, 'utf8')), places = findPlaces();
  const nameOf = ({functionName, line}) => {
    const place = line && places.get(line.trim());
    return (functionName || '(anonymous)') + (place ? ` (${place})` : '');
  };
  const ranked = rankFunctions(readChromium(profile, nameOf), name => name.endsWith(')') && name.includes('(src/'));
  tellMeasured([{title: 'Processor', ...ranked, total: (ranked.total * profile.interval / 1e6).toFixed(1) + ' s'}]);
} finally {
  rmSync(folder, {recursive: true, force: true});
}
