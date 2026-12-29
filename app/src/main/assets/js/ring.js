/*
 * ring.js — Home's category ring: tiles evenly spaced on a circle around a donut of the period's spending, with leader
 * lines from each slice to its category. Also drawn as the Settings preview, where tiles can be dragged between
 * slots.
 */
"use strict";

/* Where n icons go around the donut: their centres evenly spaced on a circle concentric with the
   donut, so the whole composition is round (28/12/2026, Sócrates: "Não esta redondo" — the painted
   donut measured circular, but the icons sat at the top of their tiles, 133px from the centre at the
   bottom and 163px at the top in a 393px ring, so the ring read as an egg). The label under each icon
   (name and %, reserved whole in both Home and Settings so the preview matches Home) is what pushes
   the circle's centre a little above the box's centre: the top tile starts at the box's top and the
   bottom label ends at its bottom. More categories → smaller tiles, never an empty slot. Slots come
   back clockwise, starting just left of 12 o'clock. */
/* distance from an icon centre to the donut edge, in tile sizes (smaller = bigger donut). 0.52: the donut
   fills more of the ring box (about 52% of its width, up from 48% at 0.64 — Sócrates, 21/12/2026, "o círculo
   não está ocupando o espaço como deve"). The donut also never reaches under a label: its rim stays
   4px clear of the reserved label block below the top icons. */
const DONUT_GAP = 0.52;
const TAU = 2 * Math.PI;
function ringTile(n, W) {
  /* biggest tile (92px down to 34px) whose n copies fit around a circle through their centres, 4% apart */
  let u = 92;
  while (u > 34 && (TAU * (W - u)) / 2 / n < u * 0.96) u--;
  return u;
}
function ringLayout(n, W, d, lh, uu) {
  const u = uu || ringTile(n, W),
    th = 4 + d + 2 + lh, // tile height: 4px above the icon, the icon, 2px, the reserved label block
    /* the circle fits the box both ways: tile height above/below, tile width at the sides */
    r = Math.max(Math.min((W - th) / 2, W / 2 - u / 2), 24),
    cx = W / 2,
    cy = (W - lh + 2) / 2,
    slots = [];
  for (let i = 0; i < n; i++) {
    const a = -TAU / 4 + (n === 1 ? 0 : (i - 0.5) / n) * TAU;
    slots.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
  }
  const rout = Math.min(0.92 * (r - DONUT_GAP * u), r - d / 2 - 4 - lh);
  return { W, H: W, u, th, d, lh, r, slots, cx, cy, D: Math.max((2 * rout) / 0.92, 90) };
}
const circDist = (a, b) => {
  const x = (((a - b) % 1) + 1) % 1;
  return Math.min(x, 1 - x);
};
/* point of a slice [start,start+w) (fractions of the circle) nearest to angle a, kept a little inside the slice */
function nearestInSlice(a, start, w) {
  const e = Math.min(0.01, w / 2),
    rel = (((a - start) % 1) + 1) % 1;
  if (rel >= e && rel <= w - e) return a;
  return circDist(a, start + e) < circDist(a, start + w - e) ? start + e : start + w - e;
}
/* a slice's colour: its category's, or the Charges part's grey */
const sliceCol = id => (id === CHARGES ? CHARGES_C : cat(id).c);
let RE = null; /* the Settings preview's layout + order while it is on screen */
let HOME_RING = null; /* what Home's ring was last drawn from, to draw it again smaller (fitChargeLabel) */
/* what the middle of the Home donut shows (settings.donut, always one of these: migrate()); tapping the Settings
   donut steps through them in order */
const DONUT_MODES = ["out", "in", "both", "none"];
function cycleDonut() {
  S.settings.donut = DONUT_MODES[(DONUT_MODES.indexOf(S.settings.donut) + 1) % DONUT_MODES.length];
  save();
  render();
}
/* how wide a ring label is at label size f (as --f writes it), in the labels' font: measured on a canvas, so drawing
   the ring lays nothing out */
