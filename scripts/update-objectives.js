// Daily job (GitHub Actions): reads current FC 27 objectives from FUT.GG and
// writes objectives.json for the squad page. Needs Node 20+ (built-in fetch).
// Reads only public objective pages (allowed by fut.gg/robots.txt), one page at
// a time with a pause between requests. Runs none of fut.gg's code.
const fs = require('fs');
const path = require('path');
const { extractGroup, extractLinks, toGroupDoc, isActive } = require('./futgg-parse.js');

const BASE = 'https://www.fut.gg';
const CATS = ['campaigns', 'live-events', 'seasonal', 'milestones'];
const OUT = path.join(__dirname, '..', 'objectives.json');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(url) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; fc27-objective-squads/1.0; personal squad planner)',
          'Accept': 'text/html,application/xhtml+xml',
          'Accept-Language': 'en',
        },
      });
      if (res.ok) return await res.text();
      throw new Error('HTTP ' + res.status);
    } catch (e) {
      if (attempt === 3) throw new Error(url + ': ' + e.message);
      await sleep(5000 * attempt);
    }
  }
}

(async () => {
  const now = Date.now();
  const list = await get(BASE + '/objectives/');
  const links = extractLinks(list, CATS);
  if (!links.length) throw new Error('No objective groups found on fut.gg (page layout may have changed).');

  const groups = [];
  const problems = [];
  for (const link of links) {
    await sleep(1500);
    try {
      const g = extractGroup(await get(BASE + link));
      if (isActive(g, now)) groups.push(toGroupDoc(g, link, now));
    } catch (e) {
      problems.push(link + ': ' + e.message);
    }
  }
  // Keep yesterday's file if almost nothing could be read.
  if (groups.length < Math.max(1, Math.floor(links.length / 3))) {
    throw new Error('Only ' + groups.length + ' of ' + links.length + ' groups could be read. Keeping the old file.\n' + problems.join('\n'));
  }
  groups.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
  const out = { fetchedAt: now, source: 'fut.gg', groups };
  fs.writeFileSync(OUT, JSON.stringify(out, null, 1) + '\n');
  const tasks = groups.reduce((n, g) => n + g.tasks.length, 0);
  const squad = groups.reduce((n, g) => n + g.tasks.filter((t) => t.squad).length, 0);
  console.log('Wrote ' + groups.length + ' groups, ' + tasks + ' objectives (' + squad + ' need a squad).');
  if (problems.length) console.log('Could not read:\n' + problems.join('\n'));
})().catch((e) => { console.error(e.message || e); process.exit(1); });
