/*
 * emblems.js — Emblems (a Material Symbols glyph from icons.js on a filled colour circle, emoji as a fallback), the colour
 * palette and custom colours, account types (built-in and the user's own) and the icon picker.
 */
"use strict";

/* Tema sazonal: no Android o ícone de lançamento troca no Natal e Ano Novo (SeasonalIcon.java);
   dentro do app, uma faixa discreta de 32px na borda superior entra e sai sozinha no fuso
   America/Manaus para os principais feriados do ano, com desenho e animação leve em SVG. */
function seasonalUtcDay(y, m, d) {
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
}
function seasonalEasterDay(year) {
  const a = year % 19,
    b = Math.floor(year / 100),
    c = year % 100,
    d = Math.floor(b / 4),
    e = b % 4,
    f = Math.floor((b + 8) / 25),
    g = Math.floor((b - f + 1) / 3),
    h = (19 * a + b - d - g + 15) % 30,
    i = Math.floor(c / 4),
    k = c % 4,
    l = (32 + 2 * e + 2 * i - h - k) % 7,
    m = Math.floor((a + 11 * h + 22 * l) / 451),
    month = Math.floor((h + l - 7 * m + 114) / 31),
    day = ((h + l - 7 * m + 114) % 31) + 1;
  return seasonalUtcDay(year, month, day);
}
function seasonalSecondSunday(year, month) {
  const firstDow = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const offset = (7 - firstDow) % 7;
  return seasonalUtcDay(year, month, 1 + offset + 7);
}
function seasonalInWindow(curDay, curHour, startDay, endDay) {
  return (curDay >= startDay && curDay < endDay) || (curDay === endDay && curHour < 12);
}
function seasonalThemeAt(now) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Manaus",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    hourCycle: "h23",
  }).formatToParts(now || new Date());
  const v = {};
  parts.forEach(part => (v[part.type] = Number(part.value)));
  const day = seasonalUtcDay(v.year, v.month, v.day),
    hour = v.hour,
    easter = seasonalEasterDay(v.year),
    mothers = seasonalSecondSunday(v.year, 5),
    fathers = seasonalSecondSunday(v.year, 8);
  if (v.month === 12 && v.day >= 1 && (v.day < 26 || (v.day === 26 && hour < 12))) return "natal";
  if ((v.month === 12 && v.day >= 28) || (v.month === 1 && (v.day < 2 || (v.day === 2 && hour < 12))))
    return "ano-novo";
  if (seasonalInWindow(day, hour, easter - 51, easter - 46)) return "carnaval";
  if (seasonalInWindow(day, hour, easter - 2, easter + 1)) return "pascoa";
  if (seasonalInWindow(day, hour, mothers - 1, mothers + 1)) return "dia-das-maes";
  if (seasonalInWindow(day, hour, seasonalUtcDay(v.year, 6, 11), seasonalUtcDay(v.year, 6, 13)))
    return "dia-dos-namorados";
  if (seasonalInWindow(day, hour, seasonalUtcDay(v.year, 6, 15), seasonalUtcDay(v.year, 6, 30))) return "sao-joao";
  if (seasonalInWindow(day, hour, fathers - 1, fathers + 1)) return "dia-dos-pais";
  if (seasonalInWindow(day, hour, seasonalUtcDay(v.year, 9, 5), seasonalUtcDay(v.year, 9, 8))) return "independencia";
  if (seasonalInWindow(day, hour, seasonalUtcDay(v.year, 10, 28), seasonalUtcDay(v.year, 11, 1))) return "halloween";
  return null;
}
const SEASONAL_THEMES = {
  natal: { motif: "bulbs", colors: ["#ef4444", "#f59e0b", "#22c55e", "#38bdf8", "#f472b6", "#facc15"] },
  "ano-novo": { motif: "bulbs", colors: ["#f59e0b", "#fde68a", "#fbbf24", "#ffffff"] },
  carnaval: { motif: "confetti", colors: ["#a855f7", "#06b6d4", "#facc15", "#ec4899", "#22c55e", "#f97316"] },
  pascoa: { motif: "eggs", colors: ["#c4b5fd", "#6ee7b7", "#fde68a", "#fda4af", "#93c5fd"] },
  "dia-das-maes": { motif: "hearts", colors: ["#f43f5e", "#fb7185", "#fda4af", "#fbbf24"] },
  "dia-dos-namorados": { motif: "hearts", colors: ["#e11d48", "#f43f5e", "#fb7185", "#f472b6"] },
  "sao-joao": { motif: "flags", colors: ["#ef4444", "#facc15", "#3b82f6", "#22c55e", "#f97316", "#ec4899"] },
  "dia-dos-pais": { motif: "stars", colors: ["#3b82f6", "#f59e0b", "#38bdf8", "#e2e8f0"] },
  independencia: { motif: "flags", colors: ["#22c55e", "#facc15", "#2563eb", "#22c55e", "#facc15"] },
  halloween: { motif: "bulbs", colors: ["#f97316", "#a855f7", "#84cc16", "#fde047"] },
};
/* the seasonal strip: wire swags + motif items with subtle CSS motion (reduced-motion safe) */
function seasonalLightsSvg(theme) {
  const cfg = SEASONAL_THEMES[theme] || SEASONAL_THEMES["ano-novo"],
    W = Math.max(320, document.documentElement.clientWidth || 390),
    swags = Math.max(2, Math.round(W / 130)),
    colors = cfg.colors;
  let wire = "",
    items = "",
    n = 0;
  if (cfg.motif === "confetti") {
    const count = Math.max(14, Math.round(W / 24));
    for (let i = 0; i < count; i++) {
      const x = ((i + 0.5) * W) / count,
        y = 7 + ((i * 7) % 14),
        c = colors[i % colors.length],
        cls = i % 3 === 0 ? "s-float b1" : i % 3 === 1 ? "s-float b2" : "s-float b3";
      if (i % 3 === 0) {
        items +=
          '<rect class="' +
          cls +
          '" x="' +
          (x - 4).toFixed(1) +
          '" y="' +
          (y - 2).toFixed(1) +
          '" width="8" height="4" rx="1.5" fill="' +
          c +
          '" transform="rotate(' +
          ((i * 29) % 50) +
          " " +
          x.toFixed(1) +
          " " +
          y.toFixed(1) +
          ')"/>';
      } else if (i % 3 === 1) {
        items +=
          '<polygon class="' +
          cls +
          '" points="' +
          x.toFixed(1) +
          "," +
          (y - 4.5).toFixed(1) +
          " " +
          (x + 4).toFixed(1) +
          "," +
          y.toFixed(1) +
          " " +
          x.toFixed(1) +
          "," +
          (y + 4.5).toFixed(1) +
          " " +
          (x - 4).toFixed(1) +
          "," +
          y.toFixed(1) +
          '" fill="' +
          c +
          '"/>';
      } else {
        items +=
          '<circle class="' + cls + '" cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="3.4" fill="' + c + '"/>';
      }
    }
    return '<svg width="' + W + '" height="32" viewBox="0 0 ' + W + ' 32" aria-hidden="true">' + items + "</svg>";
  }
  for (let s = 0; s < swags; s++) {
    const x0 = (s * W) / swags,
      x1 = ((s + 1) * W) / swags,
      xm = (x0 + x1) / 2;
    wire += "M" + x0.toFixed(1) + ",1 Q" + xm.toFixed(1) + ",27 " + x1.toFixed(1) + ",1 ";
    for (let i = 1; i < 6; i++, n++) {
      const t = i / 6,
        x = (1 - t) * (1 - t) * x0 + 2 * (1 - t) * t * xm + t * t * x1,
        y = (1 - t) * (1 - t) + 2 * (1 - t) * t * 27 + t * t,
        c = colors[n % colors.length],
        phase = n % 2 ? "b2" : "b1";
      if (cfg.motif === "flags") {
        items +=
          '<polygon class="s-sway ' +
          phase +
          '" points="' +
          (x - 5.5).toFixed(1) +
          "," +
          y.toFixed(1) +
          " " +
          (x + 5.5).toFixed(1) +
          "," +
          y.toFixed(1) +
          " " +
          (x + 5.5).toFixed(1) +
          "," +
          (y + 11).toFixed(1) +
          " " +
          x.toFixed(1) +
          "," +
          (y + 7.5).toFixed(1) +
          " " +
          (x - 5.5).toFixed(1) +
          "," +
          (y + 11).toFixed(1) +
          '" fill="' +
          c +
          '"/>';
      } else if (cfg.motif === "eggs") {
        items +=
          '<g class="s-sway ' +
          phase +
          '"><line x1="' +
          x.toFixed(1) +
          '" y1="' +
          y.toFixed(1) +
          '" x2="' +
          x.toFixed(1) +
          '" y2="' +
          (y + 3.5).toFixed(1) +
          '" stroke="currentColor" stroke-width="1.4" opacity="0.5"/>' +
          '<ellipse cx="' +
          x.toFixed(1) +
          '" cy="' +
          (y + 8.5).toFixed(1) +
          '" rx="4.2" ry="5.5" fill="' +
          c +
          '"/><line x1="' +
          (x - 3.6).toFixed(1) +
          '" y1="' +
          (y + 8.5).toFixed(1) +
          '" x2="' +
          (x + 3.6).toFixed(1) +
          '" y2="' +
          (y + 8.5).toFixed(1) +
          '" stroke="#ffffff" stroke-width="1.3" opacity="0.65"/></g>';
      } else if (cfg.motif === "hearts") {
        const cy = y + 8.5;
        items +=
          '<line x1="' +
          x.toFixed(1) +
          '" y1="' +
          y.toFixed(1) +
          '" x2="' +
          x.toFixed(1) +
          '" y2="' +
          (y + 4).toFixed(1) +
          '" stroke="currentColor" stroke-width="1.4" opacity="0.5"/>' +
          '<path class="s-pulse ' +
          phase +
          '" d="M' +
          x.toFixed(1) +
          "," +
          (cy + 4.5).toFixed(1) +
          " C" +
          (x - 6.5).toFixed(1) +
          "," +
          (cy + 0.5).toFixed(1) +
          " " +
          (x - 5.5).toFixed(1) +
          "," +
          (cy - 5).toFixed(1) +
          " " +
          x.toFixed(1) +
          "," +
          (cy - 1.5).toFixed(1) +
          " C" +
          (x + 5.5).toFixed(1) +
          "," +
          (cy - 5).toFixed(1) +
          " " +
          (x + 6.5).toFixed(1) +
          "," +
          (cy + 0.5).toFixed(1) +
          " " +
          x.toFixed(1) +
          "," +
          (cy + 4.5).toFixed(1) +
          ' Z" fill="' +
          c +
          '"/>';
      } else if (cfg.motif === "stars") {
        const cy = y + 9;
        items +=
          '<line x1="' +
          x.toFixed(1) +
          '" y1="' +
          y.toFixed(1) +
          '" x2="' +
          x.toFixed(1) +
          '" y2="' +
          (y + 4).toFixed(1) +
          '" stroke="currentColor" stroke-width="1.4" opacity="0.5"/>' +
          '<circle class="bulb-glow ' +
          phase +
          '" cx="' +
          x.toFixed(1) +
          '" cy="' +
          cy.toFixed(1) +
          '" r="8" fill="' +
          c +
          '"/>' +
          '<polygon class="bulb ' +
          phase +
          '" points="' +
          x.toFixed(1) +
          "," +
          (cy - 5.5).toFixed(1) +
          " " +
          (x + 1.8).toFixed(1) +
          "," +
          (cy - 1.8).toFixed(1) +
          " " +
          (x + 5.5).toFixed(1) +
          "," +
          cy.toFixed(1) +
          " " +
          (x + 1.8).toFixed(1) +
          "," +
          (cy + 1.8).toFixed(1) +
          " " +
          x.toFixed(1) +
          "," +
          (cy + 5.5).toFixed(1) +
          " " +
          (x - 1.8).toFixed(1) +
          "," +
          (cy + 1.8).toFixed(1) +
          " " +
          (x - 5.5).toFixed(1) +
          "," +
          cy.toFixed(1) +
          " " +
          (x - 1.8).toFixed(1) +
          "," +
          (cy - 1.8).toFixed(1) +
          '" fill="' +
          c +
          '"/>';
      } else {
        items +=
          '<line x1="' +
          x.toFixed(1) +
          '" y1="' +
          y.toFixed(1) +
          '" x2="' +
          x.toFixed(1) +
          '" y2="' +
          (y + 5).toFixed(1) +
          '" stroke="currentColor" stroke-width="1.6" opacity="0.55"/>' +
          '<circle class="bulb-glow ' +
          phase +
          '" cx="' +
          x.toFixed(1) +
          '" cy="' +
          (y + 9.5).toFixed(1) +
          '" r="9" fill="' +
          c +
          '"/>' +
          '<circle class="bulb ' +
          phase +
          '" cx="' +
          x.toFixed(1) +
          '" cy="' +
          (y + 9.5).toFixed(1) +
          '" r="4.6" fill="' +
          c +
          '"/>';
      }
    }
  }
  return (
    '<svg width="' +
    W +
    '" height="32" viewBox="0 0 ' +
    W +
    ' 32" aria-hidden="true">' +
    '<path d="' +
    wire +
    '" fill="none" stroke="currentColor" stroke-width="1.6" opacity="0.55"/>' +
    items +
    "</svg>"
  );
}
let seasonalCurrent = null;
function applySeasonalLights() {
  const t = seasonalThemeAt(new Date());
  seasonalCurrent = t;
  let el = document.getElementById("seasonal-lights");
  if (!t) {
    if (el) el.remove();
    document.body.classList.remove("seasonal-lights-on");
    return;
  }
  if (!el) {
    el = document.createElement("div");
    el.id = "seasonal-lights";
    el.setAttribute("aria-hidden", "true");
    document.body.appendChild(el);
  }
  el.innerHTML = seasonalLightsSvg(t);
  document.body.classList.add("seasonal-lights-on");
}
if (typeof window !== "undefined" && typeof document !== "undefined") {
  if (document.body) applySeasonalLights();
  else document.addEventListener("DOMContentLoaded", applySeasonalLights);
  setInterval(() => {
    if (seasonalThemeAt(new Date()) !== seasonalCurrent) applySeasonalLights();
  }, 60000);
  let seasonalResize;
  window.addEventListener("resize", () => {
    clearTimeout(seasonalResize);
    seasonalResize = setTimeout(() => {
      if (seasonalCurrent) applySeasonalLights();
    }, 200);
  });
}

