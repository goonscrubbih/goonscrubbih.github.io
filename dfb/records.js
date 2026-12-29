/* Dem Fantasy Boyz record book. Draws records.html and every page in m/.
   Data: data/espn-2016-2021.json (one-time export) + data/sleeper.json (made by FantasyDraft/tools/record_book_build.py),
   topped up in the browser with any week that went final after that file was made. data/drafts.json (tools/draft_book.py)
   splits every record into draft + moves + luck; data/picks.json, every pick, is fetched when somebody opens a draft.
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

  /* seasons: oldest first. nick: owner id -> printed name. player(id) -> {name, pos}. drafts: data/drafts.json, or nothing */
  function crunch(seasons, nick, player, drafts) {
    const mgr = {}, games = [], weekly = [], pGame = [], pSeason = {}, pCareer = {}, rows = [], trades = [], shame = [];
    const latest = seasons[seasons.length - 1];

    seasons.forEach(s => {
      s.season = String(s.season);
      const own = {}, row = {};
      Object.keys(s.rosters).forEach(rid => {
        const r = s.rosters[rid], id = String(r.owner);
        const name = nick[id] || r.name || "No manager";
        const m = mgr[id] || (mgr[id] = { id: id, name: name, slug: slug(name), first: s.season, seasons: 0, w: 0, l: 0, t: 0, tw: 0, tl: 0,
          exp: 0, trips: 0, titles: [], finals: [], last: [], rows: [], games: [], trades: [], net: 0, benchLosses: 0, draft: 0, moves: 0, drafted: 0 });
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
      // where the wins above or below even came from: draft + moves + luck, always adding up. Weeks the draft file has not seen count as even.
      const f = drafts && drafts.seasons[x.season], v = f && f.wins[x.id], m = mgr[x.id];
      if (v == null || !x.n) return;
      x.draft = v - f.games / 2; x.moves = x.exp - v - (x.n - f.games) / 2; x.rank = f.rank[x.id]; x.top = f.top[x.id];
      m.draft += x.draft; m.moves += x.moves; m.drafted++;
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
      pGame: pGame, pSeason: Object.keys(pSeason).map(k => pSeason[k]), swap: swap(latest, nick), drafts: drafts && drafts.seasons ? drafts : null };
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
    const dr = D.rows.filter(x => x.draft != null && x.n >= 13), pick = l => (l || []).map(p => ({ season: p[0], id: p[1], player: p[2], round: p[4], spot: p[5], p: p[6], n: p[7], over: p[8] }));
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
      bestPick: pick(D.drafts && D.drafts.best), worstPick: pick(D.drafts && D.drafts.worst),
      bestDraft: dr.slice().sort(byDesc(x => x.draft)), worstDraft: dr.slice().sort((a, b) => a.draft - b.draft), rescue: dr.slice().sort(byDesc(x => x.moves)),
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

  // One plain sentence from three numbers, per season. No text per owner, so it works for any league.
  function verdict(m) {
    if (m.drafted < 3) return "";                           // one or two drafts say nothing about anybody
    const lvl = v => v / m.drafted >= 0.35 ? 1 : v / m.drafted <= -0.35 ? -1 : 0, d = lvl(m.draft), a = lvl(m.moves), k = lvl(m.luck);
    const how = { "1,1": "Drafts well, then makes it better", "1,0": "Drafts well and holds on to it", "1,-1": "Drafts well, then gives it back",
      "0,1": "Average draft, better every week after", "0,0": "Average draft, average moves", "0,-1": "Average draft, downhill from there",
      "-1,1": "Drafts badly, then fixes it", "-1,0": "Drafts badly and lives with it", "-1,-1": "Drafts badly, then makes it worse" }[d + "," + a];
    return how + (k > 0 ? (d + a < 0 ? ". The schedule helps." : ". The schedule does the rest.") : k < 0 ? ". The schedule never helps." : ".");
  }

  const core = { crunch: crunch, lists: lists, rivals: rivals, verdict: verdict, slug: slug, strip: strip };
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
  const when = (s, w) => s + ", Week " + w;
  const list = a => a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1];
  const link = m => { const a = el("a", "mlink", m.name); a.href = BASE + "m/" + m.slug + ".html"; return a; };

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

  // ====================================================================== shared pieces
  const chev = () => { const s = doc.createElementNS("http://www.w3.org/2000/svg", "svg"), p = doc.createElementNS("http://www.w3.org/2000/svg", "path");
    s.setAttribute("viewBox", "0 0 12 12"); s.setAttribute("class", "chev"); s.setAttribute("aria-hidden", "true"); p.setAttribute("d", "M2.5 4.5 6 8l3.5-3.5"); s.appendChild(p); return s; };
  // one gold chip per title; the only colour on these pages
  const chips = n => { const s = el("span", "chips"); for (let i = 0; i < n; i++) s.appendChild(el("i")); if (n) { s.setAttribute("role", "img"); s.setAttribute("aria-label", n + (n === 1 ? " title" : " titles")); } return s; };
  const owner = m => m.current ? link(m) : el("span", null, m.name);
  const short = n => n.replace(/ (Jr\.|Sr\.|II|III|IV|V)$/, "");
  const got = x => list(x.got.map(p => short(player(p.pid).name))), gave = x => list(x.gave.map(p => short(player(p.pid).name)));

  // up to ten rows; ties share a rank, and the list never stops halfway through one
  function topTen(data, val) {
    let top = data.slice(0, 10);
    if (data[10] && val(data[10]) === val(data[9])) { const cut = top.filter(x => val(x) !== val(data[10])); if (cut.length >= 5) top = cut; }
    return top.map(x => [1 + top.findIndex(y => val(y) === val(x)), x]);
  }

  // a trade that opens into its receipts. who: the name on the first line; from: whether the second line says who gave
  function tradeRow(t, first, who, from) {
    const rest = t.sides.filter(x => x !== first), d = el("details", "deal"), body = el("div", "receipts");
    const say = (from ? "got " : "Got ") + (got(first) || "nothing") + (from ? " from " + list(rest.map(x => x.name)) : "") + " for " + (gave(first) || "nothing");
    put(d, put(el("summary"), put(el("span", "who"), who, el("span", "yr", t.season), el("span", "ctx", say)), el("b", null, sign(first.net, 0)), chev()), body);
    [first].concat(rest).forEach(x => {
      const tb = el("tbody"); x.got.forEach(p => tb.appendChild(put(el("tr"), el("td", null, player(p.pid).name), el("td", "r", pts(p.p)))));
      tb.appendChild(put(el("tr", "tot"), el("td", null, "Started after the trade"), el("td", "r", pts(x.in))));
      body.appendChild(put(el("div"), el("h4", null, x.name + " got"), put(el("table"), tb)));
    });
    return d;
  }

  // ====================================================================== the owner menu
  // A disclosure button and a list of links. Arrow keys, Home, End and first letters move through it; Escape closes it.
  function ownerMenu(D, host, currentId, go) {
    const btn = host.querySelector(".pick-btn"), old = host.querySelector(".pick-menu"); if (old) old.remove();
    const menu = el("div", "pick-menu"), glow = el("span", "pick-glow"), az = (a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase());
    glow.setAttribute("aria-hidden", "true"); menu.id = "owner-menu"; menu.hidden = true; btn.setAttribute("aria-controls", menu.id); btn.setAttribute("aria-expanded", "false");
    if (!btn.querySelector(".chev")) btn.appendChild(chev());
    const build = ms => { const ul = el("ul"); ms.sort(az).forEach(m => {
      const a = el("a"); a.href = BASE + "m/" + m.slug + ".html"; if (m.id === currentId) a.setAttribute("aria-current", "page");
      put(a, el("span", "n", m.name), chips(m.titles.length), el("span", "r", wl(m))); if (go) a.addEventListener("click", e => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); shut(true); go(m.id, true); });
      ul.appendChild(put(el("li"), a)); }); return ul; };
    const now = build(D.all.filter(m => m.current)), past = build(D.all.filter(m => !m.current)), more = el("button", "pick-more", "Former owners"); more.type = "button"; past.hidden = true;
    more.setAttribute("aria-expanded", "false"); more.addEventListener("click", () => { past.hidden = !past.hidden; more.setAttribute("aria-expanded", String(!past.hidden)); if (!past.hidden) past.querySelector("a").focus({ preventScroll: true }), past.scrollIntoView({ block: "nearest" }); });
    put(menu, glow, now, more, past); host.appendChild(menu);

    const links = () => Array.from(menu.querySelectorAll("ul:not([hidden]) a"));
    const light = a => { if (!a) { glow.style.opacity = 0; return; } glow.style.opacity = 1; glow.style.width = a.offsetWidth + "px"; glow.style.height = a.offsetHeight + "px"; glow.style.transform = "translate(" + a.offsetLeft + "px," + a.offsetTop + "px)"; };
    const here = () => menu.querySelector("[aria-current]");
    const open = focus => { menu.hidden = false; menu.style.maxHeight = innerWidth <= 600 ? Math.max(300, innerHeight - menu.getBoundingClientRect().top - 14) + "px" : ""; menu.scrollTop = 0; btn.setAttribute("aria-expanded", "true"); host.classList.add("open"); glow.style.transition = "none"; light(here()); void glow.offsetWidth; glow.style.transition = ""; if (focus) (here() || links()[0]).focus({ preventScroll: true }); };
    const shut = focus => { if (menu.hidden) return; menu.hidden = true; btn.setAttribute("aria-expanded", "false"); host.classList.remove("open"); if (focus) btn.focus({ preventScroll: true }); };
    btn.onclick = e => menu.hidden ? open(e.detail === 0) : shut(false);
    btn.onkeydown = e => { if (e.key === "ArrowDown") { e.preventDefault(); open(true); } };
    menu.addEventListener("pointerover", e => { const a = e.target.closest("a"); if (a) light(a); });
    menu.addEventListener("pointerleave", () => light(menu.contains(doc.activeElement) && doc.activeElement.tagName === "A" ? doc.activeElement : here()));
    menu.addEventListener("focusin", e => { if (e.target.tagName === "A") light(e.target); });
    menu.addEventListener("keydown", e => {
      const l = links(), i = l.indexOf(doc.activeElement); let to = -1;
      if (e.key === "Escape") { e.preventDefault(); shut(true); return; }
      if (e.key === "ArrowDown") to = (i + 1) % l.length; else if (e.key === "ArrowUp") to = (i - 1 + l.length) % l.length; else if (e.key === "Home") to = 0; else if (e.key === "End") to = l.length - 1;
      else if (e.key.length === 1 && /\S/.test(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey) { const k = e.key.toLowerCase(); to = l.findIndex((a, j) => j > i && a.textContent.toLowerCase().indexOf(k) === 0); if (to < 0) to = l.findIndex(a => a.textContent.toLowerCase().indexOf(k) === 0); }
      if (to >= 0) { e.preventDefault(); l[to].focus(); }
    });
    host.onfocusout = e => { if (e.relatedTarget && !host.contains(e.relatedTarget)) shut(false); };
    if (!host.dataset.on) { host.dataset.on = "1"; doc.addEventListener("pointerdown", e => { if (!host.contains(e.target)) { const m = host.querySelector(".pick-menu"), b = host.querySelector(".pick-btn"); if (m && !m.hidden) { m.hidden = true; b.setAttribute("aria-expanded", "false"); host.classList.remove("open"); } } }); }
  }

  // ====================================================================== the record book
  function drawBook(D) {
    const s = D.latest;
    $("sub").textContent = D.games.length.toLocaleString("en-US") + " games since " + D.seasons[0].season + ", through " + (s.done ? "the " + s.season + " final." : "Week " + s.through + ".");
    ownerMenu(D, $("pick"), null, null);
    allTime(D); records(D); week(D); seasons(D);
  }

  // every owner, one line each; tap a heading to sort by it
  const sorting = { key: "titles", up: false };
  function allTime(D) {
    if (D.drafts && $("all-time-note")) $("all-time-note").textContent = "A gold chip is a title. Draft, moves and luck add up to the wins above or below an even record. Moves is everything after draft night.";
    const box = $("all-time-box"), title = (a, b) => b.titles.length - a.titles.length || b.finals.length - a.finals.length || b.tw - a.tw || b.trips - a.trips || b.w - a.w;
    const pct = (w, l) => w + l ? w / (w + l) : -1;
    const cols = [["owner", "Owner", "", (a, b) => b.name.toLowerCase().localeCompare(a.name.toLowerCase())], ["titles", "Titles", D.drafts ? "r hide-s" : "r", (a, b) => title(b, a) * 1],
      ["playoffs", "Playoffs", "r hide-s", (a, b) => pct(a.tw, a.tl) - pct(b.tw, b.tl) || a.tw - b.tw], ["record", "Record", "r", (a, b) => pct(a.w, a.l) - pct(b.w, b.l)],
      ...(D.drafts ? [["draft", "Draft", "r", (a, b) => a.draft - b.draft], ["moves", "Moves", "r", (a, b) => a.moves - b.moves], ["luck", "Luck", "r", (a, b) => a.luck - b.luck]]
        : [["luck", "Luck", "r", (a, b) => a.luck - b.luck], ["trades", "Trades", "r", (a, b) => a.net - b.net]])];
    const line = m => put(el("tr"), put(el("th", "owner"), owner(m), D.drafts && m.titles.length ? put(el("span", "mini"), chips(m.titles.length)) : null), put(el("td", D.drafts ? "r hide-s" : "r"), chips(m.titles.length)), el("td", "r hide-s", m.tw || m.tl ? dash(m.tw, m.tl) : ""), el("td", "r", wl(m)),
      ...(D.drafts ? [m.draft, m.moves, m.luck].map(v => el("td", "r", sign(v, 1))) : [el("td", "r", sign(m.luck, 1)), el("td", "r", m.trades.length ? sign(m.net, 0) : "")]));
    const draw = () => {
      const t = el("table", "grid"), hr = el("tr"), tb = el("tbody"), c = cols.filter(x => x[0] === sorting.key)[0];
      cols.forEach(x => { const th = el("th", x[2] || null), b = el("button", null, x[1]); th.scope = "col"; b.type = "button"; if (x === c) th.setAttribute("aria-sort", sorting.up ? "ascending" : "descending");
        b.addEventListener("click", () => { if (sorting.key === x[0]) sorting.up = !sorting.up; else { sorting.key = x[0]; sorting.up = false; } draw(); box.querySelectorAll("thead button")[cols.indexOf(x)].focus(); }); hr.appendChild(put(th, b)); });
      const by = (a, b) => (sorting.up ? 1 : -1) * c[3](a, b);
      D.all.filter(m => m.current).sort(by).forEach(m => tb.appendChild(line(m)));
      box.textContent = ""; box.appendChild(put(t, put(el("thead"), hr), tb));
    };
    draw();
  }

  // the index: one line per record, the top ten inside
  function records(D) {
    const L = lists(D), box = $("records-box"), M = x => D.mgr[x.id], names2 = g => { const w = g.win === g.a.id ? g.a : g.b, l = w === g.a ? g.b : g.a; return [w, l]; };
    const span = x => when(x.from.season, x.from.week) + " to " + (x.from.season === x.to.season ? "Week " + x.to.week : when(x.to.season, x.to.week)) + (x.active && !D.latest.done ? ", still going" : "");
    const wk = x => when(x.season, x.week), years = x => x.from.season === x.to.season ? x.to.season : x.from.season + " to " + x.to.season;
    const game = g => ({ who: names2(g)[0].name + " over " + names2(g)[1].name, yr: g.season, ctx: score(names2(g)[0].p, names2(g)[1].p) + " in " + when(g.season, g.week) });
    const pl = x => ({ who: player(x.pid).name, yr: x.season });
    const pk = x => ({ who: x.player, yr: x.season, ctx: "by " + M(x).name + " in round " + x.round + ", " + x.season + ": " + whole(x.p) + " points in " + x.n + (x.n === 1 ? " game" : " games") });
    const dr = x => ({ m: M(x), yr: x.season, ctx: x.season + ", " + wl(x) + (x.finish ? ", " + low(x.finish) : "") });
    const rows = [
      ["A week", [
        ["Most points", L.most, x => x.p, x => pts(x.p), x => ({ m: M(x), yr: x.season, ctx: wk(x) })],
        ["Fewest points", L.fewest, x => x.p, x => pts(x.p), x => ({ m: M(x), yr: x.season, ctx: wk(x) })],
        ["Most points in a loss", L.loss, x => x.p, x => pts(x.p), x => ({ m: M(x), yr: x.season, ctx: "to " + x.opp + "'s " + pts(x.oppP) + " in " + wk(x) })],
        ["Fewest points in a win", L.win, x => x.p, x => pts(x.p), x => ({ m: M(x), yr: x.season, ctx: "over " + x.opp + "'s " + pts(x.oppP) + " in " + wk(x) })],
        ["Closest game", L.close, x => x.margin, x => pts(x.margin), game],
        ["Biggest blowout", L.blow, x => x.margin, x => pts(x.margin), game]]],
      ["A season", [
        ["Most points", L.points, x => x.pf, x => pts(x.pf), x => ({ m: M(x), yr: x.season, ctx: x.season + ", " + wl(x) + (x.live && x.n < 13 ? " so far" : "") })],
        ["Best record", L.bestRec, x => x.pct, x => wl(x), x => ({ m: M(x), yr: x.season, ctx: x.season + (x.finish ? ", " + low(x.finish) : "") })],
        ["Worst record", L.worstRec, x => x.pct, x => wl(x), x => ({ m: M(x), yr: x.season, ctx: x.season })],
        ["Most points against per game", L.against, x => x.paAvg, x => pts(x.paAvg), x => ({ m: M(x), yr: x.season, ctx: x.season + ", " + wl(x) + " while scoring " + pts(x.pfAvg) })],
        ["Luckiest", L.lucky, x => x.luck, x => sign(x.luck, 1) + " wins", x => ({ m: M(x), yr: x.season, ctx: x.season + ", " + wl(x) + " on scores worth " + x.exp.toFixed(1) + " wins" })],
        ["Unluckiest", L.unlucky, x => x.luck, x => sign(x.luck, 1) + " wins", x => ({ m: M(x), yr: x.season, ctx: x.season + ", " + wl(x) + " on scores worth " + x.exp.toFixed(1) + " wins" })]]],
      ["A run", [
        ["Longest win streak", L.winRun, x => x.n, x => x.n + " games", x => ({ m: M(x), yr: years(x), ctx: span(x) })],
        ["Longest losing streak", L.loseRun, x => x.n, x => x.n + " games", x => ({ m: M(x), yr: years(x), ctx: span(x) })]]],
      ["A player", [
        ["Best game", L.game, x => x.p, x => pts(x.p), x => Object.assign(pl(x), { ctx: "for " + x.name + " in " + wk(x) })],
        ["Best season", L.season, x => x.p, x => pts(x.p), x => Object.assign(pl(x), { ctx: "for " + x.name + " in " + x.season + ", " + x.n + " starts" })]]],
      ["A draft", [
        ["Best pick", L.bestPick, x => x.over, x => sign(x.over, 0), pk],
        ["Worst pick", L.worstPick, x => x.over, x => sign(x.over, 0), pk],
        ["Best draft", L.bestDraft, x => x.draft, x => sign(x.draft, 1) + " wins", dr],
        ["Worst draft", L.worstDraft, x => x.draft, x => sign(x.draft, 1) + " wins", dr],
        ["Best rescue after a draft", L.rescue, x => x.moves, x => sign(x.moves, 1) + " wins", x => ({ m: M(x), yr: x.season, ctx: x.season + ", draft " + sign(x.draft, 1) + ", finished " + wl(x) })]]],
      ["A trade", [["Biggest fleece", L.trades, x => x.gap, x => sign(x.gap, 0), x => ({ m: D.mgr[x.sides[0].id], yr: x.season, trade: x })]]]
    ];
    box.textContent = "";
    rows.forEach(g => {
      box.appendChild(el("h3", null, g[0]));
      g[1].forEach(r => {
        const top = topTen(r[1], r[2]); if (!top.length) return;
        const first = r[4](top[0][1]), d = el("details", "rec"); d.name = "record";
        put(d, put(el("summary"), el("span", "what", r[0]), put(el("span", "who"), first.m ? first.m.name : first.who, el("span", "yr", first.yr)), el("b", null, r[3](top[0][1])), chev()));
        d.addEventListener("toggle", () => {
          if (!d.open || d.dataset.built) return;
          d.dataset.built = "1"; const ol = el("ol", "ten"); d.appendChild(ol);
          top.forEach(x => {
            const y = r[4](x[1]), li = el("li"), who = y.m ? owner(y.m) : el("span", null, y.who);
            if (y.trade) { who.classList.add("own"); put(li, el("span", "rank", String(x[0])), tradeRow(y.trade, y.trade.sides[0], who, true)); li.className = "has-deal"; }
            else put(li, el("span", "rank", String(x[0])), put(el("span", "who"), who, " ", el("span", "ctx", y.ctx)), el("b", null, r[3](x[1])));
            ol.appendChild(li);
          });
        });
        box.appendChild(d);
      });
    });
  }
  const low = t => t.charAt(0).toLowerCase() + t.slice(1);

  // this week's games, and the one thing worth knowing about them
  function week(D) {
    const s = D.latest, sec = $("week"), pairs = {}; (s.pairs || []).forEach(x => { (pairs[x.m] = pairs[x.m] || []).push(x.r); });
    const g = Object.keys(pairs).map(k => pairs[k]).filter(p => p.length === 2); sec.hidden = !g.length; if (!g.length) return;
    const last = Math.max(0, ...s.bracket.map(x => x.r));
    const label = (a, b) => {
      const hit = l => (l || []).filter(x => ((x.t1 === a && x.t2 === b) || (x.t1 === b && x.t2 === a)) && s.pws + x.r - 1 === s.now)[0], w = hit(s.bracket), l = hit(s.lb);
      if (w) return [w.p > 1 ? 2 : 0, w.p === 3 ? "Third place" : w.p === 5 ? "Fifth place" : w.r === last ? "Final" : w.r === last - 1 ? "Semifinal" : "First round"];
      if (l) return [l.p === 1 || !l.p ? 3 : 4, l.p === 1 ? "Last-place game" : l.p === 3 ? "Ninth place" : l.p === 5 ? "Seventh place" : "Toilet bowl"];
      return [1, ""];
    };
    const items = g.map(p => ({ a: D.mgr[s.rosters[p[0]].owner], b: D.mgr[s.rosters[p[1]].owner], l: label(p[0], p[1]) })).filter(x => x.a && x.b).sort((x, y) => x.l[0] - y.l[0]);
    $("week-h").textContent = "Week " + s.now;
    const t = el("table", "grid week"), tb = el("tbody");
    items.forEach(x => {
      const o = x.a.vs.filter(v => v.id === x.b.id)[0], flip = o && o.l > o.w, up = flip ? x.b : x.a, dn = flip ? x.a : x.b;
      const say = !o ? "First meeting" : o.w === o.l ? "Tied " + dash(o.w, o.l) : up.name + " leads " + (flip ? dash(o.l, o.w) : dash(o.w, o.l)) + (o.t ? J + o.t : "");
      tb.appendChild(put(el("tr"), put(el("th", "owner"), link(up), el("span", "v", " vs. "), link(dn), el("span", "ctx only-s", (x.l[1] ? x.l[1] + ", " : "") + (x.l[1] && !o ? "first meeting" : say))), el("td", "kind hide-s", x.l[1]), el("td", "r hide-s", say)));
    });
    $("week-box").textContent = ""; $("week-box").appendChild(put(t, tb));
    const alive = []; items.forEach(x => { if (/^(Final|Semifinal|First round)$/.test(x.l[1])) alive.push(x.a, x.b); });
    const most = Math.max(...D.all.map(m => m.titles.length)), can = alive.filter(m => m.titles.length === most && most).map(m => m.name), n = ["", "one title", "two titles", "three titles", "four titles", "five titles"][most + 1];
    $("week-note").textContent = can.length && n ? list(can).replace(" and ", " or ") + " would be the first with " + n + "." : "";
  }

  // who won it, who finished last
  function seasons(D) {
    const t = el("table", "grid years"), tb = el("tbody"), hr = el("tr"); [["Season", null], ["Champion", null], ["Last place", "r"]].forEach(h => { const th = el("th", h[1], h[0]); th.scope = "col"; hr.appendChild(th); });
    D.seasons.slice().reverse().forEach(s => {
      const g = D.games.filter(x => x.season === s.season && x.final)[0], sh = D.shame.filter(x => x.season === s.season)[0], c = el("td", "who");
      if (g) { const w = g.win === g.a.id ? g.a : g.b, l = w === g.a ? g.b : g.a; put(c, chips(1), owner(D.mgr[w.id]), " ", el("span", "ctx", "beat " + l.name + ", " + score(w.p, l.p))); }
      else c.appendChild(el("span", "ctx", s.done ? "No final on record" : "To be decided"));
      tb.appendChild(put(el("tr"), el("th", null, s.season), c, put(el("td", "r"), sh ? owner(D.mgr[sh.id]) : "")));
    });
    $("seasons-box").textContent = ""; $("seasons-box").appendChild(put(t, put(el("thead"), hr), tb));
  }

  // ====================================================================== an owner's page
  const SLOT = { SUPER_FLEX: "SF", REC_FLEX: "W/T", WRRB_FLEX: "W/R", FLEX: "FLX", IDP_FLEX: "IDP" };
  function lineup(side, slots) {
    const tb = el("tbody"), rows = []; let bench = 0, unknown = false, best = -Infinity;
    side.lines.forEach(x => { x.s.forEach((pid, i) => { const v = Number(x.sp[i]) || 0; rows.push([SLOT[slots[i]] || slots[i] || "", pid, v]); if (v > best) best = v; }); if (x.bench == null) unknown = true; else bench += x.bench; });
    rows.forEach(r => tb.appendChild(put(el("tr", r[2] === best && best > 0 ? "hi" : null), el("td", "sl", r[0]), el("td", null, !r[1] || r[1] === "0" ? "Empty slot" : player(r[1]).name), el("td", "r", pts(r[2])))));
    put(tb, put(el("tr", "tot"), el("td"), el("td", null, "Total"), el("td", "r", pts(side.p)))); if (!unknown) tb.appendChild(put(el("tr", "bn"), el("td"), el("td", null, "Left on the bench"), el("td", "r", pts(bench))));
    return put(el("div"), el("h4", null, side.name), put(el("table"), tb));
  }
  function gameRow(g, me) {
    const mine = g.a.id === me ? g.a : g.b, theirs = mine === g.a ? g.b : g.a, res = g.win === null ? "Tied" : g.win === me ? "Won" : "Lost", d = el("details", "game");
    put(d, put(el("summary"), put(el("span", "who"), when(g.season, g.week), g.label ? el("span", "ctx", " " + low(g.label)) : null), el("span", "res " + res.toLowerCase(), res), el("b", null, score(mine.p, theirs.p)), chev()));
    d.addEventListener("toggle", () => { if (d.open && !d.dataset.built) { d.dataset.built = "1"; d.appendChild(put(el("div", "receipts"), lineup(mine, g.slots), lineup(theirs, g.slots))); } });
    return d;
  }

  function highs(D, m) {
    const L = lists(D), f = [], NTH = ["", "", "second ", "third ", "fourth ", "fifth ", "sixth ", "seventh ", "eighth ", "ninth ", "tenth "],
      place = (l, x, word) => { const i = l.indexOf(x) + 1; return i && i <= 10 ? (i === 1 ? "the " : NTH[i]) + word + " ever" : ""; };
    const at = x => x.from.season === x.to.season ? x.to.season : x.from.season + " to " + x.to.season, run = k => m.runs.filter(x => x.k === k).sort(byDesc(x => x.n))[0], add = (k, v, n) => f.push([k, v, n.filter(Boolean).join(", ")]);
    if (m.drafted) { add("Playoff record", m.tw || m.tl ? dash(m.tw, m.tl) : "None", ["Title still on the line"]); if (m.trades.length) add("Trades, net points", sign(m.net, 0), [m.trades.length + (m.trades.length === 1 ? " deal" : " deals")]); }
    add("Best week", pts(m.best.p), [when(m.best.season, m.best.week), place(L.most, m.best, "best")]); add("Worst week", pts(m.worst.p), [when(m.worst.season, m.worst.week), place(L.fewest, m.worst, "worst")]);
    const w = run("w"), l = run("l");
    if (w) add("Longest win streak", w.n + (w.n === 1 ? " game" : " games"), [at(w), w === L.winRun[0] ? "the league record" : ""]);
    if (l) add("Longest losing streak", l.n + (l.n === 1 ? " game" : " games"), [at(l), l === L.loseRun[0] ? "the league record" : ""]);
    if (m.players[0]) add("Most points from one player", whole(m.players[0].p), [m.players[0].player, m.players[0].n + " starts"]);
    if (m.trades.length > 1) {
      const t = m.trades.slice().sort(byDesc(x => x.me.net)), b = t[0], w2 = t[t.length - 1], tell = x => [x.t.season, got(x.me) + " for " + gave(x.me)];
      if (b.me.net >= 0.5) add("Best trade", sign(b.me.net, 0), tell(b)); if (w2.me.net <= -0.5) add("Worst trade", sign(w2.me.net, 0), tell(w2));
    }
    if (Number(m.lastSeason) >= 2022) add("Losses the bench would have won", String(m.benchLosses), ["Since 2022"]);
    if (m.last.length) add("Last-place finishes", String(m.last.length), [list(m.last)]);
    const sw = m.current && D.swap[m.id];
    if (sw && sw[0].n >= 4) {
      const me = sw.filter(x => x.own)[0], hi = sw.slice().sort((a, b) => b.w - a.w || a.own - b.own)[0], lo = sw.slice().sort((a, b) => a.w - b.w)[0], rec = x => dash(x.w, x.n - x.w);
      add("This season with the best schedule", rec(hi), [hi.w === me.w ? "Nothing beats the one drawn" : hi.name + "'s schedule"]);
      add("This season with the worst schedule", rec(lo), [lo.w === me.w ? "The one drawn" : lo.name + "'s schedule"]);
    }
    return f;
  }

  function drawOwner(D, id) {
    const m = D.mgr[id], main = $("owner"); main.textContent = "";
    if (!m) { main.appendChild(el("p", "err", "No games on record for this owner.")); return; }
    doc.title = m.name + ": career record — Dem Fantasy Boyz"; $("name").textContent = m.name;
    const kids = $("name").parentNode; const oldChips = kids.querySelector(".chips"); if (oldChips) oldChips.remove(); $("name").insertAdjacentElement("afterend", chips(m.titles.length));
    const N = ["", "One season", "Two seasons", "Three seasons", "Four seasons", "Five seasons", "Six seasons", "Seven seasons", "Eight seasons", "Nine seasons", "Ten seasons", "Eleven seasons", "Twelve seasons"];
    $("sub").textContent = (m.current && m.team && m.team !== m.name ? m.team + (/[.!?]$/.test(m.team) ? " " : ". ") : "") + (N[m.seasons] || m.seasons + " seasons") + (m.titles.length ? ", champion in " + list(m.titles) + "." : m.current ? ", no title yet." : ", left after " + m.lastSeason + ".");
    const sec = (h, note) => { const s = el("section", "part"), b = el("div", "part-b"); put(s, put(el("div", "part-h"), el("h2", null, h), note ? el("p", null, note) : null), b); main.appendChild(s); return b; };

    const nums = el("dl", "nums"); (m.drafted ? [["Record", wl(m)], ["Draft", sign(m.draft, 1)], ["Moves", sign(m.moves, 1)], ["Luck", sign(m.luck, 1)]]
      : [["Record", wl(m)], ["Playoffs", m.tw || m.tl ? dash(m.tw, m.tl) : "None"], ["Luck", sign(m.luck, 1)], ["Trades", m.trades.length ? sign(m.net, 0) : "None"]]).forEach(x => nums.appendChild(put(el("div"), el("dt", null, x[0]), el("dd", null, x[1])))); main.appendChild(nums);
    if (verdict(m)) main.appendChild(el("p", "say", verdict(m)));

    // opponents, best record at the top, so the list says who owns whom
    const pct = o => (o.w + o.t / 2) / o.games.length, vs = sec("Opponents", "Best record first. Every meeting counts, playoffs and consolation too.");
    const opp = o => {
      const d = el("details", "opp"); d.name = "opponent";
      put(d, put(el("summary"), put(el("span", "who"), o.name, el("span", "ctx", (o.pf / o.games.length).toFixed(1) + " to " + (o.pa / o.games.length).toFixed(1) + " a game")), el("b", null, wl(o)), chev()));
      d.addEventListener("toggle", () => { if (!d.open || d.dataset.built) return; d.dataset.built = "1"; const gl = el("div", "games"); o.games.slice().sort((a, b) => b.season - a.season || b.week - a.week).forEach(g => gl.appendChild(gameRow(g, m.id))); d.appendChild(gl); });
      return d;
    };
    const order = l => l.sort((a, b) => pct(b) - pct(a) || b.games.length - a.games.length), now = order(m.vs.filter(o => D.mgr[o.id].current)), past = order(m.vs.filter(o => !D.mgr[o.id].current));
    now.forEach(o => vs.appendChild(opp(o)));
    if (past.length) { if (!now.length) past.forEach(o => vs.appendChild(opp(o))); else { const b = el("button", "more", "Show " + past.length + (past.length === 1 ? " former owner" : " former owners")); b.type = "button"; b.addEventListener("click", () => { b.remove(); past.forEach(o => vs.appendChild(opp(o))); }); vs.appendChild(b); } }

    const hi = sec("Highs and lows"), dl = el("dl", "facts"); highs(D, m).forEach(x => dl.appendChild(put(el("div"), put(el("dt"), x[0], el("span", "ctx", x[2])), el("dd", null, x[1])))); hi.appendChild(dl);

    const se = sec("Seasons", m.drafted ? "Draft, moves and luck add up to the wins above or below an even record." : "Luck is wins above or below what the scores earned."), t = el("table", "grid"), tb = el("tbody"), hr = el("tr");
    [["Season", null], ["Record", "r"], ["Points", "r hide-s"], ...(m.drafted ? [["Draft", "r"], ["Moves", "r"]] : []), ["Luck", "r"], ["Finish", "r fin"]].forEach(h => { const th = el("th", h[1], h[0]); th.scope = "col"; hr.appendChild(th); });
    m.rows.slice().reverse().forEach(x => tb.appendChild(put(el("tr"), el("th", null, x.season), el("td", "r", wl(x)), el("td", "r hide-s", pts(x.pf)), ...(m.drafted ? [x.draft, x.moves].map(v => el("td", "r", v == null ? "" : sign(v, 1))) : []), el("td", "r", sign(x.luck, 1)), put(el("td", "r fin"), x.place === 1 ? chips(1) : null, x.finish || (x.live ? "In progress" : "")))));
    se.appendChild(put(t, put(el("thead"), hr), tb));

    if (m.drafted) draftList(D, m, sec("Drafts", "Ranked by how each drafted team would have done if nobody had touched a roster, with its best pick. Open a year for the rest."));

    if (m.trades.length) { const tr = sec("Trades", "Net points each deal was worth, counting only games started after it."); m.trades.slice().sort((a, b) => b.t.season - a.t.season || b.t.when - a.t.when).forEach(x => tr.appendChild(tradeRow(x.t, x.me, el("span", "own", list(x.t.sides.filter(y => y !== x.me).map(y => y.name))), false))); }
  }

  // one line per draft; the picks arrive when a year is opened
  const ORD = n => n + (n % 100 > 10 && n % 100 < 14 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th");
  let picks = null;
  function draftList(D, m, box) {
    m.rows.filter(x => x.rank).slice().reverse().forEach(x => {
      const d = el("details", "opp"), n = Object.keys(D.drafts.seasons[x.season].wins).length; d.name = "draft";
      put(d, put(el("summary"), put(el("span", "who"), x.season, el("span", "ctx", x.top[0] + ", round " + x.top[1])), el("b", null, ORD(x.rank) + " of " + n), chev()));
      d.addEventListener("toggle", () => {
        if (!d.open || d.dataset.built) return; d.dataset.built = "1"; const hold = el("p", "wait", "Loading the picks"); d.appendChild(hold);
        (picks = picks || file("picks.json")).then(P => {
          const l = P[x.season][m.id], top = Math.max(...l.map(k => k[5])), low2 = Math.min(...l.map(k => k[5])), t = el("table"), tb = el("tbody"), hr = el("tr");
          [["Round", "rd"], ["Player", null], ["Points", "r"], ["Over spot", "r"]].forEach(h => { const th = el("th", h[1], h[0]); th.scope = "col"; hr.appendChild(th); });
          l.forEach(k => tb.appendChild(put(el("tr", k[5] === top || k[5] === low2 ? "hi" : null), el("td", "rd", String(k[1])), el("td", null, k[2]), el("td", "r", whole(k[4])), el("td", "r", sign(k[5], 0)))));
          hold.replaceWith(put(el("div", "receipts picks"), put(t, put(el("thead"), hr), tb)));
        }).catch(() => { picks = null; delete d.dataset.built; hold.textContent = "The picks didn't load. Close this line and open it again."; });
      });
      box.appendChild(d);
    });
  }

  // ====================================================================== start
  function start() {
    let id = body.getAttribute("data-owner"), D, moved = false;
    ["wheel", "touchmove", "keydown"].forEach(e => root.addEventListener(e, () => { moved = true; }, { once: true, passive: true }));   // then a #link stops pulling the page around
    try { Object.keys(localStorage).forEach(k => { if (k.indexOf("dfb-records-v1:") === 0) localStorage.removeItem(k); }); } catch (e) { /* private mode */ }

    // switch owners in place, with the address bar and the back button kept honest
    const show = (to, push) => {
      if (!D.mgr[to] || to === id) return;
      id = to; if (push) history.pushState({}, "", D.mgr[to].slug + ".html");
      const go = () => { drawOwner(D, id); ownerMenu(D, $("pick"), id, show); };
      if (doc.startViewTransition && !matchMedia("(prefers-reduced-motion:reduce)").matches) doc.startViewTransition(go); else go();
    };
    if (id) root.addEventListener("popstate", () => { const s = location.pathname.split("/").pop().replace(".html", ""), m = D && D.all.filter(x => x.slug === s)[0]; if (m) show(m.id, false); });

    Promise.all([file("espn-2016-2021.json").catch(() => null), file("sleeper.json"), file("drafts.json").catch(() => null)]).then(res => {
      const espn = res[0], data = res[1], drafts = res[2];
      if (espn) Object.keys(espn.names || {}).forEach(k => { const p = espn.names[k]; names[k] = { name: ((p.first_name || "") + " " + (p.last_name || "")).trim(), pos: p.position || "" }; });
      Object.keys(data.names).forEach(k => { names[k] = { name: data.names[k][0], pos: data.names[k][1] }; });
      const draw = () => {
        D = crunch(((espn && espn.seasons) || []).concat(data.seasons).sort((a, b) => a.season - b.season), data.nick, player, drafts);
        const old = !id && (location.hash.match(/^#vs-(.+)$/) || [])[1];
        if (old && D.mgr[old]) { location.replace(BASE + "m/" + D.mgr[old].slug + ".html"); return; }
        if (id) { drawOwner(D, id); ownerMenu(D, $("pick"), id, show); } else drawBook(D);
        const to = !moved && location.hash.length > 1 && $(location.hash.slice(1)); if (to) to.scrollIntoView();
      };
      const stamp = t => { if ($("stamp")) $("stamp").textContent = t; };
      draw();
      return topUp(data).then(fresh => { if (fresh) draw(); stamp("Checked with Sleeper at " + new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) + "."); })
        .catch(() => stamp("Sleeper didn't answer, so this is the saved copy."));
    }).catch(e => {
      doc.querySelectorAll(".wait").forEach((n, i) => { if (!i) n.textContent = "The record book didn't load. Check your connection and reload the page."; else n.closest(".part").hidden = true; });
      if (root.console) root.console.error(e);
    });
    const c = $("share");
    if (c && navigator.clipboard) { c.hidden = false; c.addEventListener("click", () => {
      const url = location.href.split(/[?#]/)[0];
      if (navigator.share && matchMedia("(pointer:coarse)").matches) navigator.share({ title: doc.title, url: url }).catch(() => {});
      else navigator.clipboard.writeText(url).then(() => { c.textContent = "Link copied"; setTimeout(() => { c.textContent = "Copy link"; }, 1800); });
    }); }
  }
  if (doc.readyState !== "loading") start(); else doc.addEventListener("DOMContentLoaded", start);
})(typeof window !== "undefined" ? window : globalThis);
