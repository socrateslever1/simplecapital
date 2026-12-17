/*
 * emblems.js — Emblems (a Material Symbols glyph from icons.js on a filled colour circle, emoji as a fallback), the colour
 * palette and custom colours, account types (built-in and the user's own) and the icon picker.
 */
"use strict";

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
const CUSTOM_CAT_ICONS = {
  shopping_cart: "#15a06f",
  restaurant: "#c98500",
  directions_bus: "#0a91b8",
  home: "#7c9a0d",
  receipt_long: "#a646c9",
  shopping_bag: "#e0578c",
  school: "#4b5fd6",
  medication: "#e0504f",
  movie: "#2a78d6",
  family_restroom: "#df5f2b",
  category: "#b0671f",
};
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
  const artCol = o && o.i && CUSTOM_CAT_ICONS[o.i];
  if (artCol && String(c).toLowerCase() === artCol) {
    return (
      '<span class="' +
      (cls ? cls + " " : "") +
      'emb cat-art" style="background:transparent;--ec:' +
      c +
      ";color:" +
      fg +
      '"><img class="cat-art-img" src="img/cats/' +
      o.i +
      '.png" alt="" decoding="async">' +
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
const LOAN_EMB = { borrow: { i: "handshake", c: "#6a3fb5" }, lend: { i: "volunteer_activism", c: "#0288d1" } };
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
    $("#nt-err").textContent = T("common.nameIt");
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
    $("#hx-err").textContent = T("color.hexHint", { example: "#1E88E5" });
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