/* the palette and each colour's name for screen readers (a whole text of its own, color.*). Defaults in ring order,
   validated with a colour-blind-safe check (OKLab ΔE) on the light and dark surfaces; the last six are extra choices
   for the user. */
const COL_NAMES = {
  "#15a06f": "green",
  "#c98500": "amber",
  "#0a91b8": "cyan",
  "#7c9a0d": "olive",
  "#a646c9": "purple",
  "#e0578c": "pink",
  "#4b5fd6": "indigo",
  "#e0504f": "red",
  "#2a78d6": "blue",
  "#df5f2b": "orange",
  "#00897b": "teal",
  "#b0671f": "brown",
  "#5f7389": "slateGrey",
  "#c2185b": "raspberry",
  "#689f38": "leafGreen",
  "#6a3fb5": "violet",
  "#0288d1": "skyBlue",
  "#a1887f": "taupe",
};
const PALETTE = Object.keys(COL_NAMES);
const TYPE_ICON = {
  bank: "account_balance",
  wallet: "mobile",
  cash: "payments",
  card: "credit_card",
  savings: "savings",
};
/* each account type's colour until one is picked; cards are purple so they don't look like banks (#2a78d6 beside the
   indigo #4b5fd6 they had until 1.4.3) */
const TYPE_COL = { bank: "#2a78d6", wallet: "#e0578c", cash: "#15a06f", card: "#a646c9", savings: "#c98500" };
/* Handcrafted SVG icon set (24x24 viewBox). Category icons are bold filled silhouettes with cut-out detail, readable in a small circle; the rest keep the 1.85px rounded stroke + soft duotone fill.
   Used across category medallions, loan buttons, Home side tabs, and main navigation for one unified 2D look. */