let RING_TEXT = null;
function ringTextW(s, f, bold) {
  if (!RING_TEXT) RING_TEXT = { g: document.createElement("canvas").getContext("2d"), family: "" };
  if (!RING_TEXT.family) RING_TEXT.family = getComputedStyle(document.body).fontFamily;
  RING_TEXT.g.font = (bold ? "700 " : "") + f.toFixed(1) + "px " + RING_TEXT.family;
  return RING_TEXT.g.measureText(s).width;
}
/* whether every tile's name fits whole (docs/decisions.md, 2026-11-05: ring names are whole or left out): on its one
   line within its tile (.rt .cn: 92%), with it and the % under it (Home) clear of the next tile's icon, name and %,
   by a pixel across, and clear of the donut. Laid out as .rt does it: the icon (d) centred on its slot, then 2px
   below it the name's line (1.3) and the %'s (1.1), each centred. */
function ringNamesFit(L, cats, d, f, share) {
  const { u, slots } = L,
    n = cats.length,
    rect = (x, w, t, h) => ({ l: x - w / 2, r: x + w / 2, t, b: t + h });
  const tiles = cats.map((c, i) => {
    const { x, y } = slots[i],
      w = ringTextW(catName(c), f),
      t = y + d / 2 + 2, // the name's line
      p = share(c),
      lines = [rect(x, w, t, 1.3 * f)];
    if (p) lines.push(rect(x, ringTextW(p, f, true), t + 1.3 * f + 2, 1.1 * f));
    return { w, icon: rect(x, d, y - d / 2, d), lines };
  });
  const meet = (a, b) => Math.min(a.r, b.r) - Math.max(a.l, b.l) > -1 && Math.min(a.b, b.b) > Math.max(a.t, b.t),
    clear = (a, b) => a.lines.every(l => !meet(l, b.icon) && b.lines.every(m => !meet(l, m))),
    /* the label block's closest point to the donut's centre stays off the painted rim (0.46·D) */
    offDonut = a =>
      a.lines.every(l => {
        const qx = Math.max(l.l, Math.min(L.cx, l.r)),
          qy = Math.max(l.t, Math.min(L.cy, l.b));
        return Math.hypot(qx - L.cx, qy - L.cy) >= L.D * 0.46;
      });
  return tiles.every((a, i) => {
    const b = tiles[(i + 1) % n];
    return a.w + 1 <= u * 0.92 && offDonut(a) && (n < 2 || (clear(a, b) && clear(b, a)));
  });
}
function ringHTML(cats, o) {
  const home = o.mode === "home",
    /* na Home fixa a rosca é quem cede altura para a tela não rolar: pode descer a 160px (fitHomeRing) */
    floor = home && document.body.classList.contains("homefix") ? 160 : 240,
    W = Math.max(
      floor,
      Math.min(
        RINGW || $("#app").clientWidth - 24,
        /* the height cap is the fixed upright Home's; sideways/tablet RINGW already fits its pane */
        home && document.body.classList.contains("homefix") ? Math.max(floor, HOME_FULL_H - 333) : Infinity
      )
    ),
    nc = Math.max(cats.length, 1),
    u0 = ringTile(nc, W),
    /* every name whole and clear of the next tile, or no name on the whole ring */
    share = c => {
      const v = home ? o.by[c.id] || 0 : 0;
      return v ? percent(Math.max(1, Math.round((v / o.spent) * 100))) : "";
    };
  /* one layout at tile size u: label size from the tile and the phone's text size (10px at least, 9px
     in a full ring); the label block under the icon (the name's line 1.3, 2px, the %'s 1.1 — see
     .rt .cn / .cp) reserved whole in Home and Settings alike, shown or not, so both rings place every
     icon on the same circle — where no name can fit its tile at all (large text), only one line is
     reserved, so the donut does not shrink for a label that will never be drawn. The donut keeps the
     size it had (21/12/2026: ocupar a rosca): the full reserve only limits its rim when name+% are
     really drawn; without names, the drawn % is the limit. */
  const layoutFor = u => {
    const f = Math.max(
        cats.length > 16 ? 9 : 10,
        Math.min(12, u * 0.13) * ((parseFloat(document.documentElement.style.fontSize) || 16) / 16)
      ),
      lh = cats.every(c => ringTextW(catName(c), f) + 1 <= u * 0.92) ? f * (1.3 + 1.1) + 2 : f * 1.3,
      d0 = Math.round(u * (u < 70 ? 0.5 : 0.56)),
      pitch0 = nc > 1 ? 2 * ringLayout(nc, W, d0, lh, u).r * Math.sin(Math.PI / nc) : u,
      d = Math.min(d0, Math.max(12, Math.floor(pitch0 - 6))),
      L = ringLayout(nc, W, d, lh, u),
      pitch = L.slots.length > 1 ? Math.hypot(L.slots[1].x - L.slots[0].x, L.slots[1].y - L.slots[0].y) : u,
      names = ringNamesFit(L, cats, d, f, share),
      /* decisão igual na inicial e em Configurações: o nome sozinho caberia? */
      namesCanon = ringNamesFit(L, cats, d, f, () => ""),
      /* numa rosca cheia encolhida pela Home fixa os centros ficam perto demais: o % some (como o
         nome já some) quando não cabe entre os ícones */
      showShare = !home || pitch >= 34,
      lhShown = names ? lh : home && showShare && cats.some(c => share(c)) ? f * 1.1 : 0,
      donutD = lhCap => Math.max((2 * Math.min(0.92 * (L.r - DONUT_GAP * u), L.r - d / 2 - 4 - lhCap)) / 0.92, 90);
    return { u, f, lh, d, L, pitch, names, namesCanon, showShare, D: donutD(lhShown), Dcanon: donutD(lh) };
  };
  let lay = layoutFor(u0);
  /* com nome+% desenhados o rótulo de cima limitaria o donut (393px: 197px em vez de 205px): o tile
     e o ícone encolhem só o bastante para o donut voltar ao tamanho, sem remover nome nem % */
  const Dtarget = 2 * (lay.L.r - DONUT_GAP * u0);
  if (lay.namesCanon && lay.Dcanon < Dtarget - 1)
    for (let u = u0 - 2; u >= Math.max(34, u0 - 16); u -= 2) {
      const cand = layoutFor(u);
      if (!cand.namesCanon) continue;
      if (cand.Dcanon > lay.Dcanon) lay = cand;
      if (lay.Dcanon >= Dtarget - 1) break;
    }
  const { u, f, d, L, names, showShare, D } = lay,
    { cx, cy, H, th: tileH } = L;
  const pos = cats.map((c, i) => {
    const s = L.slots[i];
    return {
      c,
      x: s.x,
      top: s.y - (4 + d / 2),
      ix: s.x,
      iy: s.y,
      ang: (((Math.atan2(s.y - cy, s.x - cx) / TAU + 0.25) % 1) + 1) % 1,
    };
  });
  const tile = p => {
    const v = share(p.c); // o aria-label mantém o % mesmo quando ele não cabe desenhado
    return (
      '<button class="cat rt' +
      (home ? (FX.cat === p.c.id ? " saved" : "") : " tile") +
      '" style="left:' +
      (p.x - u / 2).toFixed(1) +
      "px;top:" +
      p.top.toFixed(1) +
      "px;width:" +
      u.toFixed(1) +
      "px;height:" +
      tileH.toFixed(1) +
      "px;--d:" +
      d +
      "px;--f:" +
      f.toFixed(1) +
      'px" data-act="' +
      (home ? "add-cat" : "cat-edit") +
      '" data-v="' +
      esc(p.c.id) +
      '"' +
      (home
        ? ' aria-label="' +
          (v ? TH("ring.addShare", { cat: catName(p.c), share: v }) : TH("ring.add", { cat: catName(p.c) })) +
          '"'
        : "") +
      ">" +
      emblem(p.c, "ci") +
      (names ? '<span class="cn" dir="auto">' + esc(catName(p.c)) + "</span>" : "") +
      (home
        ? '<span class="cp" style="color:' +
          inkOn(p.c.c) + // the category's colour, readable on the surface
          '">' +
          esc(showShare ? v : "") +
          "</span>"
        : "") +
      "</button>"
    );
  };
  /* the period's charges outside purchases (docs/specs/charges.md, Home): a grey slice after the categories', true to
     size, and a label in the ring's top right corner (or on a line of its own: fitChargeLabel) */
  const chg = home && o.spent > 0 ? rnd(o.by[CHARGES] || 0) : 0;
  if (home) HOME_RING = [cats, o];
  const R = 40,
    C = 2 * Math.PI * R,
    Rout = (D / 2) * 0.92; /* stroke outer edge: (40+6)/50 of the radius */
  let segs = "",
    lines = "",
    rot = -90;
  if (home && o.spent > 0) {
    /* slices follow the tiles clockwise (not size), so leader lines never cross */
    const posOf = id => pos.find(p => p.c.id === id);
    const ent = Object.entries(o.by)
      .filter(([, v]) => v > 0)
      .map(([id, v]) => ({ id, v, w: v / o.spent, p: posOf(id), start: 0 }))
      /* a hidden category (no tile) after the tiles' slices, and CHARGES last of all */
      .sort((a, b) => (a.p ? a.p.ang : a.id === CHARGES ? 3 : 2) - (b.p ? b.p.ang : b.id === CHARGES ? 3 : 2));
    let off = 0;
    ent.forEach(s => {
      s.start = off;
      off += s.w;
    });
    /* turn the whole donut so each slice sits as close as possible to its category, and never let two lines cross */
    const segCross = (p, q) => {
      const turn = (a, b, c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
      return turn(p[0], p[1], q[0]) * turn(p[0], p[1], q[1]) < 0 && turn(q[0], q[1], p[0]) * turn(q[0], q[1], p[1]) < 0;
    };
    const linked = ent.filter(s => s.p);
    let phi = 0,
      bestCost = Infinity;
    for (let k = 0; k < 360; k++) {
      const ph = k / 360;
      let cost = 0;
      const leaders = linked.map(s => {
        const a = nearestInSlice(s.p.ang, s.start + ph, s.w),
          dd = circDist(a, s.p.ang),
          th = a * TAU - TAU / 4;
        cost += dd * dd;
        return [
          [cx + Rout * Math.cos(th), cy + Rout * Math.sin(th)],
          [s.p.ix, s.p.iy],
        ];
      });
      for (let i = 0; i < leaders.length; i++)
        for (let j = i + 1; j < leaders.length; j++) if (segCross(leaders[i], leaders[j])) cost += 10;
      if (cost < bestCost - 1e-12) {
        bestCost = cost;
        phi = ph;
      }
    }
    rot = phi * 360 - 90;
    /* each leader touches its slice's rim and its icon's edge — no gap at either end (28/12/2026,
       Sócrates: "As linhas nao ligam" — they stopped 3px short of the icon, and the top ones stopped
       under the % altogether). Where the straight line would cross the label under the icon, the end
       slides around the icon's edge and the start slides along its own slice to the nearest pair
       whose line passes beside the label, without crossing another leader. */
    const labelRectsOf = p => {
        const v = showShare ? share(p.c) : "",
          rects = [],
          t = p.iy + d / 2 + 2;
        if (names) {
          const w = ringTextW(catName(p.c), f);
          rects.push({ l: p.ix - w / 2, r: p.ix + w / 2, t, b: t + f * 1.3 });
        }
        if (v) {
          const w = ringTextW(v, f, true),
            t2 = t + (names ? f * 1.3 + 2 : 0);
          rects.push({ l: p.ix - w / 2, r: p.ix + w / 2, t: t2, b: t2 + f * 1.1 });
        }
        return rects;
      },
      segRectIn = (x1, y1, x2, y2, rc) => {
        /* Liang–Barsky: how much of the segment lies inside the rect (0 = clear of it) */
        let t0 = 0,
          t1 = 1;
        const dx = x2 - x1,
          dy = y2 - y1;
        for (const [pp, qq] of [
          [-dx, x1 - rc.l],
          [dx, rc.r - x1],
          [-dy, y1 - rc.t],
          [dy, rc.b - y1],
        ]) {
          if (!pp) {
            if (qq < 0) return 0;
          } else {
            const t = qq / pp;
            if (pp < 0) t0 = Math.max(t0, t);
            else t1 = Math.min(t1, t);
            if (t0 > t1) return 0;
          }
        }
        return (t1 - t0) * Math.hypot(dx, dy);
      },
      segPt = (x1, y1, x2, y2, px, py) => {
        const dx = x2 - x1,
          dy = y2 - y1,
          t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy || 1)));
        return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
      },
      /* how far the segment stays from a label rect (0 = through it): candidates are scored by how
         deep they intrude, so at large text — where the slice point itself sits under the %'s span —
         the line that grazes the label's corner wins over the one through its middle */
      segRectClear = (x1, y1, x2, y2, rc) => {
        if (segRectIn(x1, y1, x2, y2, rc) > 0) return 0;
        const ptRect = (px, py) => Math.hypot(Math.max(rc.l - px, 0, px - rc.r), Math.max(rc.t - py, 0, py - rc.b));
        return Math.min(
          ptRect(x1, y1),
          ptRect(x2, y2),
          segPt(x1, y1, x2, y2, rc.l, rc.t),
          segPt(x1, y1, x2, y2, rc.r, rc.t),
          segPt(x1, y1, x2, y2, rc.l, rc.b),
          segPt(x1, y1, x2, y2, rc.r, rc.b)
        );
      },
      labels = pos.map(labelRectsOf),
      chosen = [];
    const gap = ent.length > 1 ? 1.4 : 0;
    ent.forEach(s => {
      const len = s.w * C,
        l = Math.max(len - gap, 0.6);
      segs +=
        '<circle r="' +
        R +
        '" cx="50" cy="50" fill="none" stroke="' +
        sliceCol(s.id) +
        '" stroke-width="12" stroke-dasharray="' +
        l.toFixed(2) +
        " " +
        (C - l).toFixed(2) +
        '" stroke-dashoffset="' +
        (-s.start * C).toFixed(2) +
        '"/>';
      if (!s.p) return;
      const p = s.p,
        wSlice = Math.max(s.w - gap / C, 0.001),
        a0 = nearestInSlice(p.ang, s.start + phi, wSlice),
        eSlice = Math.min(0.01, wSlice / 2),
        lo = s.start + phi + eSlice,
        hi = s.start + phi + wSlice - eSlice;
      /* score one segment: crossing a label or another icon is what matters, then grazing them */
      const scoreSeg = (sx, sy, ex, ey) => {
        let bad = 0,
          inside = 0;
        pos.forEach((q, i) => {
          if (q !== p) bad += 4 * Math.max(0, d / 2 + 1 - segPt(sx, sy, ex, ey, q.ix, q.iy));
          labels[i].forEach(rc => {
            const inn = segRectIn(sx, sy, ex, ey, rc),
              wgt = q === p ? 2 : 1;
            inside += inn;
            bad += inn
              ? wgt * (2 + inn * 0.2)
              : wgt * Math.max(0, (q === p ? 2 : 1) - segRectClear(sx, sy, ex, ey, rc));
          });
        });
        if (
          chosen.some(seg =>
            segCross(
              [
                [sx, sy],
                [ex, ey],
              ],
              seg
            )
          )
        )
          bad += 100;
        return { bad, inside };
      };
      let best = null;
      for (const startDeg of [0, 3, -3, 6, -6, 9, -9, 12, -12, 18, -18, 24, -24, 30, -30, 40, -40]) {
        const a = Math.max(lo, Math.min(hi, a0 + startDeg / 360)),
          th = a * TAU - TAU / 4,
          sx = cx + Rout * Math.cos(th),
          sy = cy + Rout * Math.sin(th),
          base = Math.atan2(sy - p.iy, sx - p.ix);
        for (let k = 0; k <= 84; k += 6)
          for (const deg of k ? [k, -k] : [0]) {
            const a2 = base + (deg * Math.PI) / 180,
              ex = p.ix + (d / 2) * Math.cos(a2),
              ey = p.iy + (d / 2) * Math.sin(a2),
              sc = scoreSeg(sx, sy, ex, ey),
              bad = sc.bad + 0.02 * Math.abs(startDeg) + 0.01 * Math.abs(deg);
            if (!best || bad < best.bad) best = { bad, inside: sc.inside, x1: sx, y1: sy, x2: ex, y2: ey, elbow: null };
          }
        if (best.bad < 0.1) break;
      }
      /* uma reta só cruzaria o nome/% (fatia pequena no topo, rótulo entre a fatia e o ícone): a linha
         dobra uma vez ao redor do rótulo e ainda assim sai da fatia e toca o ícone */
      if (best.inside > 0) {
        const own = labels[pos.indexOf(p)],
          bounds = own.length
            ? {
                l: Math.min(...own.map(rc => rc.l)),
                r: Math.max(...own.map(rc => rc.r)),
                t: Math.min(...own.map(rc => rc.t)),
                b: Math.max(...own.map(rc => rc.b)),
              }
            : null,
          elbows = [];
        if (bounds)
          for (const [exx, eyy] of [
            [bounds.l - 8, bounds.t - 8],
            [bounds.r + 8, bounds.t - 8],
            [bounds.l - 8, bounds.b + 8],
            [bounds.r + 8, bounds.b + 8],
            [bounds.l - 10, (bounds.t + bounds.b) / 2],
            [bounds.r + 10, (bounds.t + bounds.b) / 2],
          ])
            elbows.push([exx, eyy]);
        for (let k = 0; k < 360; k += 15)
          for (const rr of [d / 2 + 16, d / 2 + 32])
            elbows.push([p.ix + rr * Math.cos((k * Math.PI) / 180), p.iy + rr * Math.sin((k * Math.PI) / 180)]);
        for (const startDeg of [0, 6, -6, 12, -12, 18, -18, 24, -24, 30, -30, 40, -40]) {
          const a = Math.max(lo, Math.min(hi, a0 + startDeg / 360)),
            th = a * TAU - TAU / 4,
            sx = cx + Rout * Math.cos(th),
            sy = cy + Rout * Math.sin(th);
          for (const [exx, eyy] of elbows) {
            const base = Math.atan2(eyy - p.iy, exx - p.ix),
              ex = p.ix + (d / 2) * Math.cos(base),
              ey = p.iy + (d / 2) * Math.sin(base),
              s1 = scoreSeg(sx, sy, exx, eyy),
              s2 = scoreSeg(exx, eyy, ex, ey),
              bad = s1.bad + s2.bad + 1 + 0.02 * Math.abs(startDeg);
            if (bad < best.bad)
              best = { bad, inside: s1.inside + s2.inside, x1: sx, y1: sy, x2: ex, y2: ey, elbow: [exx, eyy] };
          }
        }
      }
      const { x1, y1, x2, y2, elbow } = best;
      if (Math.hypot(x2 - x1, y2 - y1) < 1) return;
      chosen.push([[x1, y1], elbow || [x2, y2]]);
      if (elbow) chosen.push([elbow, [x2, y2]]);
      const col = cat(s.id).c;
      lines +=
        (elbow
          ? '<polyline points="' +
            x1.toFixed(1) +
            "," +
            y1.toFixed(1) +
            " " +
            elbow[0].toFixed(1) +
            "," +
            elbow[1].toFixed(1) +
            " " +
            x2.toFixed(1) +
            "," +
            y2.toFixed(1) +
            '" fill="none" stroke="' +
            col +
            '" stroke-width="1.25" stroke-opacity=".85" stroke-linecap="round" stroke-linejoin="round"/>'
          : '<line x1="' +
            x1.toFixed(1) +
            '" y1="' +
            y1.toFixed(1) +
            '" x2="' +
            x2.toFixed(1) +
            '" y2="' +
            y2.toFixed(1) +
            '" stroke="' +
            col +
            '" stroke-width="1.25" stroke-opacity=".85" stroke-linecap="round"/>') +
        '<circle cx="' +
        x1.toFixed(1) +
        '" cy="' +
        y1.toFixed(1) +
        '" r="2.2" fill="' +
        col +
        '"/>';
    });
  }
  const donut =
    '<svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet" class="donut" aria-hidden="true"><circle r="34" cx="50" cy="50" style="fill:var(--surface)"/><g transform="rotate(' +
    rot.toFixed(2) +
    ' 50 50)"><circle r="' +
    R +
    '" cx="50" cy="50" fill="none" style="stroke:var(--surface-highest)" stroke-width="12"/>' +
    segs +
    "</g></svg>";
  const box =
    "left:" +
    (cx - D / 2).toFixed(1) +
    "px;top:" +
    (cy - D / 2).toFixed(1) +
    "px;width:" +
    D.toFixed(1) +
    "px;height:" +
    D.toFixed(1) +
    "px;--D:" +
    D.toFixed(1) +
    "px";
  /* amount font: as large as fits inside the hole (about 62% of the donut) */
  const fit = txt =>
    Math.max(11, Math.min(22, D * 0.11, (0.62 * D) / (Math.max(3, String(txt).length) * 0.6))).toFixed(1) + "px";
  let center;
  if (home) {
    const cs = currencies(),
      mode = S.settings.donut;
    /* what the middle shows (Settings: tap the donut): spent, received, both, or nothing; the ring itself never changes */
    const big = (n, cls, sign) =>
      '<div class="s' +
      (n ? cls : " zero") +
      '" style="font-size:' +
      fit(money(n, o.cur, true)) +
      '">' +
      (n && sign ? sign : "") +
      esc(money(n, o.cur, true)) +
      "</div>";
    let mid = "";
    if (mode === "out") mid = big(o.spent, "");
    else if (mode === "in") mid = big(o.got, " in", "+");
    else if (mode === "both")
      mid = (o.got ? '<div class="g">+' + esc(money(o.got, o.cur, true)) + "</div>" : "") + big(o.spent, "");
    const desc = TH("donut." + mode);
    center =
      '<button class="dwrap" data-act="summary" aria-label="' +
      TH(
        chg > 0
          ? o.got
            ? "ring.summaryChargesGot"
            : "ring.summaryCharges"
          : o.got
            ? "ring.summaryGot"
            : "ring.summary",
        {
          spent: money(o.spent, o.cur),
          got: money(o.got, o.cur),
          charges: money(chg, o.cur),
        }
      ) +
      '" style="' +
      box +
      '">' +
      donut +
      '<div class="dcenter">' +
      mid +
      '<div class="dlabel">' +
      desc +
      "</div>" +
      (cs.length > 1 ? '<span class="curbtn" data-act="cur-next" aria-hidden="true">' + esc(o.cur) + " ⇄</span>" : "") +
      "</div></button>" +
      /* the same switch for screen readers and keyboards, as a button of its own (not one inside the donut's) */
      (cs.length > 1
        ? '<button class="vh" data-act="cur-next">' +
          TH("ring.switchCur", { cur: o.cur, next: cs[(cs.indexOf(o.cur) + 1) % cs.length] }) +
          "</button>"
        : "");
  } else {
    RE = { L, order: cats.map(c => c.id) };
    center =
      '<button class="dwrap" data-act="donut-mode" aria-label="' +
      TH("donut.label") +
      '" style="' +
      box +
      '">' +
      donut +
      '<div class="dcenter"><span class="dhole"></span><div class="dmode">' +
      TH("donut." + S.settings.donut) +
      '</div><div class="hint">' +
      TH("donut.tap") +
      "</div></div></button>";
  }
  return (
    '<div class="ring' +
    (home ? "" : " edit") +
    '"' +
    (home ? ' id="ring" role="group" aria-label="' + TH("ring.tapCat") + '"' : "") +
    ' style="' +
    // centred in its pane (sideways phone: vertically too, the pane being the window's height; on the
    // fixed Home the spare height splits between above the ring and above the −/＋ buttons — both
    // margin-top:auto — so the ring sits centred in its room instead of a void opening over the base)
    (home && RINGW
      ? "width:" +
        W.toFixed(1) +
        "px;margin:" +
        (document.body.classList.contains("land")
          ? "0 auto"
          : document.body.classList.contains("homefix")
            ? "auto 0 0" /* lados sem auto: quem centra é o align-self (app.css), a rosca é mais larga que a coluna */
            : "4px auto 0") +
        ";"
      : !home && RINGW
        ? /* prévia em Configurações: caixa do tamanho da rosca da inicial, centrada mesmo mais
             larga que a coluna (margens negativas iguais dos dois lados) */
          "width:" + W.toFixed(1) + "px;margin:0 calc(50% - " + (W / 2).toFixed(1) + "px);"
        : "") +
    "height:" +
    H.toFixed(1) +
    'px">' +
    '<svg class="leaders" width="' +
    W.toFixed(1) +
    '" height="' +
    H.toFixed(1) +
    '" viewBox="0 0 ' +
    W.toFixed(1) +
    " " +
    H.toFixed(1) +
    '" aria-hidden="true">' +
    lines +
    "</svg>" +
    center +
    pos.map(tile).join("") +
    /* not a button nor a tile: a grey dot, the word and the amount under it, the size of the tiles' names; TalkBack
       hears it in the donut's label */
    (chg > 0
      ? '<div class="rchg" aria-hidden="true" style="--f:' +
        f.toFixed(1) +
        'px"><i style="background:' +
        CHARGES_C +
        '"></i><span dir="auto">' +
        TH("ring.charges") +
        "</span><b>" +
        esc(money(chg, o.cur, true)) +
        "</b></div>"
      : "") +
    "</div>"
  );
}
/* Home's Charges label (measured: fitFigures). The tiles leave the ring's top right corner free in most rings, but not
   all: with 4 to 7 tiles, or many on a phone held sideways, a large text size or a long word reaches the tile just
   right of 12 o'clock. Then the label takes a line of its own above the ring, right-aligned: the ring moves down by
   it (still 6px under the account chips). On a phone held sideways the ring stays centred in the window's height and
   the label sits in the room above it; where that room is too small, the ring is drawn again smaller by just what the
   label needs. It is never left out: the grey slice is never shown by its colour alone. */
