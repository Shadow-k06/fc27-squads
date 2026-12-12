// Reads FUT.GG objective pages without running any of their code.
// Works in Node (GitHub Actions) and in a browser (for testing).
// The page embeds its data as a JavaScript literal ("$R[0]={...}"); this file
// parses that literal as plain data: objects, arrays, strings, numbers, booleans.

function parseLiteral(src, start) {
  let i = start;
  const refs = {};
  const fixups = [];
  const ws = () => { while (i < src.length && /\s/.test(src[i])) i++; };
  const fail = (m) => { throw new Error(m + ' at ' + i + ': ' + src.slice(i, i + 40)); };
  function str() {
    const q = src[i++]; let out = '';
    while (i < src.length) {
      const c = src[i++];
      if (c === q) return out;
      if (c !== '\\') { out += c; continue; }
      const e = src[i++];
      if (e === 'n') out += '\n'; else if (e === 't') out += '\t'; else if (e === 'r') out += '\r';
      else if (e === 'b') out += '\b'; else if (e === 'f') out += '\f'; else if (e === 'v') out += '\v'; else if (e === '0') out += '\0';
      else if (e === 'x') { out += String.fromCharCode(parseInt(src.substr(i, 2), 16)); i += 2; }
      else if (e === 'u') {
        if (src[i] === '{') { const j = src.indexOf('}', i); out += String.fromCodePoint(parseInt(src.slice(i + 1, j), 16)); i = j + 1; }
        else { out += String.fromCharCode(parseInt(src.substr(i, 4), 16)); i += 4; }
      } else out += e;
    }
    fail('unterminated string');
  }
  function ident() { const m = /^[A-Za-z_$][\w$]*/.exec(src.slice(i, i + 200)); if (!m) fail('expected name'); i += m[0].length; return m[0]; }
  function value() {
    ws();
    const c = src[i];
    if (src.startsWith('$R[', i)) {
      i += 3; const j = src.indexOf(']', i); const n = +src.slice(i, j); i = j + 1; ws();
      if (src[i] === '=' && src[i + 1] !== '=') { i++; const v = value(); refs[n] = v; return v; }
      return { __ref: n };
    }
    if (c === '{') {
      i++; const o = {}; ws();
      if (src[i] === '}') { i++; return o; }
      for (;;) {
        ws(); let k;
        if (src[i] === '"' || src[i] === "'") k = str();
        else if (/[0-9]/.test(src[i])) { const m = /^\d+/.exec(src.slice(i)); k = m[0]; i += k.length; }
        else k = ident();
        ws(); if (src[i] !== ':') fail('expected :'); i++;
        o[k] = value(); ws();
        if (src[i] === ',') { i++; continue; }
        if (src[i] === '}') { i++; return o; }
        fail('expected , or }');
      }
    }
    if (c === '[') {
      i++; const a = []; ws();
      if (src[i] === ']') { i++; return a; }
      for (;;) {
        ws(); if (src[i] === ',') { a.push(undefined); i++; continue; }
        a.push(value()); ws();
        if (src[i] === ',') { i++; continue; }
        if (src[i] === ']') { i++; return a; }
        fail('expected , or ]');
      }
    }
    if (c === '"' || c === "'") return str();
    if (src.startsWith('!0', i)) { i += 2; return true; }
    if (src.startsWith('!1', i)) { i += 2; return false; }
    if (src.startsWith('null', i)) { i += 4; return null; }
    if (src.startsWith('void 0', i)) { i += 6; return undefined; }
    if (src.startsWith('undefined', i)) { i += 9; return undefined; }
    if (src.startsWith('true', i)) { i += 4; return true; }
    if (src.startsWith('false', i)) { i += 5; return false; }
    if (src.startsWith('new Date(', i)) { i += 9; const v = value(); ws(); i++; return v; }
    const m = /^-?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(src.slice(i, i + 40));
    if (m) { i += m[0].length; return +m[0]; }
    if (src.startsWith('NaN', i)) { i += 3; return null; }
    if (src.startsWith('Infinity', i)) { i += 8; return null; }
    if (c === '(') { skipBalanced(); return null; } // code (e.g. stream helpers): skipped, never run
    fail('unknown value');
  }
  // Skips a bracketed piece of code, minding strings and nested brackets.
  function skipBalanced() {
    const open = '([{', close = ')]}';
    let depth = 0;
    while (i < src.length) {
      const c = src[i];
      if (c === '"' || c === "'" || c === '`') { const q = c; i++; while (i < src.length && src[i] !== q) { if (src[i] === '\\') i++; i++; } i++; continue; }
      if (open.includes(c)) depth++;
      else if (close.includes(c)) { depth--; if (depth === 0) { i++; return; } }
      i++;
    }
    fail('unbalanced code');
  }
  const root = value();
  const seen = new Set();
  (function resolve(v) {
    if (!v || typeof v !== 'object' || seen.has(v)) return;
    seen.add(v);
    for (const k of Object.keys(v)) {
      const x = v[k];
      if (x && typeof x === 'object' && '__ref' in x) v[k] = refs[x.__ref];
      else resolve(x);
    }
  })(root);
  return root;
}