const DUO_SVGS = {
  shopping_cart:
    '<path fill="currentColor" fill-rule="evenodd" d="M2.6 3.2h2.9l.9 3.1h14.2a1.7 1.7 0 0 1 1.6 2.1l-1.7 6.4a2.6 2.6 0 0 1-2.5 1.9H9.4a2.6 2.6 0 0 1-2.5-1.9L4.6 5.9H2.6a1.35 1.35 0 0 1 0-2.7Zm7.2 11.1 1-5.6h2.2l-.7 5.6Zm5.4 0 .9-5.6h2.3l-1.2 5.6ZM9.2 18.6a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm8.6 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z"/>',
  restaurant:
    '<path fill="currentColor" fill-rule="evenodd" d="M4.4 2.8h2.2v5h1.5v-5h2.2v5h1.5v-5H14v6.2c0 1.9-1.2 3.2-2.9 3.6v7.1a1.5 1.5 0 0 1-3 0v-7.1C6.4 12.2 5.2 10.9 5.2 9V7.8h-.8Zm12.3 0c2 1.6 3 4.3 3 7.4 0 2.3-.8 3.9-2.2 4.6v4.9a1.5 1.5 0 0 1-3 0V2.8Z"/>',
  directions_bus:
    '<path fill="currentColor" fill-rule="evenodd" d="M5.2 3h13.6A2.7 2.7 0 0 1 21.5 5.7v11a2.7 2.7 0 0 1-2.7 2.7h-.6v1.4a1.4 1.4 0 0 1-2.8 0v-1.4H8.6v1.4a1.4 1.4 0 0 1-2.8 0v-1.4h-.6A2.7 2.7 0 0 1 2.5 16.7v-11A2.7 2.7 0 0 1 5.2 3Zm.3 2.8v5.4h13V5.8Zm2.6 8.1a1.55 1.55 0 1 0 0 3.1 1.55 1.55 0 0 0 0-3.1Zm7.8 0a1.55 1.55 0 1 0 0 3.1 1.55 1.55 0 0 0 0-3.1ZM10 14.2h4v2.2h-4Z"/>',
  home: '<path fill="currentColor" fill-rule="evenodd" d="M12 2.6 22 11h-2.7v9.2a1.6 1.6 0 0 1-1.6 1.6H6.3a1.6 1.6 0 0 1-1.6-1.6V11H2Zm-2.3 19.2v-5.4a2.3 2.3 0 0 1 4.6 0v5.4Z"/>',
  receipt_long:
    '<path fill="currentColor" fill-rule="evenodd" d="M6.2 2.8h11.6A1.7 1.7 0 0 1 19.5 4.5v16.7l-2.4-1.7-2.35 1.7-2.35-1.7-2.4 1.7-2.35-1.7-2.35 1.7V4.5A1.7 1.7 0 0 1 6.2 2.8ZM8.6 6.4v2.3h6.8V6.4Zm0 4.4v2.3h6.8v-2.3Zm0 4.4v2.3h4.2v-2.3Z"/>',
  shopping_bag:
    '<path fill="currentColor" fill-rule="evenodd" d="M8.6 8V6.6a3.4 3.4 0 0 1 6.8 0V8h4.4l1 11.6a2.1 2.1 0 0 1-2.1 2.3H5.3a2.1 2.1 0 0 1-2.1-2.3L4.2 8Zm2.6 0h1.6V6.6a.8.8 0 0 0-1.6 0Z"/>',
  school:
    '<path fill="currentColor" fill-rule="evenodd" d="M12 4.2 23 9.4 12 14.6 1 9.4Zm-5.8 7.9 5.8 2.7 5.8-2.7v4.1c0 1.9-2.6 3.4-5.8 3.4s-5.8-1.5-5.8-3.4Zm14.6-1.6 1.9-.9v5.2a1.35 1.35 0 0 1-2.7 0Z"/>',
  medication:
    '<path fill="currentColor" fill-rule="evenodd" d="M8.8 2.8h6.4a1.5 1.5 0 0 1 1.5 1.5v2.2h.6a2.7 2.7 0 0 1 2.7 2.7v10.1A2.7 2.7 0 0 1 17.3 22H6.7A2.7 2.7 0 0 1 4 19.3V9.2A2.7 2.7 0 0 1 6.7 6.5h.6V4.3a1.5 1.5 0 0 1 1.5-1.5Zm1.9 7v3h-3v2.9h3v3h2.6v-3h3V12.8h-3v-3Z"/>',
  movie:
    '<path fill="currentColor" fill-rule="evenodd" d="M3.2 5h17.6a1.7 1.7 0 0 1 1.7 1.7v3.6a2.9 2.9 0 0 0 0 5.4v3.6a1.7 1.7 0 0 1-1.7 1.7H3.2a1.7 1.7 0 0 1-1.7-1.7v-3.6a2.9 2.9 0 0 0 0-5.4V6.7A1.7 1.7 0 0 1 3.2 5Zm6.9 4.3v7.4l6.3-3.7Z"/>',
  family_restroom:
    '<path fill="currentColor" fill-rule="evenodd" d="M6.7 2.9a2.75 2.75 0 1 1 0 5.5 2.75 2.75 0 0 1 0-5.5Zm10.6 0a2.75 2.75 0 1 1 0 5.5 2.75 2.75 0 0 1 0-5.5ZM12 9.6a2.45 2.45 0 1 1 0 4.9 2.45 2.45 0 0 1 0-4.9ZM6.7 9.6c-2.9 0-5.2 2.1-5.2 4.7v6.5h6.1v-5.4c0-1.5.5-2.8 1.4-3.8-.7-.7-1.5-2-2.3-2Zm10.6 0c-.8 0-1.6 1.3-2.3 2 .9 1 1.4 2.3 1.4 3.8v5.4h6.1v-6.5c0-2.6-2.3-4.7-5.2-4.7ZM12 15.7c-2.5 0-4.5 1.9-4.5 4.2v.9h9v-.9c0-2.3-2-4.2-4.5-4.2Z"/>',
  category:
    '<path fill="currentColor" fill-rule="evenodd" d="M4.6 3.6h6.2a1.6 1.6 0 0 1 1.6 1.6v6.2a1.6 1.6 0 0 1-1.6 1.6H4.6A1.6 1.6 0 0 1 3 11.4V5.2A1.6 1.6 0 0 1 4.6 3.6Zm11.7.1a4.65 4.65 0 1 1 0 9.3 4.65 4.65 0 0 1 0-9.3ZM12 12.9l4.6 7.9H7.4Zm-7.4 1.9h4.9a1.6 1.6 0 0 1 1.6 1.6v2.7a1.6 1.6 0 0 1-1.6 1.6H4.6A1.6 1.6 0 0 1 3 19.1v-2.7a1.6 1.6 0 0 1 1.6-1.6Z"/>',
  handshake:
    '<path d="M4 11.5 8.5 7h4l3.5 3.5-4.5 4.5-3.5-3.5Z" fill="currentColor" opacity=".28"/><path d="m2.8 11.2 4.4-4.4a2 2 0 0 1 2.8 0l1.2 1.2 1.2-1.2a2 2 0 0 1 2.8 0l6 6M2.8 12.2l6.2 6.2a2.2 2.2 0 0 0 3.1 0l5.6-5.6M13.5 11.5l-2 2a1.6 1.6 0 0 1-2.3 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  volunteer_activism:
    '<path d="M13 4.2a2.9 2.9 0 0 1 4.2 4L13 12.4 8.8 8.2a2.9 2.9 0 0 1 4.2-4Z" fill="currentColor" opacity=".34"/><path d="M13 4.2a2.9 2.9 0 0 1 4.2 4L13 12.4 8.8 8.2a2.9 2.9 0 0 1 4.2-4Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M3 14.5h4.8l3.2 1.7h7.2a1.9 1.9 0 0 1 0 3.8H9.6l-3.6-1.5H3Z" fill="currentColor" opacity=".24"/><path d="M3 14.5h4.8l3.2 1.7h7.2a1.9 1.9 0 0 1 0 3.8H9.6l-3.6-1.5H3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  payments:
    '<path fill="currentColor" fill-rule="evenodd" d="M3.4 5.2h17.2a1.9 1.9 0 0 1 1.9 1.9v9.8a1.9 1.9 0 0 1-1.9 1.9H3.4a1.9 1.9 0 0 1-1.9-1.9V7.1a1.9 1.9 0 0 1 1.9-1.9ZM12 8.2a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 0 0 0-7.6ZM5 8.2a1.25 1.25 0 1 0 0 2.5 1.25 1.25 0 0 0 0-2.5Zm14 5.3a1.25 1.25 0 1 0 0 2.5 1.25 1.25 0 0 0 0-2.5Z"/>',
  redeem:
    '<path fill="currentColor" fill-rule="evenodd" d="M12 8.6C9.8 8.6 8.4 7.5 8.4 5.9c0-1.4 1-2.4 2.3-2.4 1.5 0 2.4 1.4 1.3 5.1Zm0 0c2.2 0 3.6-1.1 3.6-2.7 0-1.4-1-2.4-2.3-2.4-1.5 0-2.4 1.4-1.3 5.1ZM3 8.6h18v3.9H3Zm1.3 5.7h6.4v7.5H5.9a1.6 1.6 0 0 1-1.6-1.6Zm9 0h6.4v5.9a1.6 1.6 0 0 1-1.6 1.6h-4.8Z"/>',
  wallet:
    '<path d="M3.5 7.2A2.7 2.7 0 0 1 6.2 4.5h11.6a2.7 2.7 0 0 1 2.7 2.7v10.6a2.7 2.7 0 0 1-2.7 2.7H6.2a2.7 2.7 0 0 1-2.7-2.7Z" fill="currentColor" opacity=".22"/><path d="M3.5 8.2V6.8A2.3 2.3 0 0 1 5.8 4.5h10.4a2.3 2.3 0 0 1 2.3 2.3V8M3.5 8.2A2.2 2.2 0 0 1 5.7 6h12.6a2.2 2.2 0 0 1 2.2 2.2v9.6a2.2 2.2 0 0 1-2.2 2.2H5.7a2.2 2.2 0 0 1-2.2-2.2Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M14.8 11.2h5.7v4.4h-5.7a2.2 2.2 0 0 1 0-4.4Z" fill="currentColor" opacity=".32"/><path d="M14.8 11.2h5.7v4.4h-5.7a2.2 2.2 0 0 1 0-4.4Z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><circle cx="15.8" cy="13.4" r="1" fill="currentColor"/>',
  credit_card:
    '<rect x="2.8" y="5.4" width="18.4" height="13.2" rx="2.6" fill="currentColor" opacity=".2"/><rect x="2.8" y="5.4" width="18.4" height="13.2" rx="2.6" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M2.8 9.7h18.4" fill="none" stroke="currentColor" stroke-width="1.9"/><rect x="5.6" y="12.7" width="4.2" height="3.2" rx="0.9" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M15.4 12.9a2.6 2.6 0 0 1 0 3.4M17.6 11.7a4.4 4.4 0 0 1 0 5.8" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
  account_balance:
    '<path fill="currentColor" fill-rule="evenodd" d="M6.4 2.8h11.9a2.2 2.2 0 0 1 2.2 2.2v16.2H6.4a2.2 2.2 0 0 1-2.2-2.2V5a2.2 2.2 0 0 1 2.2-2.2Zm7.4 4.6a3.3 3.3 0 1 0 0 6.6 3.3 3.3 0 0 0 0-6.6ZM9.6 16.4v2.3h7.6v-2.3Z"/>',
  calendar_check:
    '<rect x="4" y="5.5" width="16" height="15" rx="2.6" fill="currentColor" opacity=".18"/><rect x="4" y="5.5" width="16" height="15" rx="2.6" fill="none" stroke="currentColor" stroke-width="1.85"/><path d="M4 10h16M8.5 3.5v3.2M15.5 3.5v3.2M9.2 14.8l2 2 3.8-3.8" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"/>',
  coin_in:
    '<circle cx="11.5" cy="12.5" r="7" fill="currentColor" opacity=".22"/><circle cx="11.5" cy="12.5" r="7" fill="none" stroke="currentColor" stroke-width="1.85"/><path d="M14.2 9.8 9.2 14.8M9.2 10.8v4h4" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"/>',
  swap_arrows:
    '<path d="M4.5 8.5h14.5m0 0-3.5-3.5M19 8.5 15.5 12" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/><path d="M19.5 15.5H5m0 0 3.5-3.5M5 15.5 8.5 19" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" opacity=".72"/>',
  add_circle:
    '<path fill="currentColor" fill-rule="evenodd" d="M12 2.5a9.5 9.5 0 1 1 0 19 9.5 9.5 0 0 1 0-19Zm-1.4 5.4v2.9H7.7v2.8h2.9v2.9h2.8v-2.9h2.9v-2.8h-2.9V7.9Z"/>',
  /* Outros = caixa com etiqueta (24/12/2026): legível em tamanho pequeno,
     no lugar das formas geométricas sem sentido do "category" */
  other_box:
    '<path d="M3.2 8.2 12 4l8.8 4.2v7.6L12 20l-8.8-4.2Z" fill="currentColor" opacity=".2"/><path d="M3.2 8.2 12 4l8.8 4.2v7.6L12 20l-8.8-4.2Z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="M3.2 8.2 12 12.4l8.8-4.2M12 12.4V20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="M14.6 13.4h4.4v3.6h-4.4a1.8 1.8 0 0 1 0-3.6Z" fill="currentColor"/><circle cx="15.7" cy="15.2" r=".75" fill="var(--surface-container, #fff)"/>',
  /* empréstimo = contrato com moeda saindo (concedido) / entrando (tomado) */
  loan_out:
    '<path d="M6 3.4h8.4L19 8v12.6H6Z" fill="currentColor" opacity=".18"/><path d="M6 3.4h8.4L19 8v12.6H6Z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="M14.4 3.4V8H19M8.8 11h5M8.8 14h3.4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><circle cx="16.6" cy="16.8" r="4.4" fill="currentColor"/><path d="M18.6 14.8 15.2 18.2m0-3.4v3.4h3.4" fill="none" stroke="var(--surface-container, #fff)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  loan_in:
    '<path d="M6 3.4h8.4L19 8v12.6H6Z" fill="currentColor" opacity=".18"/><path d="M6 3.4h8.4L19 8v12.6H6Z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="M14.4 3.4V8H19M8.8 11h5M8.8 14h3.4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><circle cx="16.6" cy="16.8" r="4.4" fill="currentColor"/><path d="M14.8 18.6l3.4-3.4m-3.4 0h3.4v3.4" fill="none" stroke="var(--surface-container, #fff)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  /* opção N aprovada pelo Sócrates (25/12/2026): Emprestar = nota de dinheiro,
     Empréstimos = pilha de moedas com seta subindo — valores, lucro, dinheiro ganho */
  banknote:
    '<rect x="2.5" y="6" width="19" height="12" rx="2" fill="currentColor" opacity=".2"/><rect x="2.5" y="6" width="19" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="1.9"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.9"/><circle cx="6" cy="9.5" r="1" fill="currentColor"/><circle cx="18" cy="14.5" r="1" fill="currentColor"/>',
  coin_stack:
    '<ellipse cx="10" cy="17" rx="6.5" ry="2.6" fill="currentColor" opacity=".22"/><path d="M3.5 17v-3.5c0 1.4 2.9 2.6 6.5 2.6s6.5-1.2 6.5-2.6V17c0 1.4-2.9 2.6-6.5 2.6S3.5 18.4 3.5 17Z" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round"/><ellipse cx="10" cy="13.5" rx="6.5" ry="2.6" fill="none" stroke="currentColor" stroke-width="1.85"/><path d="M15.6 8.4 20.4 3.6M16.4 3.6h4v4" fill="none" stroke="currentColor" stroke-width="1.95" stroke-linecap="round" stroke-linejoin="round"/>',
};
const duoSvg = (name, cls) =>
  '<svg class="' + (cls || "ic") + '" viewBox="0 0 24 24" aria-hidden="true">' + (DUO_SVGS[name] || "") + "</svg>";
