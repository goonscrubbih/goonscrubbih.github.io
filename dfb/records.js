/* Dem Fantasy Boyz record book. Draws records.html and every page in m/.
   Data: data/espn-2016-2021.json (one-time export) + data/sleeper.json (made by FantasyDraft/tools/record_book_build.py),
   topped up in the browser with any week that went final after that file was made.
   crunch() is pure: the tests and the share cards run it in Node. */
(function (root) {
  "use strict";
  const LEAGUE = "1372014717660323840";
  const API = "https://api.sleeper.app/v1/";
  const GQL = "https://sleeper.app/graphql";
  const TITLE_ROUND = ["", "First round", "Semifinal", "Final"];

  // ====================================================================== numbers
  const r2 = v => Math.round((Number(v) || 0) * 100) / 100;
  const byDesc = f => (a, b) => f(b) - f(a);
  const strip = n => n.toLowerCase().replace(/[.'’]/g, "").replace(/-/g, " ").replace(/\b(jr|sr|ii|iii|iv|v)\b/g, "").replace(/\s+/g, " ").trim();
  const slug = n => n.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  const orphan = o => String(o).indexOf("orphan-") === 0;

  function roundWeeks(s, r, lastRound) {
    if (s.prt === 2) return [s.pws + 2 * (r - 1), s.pws + 2 * (r - 1) + 1];
    const w = s.pws + r - 1;
    return s.prt === 1 && r === lastRound ? [w, w + 1] : [w];
  }

  /* seasons: oldest first. nick: owner id -> printed name. player(id) -> {name, pos} */
  function crunch(seasons, nick, player) {
    const mgr = {}, games = [], weekly = [], pGame = [], pSeason = {}, pCareer = {}, rows = [], trades = [], shame = [];
    const latest = seasons[seasons.length - 1];

    seasons.forEach(s => {
      s.season = String(s.season);
      const own = {}, row = {};
      Object.keys(s.rosters).forEach(rid => {
        const r = s.rosters[rid], id = String(r.owner);
        const name = nick[id] || r.name || "No manager";
        const m = mgr[id] || (mgr[id] = { id: id, name: name, slug: slug(name), first: s.season, seasons: 0, w: 0, l: 0, t: 0, tw: 0, tl: 0,
          exp: 0, trips: 0, titles: [], finals: [], last: [], rows: [], games: [], trades: [], net: 0, benchLosses: 0 });
        m.team = r.team; m.lastSeason = s.season; m.current = s === latest; m.seasons++;
        own[rid] = { m: m, id: id, name: name, team: r.team };
        const x = row[rid] = { season: s.season, id: id, name: name, team: r.team, w: 0, l: 0, t: 0, n: 0, pf: 0, pa: 0, exp: 0, live: !s.done, finish: "", place: 0 };
        rows.push(x); m.rows.push(x);
      });
      const starts = {};                                   // rid|player -> [[week, points]]
      const wks = Object.keys(s.weeks).map(Number).sort((a, b) => a - b);

      const side = (rid, weeks) => {
        const lines = [], o = own[rid]; let p = 0;
        weeks.forEach(w => (s.weeks[w] || []).forEach(x => { if (x.r === rid) { p += x.p; lines.push(x); } }));
        return { id: o.id, name: o.name, team: o.team, p: r2(p), lines: lines };
      };
      const add = (weeks, kind, label, ra, rb, winner) => {
        const a = side(ra, weeks), b = side(rb, weeks);
        const win = winner ? own[winner].id : a.p === b.p ? null : a.p > b.p ? a.id : b.id;
        const g = { season: s.season, week: weeks[0], weeks: weeks, kind: kind, label: label, a: a, b: b, win: win, slots: s.slots, margin: r2(Math.abs(a.p - b.p)) };
        games.push(g); own[ra].m.games.push(g); own[rb].m.games.push(g);
        return g;
      };

      wks.forEach(w => {
        const list = s.weeks[w], reg = w < s.pws, pair = {};
        list.forEach(x => {
          const o = own[x.r];
          (pair[x.m] = pair[x.m] || []).push(x);
          x.s.forEach((pid, i) => {
            if (!pid || pid === "0") return;
            const v = Number(x.sp[i]) || 0, base = { pid: pid, p: v, season: s.season, week: w, reg: reg, id: o.id, name: o.name, team: o.team };
            pGame.push(base);
            (starts[x.r + "|" + pid] = starts[x.r + "|" + pid] || []).push([w, v]);
            const pl = player(pid), ck = o.id + "|" + strip(pl.name) + "|" + pl.pos;
            const c = pCareer[ck] || (pCareer[ck] = { id: o.id, player: pl.name, pos: pl.pos, p: 0, n: 0, first: s.season, last: s.season });
            c.p += v; c.n++; c.last = s.season; c.player = pl.name;
            if (reg) {
              const k = s.season + "|" + o.id + "|" + pid, e = pSeason[k] || (pSeason[k] = Object.assign({}, base, { p: 0, n: 0 }));
              e.p += v; e.n++;
            }
          });
          if (reg) {                                       // all-play: how many of the other teams this score beats
            let e = 0;
            list.forEach(y => { if (y !== x) e += x.p > y.p ? 1 : x.p === y.p ? 0.5 : 0; });
            row[x.r].exp += e / (list.length - 1);
          }
        });
        Object.keys(pair).forEach(k => {
          const g = pair[k];
          if (g.length !== 2) return;
          [[g[0], g[1]], [g[1], g[0]]].forEach(q => {
            const o = own[q[0].r], v = own[q[1].r];
            weekly.push({ season: s.season, week: w, reg: reg, p: q[0].p, id: o.id, name: o.name, team: o.team, opp: v.name, oppId: v.id, oppP: q[1].p });
          });
          if (reg) add([w], "reg", "", g[0].r, g[1].r);
        });
      });

      // playoffs: the title bracket, then the losers' bracket (in this league the lower score moves on toward last place)
      const lastRound = Math.max(0, ...s.bracket.map(g => g.r));
      const played = weeks => weeks.every(w => s.weeks[w]);
      const isId = v => typeof v === "number";
      const set = (rid, place, text) => { row[rid].place = place; row[rid].finish = text; };
      if (s.done || wks.some(w => w >= s.pws) || (s.now || 0) >= s.pws) {
        Object.keys(row).forEach(rid => { row[rid].finish = s.done ? "Missed the playoffs" : ""; });
        const inIt = {};
        s.bracket.forEach(g => [g.t1, g.t2].forEach(t => { if (isId(t)) inIt[t] = 1; }));
        Object.keys(inIt).forEach(rid => { own[rid].m.trips++; row[rid].made = true; set(rid, 0, "Out in round 1"); });
        s.bracket.forEach(g => {
          if (!isId(g.t1) || !isId(g.t2)) return;
          const kind = !g.p || g.p === 1 ? "title" : g.p === 3 ? "third" : "placement";
          const label = g.p === 3 ? "Third place" : g.p > 3 ? "Fifth place" : g.r === lastRound ? "Final" : g.r === lastRound - 1 ? "Semifinal" : "First round";
          const weeks = roundWeeks(s, g.r, lastRound);
          if (!played(weeks)) {
            const text = kind === "title" ? (label === "Final" ? "In the final" : label === "Semifinal" ? "In the semifinals" : "In round 1") : "Playing for " + (g.p === 3 ? "third" : "fifth");
            set(g.t1, 0, text); set(g.t2, 0, text); return;
          }
          const x = add(weeks, kind, label, g.t1, g.t2, g.w), W = x.win === own[g.t1].id ? g.t1 : g.t2, L = W === g.t1 ? g.t2 : g.t1;
          if (kind === "title") { own[W].m.tw++; own[L].m.tl++; }
          if (g.p === 1) { set(W, 1, "Champion"); set(L, 2, "Lost the final"); own[W].m.titles.push(s.season); own[W].m.finals.push(s.season); own[L].m.finals.push(s.season); x.final = true; }
          if (g.p === 3) { set(W, 3, "Third"); set(L, 4, "Fourth"); }
          if (g.p === 5) { set(W, 5, "Fifth"); set(L, 6, "Sixth"); }
        });
        (s.lb || []).forEach(g => {
          if (!isId(g.t1) || !isId(g.t2)) return;
          const label = g.p === 1 ? "Last-place game" : g.p === 3 ? "Ninth place" : g.p === 5 ? "Seventh place" : "Toilet bowl";
          const weeks = roundWeeks(s, g.r, lastRound);
          if (!played(weeks)) {
            const text = g.p === 1 ? "Playing for last" : g.p === 3 ? "Playing for ninth" : g.p === 5 ? "Playing for seventh" : "In the toilet bowl";
            set(g.t1, 0, text); set(g.t2, 0, text); return;
          }
          const x = add(weeks, "consolation", label, g.t1, g.t2), W = x.win === own[g.t1].id ? g.t1 : g.t2, L = W === g.t1 ? g.t2 : g.t1;
          if (g.p === 1) {
            set(W, 11, "Eleventh"); set(L, 12, "Last place"); own[L].m.last.push(s.season);
            const l = x.a.id === own[L].id ? x.a : x.b, v = l === x.a ? x.b : x.a;
            shame.push({ season: s.season, id: l.id, name: l.name, team: l.team, p: l.p, opp: v.name, oppP: v.p });
          }
          if (g.p === 3) { set(W, 9, "Ninth"); set(L, 10, "Tenth"); }
          if (g.p === 5) { set(W, 7, "Seventh"); set(L, 8, "Eighth"); }
        });
      }

      // trades: points each player was started for by the team that got him, from the week of the trade on
      const after = (rid, pid, w) => (starts[rid + "|" + pid] || []).reduce((t, x) => t + (x[0] >= w ? x[1] : 0), 0);
      (s.trades || []).forEach(t => {
        const sides = {};
        const at = rid => sides[rid] || (sides[rid] = { id: own[rid].id, name: own[rid].name, got: [], gave: [], in: 0, out: 0 });
        Object.keys(t.to).forEach(pid => {
          const to = t.to[pid], from = t.from[pid], v = after(to, pid, t.w);
          at(to).got.push({ pid: pid, p: r2(v) }); at(to).in += v;
          at(from).gave.push({ pid: pid, p: r2(v), to: own[to].name }); at(from).out += v;
        });
        const list = Object.keys(sides).map(k => sides[k]);
        list.forEach(x => { x.in = r2(x.in); x.out = r2(x.out); x.net = r2(x.in - x.out); x.got.sort(byDesc(p => p.p)); x.gave.sort(byDesc(p => p.p)); });
        list.sort(byDesc(x => x.net));
        const tr = { season: s.season, week: t.w, when: t.t || 0, sides: list, gap: list[0].net, live: !s.done };
        trades.push(tr);
        list.forEach(x => { const m = mgr[x.id]; m.trades.push({ t: tr, me: x }); m.net = r2(m.net + x.net); });
      });
    });

    // season rows, career totals and streaks from the regular-season games
    const rowOf = {}, runs = [], cur = {};
    rows.forEach(x => { rowOf[x.season + "|" + x.id] = x; });
    games.filter(g => g.kind === "reg").sort((a, b) => a.season - b.season || a.week - b.week).forEach(g => {
      [[g.a, g.b], [g.b, g.a]].forEach(q => {
        const x = rowOf[g.season + "|" + q[0].id], m = mgr[q[0].id], k = g.win === null ? "t" : g.win === q[0].id ? "w" : "l";
        x[k]++; m[k]++; x.n++; x.pf += q[0].p; x.pa += q[1].p;
        const c = cur[m.id], at = { season: g.season, week: g.week };
        if (c && c.k === k) { c.n++; c.to = at; } else runs.push(cur[m.id] = { id: m.id, name: m.name, k: k, n: 1, from: at, to: at });
      });
    });
    Object.keys(cur).forEach(id => { cur[id].active = mgr[id].current; mgr[id].streak = cur[id]; });
    const avg = {};
    rows.forEach(x => { const a = avg[x.season] || (avg[x.season] = [0, 0]); a[0] += x.pf; a[1] += x.n; });
    rows.forEach(x => {
      x.pf = r2(x.pf); x.luck = x.w + x.t / 2 - x.exp; x.pct = x.n ? (x.w + x.t / 2) / x.n : 0;
      x.paAvg = x.n ? x.pa / x.n : 0; x.pfAvg = x.n ? x.pf / x.n : 0; x.paDiff = x.paAvg - avg[x.season][0] / Math.max(1, avg[x.season][1]);
      mgr[x.id].exp += x.exp;
    });
    const all = Object.keys(mgr).map(k => mgr[k]).filter(m => !orphan(m.id));
    all.forEach(m => {
      m.luck = m.w + m.t / 2 - m.exp;
      const vs = {};
      m.games.forEach(g => {
        const me = g.a.id === m.id ? g.a : g.b, op = me === g.a ? g.b : g.a;
        const o = vs[op.id] || (vs[op.id] = { id: op.id, name: mgr[op.id].name, slug: mgr[op.id].slug, team: mgr[op.id].team, w: 0, l: 0, t: 0, tw: 0, tl: 0, pf: 0, pa: 0, games: [] });
        const k = g.win === null ? "t" : g.win === m.id ? "w" : "l";
        o[k]++; o.pf += me.p; o.pa += op.p; o.games.push(g);
        if (g.kind === "title" && k !== "t") o[k === "w" ? "tw" : "tl"]++;
        // a loss this roster's own bench would have turned (Sleeper seasons only, games that counted)
        if (k === "l" && (g.kind === "reg" || g.kind === "title") && me.lines.length === 1 && me.lines[0].best != null && me.lines[0].best > op.p) m.benchLosses++;
      });
      m.vs = Object.keys(vs).map(k => vs[k]).sort((a, b) => b.games.length - a.games.length || (b.w - b.l) - (a.w - a.l));
      const mine = weekly.filter(x => x.id === m.id).sort(byDesc(x => x.p));
      m.best = mine[0]; m.worst = mine.filter(x => x.p > 0).pop();
      m.players = Object.keys(pCareer).map(k => pCareer[k]).filter(c => c.id === m.id).sort(byDesc(c => c.p));
      m.runs = runs.filter(x => x.id === m.id);
    });

    return { seasons: seasons, latest: latest, mgr: mgr, all: all, games: games, weekly: weekly, rows: rows, runs: runs, trades: trades, shame: shame,
      pGame: pGame, pSeason: Object.keys(pSeason).map(k => pSeason[k]), swap: swap(latest, nick) };
  }

  // This season's record with every other team's schedule. { owner id: [{name, w, n}] }
  function swap(s, nick) {
    const pts = {}, opp = {}, wks = Object.keys(s.weeks).map(Number).filter(w => w < s.pws), out = {};
    wks.forEach(w => {
      const pair = {};
      s.weeks[w].forEach(x => { pts[w + "|" + x.r] = x.p; (pair[x.m] = pair[x.m] || []).push(x.r); });
      Object.keys(pair).forEach(k => { const g = pair[k]; if (g.length === 2) { opp[w + "|" + g[0]] = g[1]; opp[w + "|" + g[1]] = g[0]; } });
    });
    const ids = Object.keys(s.rosters).map(Number), nm = r => nick[s.rosters[r].owner] || s.rosters[r].name;
    ids.forEach(me => {
      out[s.rosters[me].owner] = ids.map(him => {
        let w = 0;
        wks.forEach(k => { let o = opp[k + "|" + him]; if (o === me) o = him; if (pts[k + "|" + me] > pts[k + "|" + o]) w++; });
        return { id: s.rosters[him].owner, name: nm(him), own: him === me, w: w, n: wks.length };
      });
    });
    return out;
  }

  // The lists behind every table, best first. One place, so the page, the tests and the cards agree.
  function lists(D) {
    const wk = D.weekly.filter(x => x.p > 0), full = D.rows.filter(x => x.n >= 13), some = D.rows.filter(x => x.n >= 4);
    const reg = D.runs.filter(x => x.k !== "t"), g = D.games.filter(x => x.win !== null), hi = x => Math.max(x.a.p, x.b.p);
    return {
      most: wk.slice().sort(byDesc(x => x.p)),
      fewest: wk.slice().sort((a, b) => a.p - b.p),
      loss: wk.filter(x => x.p < x.oppP).sort(byDesc(x => x.p)),
      win: wk.filter(x => x.p > x.oppP).sort((a, b) => a.p - b.p),
      close: g.slice().sort((a, b) => a.margin - b.margin || hi(b) - hi(a)),
      blow: g.slice().sort(byDesc(x => x.margin)),
      winRun: reg.filter(x => x.k === "w").sort(byDesc(x => x.n)),
      loseRun: reg.filter(x => x.k === "l").sort(byDesc(x => x.n)),
      points: D.rows.slice().sort(byDesc(x => x.pf)),
      bestRec: full.slice().sort((a, b) => b.pct - a.pct || b.pf - a.pf),
      worstRec: full.slice().sort((a, b) => a.pct - b.pct || a.pf - b.pf),
      against: some.slice().sort(byDesc(x => x.paAvg)),
      lucky: full.slice().sort(byDesc(x => x.luck)),
      unlucky: full.slice().sort((a, b) => a.luck - b.luck),
      game: D.pGame.slice().sort(byDesc(x => x.p)),
      season: D.pSeason.slice().sort(byDesc(x => x.p)),
      trades: D.trades.slice().sort(byDesc(x => x.gap)),
      careerLuck: D.all.filter(m => m.current).sort(byDesc(m => m.luck)),
      traders: D.all.filter(m => m.trades.length && m.current).sort(byDesc(m => m.net))
    };
  }

  // Best and worst head-to-head records against the current twelve, at least five meetings.
  function rivals(m, mgr) {
    const l = m.vs.filter(o => o.games.length >= 5 && mgr[o.id].current), pct = o => (o.w + o.t / 2) / o.games.length;
    const up = l.filter(o => o.w > o.l).sort((a, b) => pct(b) - pct(a) || b.games.length - a.games.length)[0];
    const down = l.filter(o => o.w < o.l).sort((a, b) => pct(a) - pct(b) || b.games.length - a.games.length)[0];
    return { owns: up || null, owned: down || null };
  }

  const core = { crunch: crunch, lists: lists, rivals: rivals, slug: slug, strip: strip };
  if (typeof module !== "undefined" && module.exports) { module.exports = core; return; }

  // ====================================================================== page helpers
  const doc = document, body = doc.body, BASE = body.getAttribute("data-base") || "";
  const $ = id => doc.getElementById(id);
  function el(t, cls, txt) {
    const n = doc.createElement(t);
    if (cls) n.className = cls;
    if (txt !== undefined && txt !== null) n.textContent = txt;
    return n;
  }
  const put = (n, ...kids) => { kids.forEach(k => { if (k !== null && k !== undefined) n.appendChild(typeof k === "string" ? doc.createTextNode(k) : k); }); return n; };
  const pts = v => r2(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const whole = v => Math.round(v).toLocaleString("en-US");
  const sign = (v, d) => { const a = Math.abs(v).toFixed(d); return Number(a) === 0 ? a : (v > 0 ? "+" : "−") + a; };
  const J = "\u2060–\u2060";                                // an en dash that never breaks across lines
  const score = (a, b) => pts(a) + J + pts(b), dash = (a, b) => a + J + b;
  const wl = x => dash(x.w, x.l) + (x.t ? J + x.t : "");
  const dots = (...a) => a.filter(Boolean).join(" · ");
  const tm = x => x.team === x.name ? "" : x.team;
  const when = (s, w) => s + ", Week " + w;
  const list = a => a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1];
  const ORD = ["", "", "Second", "Third", "Fourth", "Fifth", "Sixth", "Seventh", "Eighth", "Ninth", "Tenth"];
  const nth = (i, what) => (i === 1 ? what.charAt(0).toUpperCase() + what.slice(1) : ORD[i] + "-" + what) + " ever";
  const link = m => { const a = el("a", "mlink", m.name); a.href = BASE + "m/" + m.slug + ".html"; return a; };
  function pill(on, txt) { if ($("pill")) { $("pill-txt").textContent = txt; $("pill").className = on ? "live on" : "live"; } }

  const names = {};                                         // id -> {name, pos}
  function player(id) {
    const k = String(id);
    if (names[k]) return names[k];
    if (/^\d+$/.test(k)) return { name: "Player " + k, pos: "" };
    return { name: k.charAt(0) === "e" ? "Unknown player" : k + " D/ST", pos: "DEF" };
  }

  // ====================================================================== loading
  const getJSON = path => fetch(API + path).then(r => { if (!r.ok) throw new Error(path + " -> " + r.status); return r.json(); });
  const file = name => fetch(BASE + "data/" + name).then(r => { if (!r.ok) throw new Error(name + " -> " + r.status); return r.json(); });

  function trimWeek(list) {
    return (list || []).filter(m => m.matchup_id != null).map(m => {
      let all = 0; const pp = m.players_points || {};
      Object.keys(pp).forEach(k => { all += Number(pp[k]) || 0; });
      return { r: m.roster_id, m: m.matchup_id, p: r2(m.custom_points != null ? m.custom_points : m.points), s: m.starters || [],
        sp: (m.starters_points || []).map(Number), bench: r2(Math.max(0, all - (Number(m.points) || 0))) };
    });
  }

  // Fill in what happened since data/sleeper.json was made. Returns true if anything on the page changes.
  function topUp(data) {
    let s = data.seasons.filter(x => x.id === LEAGUE)[0];
    if (s && s.done) return Promise.resolve(false);
    return Promise.all([getJSON("state/nfl"), getJSON("league/" + LEAGUE)]).then(res => {
      const st = res[0], lg = res[1], done = lg.status === "complete";
      if (lg.status === "pre_draft" || lg.status === "drafting") return false;
      let fresh = false;
      if (!s) {                                             // a new season the file has never seen
        const set = lg.settings || {};
        s = { id: LEAGUE, season: lg.season, done: false, through: 0, pws: Number(set.playoff_week_start) || 15, prt: Number(set.playoff_round_type) || 0,
          slots: lg.roster_positions.filter(p => ["BN", "IR", "TAXI"].indexOf(p) < 0), rosters: {}, bracket: [], lb: [], weeks: {}, trades: [] };
        data.seasons.push(s); fresh = true;
      }
      const regular = st.season === String(lg.season) && st.season_type === "regular";
      const final = done ? 18 : regular ? Number(st.week) - 1 : s.through, now = !done && regular ? Number(st.week) : 0;
      const need = []; for (let w = s.through + 1; w <= Math.min(final, 18); w++) need.push(w);
      const id = "league/" + LEAGUE;
      return Promise.all([getJSON(id + "/users"), getJSON(id + "/rosters"), getJSON(id + "/winners_bracket").catch(() => []), getJSON(id + "/losers_bracket").catch(() => []),
        now ? getJSON(id + "/matchups/" + now).catch(() => []) : [], Promise.all(need.map(w => getJSON(id + "/matchups/" + w)))]).then(r => {
        const users = {}; r[0].forEach(u => { users[u.user_id] = u; });
        r[1].forEach(x => {
          const u = users[x.owner_id] || {}, old = s.rosters[x.roster_id], team = String((u.metadata && u.metadata.team_name) || "").trim();
          if (!old) s.rosters[x.roster_id] = { owner: x.owner_id || "orphan-" + lg.season + "-" + x.roster_id, team: team, name: String(u.display_name || "No manager").trim() };
          else if (team && old.team !== team) { old.team = team; fresh = true; }
        });
        const br = b => (b || []).map(g => ({ r: g.r, m: g.m, t1: g.t1, t2: g.t2, w: g.w, l: g.l, p: g.p }));
        const pairs = (r[4] || []).filter(m => m.matchup_id != null).map(m => ({ r: m.roster_id, m: m.matchup_id }));
        const key = () => JSON.stringify([[s.bracket, s.lb].map(b => b.map(g => [g.r, g.t1, g.t2, g.w, g.l, g.p].map(v => typeof v === "number" ? v : 0))), s.now || 0, (s.pairs || []).map(x => x.r * 100 + x.m).sort()]);
        const was = key(); s.bracket = br(r[2]); s.lb = br(r[3]); s.now = now; s.pairs = pairs;
        if (key() !== was) fresh = true;
        need.forEach((w, i) => { const rows = trimWeek(r[5][i]); if (rows.some(x => x.p > 0)) { s.weeks[w] = rows; s.through = w; fresh = true; } });
        if (done && !s.done) { s.done = true; fresh = true; }
        const ids = {}; need.forEach(w => (s.weeks[w] || []).forEach(x => x.s.forEach(p => { if (/^\d+$/.test(p) && p !== "0" && !names[p]) ids[p] = 1; })));
        return learn(Object.keys(ids)).then(() => fresh);
      });
    });
  }

  function learn(ids) {                                     // names of players the file doesn't know yet
    if (!ids.length) return Promise.resolve();
    const q = "{" + ids.slice(0, 200).map((id, i) => "p" + i + ':get_player(sport:"nfl",player_id:"' + id + '"){first_name last_name position}').join(" ") + "}";
    return fetch(GQL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query: q }) }).then(r => r.json()).then(j => {
      Object.keys((j && j.data) || {}).forEach(k => { const p = j.data[k]; if (p) names[ids[Number(k.slice(1))]] = { name: (p.first_name + " " + p.last_name).trim(), pos: p.position || "" }; });
    }).catch(() => {});
  }

  // ====================================================================== tables
  function table(head, rows) {
    const t = el("table", "tbl"), tr = el("tr"), tb = el("tbody");
    head.forEach(h => tr.appendChild(el("th", h[1] || null, h[0])));
    put(t, put(el("thead"), tr), tb);
    rows.forEach(r => tb.appendChild(r));
    return t;
  }
  function row(rank, name, sub, value, valueSub, m) {
    const tr = el("tr");
    if (rank) tr.appendChild(el("td", "rank", String(rank)));
    const td = put(el("td", "team"), m ? link(m) : name, sub ? el("span", "sub", sub) : null);
    const v = put(el("td", "r big"), value, valueSub ? el("span", "sub", valueSub) : null);
    return put(tr, td, v);
  }
  // up to ten rows, five showing until "Show 10". Ties share a rank, and the list never stops halfway through one.
  function ranked(id, head, data, val, make) {
    const box = $(id);
    if (!box) return;
    box.textContent = "";
    let top = data.slice(0, 10);
    if (data[10] && val(data[10]) === val(data[9])) { const cut = top.filter(x => val(x) !== val(data[10])); if (cut.length >= 5) top = cut; }
    const rows = top.map(x => make(x, 1 + top.findIndex(y => val(y) === val(x))));
    rows.slice(5).forEach(r => { r.hidden = true; });
    box.appendChild(put(el("div", "box"), table([["#", "rank"], [head[0]], [head[1], "r"]], rows)));
    if (rows.length > 5) {
      const b = el("button", "more", "Show " + rows.length); b.type = "button";
      b.addEventListener("click", () => { const open = rows[5].hidden; rows.slice(5).forEach(r => { r.hidden = !open; }); b.textContent = open ? "Show 5" : "Show " + rows.length; });
      box.appendChild(b);
    }
  }
  // a bar left or right of zero, with the number beside it
  function diverging(id, head, data, val, sub, digits) {
    const box = $(id);
    if (!box) return;
    box.textContent = "";
    const max = Math.max(...data.map(m => Math.abs(val(m)))) || 1;
    const rows = data.map(m => {
      const v = val(m), tr = el("tr"), bar = el("span", "dv " + (v >= 0 ? "up" : "dn")), i = el("i");
      i.style.width = (Math.abs(v) / max * 50).toFixed(1) + "%"; bar.appendChild(i); bar.setAttribute("aria-hidden", "true"); bar.title = m.name + ": " + sign(v, digits);
      return put(tr, put(el("td", "team"), link(m), el("span", "sub", sub(m))), put(el("td", "bar"), bar), el("td", "r big", sign(v, digits)));
    });
    box.appendChild(put(el("div", "box"), table([[head[0]], ["", "bar"], [head[1], "r"]], rows)));
  }

  const got = x => x.got.map(p => player(p.pid).name.replace(/ (Jr\.|Sr\.|II|III|IV|V)$/, "")).join(", ");
  function tradeRow(t, me) {
    const first = me || t.sides[0], rest = t.sides.filter(x => x !== first), d = el("details", "opp trade");
    const s = el("summary"), left = el("div");
    put(left, el("div", "nm wrap", first.name + " got " + (got(first) || "nothing")), el("div", "mg", rest.map(x => x.name + " got " + (got(x) || "nothing")).join(" · ") + " · " + when(t.season, t.week)));
    put(s, left, el("div", "rec" + (me ? (first.net >= 0.5 ? " up" : first.net <= -0.5 ? " down" : "") : ""), sign(first.net, 0)));
    const ch = el("span", "chev"); ch.setAttribute("aria-hidden", "true"); s.appendChild(ch); d.appendChild(s);
    const bk = el("div", "bk");
    t.sides.slice().sort((a, b) => (b === first) - (a === first)).forEach(x => {
      const lu = put(el("div", "lu"), put(el("h4", null, x.name + " got"), el("span", null, "Points started after the trade"))), tb = el("tbody");
      x.got.forEach(p => { const pl = player(p.pid); tb.appendChild(put(el("tr"), put(el("td", "p", pl.name), el("small", null, pl.pos)), el("td", "r", pts(p.p)))); });
      tb.appendChild(put(el("tr", "tot"), el("td", null, "Total"), el("td", "r", pts(x.in))));
      bk.appendChild(put(lu, put(el("table"), tb)));
    });
    d.appendChild(bk);
    return d;
  }

  // ====================================================================== the record book
  function drawBook(D) {
    const L = lists(D), cur = D.latest, total = D.weekly.reduce((t, x) => t + x.p, 0);
    $("dek").textContent = D.seasons.length + " seasons, " + D.games.length.toLocaleString("en-US") + " games and " + whole(total) + " points: ESPN from 2016 to 2021, Sleeper since. Who scored it, who got lucky, who got fleeced, and who finished last.";

    // champions strip
    const strip2 = el("div", "set");
    D.seasons.slice().reverse().forEach(s => {
      const g = D.games.filter(x => x.season === s.season && x.final)[0], it = put(el("span", "it"), el("span", "yr", s.season));
      if (g) {
        const w = g.win === g.a.id ? g.a : g.b, l = w === g.a ? g.b : g.a;
        put(it, el("b", null, w.name), el("span", null, "beat " + l.name), el("span", "sc", score(w.p, l.p)));
      } else { it.className += " open"; it.appendChild(el("b", null, s.done ? "No final on record" : "Title to be decided")); }
      strip2.appendChild(it);
    });
    const track = $("champs"), copy = strip2.cloneNode(true);
    track.textContent = ""; copy.setAttribute("aria-hidden", "true"); put(track, strip2, copy);
    track.style.setProperty("--dur", Math.max(20, Math.round(strip2.scrollWidth / 45)) + "s");

    // find your page
    const grid = $("who"); grid.textContent = "";
    D.all.filter(m => m.current).sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase())).forEach(m => { const a = link(m); a.className = "who"; grid.appendChild(a); });

    const wkSub = x => dots(tm(x), when(x.season, x.week));
    ranked("w-most", ["Manager", "Points"], L.most, x => x.p, (x, i) => row(i, null, wkSub(x), pts(x.p), null, D.mgr[x.id]));
    ranked("w-low", ["Manager", "Points"], L.fewest, x => x.p, (x, i) => row(i, null, wkSub(x), pts(x.p), null, D.mgr[x.id]));
    ranked("w-loss", ["Manager", "Points"], L.loss, x => x.p, (x, i) => row(i, null, "Lost to " + x.opp + "'s " + pts(x.oppP) + " · " + when(x.season, x.week), pts(x.p), null, D.mgr[x.id]));
    ranked("w-win", ["Manager", "Points"], L.win, x => x.p, (x, i) => row(i, null, "Beat " + x.opp + "'s " + pts(x.oppP) + " · " + when(x.season, x.week), pts(x.p), null, D.mgr[x.id]));

    const gm = (g, i) => { const w = g.win === g.a.id ? g.a : g.b, l = w === g.a ? g.b : g.a;
      return row(i, w.name + " over " + l.name, score(w.p, l.p) + " · " + when(g.season, g.week) + (g.label ? " · " + g.label : ""), pts(g.margin)); };
    ranked("g-close", ["Game", "Margin"], L.close, x => x.margin, gm);
    ranked("g-blow", ["Game", "Margin"], L.blow, x => x.margin, gm);
    const span = x => when(x.from.season, x.from.week) + " to " + (x.from.season === x.to.season ? "Week " + x.to.week : when(x.to.season, x.to.week));
    const run = (x, i) => row(i, D.mgr[x.id].current ? null : x.name, span(x) + (x.active && !cur.done ? " · still going" : ""), String(x.n), null, D.mgr[x.id].current ? D.mgr[x.id] : null);
    ranked("g-win", ["Manager", "Wins"], L.winRun, x => x.n, run);
    ranked("g-lose", ["Manager", "Losses"], L.loseRun, x => x.n, run);

    const live = x => x.live && x.n < 13 ? " · in progress" : "";
    ranked("s-most", ["Manager", "Points"], L.points, x => x.pf, (x, i) => row(i, null, dots(tm(x), x.season, wl(x)) + live(x), pts(x.pf), null, D.mgr[x.id]));
    ranked("s-best", ["Manager", "Record"], L.bestRec, x => x.pct, (x, i) => row(i, null, dots(tm(x), x.season, x.finish), wl(x), null, D.mgr[x.id]));
    ranked("s-worst", ["Manager", "Record"], L.worstRec, x => x.pct, (x, i) => row(i, null, dots(tm(x), x.season), wl(x), null, D.mgr[x.id]));
    ranked("s-pa", ["Manager", "Against a game"], L.against, x => x.paAvg, (x, i) => row(i, null, x.season + " · " + wl(x) + " · scored " + pts(x.pfAvg) + " a game" + live(x), pts(x.paAvg), sign(x.paDiff, 1) + " vs. league", D.mgr[x.id]));

    diverging("l-career", ["Manager", "Luck"], L.careerLuck, m => m.luck, m => wl(m) + ", earned " + m.exp.toFixed(1) + " wins", 1);
    const lk = (x, i) => row(i, null, x.season + " · " + wl(x) + ", earned " + x.exp.toFixed(1) + " wins" + (x.finish ? " · " + x.finish : ""), sign(x.luck, 1), null, D.mgr[x.id]);
    ranked("l-up", ["Manager", "Luck"], L.lucky, x => x.luck, lk);
    ranked("l-down", ["Manager", "Luck"], L.unlucky, x => x.luck, lk);

    const pr = f => (x, i) => { const p = player(x.pid); return row(i, p.name, [p.pos, x.name, f(x)].filter(Boolean).join(" · "), pts(x.p)); };
    ranked("p-game", ["Player", "Points"], L.game, x => x.p, pr(x => when(x.season, x.week)));
    ranked("p-season", ["Player", "Points"], L.season, x => x.p, pr(x => x.season + ", " + x.n + " starts"));

    const tb = $("t-best"); tb.textContent = "";
    const opps = el("div", "opps"), ts = L.trades.slice(0, 10).map(t => tradeRow(t)); ts.forEach((n, i) => { n.hidden = i > 4; opps.appendChild(n); }); tb.appendChild(opps);
    const mb = el("button", "more", "Show 10"); mb.type = "button";
    mb.addEventListener("click", () => { const open = ts[5].hidden; ts.slice(5).forEach(n => { n.hidden = !open; }); mb.textContent = open ? "Show 5" : "Show 10"; }); tb.appendChild(mb);
    diverging("t-net", ["Manager", "Net points"], L.traders, m => m.net, m => m.trades.length + (m.trades.length === 1 ? " trade" : " trades"), 0);
    const f = D.trades.length; $("t-note").textContent = f + " trades since 2022";

    drawTitles(D);
    drawShame(D);
  }

  function drawTitles(D) {
    const box = $("titles-box"); box.textContent = "";
    const l = D.all.slice().sort((a, b) => b.current - a.current || b.titles.length - a.titles.length || b.finals.length - a.finals.length || b.tw - a.tw || b.trips - a.trips || b.w - a.w);
    const rows = l.map(m => {
      const tr = el("tr", m.titles.length ? "champ" : null);
      const sub = m.titles.length ? "Won " + list(m.titles) : m.finals.length ? "Lost the " + list(m.finals) + " final" : m.trips ? "No final yet" : "No playoffs yet";
      put(tr, put(el("td", "team"), link(m), el("span", "sub", m.current ? sub : (m.titles.length ? sub + " · " : "") + "left after " + m.lastSeason)),
        el("td", "r big", String(m.titles.length)), el("td", "r", dash(m.tw, m.tl)), el("td", "r", wl(m)));
      if (!m.current) tr.hidden = true;
      return tr;
    });
    box.appendChild(put(el("div", "box"), table([["Manager"], ["Titles", "r"], ["Playoffs", "r"], ["Record", "r"]], rows)));
    const old = rows.filter(r => r.hidden), b = el("button", "more", "Show " + old.length + " former managers"); b.type = "button";
    b.addEventListener("click", () => { const open = old[0].hidden; old.forEach(r => { r.hidden = !open; }); b.textContent = open ? "Hide former managers" : "Show " + old.length + " former managers"; });
    if (old.length) box.appendChild(b);
  }

  function drawShame(D) {
    const box = $("shame-box"); box.textContent = "";
    const rows = D.shame.slice().reverse().map(x => row(null, D.mgr[x.id].current ? null : x.name, dots(tm(x), "lost " + score(x.oppP, x.p) + " to " + x.opp), x.season, null, D.mgr[x.id].current ? D.mgr[x.id] : null));
    box.appendChild(put(el("div", "box"), table([["Last place"], ["Season", "r"]], rows)));
    const tally = D.all.filter(m => m.last.length > 1).map(m => m.name + " has lost the last-place game " + (m.last.length === 2 ? "twice" : m.last.length + " times") + ".");
    const s = D.latest, inIt = s.done ? [] : D.rows.filter(x => x.season === s.season && /toilet|for last/.test(x.finish)).map(x => x.name);
    const p = el("p", "say", [tally.join(" "), inIt.length ? "Still in this year's toilet bowl: " + list(inIt) + "." : ""].filter(Boolean).join(" "));
    if (p.textContent) box.appendChild(p);
  }

  // ---------------------------------------------------------------------- this week
  function drawWeek(D) {
    const s = D.latest, sec = $("week"), L = lists(D);
    if (!sec) return;
    const pairs = {}; (s.pairs || []).forEach(x => { (pairs[x.m] = pairs[x.m] || []).push(x.r); });
    const g = Object.keys(pairs).map(k => pairs[k]).filter(p => p.length === 2);
    const news = [];
    const top = (label, x, v) => { if (x && String(x.season || (x.to && x.to.season)) === s.season) news.push([label, x.name, v]); };
    top("Most points in a week", L.most[0], pts(L.most[0].p)); top("Fewest points in a week", L.fewest[0], pts(L.fewest[0].p));
    top("Most points in a loss", L.loss[0], pts(L.loss[0].p)); top("Fewest points in a win", L.win[0], pts(L.win[0].p));
    if (L.close[0].season === s.season) news.push(["Closest game", L.close[0].win === L.close[0].a.id ? L.close[0].a.name : L.close[0].b.name, pts(L.close[0].margin)]);
    if (L.blow[0].season === s.season) news.push(["Biggest blowout", L.blow[0].win === L.blow[0].a.id ? L.blow[0].a.name : L.blow[0].b.name, pts(L.blow[0].margin)]);
    top("Longest win streak", L.winRun[0], String(L.winRun[0].n)); top("Longest losing streak", L.loseRun[0], String(L.loseRun[0].n));
    top("Most points in a season", L.points[0], pts(L.points[0].pf)); top("Best record", L.bestRec[0], wl(L.bestRec[0])); top("Worst record", L.worstRec[0], wl(L.worstRec[0]));
    top("Luckiest season", L.lucky[0], sign(L.lucky[0].luck, 1)); top("Unluckiest season", L.unlucky[0], sign(L.unlucky[0].luck, 1));
    if (L.game[0].season === s.season) news.push(["Best game by a player", player(L.game[0].pid).name, pts(L.game[0].p)]);
    if (L.season[0].season === s.season) news.push(["Best season by a player", player(L.season[0].pid).name, pts(L.season[0].p)]);
    if (L.trades[0].season === s.season) news.push(["Biggest fleece", L.trades[0].sides[0].name, sign(L.trades[0].gap, 0)]);

    const out = $("week-box"); out.textContent = "";
    if (!g.length && !news.length) { sec.hidden = true; return; }
    sec.hidden = false;
    if (g.length) {
      $("week-h").textContent = "Week " + s.now; $("week-note").textContent = s.now >= s.pws ? "Playoffs" : "Regular season";
      const label = (a, b) => {
        const hit = (l, lb) => (l || []).filter(x => (x.t1 === a && x.t2 === b) || (x.t1 === b && x.t2 === a)).filter(x => s.pws + x.r - 1 === s.now)[0];
        const w = hit(s.bracket), l = hit(s.lb), last = Math.max(0, ...s.bracket.map(x => x.r));
        if (w) return { rank: w.p > 1 ? 2 : 0, t: w.p === 3 ? "Third place" : w.p === 5 ? "Fifth place" : w.r === last ? "Final" : w.r === last - 1 ? "Semifinal" : "First round" };
        if (l) return { rank: l.p === 1 || !l.p ? 3 : 4, t: l.p === 1 ? "Last-place game" : l.p === 3 ? "Ninth place" : l.p === 5 ? "Seventh place" : "Toilet bowl" };
        return { rank: 1, t: "" };
      };
      const items = g.map(p => ({ a: D.mgr[s.rosters[p[0]].owner], b: D.mgr[s.rosters[p[1]].owner], l: label(p[0], p[1]) })).filter(x => x.a && x.b).sort((x, y) => x.l.rank - y.l.rank);
      const slate = el("div", "slate");
      items.forEach(x => {
        let o = x.a.vs.filter(v => v.id === x.b.id)[0], up = x.a, dn = x.b, text = "First meeting.";
        if (o) {
          if (o.l > o.w) { up = x.b; dn = x.a; o = up.vs.filter(v => v.id === dn.id)[0]; }
          const last = o.games.slice().sort((m, n) => n.season - m.season || n.week - m.week); let k = 1;
          while (k < last.length && last[k].win === last[0].win) k++;
          const hot = last[0].win === up.id ? up.name : dn.name, lastG = last[0], hi = Math.max(lastG.a.p, lastG.b.p), lo = Math.min(lastG.a.p, lastG.b.p);
          const num = k < 10 ? ["", "", "two", "three", "four", "five", "six", "seven", "eight", "nine"][k] : k, tied = o.w === o.l;
          text = (tied ? "Tied " + dash(o.w, o.l) : up.name + " leads " + wl(o)) +
            (k < 2 ? "" : tied ? ", and " + hot + " has won the last " + num : hot === up.name ? " and has won the last " + num : ", but " + hot + " has won the last " + num) +
            ". Last time: " + hot + ", " + score(hi, lo) + ".";
        }
        const n = put(el("div", "g"), put(el("div", "res"), link(up), el("span", "l", " vs. "), link(dn)), el("div", "mg", x.l.t), el("div", "ln", text));
        slate.appendChild(n);
      });
      out.appendChild(slate);
      const say = stakes(D, items, L);
      if (say.length) { const ul = el("ul", "stakes"); say.forEach(t => ul.appendChild(el("li", null, t))); put(out, el("h3", null, "On the line"), ul); }
    } else { $("week-h").textContent = s.season; $("week-note").textContent = ""; }
    if (news.length) {
      const ul = el("div", "stats new"); news.forEach(n => ul.appendChild(put(el("div", "stat"), el("b", null, n[2]), el("span", null, n[0] + ": " + n[1])))); put(out, el("h3", null, "Records set in " + s.season), ul);
    }
  }

  function stakes(D, items, L) {
    const out = [], alive = [], sunk = [];
    items.forEach(x => { if (/^(Final|Semifinal|First round)$/.test(x.l.t)) alive.push(x.a, x.b); if (/^(Toilet bowl|Last-place game)$/.test(x.l.t)) sunk.push(x.a, x.b); });
    if (alive.length) {
      const most = Math.max(...D.all.map(m => m.titles.length)), can = alive.filter(m => m.titles.length === most).map(m => m.name), none = alive.filter(m => !m.titles.length).map(m => m.name);
      const word = ["", "one title", "two titles", "three titles", "four titles", "five titles", "six titles"][most + 1] || (most + 1) + " titles";
      if (can.length) out.push(can.length === 1 ? can[0] + " would be the first with " + word + "." : list(can).replace(" and ", " or ") + " would be the first with " + word + ".");
      if (none.length) out.push(list(none) + (none.length === 1 ? " has" : " have") + " never won one.");
      const big = D.games.filter(g => g.kind === "title").reduce((b, g) => { [g.a, g.b].forEach(x => { if (!b || x.p > b.p) b = { p: x.p, name: x.name, g: g }; }); return b; }, null);
      if (big) out.push("The most points ever with a title on the line: " + pts(big.p) + ", by " + big.name + " in the " + big.g.season + " " + (big.g.label === "First round" ? "first round" : big.g.label.toLowerCase()) + ".");
    }
    out.push("It takes " + pts(L.most[9].p) + " to crack the ten best weeks ever, and " + pts(L.fewest[9].p) + " or less to make the ten worst.");
    const again = sunk.filter(m => m.last.length); again.forEach(m => out.push(m.name + " has already lost the last-place game in " + list(m.last) + "."));
    D.all.filter(m => m.current && m.streak && m.streak.n >= 5 && m.streak.k !== "t" && !alive.length).forEach(m => {
      const best = (m.streak.k === "w" ? L.winRun : L.loseRun)[0]; out.push(m.name + " has " + (m.streak.k === "w" ? "won " : "lost ") + m.streak.n + " straight. The record is " + best.n + ", by " + best.name + "."); });
    return out;
  }

  // ====================================================================== a manager's page
  const SLOT = { SUPER_FLEX: "SF", REC_FLEX: "W/T", WRRB_FLEX: "W/R", FLEX: "FLX", IDP_FLEX: "IDP" };
  function lineup(side, slots) {
    const wrap = put(el("div", "lu"), put(el("h4", null, side.name), tm(side) ? el("span", null, side.team) : null)), tb = el("tbody"), rows = [];
    let bench = 0, unknown = false, best = -Infinity;
    side.lines.forEach((x, wi) => {
      x.s.forEach((pid, i) => { const v = Number(x.sp[i]) || 0; rows.push({ slot: SLOT[slots[i]] || slots[i] || "", pid: pid, p: v, wk: side.lines.length > 1 ? wi + 1 : 0 }); if (v > best) best = v; });
      if (x.bench == null) unknown = true; else bench += x.bench;
    });
    rows.forEach(r => {
      const empty = !r.pid || r.pid === "0", pl = empty ? { name: "Empty slot", pos: "" } : player(r.pid);
      const p = el("td", "p", pl.name), small = dots(pl.pos !== r.slot && !empty ? pl.pos : "", r.wk ? "Week " + r.wk + " of 2" : "");
      if (small) p.appendChild(el("small", null, small));
      tb.appendChild(put(el("tr", r.p === best && best > 0 ? "top" : null), el("td", "sl", r.slot), p, el("td", "r", pts(r.p))));
    });
    put(tb, put(el("tr", "tot"), el("td", "sl", ""), el("td", null, "Total"), el("td", "r", pts(side.p))), put(el("tr", "bn"), el("td", "sl", ""), el("td", null, "Left on the bench"), el("td", "r", unknown ? "—" : pts(bench))));
    return put(wrap, put(el("table"), tb));
  }
  function gameRow(g, me) {
    const mine = g.a.id === me ? g.a : g.b, theirs = mine === g.a ? g.b : g.a, res = g.win === null ? "T" : g.win === me ? "W" : "L", d = el("details", "gm");
    const tags = el("span", "tags"); if (g.label) tags.appendChild(el("span", "chip" + (g.label === "Final" ? " flag" : ""), g.label));
    const ch = el("span", "chev"); ch.setAttribute("aria-hidden", "true");
    d.appendChild(put(el("summary"), put(el("span", "wk"), el("b", null, g.season), " · Week " + g.weeks.join("–")), tags,
      put(el("span", "sc"), el("span", "res " + res.toLowerCase(), res + " "), pts(mine.p) + " ", el("span", "l", "– " + pts(theirs.p))), ch));
    d.addEventListener("toggle", () => { if (d.open && !d.dataset.built) { d.dataset.built = "1"; d.appendChild(put(el("div", "bk"), lineup(mine, g.slots), lineup(theirs, g.slots))); } });
    return d;
  }

  function facts(D, m) {
    const L = lists(D), f = [], R = rivals(m, D.mgr), rank = (l, x) => { const i = l.indexOf(x) + 1; return i && i <= 10 ? nth(i, l === L.most ? "best" : "worst") : ""; };
    const wins = D.all.slice().sort(byDesc(x => x.w)).indexOf(m) + 1, cur = D.latest;
    f.push(["Regular season", wl(m), wins <= 3 ? nth(wins, "most wins") : m.seasons + (m.seasons === 1 ? " season" : " seasons")]);
    f.push(["With a title on the line", dash(m.tw, m.tl), m.titles.length ? "Won " + list(m.titles) : (m.trips ? "No title" : "No playoffs") + (m.current ? " yet" : "")]);
    f.push(["Best week", pts(m.best.p), [when(m.best.season, m.best.week), rank(L.most, m.best)].filter(Boolean).join(". ")]);
    f.push(["Worst week", pts(m.worst.p), [when(m.worst.season, m.worst.week), rank(L.fewest, m.worst)].filter(Boolean).join(". ")]);
    if (m.current) {
      f.push(["Owns", R.owns ? R.owns.name + ", " + wl(R.owns) : "Nobody", R.owns ? "Best record, five meetings or more" : "No winning record in five meetings or more"]);
      f.push(["Owned by", R.owned ? R.owned.name + ", " + wl(R.owned) : "Nobody", R.owned ? "Worst record, five meetings or more" : "No losing record in five meetings or more"]);
    }
    f.push(["Luck", sign(m.luck, 1) + (Math.abs(m.luck).toFixed(1) === "1.0" ? " win" : " wins"), "Actual wins, minus the wins the scores earned"]);
    const run = k => m.runs.filter(x => x.k === k).sort(byDesc(x => x.n))[0], at = x => x.from.season === x.to.season ? x.from.season : x.from.season + " to " + x.to.season;
    const w = run("w"), l = run("l");
    if (w) f.push(["Longest win streak", String(w.n), at(w) + (w === L.winRun[0] ? ". The league record" : "")]);
    if (l) f.push(["Longest losing streak", String(l.n), at(l) + (l === L.loseRun[0] ? ". The league record" : "")]);
    if (m.players[0]) f.push(["Most points started", m.players[0].player, whole(m.players[0].p) + " points in " + m.players[0].n + " starts"]);
    if (m.trades.length > 1) {
      const t = m.trades.slice().sort(byDesc(x => x.me.net)), tell = x => x.t.season + ": got " + got(x.me) + " for " + x.me.gave.map(p => player(p.pid).name.replace(/ (Jr\.|Sr\.|II|III|IV|V)$/, "")).join(", ");
      if (t[0].me.net > 0) f.push(["Best trade", sign(t[0].me.net, 0), tell(t[0])]);
      if (t[t.length - 1].me.net < 0) f.push(["Worst trade", sign(t[t.length - 1].me.net, 0), tell(t[t.length - 1])]);
    }
    if (Number(m.lastSeason) >= 2022) f.push(["Lost with the win on the bench", String(m.benchLosses), "Since 2022"]);
    if (m.last.length) f.push(["Last-place finishes", String(m.last.length), list(m.last)]);
    const sw = m.current && D.swap[m.id];
    if (sw && sw[0].n >= 4) {
      const me = sw.filter(x => x.own)[0], hi = sw.slice().sort((a, b) => b.w - a.w || a.own - b.own)[0], lo = sw.slice().sort((a, b) => a.w - b.w)[0], rec = x => dash(x.w, x.n - x.w);
      f.push(["Best schedule this season", rec(hi), hi.w === me.w ? "No schedule beats the one drawn" : "With " + hi.name + "'s. It went " + rec(me)]);
      f.push(["Worst schedule this season", rec(lo), lo.w === me.w ? "The one drawn. Nothing was worse" : "With " + lo.name + "'s"]);
    }
    return f;
  }

  function drawManager(D, id) {
    const m = D.mgr[id], main = $("manager"); main.textContent = "";
    if (!m) { main.appendChild(el("div", "err", "No games on record for this manager.")); return; }
    const sec = (h, note) => { const s = el("section", "sec"); put(s, put(el("div", "shead"), el("h2", null, h), note ? el("span", "note", note) : null)); main.appendChild(s); return s; };
    const grid = el("div", "facts"); facts(D, m).forEach(x => grid.appendChild(put(el("div", "f"), el("span", "k", x[0]), el("b", null, x[1]), el("span", "s", x[2])))); main.appendChild(grid);

    const vs = sec("Against everyone", "Every meeting, playoffs and consolation included"), opps = el("div", "opps"); vs.appendChild(opps);
    m.vs.forEach(o => {
      const d = el("details", "opp"), ch = el("span", "chev"); ch.setAttribute("aria-hidden", "true");
      put(d, put(el("summary"), put(el("div"), el("div", "nm", o.name), el("div", "mg", dots(D.mgr[o.id].current ? o.team : "Left after " + D.mgr[o.id].lastSeason, o.tw || o.tl ? "with a title on the line " + dash(o.tw, o.tl) : ""))),
        put(el("div"), el("div", "rec" + (o.w > o.l ? " up" : o.w < o.l ? " down" : ""), wl(o)), el("div", "pf", (o.pf / o.games.length).toFixed(1) + " to " + (o.pa / o.games.length).toFixed(1) + " a game")), ch));
      d.addEventListener("toggle", () => {
        if (!d.open || d.dataset.built) return;
        d.dataset.built = "1"; const gl = el("div", "games");
        o.games.slice().sort((a, b) => b.season - a.season || b.week - a.week).forEach(g => gl.appendChild(gameRow(g, m.id)));
        const go = link(D.mgr[o.id]); go.className = "go"; go.textContent = o.name + "'s page →"; put(gl, go); d.appendChild(gl);
      });
      opps.appendChild(d);
    });

    const se = sec("Season by season"), rows = m.rows.slice().reverse().map(x => put(el("tr", x.place === 1 ? "champ" : null), put(el("td", "team", x.season), tm(x) ? el("span", "sub", x.team) : null),
      el("td", "r", wl(x)), el("td", "r hide-s", pts(x.pf)), el("td", "r hide-s", sign(x.luck, 1)), el("td", "r", x.finish || (x.live ? "In progress" : ""))));
    se.appendChild(put(el("div", "box"), table([["Season"], ["Record", "r"], ["Points", "r hide-s"], ["Luck", "r hide-s"], ["Finish", "r"]], rows)));

    if (m.trades.length) {
      const t = sec("Trades", m.trades.length + " since 2022, net " + sign(m.net, 0) + " points"), box = el("div", "opps"); t.appendChild(box);
      m.trades.slice().sort((a, b) => b.t.season - a.t.season || b.t.when - a.t.when).forEach(x => box.appendChild(tradeRow(x.t, x.me)));
    }
    const pl = sec("Best players", "Points started for " + m.name + ", every season"), pr = m.players.slice(0, 5).map((c, i) => row(i + 1, c.player, [c.pos, c.first === c.last ? c.first : c.first + " to " + c.last, c.n + " starts"].filter(Boolean).join(" · "), pts(c.p)));
    pl.appendChild(put(el("div", "box"), table([["#", "rank"], ["Player"], ["Points", "r"]], pr)));

    const b = $("share"), url = location.href.split(/[?#]/)[0];
    if (b && !b.dataset.on && (navigator.share || navigator.clipboard)) {
      b.dataset.on = "1"; b.hidden = false;
      b.addEventListener("click", () => {
        if (navigator.share && matchMedia("(pointer:coarse)").matches) navigator.share({ title: m.name + ": the career record", url: url }).catch(() => {});
        else navigator.clipboard.writeText(url).then(() => { b.textContent = "Link copied"; setTimeout(() => { b.textContent = "Share this page"; }, 1800); }).catch(() => { b.textContent = url; });
      });
    }
  }

  // ====================================================================== start
  function tabs() {
    doc.querySelectorAll(".seg").forEach(seg => {
      const t = Array.from(seg.querySelectorAll(".tab"));
      const pick = x => t.forEach(y => { const on = y === x; y.className = on ? "tab on" : "tab"; y.setAttribute("aria-selected", on); y.tabIndex = on ? 0 : -1; const q = $(y.dataset.pane); q.hidden = !on; q.setAttribute("role", "tabpanel"); });
      t.forEach((x, i) => {
        x.addEventListener("click", () => pick(x));
        x.addEventListener("keydown", e => { const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0; if (d) { const n = t[(i + d + t.length) % t.length]; pick(n); n.focus(); } });
      });
      pick(t[0]);
    });
  }
  function clean() {                                        // caches the old page left behind
    try { Object.keys(localStorage).forEach(k => { if (k.indexOf("dfb-records-v1:") === 0) localStorage.removeItem(k); }); } catch (e) { /* private mode */ }
  }

  function start() {
    const owner = body.getAttribute("data-owner");
    let moved = false;                                      // once the reader scrolls, a #link stops pulling the page around
    ["wheel", "touchmove", "keydown"].forEach(e => root.addEventListener(e, () => { moved = true; }, { once: true, passive: true }));
    clean(); tabs();
    Promise.all([file("espn-2016-2021.json").catch(() => null), file("sleeper.json")]).then(res => {
      const espn = res[0], data = res[1];
      if (espn) Object.keys(espn.names || {}).forEach(k => { const p = espn.names[k]; names[k] = { name: ((p.first_name || "") + " " + (p.last_name || "")).trim(), pos: p.position || "" }; });
      Object.keys(data.names).forEach(k => { names[k] = { name: data.names[k][0], pos: data.names[k][1] }; });
      let D;
      const draw = () => {
        const seasons = ((espn && espn.seasons) || []).concat(data.seasons).sort((a, b) => a.season - b.season);
        D = crunch(seasons, data.nick, player);
        const old = !owner && (location.hash.match(/^#vs-(.+)$/) || [])[1];
        if (old && D.mgr[old]) { location.replace(BASE + "m/" + D.mgr[old].slug + ".html"); return; }
        if (owner) drawManager(D, owner); else { drawBook(D); drawWeek(D); }
        const to = !moved && location.hash.length > 1 && $(location.hash.slice(1)); if (to) to.scrollIntoView();
      };
      const stamp = t => { if ($("stamp")) $("stamp").textContent = t; };
      const through = () => { const s = D.latest; return s.season + (s.done ? " final" : " through Week " + s.through); };
      draw(); pill(false, through());
      return topUp(data).then(fresh => { if (fresh) draw(); pill(true, through()); stamp("Checked " + new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })); })
        .catch(() => { pill(false, through()); stamp("Sleeper didn't answer. Showing the saved copy."); });
    }).catch(e => {
      pill(false, "Offline");
      doc.querySelectorAll(".wait").forEach(n => { n.className = "err"; n.textContent = "The record book didn't load. Try again in a minute."; });
      if (root.console) root.console.error(e);
    });
  }
  if (doc.readyState !== "loading") start(); else doc.addEventListener("DOMContentLoaded", start);
})(typeof window !== "undefined" ? window : globalThis);