/* Returns the objective-group object embedded in a FUT.GG group page. */
function extractGroup(html) {
  const at = html.indexOf('$_TSR.router=');
  if (at < 0) throw new Error('no embedded data');
  // Parse only the group object itself (pure data), starting right at "objective:".
  const k = html.indexOf('objective:$R[', at);
  if (k < 0) throw new Error('no objective group in page');
  const g = parseLiteral(html, k + 'objective:'.length);
  if (!g || !Array.isArray(g.objectives)) throw new Error('unexpected group data');
  return g;
}

/* Group links on https://www.fut.gg/objectives/ */
function extractLinks(html, cats) {
  const out = new Set();
  const re = /href="(\/objectives\/([a-z-]+)\/(\d+-[^"\/]+)\/)"/g;
  let m;
  while ((m = re.exec(html))) if (cats.includes(m[2])) out.add(m[1]);
  return [...out];
}

/* ---------- convert a FUT.GG group into the squad page's format ---------- */
const ORDER = { 'live-events': 1, campaigns: 2, seasonal: 3, milestones: 4 };

function rewardName(a) {
  if (!a) return '';
  // item/pack names keep EA's capitalisation ("1 of 3 88+ PL Barclaysmen Player Pick")
  let n = String((a.item && a.item.name) || (a.pack && a.pack.name) || a.name || '').trim();
  if (!n) return '';
  n = n.replace(/\b(\w+) \1\b/gi, '$1'); // "Stadium Stadium Theme" -> "Stadium Theme"
  if (a.type === 'XP' && /^\d+$/.test(n)) n += ' SP';
  if (a.type === 'EVO_UNLOCK' && !/\bevo/i.test(n)) n += ' evo';
  if (a.type === 'ITEM' && /^(award|badge|manager|stadium|kit|tifo)$/i.test(n)) n += ' item';
  if (a.loanAmount > 0 && !/loan/i.test(n)) n += ' (loan)';
  n = n.replace(/\(Loan\)/, '(loan)');
  if (a.count > 1 && !/^\d/.test(n)) n = a.count + 'x ' + n;
  return n.replace(/,/g, ''); // the page splits rewards on commas
}
const rewardText = (list) => (list || []).map(rewardName).filter(Boolean).join(', ');

// One FUT.GG requirement -> one squad rule (null if it can't be checked from a club).
function toRule(r, task) {
  const kind = String(r.kind || '').toLowerCase();
  const ids = Array.isArray(r.eaIds) ? r.eaIds.filter((x) => x != null) : [];
  const count = Math.max(1, +r.count || 1);
  const rule = {};
  if (kind === 'league' || kind === 'nation' || kind === 'club') {
    if (!ids.length) return null;
    let label = String(r.label || '');
    // Men's and women's teams share a club id, so keep FUT.GG's "Men's"/"Women's" as a filter.
    if (kind === 'club') {
      const g = /^(wo)?men'?s\s+/i.exec(label);
      if (g) { rule.g = g[1] ? 'w' : 'm'; label = label.slice(g[0].length); }
    }
    Object.assign(rule, { k: kind, v: label, ids });
  } else if (kind === 'rarity' && ids.length) Object.assign(rule, { k: 'rarity', v: r.label || '', ids });
  else if (kind === 'icon') Object.assign(rule, { k: 'icon' });
  else if (kind === 'hero') Object.assign(rule, { k: 'hero' });
  else if ((kind === 'rating' || kind === 'player_rating' || kind === 'ovr') && r.value != null) Object.assign(rule, { k: 'rating', v: +r.value });
  else if ((kind === 'squad_rating' || kind === 'team_rating') && r.value != null) return { k: 'squadRating', v: +r.value };
  else if ((kind === 'chemistry' || kind === 'chem') && r.value != null) return { k: 'chem', v: +r.value };
  else return null;

  const c = String(r.constraint || 'min').toLowerCase();
  if (c === 'max') { rule.max = count; rule.n = 0; }
  else if (c === 'exact' || c === 'eq') { rule.n = count; rule.max = count; }
  else rule.n = count;

  if (r.role === 'actor') {
    const fit = r.actorFit || {};
    if (fit.goalkeeper === 'optimal') rule.area = 'gk';
    else if (fit.defender === 'optimal' && fit.attacker !== 'optimal') rule.area = 'defence';
    else rule.area = 'attack';
    // Scoring/assisting with a league or nation: two attackers give more chances.
    const act = task && task.action;
    if ((act === 'score' || act === 'assist') && (kind === 'league' || kind === 'nation') && c === 'min') rule.n = Math.max(rule.n, 2);
  }
  return rule;
}