/* white or near-black glyph, whichever reads better on the circle (lumOf: theme.js) */
const glyphOn = bg => {
  const L = lumOf(bg);
  return 1.05 / (L + 0.05) >= (L + 0.05) / (lumOf("#1b1b1f") + 0.05) ? "#ffffff" : "#1b1b1f";
};
const BANK_LOGOS = [
  {
    id: "nubank",
    name: "Nubank",
    col: "#820ad1",
    bg: "#ffffff",
    tile: false,
    aliases: ["nubank", "nu", "nu pagamentos", "roxinho"],
  },
  {
    id: "bradesco",
    name: "Bradesco",
    col: "#cc092f",
    bg: "#c4237f",
    tile: true,
    aliases: ["bradesco", "banco bradesco"],
  },
  { id: "itau", name: "Itaú", col: "#000066", bg: "#000066", tile: true, aliases: ["itau", "itau unibanco"] },
  { id: "bb", name: "Banco do Brasil", col: "#465eff", bg: "#fcfc30", tile: true, aliases: ["banco do brasil", "bb"] },
  { id: "caixa", name: "Caixa", col: "#0066b3", bg: "#0066b3", tile: true, aliases: ["caixa", "caixa economica"] },
  {
    id: "santander",
    name: "Santander",
    col: "#ec0000",
    bg: "#ffffff",
    tile: true,
    aliases: ["santander", "banco santander"],
  },
  { id: "inter", name: "Inter", col: "#ea7100", bg: "#ea7100", tile: true, aliases: ["inter", "banco inter"] },
  { id: "c6", name: "C6 Bank", col: "#242424", bg: "#ffffff", tile: false, aliases: ["c6", "c6 bank", "banco c6"] },
  { id: "picpay", name: "PicPay", col: "#11c76f", bg: "#11c76f", tile: true, aliases: ["picpay", "pic pay"] },
  {
    id: "mercadopago",
    name: "Mercado Pago",
    col: "#00bcff",
    bg: "#ffffff",
    tile: false,
    aliases: ["mercado pago", "mercadopago", "mp"],
  },
  {
    id: "recargapay",
    name: "RecargaPay",
    col: "#fd8832",
    bg: "#ffffff",
    tile: false,
    aliases: ["recargapay", "recarga pay"],
  },
  { id: "jota", name: "Jota", col: "#f5e240", bg: "#f5e240", tile: true, aliases: ["jota", "banco jota"] },
  { id: "bmg", name: "BMG", col: "#ff6a00", bg: "#ffffff", tile: false, aliases: ["bmg", "banco bmg"] },
  { id: "bv", name: "BV", col: "#2a78d6", bg: "#ffffff", tile: false, aliases: ["bv", "banco bv", "votorantim"] },
  { id: "pagbank", name: "PagBank", col: "#00a868", bg: "#dde05b", tile: true, aliases: ["pagbank", "pagseguro"] },
  { id: "neon", name: "Neon", col: "#008fff", bg: "#008fff", tile: true, aliases: ["neon", "neon pagamentos"] },
  { id: "pan", name: "Banco Pan", col: "#00bce7", bg: "#00bce7", tile: true, aliases: ["pan", "banco pan"] },
  { id: "btg", name: "BTG Pactual", col: "#195ab4", bg: "#195ab4", tile: true, aliases: ["btg", "btg pactual"] },
  { id: "sicredi", name: "Sicredi", col: "#3fa110", bg: "#ffffff", tile: true, aliases: ["sicredi"] },
  { id: "sicoob", name: "Sicoob", col: "#003641", bg: "#ffffff", tile: false, aliases: ["sicoob"] },
  { id: "stone", name: "Stone", col: "#00a868", bg: "#00a868", tile: true, aliases: ["stone", "stone pagamentos"] },
  {
    id: "99pay",
    name: "99Pay",
    col: "#f5c400",
    bg: "#ffcc00",
    tile: true,
    aliases: ["99pay", "99 pay", "pay99"],
  },
  {
    id: "infinitepay",
    name: "InfinitePay",
    col: "#171527",
    bg: "#171527",
    tile: true,
    aliases: ["infinitepay", "infinite pay", "cloudwalk"],
  },
  {
    id: "original",
    name: "Banco Original",
    col: "#00a859",
    bg: "#ffffff",
    tile: false,
    aliases: ["original", "banco original"],
  },
  {
    id: "amazonia",
    name: "Banco da Amazônia",
    col: "#008542",
    bg: "#ffffff",
    tile: false,
    aliases: ["amazonia", "banco da amazonia", "basa"],
  },
];
const BANK_LOGO_MAP = Object.fromEntries(BANK_LOGOS.map(b => ["bank:" + b.id, b]));
const bankLogo = key => (typeof key === "string" ? BANK_LOGO_MAP[key] || null : null);
function findBankBrand(...names) {
  for (const raw of names) {
    const norm = String(raw || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
    if (!norm) continue;
    const direct = BANK_LOGOS.find(b => b.id === norm || b.aliases.includes(norm));
    if (direct) return direct;
    const partial = BANK_LOGOS.find(b =>
      b.aliases.some(
        a => a.length >= 2 && (norm.startsWith(a + " ") || norm.endsWith(" " + a) || norm.includes(" " + a + " "))
      )
    );
    if (partial) return partial;
  }
  return null;
}
function emblem(o, cls, extra) {
  const b = o && o.i ? bankLogo(o.i) : null;
  if (b) {
    const c = (o && o.c) || b.col;
    return (
      '<span class="' +
      (cls ? cls + " " : "") +
      "emb bank-emb" +
      (b.tile ? "" : " pad") +
      '" style="background:' +
      b.bg +
      ";--ec:" +
      c +
      '"><img class="bank-img" src="img/banks/' +
      b.id +
      '.svg" alt="">' +
      (extra || "") +
      "</span>"
    );
  }
  const c = (o && o.c) || "#7a8190",
    fg = glyphOn(c),
    p = o && o.i && ICONS[o.i];
  /* Outros guardado com o ícone padrão antigo (category/add_circle) mostra a
     caixa com etiqueta; ícone escolhido pelo dono continua valendo */
  const duo =
    o && (o.id === "other" || o.id === "otherin") && (!o.i || o.i === "category" || o.i === "add_circle")
      ? "other_box"
      : o && o.i;
  if (duo && DUO_SVGS[duo]) {
    return (
      '<span class="' +
      (cls ? cls + " " : "") +
      'emb emb-duo" style="--ec:' +
      c +
      '">' +
      duoSvg(duo, "duo-svg") +
      (extra || "") +
      "</span>"
    );
  }
  return (
    '<span class="' +
    (cls ? cls + " " : "") +
    'emb" style="background:' +
    c +
    ";--ec:" +
    c +
    ";color:" +
    fg +
    '">' +
    (p
      ? '<svg viewBox="0 -960 960 960" aria-hidden="true"><path fill="currentColor" d="' + p[0] + '"/></svg>'
      : '<span class="emo">' + esc((o && o.e) || "•") + "</span>") +
    (extra || "") +
    "</span>"
  );
}
/* account types: the built-in five plus the user's own (S.types) */
const ctype = k => (S.types || []).find(t => t.id === k);
const typeName = k => (TYPES[k] ? T("type." + k) : (ctype(k) || {}).name || T("account.fallbackName"));
const typeIcon = k => TYPE_ICON[k] || (ctype(k) || {}).i || "account_balance_wallet";
const typeCol = k => TYPE_COL[k] || (ctype(k) || {}).c || "#5f7389";
const accEmb = a => {
  const brand = !a.i && !a.e ? findBankBrand(a.name) : null;
  return { i: a.i || (brand ? "bank:" + brand.id : a.e ? "" : typeIcon(a.type)), e: a.e, c: a.c || typeCol(a.type) };
};
/* an account's colour as the --acr custom property (r g b), for a tint of it (the Filters sheet's chips, the forms' picked account) */
const accVar = a => {
  const c = accEmb(a).c;
  /* a very light colour tints only half as strongly (--tint-k), so the text over it keeps AA on the dark surface */
  return ' style="--acr:' + hexRgb(c).join(" ") + (lumOf(c) > 0.6 ? ";--tint-k:0.5" : "") + '"';
};
/* a chip's leading emblem, with the check its picked state shows in place of the glyph (css .chip.lead) */
const chipEmb = o => emblem(o, "sm", ic("check"));
const typeChip = (k, sel) =>
  '<button class="chip lead" data-act="f-type" data-v="' +
  esc(k) +
  '" data-ctype="1" aria-pressed="' +
  (sel === k) +
  '">' +
  chipEmb({ i: typeIcon(k), c: typeCol(k) }) +
  '<span class="chn" dir="auto">' +
  esc(typeName(k)) +
  "</span></button>";
/* colours: hex codes the user typed are remembered and offered in every picker */
function normHex(v) {
  let h = String(v || "")
    .trim()
    .replace(/^#/, "")
    .toLowerCase();
  if (/^[0-9a-f]{3}$/.test(h))
    h = h
      .split("")
      .map(c => c + c)
      .join("");
  return /^[0-9a-f]{6}$/.test(h) ? "#" + h : null;
}
/* a colour's name: the palette's own, else from its hue and lightness ("Dark blue") */
function colName(x) {
  if (COL_NAMES[x]) return T("color." + COL_NAMES[x]);
  const [r, g, b] = hexRgb(x).map(v => v / 255),
    max = Math.max(r, g, b),
    min = Math.min(r, g, b),
    l = (max + min) / 2,
    d = max - min;
  const shade = l < 0.3 ? "Dark" : l > 0.7 ? "Light" : "";
  if (d < 0.12) return T(l < 0.15 ? "color.black" : l > 0.9 ? "color.white" : "color.grey" + shade);
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  const hue = [
    [15, "red"],
    [45, "orange"],
    [70, "yellow"],
    [160, "green"],
    [200, "teal"],
    [255, "blue"],
    [290, "purple"],
    [335, "pink"],
    [360, "red"],
  ].find(x2 => h < +x2[0])[1];
  return T("color." + hue + shade);
}
const colDot = (x, sel) =>
  '<button class="dot" data-act="f-col" data-v="' +
  x +
  '" style="background-color:' +
  x +
  '" aria-pressed="' +
  (x === sel) +
  '" aria-label="' +
  esc(colName(x)) +
  '"></button>';
const LOAN_EMB = { borrow: { i: "credit_card", c: "#6a3fb5" }, lend: { i: "banknote", c: "#15a06f" } };
const XFER_EMB = { i: "swap_horiz", c: "#5f7389" }; // a transfer, and a transfer's fee
/* search: every word must match the start of a word in the name or tags; whole-word matches rank first */
function iconSearch(q) {
  const words = q
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter(Boolean),
    bankKeys = BANK_LOGOS.map(b => "bank:" + b.id),
    names = bankKeys.concat(Object.keys(ICONS));
  if (!words.length) return names;
  const scored = [];
  names.forEach((n, idx) => {
    const b = bankLogo(n);
    const hay = b
      ? (b.id + " " + b.name + " " + b.aliases.join(" ") + " banco bank")
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
      : n.replace(/_/g, " ") + " " + ICONS[n][1];
    const toks = hay.toLowerCase().split(/\s+/);
    let s = 0;
    for (const w of words) {
      let best = 0;
      for (const t of toks) {
        if (t === w) {
          best = 3;
          break;
        }
        if (t.startsWith(w)) best = Math.max(best, 1);
      }
      if (!best) return;
      s += best;
    }
    scored.push([s, idx, n]);
  });
  return scored.sort((a, b) => b[0] - a[0] || a[1] - b[1]).map(x => x[2]);
}
let ICPICK = null;
function iconPicker(cur, color, onPick) {
  openSheet2(
    T("icon.title"),
    '<div class="qbar"><input id="ic-q" type="search" placeholder="' +
      TH("icon.search") +
      '" autocomplete="off" aria-label="' +
      TH("icon.searchLabel") +
      '"></div>' +
      '<div id="iclist" class="icgrid"></div><div id="ic-emo-box" hidden><label class="field"><span>' +
      TH("icon.emoji") +
      '</span><input id="ic-emo" maxlength="8" style="width:110px;text-align:center;font-size:1.5rem"></label><div class="gap"></div><button class="btn" data-act="ic-emo-ok">' +
      TH("icon.useEmoji") +
      "</button></div>" +
      '<button class="btn text" data-act="ic-emoji" style="margin:8px auto 0;width:auto">' +
      TH("icon.emojiInstead") +
      "</button>"
  );
  ICPICK = { cur, color, onPick };
  icList("");
}
function icList(q) {
  const box = $("#iclist");
  if (!box || !ICPICK) return;
  const res = iconSearch(q);
  box.innerHTML = res.length
    ? res
        .map(n => {
          const b = bankLogo(n);
          return (
            '<button class="icbtn" data-act="ic-pick" data-v="' +
            n +
            '" aria-pressed="' +
            (n === ICPICK.cur) +
            '" aria-label="' +
            esc(b ? b.name : n.replace(/_/g, " ")) +
            '">' +
            emblem({ i: n, c: b ? b.col : ICPICK.color }) +
            "</button>"
          );
        })
        .join("")
    : '<div class="empty" style="grid-column:1/-1">' + TH("icon.none", { query: q }) + "</div>";
}
/* form part shared by category / account / asset editors: big preview (tap to change) + colour swatches */
function emblemEditor(o) {
  return (
    /* the whole emblem is the button: a dark veil with a white pen says it can be changed */
    '<div class="embedit"><button class="cprevbtn" data-act="f-icon" aria-label="' +
    TH("icon.change") +
    '"><span id="f-cprev">' +
    emblem(o, "cprev") +
    "</span>" +
    ic("edit") +
    "</button></div>" +
    '<div class="lbl">' +
    TH("color.label") +
    '</div><div class="dots" id="f-dots">' +
    dotList(String(o.c || "").toLowerCase())
      .map(x => colDot(x, String(o.c || "").toLowerCase()))
      .join("") +
    '<button class="dot addnew" data-act="col-new" aria-label="' +
    TH("color.add") +
    '">' +
    ic("add") +
    "</button></div>"
  );
}
const dotList = cur => {
  const hid = S.settings.hiddenCols || [];
  const l = PALETTE.filter(c => !hid.includes(c)).concat(
    (S.settings.customCols || []).filter(c => !PALETTE.includes(c))
  );
  if (/^#[0-9a-f]{6}$/.test(cur) && !l.includes(cur)) l.push(cur);
  return l;
};
const prevUpd = () => {
  const el = $("#f-cprev");
  if (el && F) el.innerHTML = emblem({ i: F.i, e: F.e, c: F.col }, "cprev");
};
function typeDialog() {
  miniDialog(
    T("type.new"),
    '<label class="field"><span>' +
      TH("common.name") +
      '</span><input id="nt-name" maxlength="20" placeholder="' +
      TH("type.example") +
      '" autocomplete="off"></label><p class="hint" id="nt-err"></p>',
    "nt-add",
    T("common.add")
  );
  setTimeout(() => {
    const el = $("#nt-name");
    if (el) el.focus();
  }, 60);
}
function pickType(v) {
  if (!F || F.kind !== "accf") return;
  F.type = v;
  setPressed("f-type", v);
  if (!F.iSet) {
    F.i = typeIcon(v);
    F.e = "";
  }
  if (!F.cSet) {
    F.col = typeCol(v);
    setPressed("f-col", F.col);
  }
  prevUpd();
}
function addType() {
  const el = $("#nt-name");
  if (!el) return;
  const name = el.value.trim().replace(/\s+/g, " ");
  if (!name) {
    fieldError(el, T("common.nameIt"));
    return;
  }
  const same = Object.keys(TYPES)
    .concat(S.types.map(t => t.id))
    .find(k => [typeName(k), TYPES[k]].some(n => n && n.toLocaleLowerCase(LOC.ui) === name.toLocaleLowerCase(LOC.ui))); // English too
  closePop();
  if (same) {
    if ((S.settings.hiddenTypes || []).includes(same)) {
      S.settings.hiddenTypes = S.settings.hiddenTypes.filter(k => k !== same);
      save();
    }
    if (!$('#sheet .chip[data-act="f-type"][data-v="' + same + '"]')) {
      const add = $("#sheet .chip.addnew");
      if (add) add.insertAdjacentHTML("beforebegin", typeChip(same, ""));
    }
    pickType(same);
    return;
  }
  const used = new Set(Object.values(TYPE_COL).concat(S.types.map(t => t.c)));
  const t = { id: "t" + newId(), name, i: "account_balance_wallet", c: PALETTE.find(c => !used.has(c)) || "#5f7389" };
  S.types.push(t);
  save();
  const add = $("#sheet .chip.addnew");
  if (add) add.insertAdjacentHTML("beforebegin", typeChip(t.id, ""));
  pickType(t.id);
}
/* hold a colour dot: it leaves every picker (things already in that colour keep it; typing its hex brings it back) */
function removeColour(c) {
  askDialog(T("color.remove.title"), T("color.remove.body"), T("common.remove"), () => {
    if (PALETTE.includes(c)) {
      S.settings.hiddenCols = (S.settings.hiddenCols || []).filter(x => x !== c).concat(c);
    } else S.settings.customCols = (S.settings.customCols || []).filter(x => x !== c);
    save();
    const d = $('#f-dots .dot[data-v="' + c + '"]');
    if (d && !(F && F.col === c)) d.remove();
    snack(T("color.removed"));
  });
}
function removeType(id) {
  const name = typeName(id),
    n = S.accounts.filter(a => a.type === id).length;
  if (!TYPES[id] && !ctype(id)) return;
  if (n) {
    snack(T("type.inUse", { name, count: n }));
    return;
  }
  askDialog(T("type.remove.title", { name }), T("type.remove.body"), T("common.remove"), () => {
    if (TYPES[id]) S.settings.hiddenTypes = (S.settings.hiddenTypes || []).filter(k => k !== id).concat(id);
    else S.types = S.types.filter(x => x.id !== id);
    save();
    const chip = $('#sheet .chip[data-act="f-type"][data-v="' + id + '"]');
    if (chip) chip.remove();
    if (F && F.kind === "accf" && F.type === id) pickType(firstType());
    snack(T("type.removed"));
  });
}
const visTypes = keep =>
  Object.keys(TYPES)
    .filter(k => !(S.settings.hiddenTypes || []).includes(k) || k === keep)
    .concat(S.types.map(t => t.id));
const firstType = () => visTypes()[0] || "bank";
function hexDialog() {
  if (!F) return;
  miniDialog(
    T("color.own"),
    '<div style="display:flex;align-items:center;gap:14px;margin-top:10px"><span id="hx-prev">' +
      emblem({ i: F.i, e: F.e, c: F.col }, "cprev") +
      "</span>" +
      '<label class="field" style="flex:1;margin:0"><span>' +
      TH("color.hex") +
      '</span><input id="hx-in" maxlength="7" placeholder="#1E88E5" autocomplete="off" autocapitalize="off" spellcheck="false" value="' +
      esc(F.col || "") +
      '"></label></div>' +
      '<p class="hint" id="hx-err"></p>',
    "hx-ok",
    T("color.use")
  );
  setTimeout(() => {
    const el = $("#hx-in");
    if (el) {
      el.focus();
      el.select();
    }
  }, 60);
}
function hexPreview() {
  const c = normHex($("#hx-in").value);
  if (c) $("#hx-prev").innerHTML = emblem({ i: F.i, e: F.e, c }, "cprev");
  $("#hx-err").textContent = "";
}
function useHex() {
  const c = normHex($("#hx-in") && $("#hx-in").value);
  if (!c) {
    fieldError($("#hx-in"), T("color.hexHint", { example: "#1E88E5" }));
    return;
  }
  closePop();
  if (!F) return;
  if (!PALETTE.includes(c)) {
    S.settings.customCols = [c].concat((S.settings.customCols || []).filter(x => x !== c)).slice(0, 6);
    save();
  } else if ((S.settings.hiddenCols || []).includes(c)) {
    S.settings.hiddenCols = S.settings.hiddenCols.filter(x => x !== c);
    save();
  }
  const dots = $("#f-dots");
  if (dots && !dots.querySelector('[data-v="' + c + '"]'))
    dots.querySelector(".addnew").insertAdjacentHTML("beforebegin", colDot(c, ""));
  F.col = c;
  F.cSet = true;
  setPressed("f-col", c);
  prevUpd();
}