function fitChargeLabel(root) {
  const lab = root.querySelector("#ring .rchg");
  if (!lab) return;
  const ring = lab.parentNode;
  lab.classList.remove("up");
  lab.style.top = "";
  if (ring.dataset.mt != null) ring.style.marginTop = ring.dataset.mt;
  const L = lab.getBoundingClientRect(),
    box = e => {
      const b = e.getBoundingClientRect();
      if (e.classList.contains("ci")) return b;
      const r = document.createRange(); // a name's or a %'s text, not its box
      r.selectNodeContents(e);
      const t = r.getBoundingClientRect();
      return { left: Math.max(b.left, t.left), right: Math.min(b.right, t.right), top: t.top, bottom: t.bottom };
    };
  const taken = [...ring.querySelectorAll(".rt .ci, .rt .cn, .rt .cp")].some(e => {
    if (!e.getClientRects().length || (!e.classList.contains("ci") && !e.textContent.trim())) return false;
    const b = box(e);
    return (
      Math.min(b.right, L.right + 2) > Math.max(b.left, L.left - 2) &&
      Math.min(b.bottom, L.bottom + 2) > Math.max(b.top, L.top - 2)
    );
  });
  if (!taken) {
    /* sem sobra, o margin-top:auto da inicial fixa resolve para 0 e o rótulo encostaria na faixa de
       contas (2px): piso de 4px, e o fitHomeRing tira o excesso da rosca depois */
    if (ring.style.marginTop === "auto" && parseFloat(getComputedStyle(ring).marginTop) < 4) {
      if (ring.dataset.mt == null) ring.dataset.mt = "auto";
      ring.style.marginTop = "4px";
    }
    return;
  }
  const h = Math.ceil(L.height);
  if (document.body.classList.contains("land")) {
    const pane = ring.parentNode,
      room = ring.getBoundingClientRect().top - pane.getBoundingClientRect().top;
    /* once per render: the ring a little smaller, centred as before, with the room above it the label needs; never
       under 240px, so in a window too short for that (about 336px tall at the largest text) the label comes closer
       to the top than 6px (5px at 800×336) */
    if (room < h + 8 && !ring.dataset.cut && HOME_RING && RINGW) {
      RINGW = Math.max(240, RINGW - Math.ceil(2 * (h + 8 - room)));
      ring.outerHTML = ringHTML(HOME_RING[0], HOME_RING[1]);
      pane.querySelector("#ring").dataset.cut = "1";
      fitFigures(pane);
      return;
    }
  } else if (ring.style.marginTop === "auto") {
    /* inicial fixa: a sobra acima da rosca (margin-top:auto) já é o espaço do rótulo; só fixa a
       margem quando a sobra é menor que o rótulo + 6px sob os chips — somar h à margem resolvida
       empurraria a rosca duas vezes */
    if (ring.dataset.mt == null) ring.dataset.mt = "auto";
    if (parseFloat(getComputedStyle(ring).marginTop) < h + 8) ring.style.marginTop = h + 8 + "px";
  } else {
    if (ring.dataset.mt == null) ring.dataset.mt = ring.style.marginTop;
    ring.style.marginTop = parseFloat(getComputedStyle(ring).marginTop) + h + 4 + "px";
  }
  lab.classList.add("up");
  lab.style.top = -(h + 2) + "px";
}