// Requirements FUT.GG only states in words (e.g. "Build 20+ Chemistry in your squad").
function textRules(text) {
  const s = String(text || '');
  const out = [];
  let m;
  if ((m = /(?:min\.?\s*|at least\s*)?(\d{1,2})\+?\s*(?:team\s*)?chem(?:istry)?\b/i.exec(s)) && +m[1] <= 33) out.push({ k: 'chem', v: +m[1] });
  if ((m = /squad rating(?: of)?(?: min\.?| at least)?\s*(\d{2})/i.exec(s)) || (m = /(\d{2})\+?\s*(?:rated )?squad rating/i.exec(s))) out.push({ k: 'squadRating', v: +m[1] });
  if ((m = /(?:min\.?\s*|at least\s*)?(\d+)?\s*ICONs?\b/.exec(s)) && /starting|squad|lineup|using|with/i.test(s)) out.push({ k: 'icon', n: +(m[1] || 1) });
  if ((m = /(?:min\.?\s*|at least\s*)?(\d+)?\s*(?:FUT )?Hero(?:es)?\b/.exec(s)) && /starting|squad|lineup|using|with/i.test(s)) out.push({ k: 'hero', n: +(m[1] || 1) });
  return out;
}

function toGroupDoc(g, url, now) {
  const cat = (g.category && g.category.slug) || (url.split('/')[2] || '');
  const end = g.endTime ? new Date(g.endTime) : null;
  let ends = null;
  if (end && !isNaN(end) && end.getFullYear() - new Date(now).getFullYear() < 1) {
    ends = end.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Europe/Stockholm' }).replace(/(\d+) (\w+)/, '$2 $1');
  }
  const tasks = (g.objectives || []).map((o) => {
    const sr = o.squadRequirements || {};
    const reqs = sr.requirements || [];
    const rules = reqs.map((r) => toRule(r, sr.task)).filter(Boolean);
    const unread = reqs.length - rules.length;
    for (const r of textRules(o.description)) if (!rules.some((x) => x.k === r.k)) rules.push(r);
    const t = {
      id: (g.eaId != null ? g.eaId : g.id) + ':' + (o.eaId != null ? o.eaId : o.id),
      title: String(o.name || '').trim(),
      text: String(o.description || '').trim(),
      reward: rewardText(o.awards),
      squad: rules.length > 0,
      rules,
    };
    if (unread > 0) t.tip = 'Part of this objective could not be read automatically. Check the requirement text yourself.';
    return t;
  });
  return {
    id: String(g.slug || g.eaId),
    name: String(g.name || '').trim(),
    desc: String(g.description || '').trim(),
    cat,
    ends,
    endsAt: g.endTime || null,
    url: 'https://www.fut.gg' + url,
    order: ORDER[cat] || 9,
    rewards: rewardText(g.awards),
    tasks,
    updatedAt: now,
  };
}

// Skip groups that are over, not started yet, or locked.
function isActive(g, now) {
  if (g.isExpired || g.isLocked) return false;
  if (g.startTime && Date.parse(g.startTime) > now) return false;
  if (g.endTime && Date.parse(g.endTime) < now) return false;
  return (g.objectives || []).length > 0;
}

if (typeof module !== 'undefined') module.exports = { parseLiteral, extractGroup, extractLinks, toGroupDoc, toRule, textRules, isActive };
