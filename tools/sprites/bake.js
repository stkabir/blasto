// Genera assets/sprites y assets/bg renderizando los modelos en Chrome headless.
//   pnpm run sprites                    todo
//   pnpm run sprites ship:titan rock    solo esos trabajos (tipo o tipo:id)
// Chrome se busca en la ruta habitual; CHROME_PATH la sobrescribe.
const esbuild = require('esbuild');
const puppeteer = require('puppeteer-core');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const OUT = path.join(ROOT, 'assets');
const WORKERS = 3;

const CHROME = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].find((p) => p && fs.existsSync(p));

async function main() {
  if (!CHROME) throw new Error('No encontré Chrome. Define CHROME_PATH.');
  const filters = process.argv.slice(2);
  const { outputFiles } = await esbuild.build({
    entryPoints: [path.join(__dirname, 'src', 'main.ts')],
    bundle: true, write: false, format: 'iife', target: 'es2022', logLevel: 'warning',
  });
  const browser = await puppeteer.launch({
    executablePath: CHROME, headless: true, protocolTimeout: 600000,
    args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=default', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
  });
  try {
    const open = async () => {
      const page = await browser.newPage();
      page.on('console', (m) => { if (['error', 'warn'].includes(m.type())) console.log(`  [chrome] ${m.text()}`); });
      page.on('pageerror', (e) => console.log(`  [chrome] ${e.message}`));
      await page.evaluate(outputFiles[0].text);
      return page;
    };
    const first = await open();
    const all = await first.evaluate(() => window.listJobs());
    const jobs = all.filter((j) => !filters.length || filters.some((f) => j === f || j.split(':')[0] === f));
    if (!jobs.length) throw new Error(`Ningún trabajo coincide. Disponibles: ${all.join(', ')}`);
    const metaFile = path.join(__dirname, 'meta.json');
    const meta = fs.existsSync(metaFile) ? JSON.parse(fs.readFileSync(metaFile, 'utf8')) : {};
    const run = async (page) => {
      for (let job = jobs.shift(); job; job = jobs.shift()) {
        const t = Date.now();
        const r = await page.evaluate((j) => window.bakeJob(j), job);
        const sizes = [];
        for (const f of r.files) {
          const file = path.join(OUT, f.path);
          fs.mkdirSync(path.dirname(file), { recursive: true });
          const buf = Buffer.from(f.data.slice(f.data.indexOf(',') + 1), 'base64');
          fs.writeFileSync(file, buf);
          sizes.push(`${f.path} ${(buf.length / 1024).toFixed(0)} KB`);
        }
        if (r.meta) meta[job] = r.meta;
        console.log(`${job}  ${((Date.now() - t) / 1000).toFixed(1)} s  ${sizes.join(' · ')}`);
      }
    };
    const pages = [first];
    while (pages.length < Math.min(WORKERS, jobs.length)) pages.push(await open());
    await Promise.all(pages.map(run));
    const sorted = Object.fromEntries(Object.entries(meta).sort(([a], [b]) => a.localeCompare(b)));
    fs.writeFileSync(metaFile, JSON.stringify(sorted, null, 2) + '\n');
    writeManifest(sorted);
  } finally {
    await browser.close();
  }
}

/** Datos que el juego necesita de los modelos: qué hay generado y dónde van toberas y puntas. */
function writeManifest(meta) {
  const pick = (kind) => Object.fromEntries(Object.entries(meta).filter(([k]) => k.startsWith(`${kind}:`)).map(([k, v]) => [k.slice(kind.length + 1), v]));
  const json = (v) => JSON.stringify(v);
  const dir = path.join(ROOT, 'src', 'assets');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'manifest.ts'), [
    '// Generado por `pnpm run sprites`. No editar a mano.',
    `export const SHIP_SPRITES: Record<string, { engines: [number, number][]; tips: [number, number][] }> = ${json(pick('ship'))};`,
    `export const SHIP_THUMBS: string[] = ${json(pick('thumbs').all?.ids ?? [])};`,
    `export const HANGAR_SPRITES: { size: number; cols: number; frames: number; half: number; tilt: number; yaw: number; bank: number } = ${json(Object.values(pick('hangar'))[0])};`,
    `export const ROCK_SPRITES: Record<string, { size: number }> = ${json(pick('rock'))};`,
    `export const BOSS_SPRITES: Record<string, { size: number; half: number; cols: number; rows: number }> = ${json(pick('boss'))};`,
    `export const POWERUP_ROWS: string[] = ${json(pick('powerups').all?.ids ?? [])};`,
    `export const SHOT_SPRITES: { styles: string[]; w: number; h: number; frames: number } = ${json(pick('shots').all ?? { styles: [], w: 1, h: 1, frames: 1 })};`,
    `export const SKY_SPRITES: Record<string, { body: boolean }> = ${json(pick('sky'))};`,
    '',
  ].join('\n'));
}

main().catch((e) => { console.error(e.message); process.exit(1); });
