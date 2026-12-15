/*
 * cf-collect.js — Cobrança rápida do contrato CapitalFlow (14/12/2026): WhatsApp com mensagem
 * pronta, copiar link do portal e comprovante simples em texto. Nada aqui movimenta dinheiro nem
 * chama RPC: só lê o cache do sync (sc_cf_clients + sc_cf_meta_v3) e o motor de paridade
 * (loanInfo/cf-engine). A mensagem e o comprovante são pt-BR fixos, como os textos das telas
 * CapitalFlow do SimpleCapital (prazo extra, receber) e o hub de mensagens do CapitalFlow; os
 * rótulos da tela são i18n (capitalflow.collect* nos 9 catálogos).
 *
 * Link do portal: mesmo formato do CapitalFlow (utils/portalLink.ts +
 * utils/publicAppUrl.ts): https://capflow.pages.dev/?portal=<portal_token>&portal_code=<shortcode>.
 * O domínio é o DEFAULT_PUBLIC_APP_ORIGIN de lá; se a build do CapitalFlow usar
 * VITE_PUBLIC_APP_ORIGIN diferente, este link precisa acompanhar. Sem token/shortcode no cache a
 * ação fica desabilitada — gerar token é escrita no contrato e fica fora desta rodada (o
 * CapitalFlow gera ao copiar; aqui, sincronizar depois de gerar lá, ou contrato novo criado aqui
 * já nasce com token/shortcode).
 *
 * Prazo extra vigente: a cobrança de atraso é suprimida (regra do prazo extra: só para de
 * alertar/cobrar até a data). O botão continua disponível, mas a mensagem é neutra — lembra o
 * prazo combinado e o saldo, sem "vencida/atraso/dias" — e a ficha avisa isso. Congelado: o
 * valor citado é o restante da condição, não o saldo com encargos correndo.
 *
 * wa.me é navegação externa, não fetch: window.open como o apoio InfinitePay; no Android o
 * shouldOverrideUrlLoading do MainActivity manda https fora do host do app para ACTION_VIEW
 * (WhatsApp/navegador). A CSP não muda (connect-src não cobre navegação).
 */
"use strict";

const CF_PORTAL_ORIGIN = "https://capflow.pages.dev";

/* telefone p/ wa.me: só dígitos, com DDI 55 quando vier nacional (10-11 dígitos, como o
   CapitalFlow prefixa). Fora disso devolve "" — número inventado/adivinhado nunca. */
function cfWaPhone(raw) {
  const text = String(raw || "").trim();
  if (text.startsWith("+") && !text.startsWith("+55")) return ""; // internacional não-BR: não adivinhar
  const digits = text.replace(/\D/g, "");
  if (digits.length === 10 || digits.length === 11) return "55" + digits;
  if ((digits.length === 12 || digits.length === 13) && digits.startsWith("55")) return digits;
  return "";
}
function cfPortalUrl(contract) {
  const token = String((contract && (contract.portalToken || contract.portal_token)) || "").trim();
  const code = String((contract && (contract.portalShortcode || contract.portal_shortcode)) || "").trim();
  if (!token || !code) return "";
  return CF_PORTAL_ORIGIN + "/?portal=" + encodeURIComponent(token) + "&portal_code=" + encodeURIComponent(code);
}
/* "R$ 1.234,56" fixo pt-BR p/ mensagem/comprovante (money() segue o idioma/moeda da tela) */
function cfBrl(v) {
  const n = cfRound2(Number(v || 0));
  const parts = Math.abs(n).toFixed(2).split(".");
  return (n < 0 ? "-" : "") + "R$ " + parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ".") + "," + parts[1];
}
const cfBrDate = isoDate =>
  /^\d{4}-\d{2}-\d{2}$/.test(String(isoDate || ""))
    ? String(isoDate).slice(8, 10) + "/" + String(isoDate).slice(5, 7) + "/" + String(isoDate).slice(0, 4)
    : "";
function cfGreeting() {
  let hour = new Date().getHours();
  try {
    hour = Number(
      new Intl.DateTimeFormat("en-GB", { timeZone: "America/Manaus", hour: "2-digit", hour12: false }).format(
        new Date()
      )
    );
  } catch (e) {
    /* hora do aparelho serve */
  }
  return hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite";
}

/* tudo que a cobrança precisa de um empréstimo sincronizado, ou null se não for cf-loan-*.
   Telefone: clientes.phone do cache (select=* já traz) e, como reserva, contratos.debtor_phone
   cacheado em sbNormContract. Valores: motor de paridade via loanInfo (dueAmt/left/daysLate). */
function cfCollectData(loanId) {
  const l = typeof loan === "function" ? loan(loanId) : null;
  if (!l || !String(l.id).startsWith("cf-loan-")) return null;
  const cfId = String(l.id).slice("cf-loan-".length);
  const meta = typeof cfLoadMeta === "function" ? cfLoadMeta() : null;
  const contract = (meta && meta.contracts.get(cfId)) || null;
  const client =
    contract && contract.clientId
      ? (typeof sbLoadClients === "function" ? sbLoadClients() : []).find(c => c && c.id === contract.clientId) || null
      : null;
  const info = loanInfo(l);
  const et = info.extraTerm;
  return {
    loan: l,
    info,
    cfId,
    contract,
    person: String(l.person || (client && client.name) || "Cliente").trim(),
    phone: cfWaPhone((client && client.phone) || (contract && contract.debtorPhone) || ""),
    portalUrl: cfPortalUrl(contract),
    extraActive: !!info.extraActive,
    extraUntil: et ? et.until : "",
    frozenRemaining: et && et.freeze ? (et.remaining !== null ? et.remaining : et.frozenAmount) : null,
  };
}

/* mensagem pronta (pt-BR), espelhando os modelos REMINDER/LATE do hub do CapitalFlow */
function cfCollectMessage(d) {
  const first = d.person.split(/\s+/).filter(Boolean)[0] || "Cliente";
  const greet = cfGreeting();
  const access = d.portalUrl
    ? "\n\n🔒 *Acesso Seguro ao Portal:*\n" + d.portalUrl + "\n\n(Clique no link para ver detalhes e comprovantes)"
    : "";
  const i = d.info;
  if (d.extraActive) {
    /* prazo extra vigente: mensagem neutra, sem cobrança de atraso */
    const amount = d.frozenRemaining !== null && d.frozenRemaining !== undefined ? d.frozenRemaining : i.left;
    return (
      "*" +
      greet +
      ", " +
      first +
      "!* Tudo certo?\n\n" +
      "Passando para lembrar do nosso combinado: prazo extra até *" +
      cfBrDate(d.extraUntil) +
      "* para regularizar o saldo de *" +
      cfBrl(amount) +
      "* do seu contrato." +
      (d.portalUrl ? "\nVocê pode acompanhar pelo portal abaixo ou responder esta mensagem." : "") +
      access
    );
  }
  const dueAmt = i.dueAmt > 0 ? i.dueAmt : i.left;
  const due = cfBrDate(i.nextDue);
  const totalLine = i.left > dueAmt + 0.005 ? "\nSaldo total do contrato hoje: *" + cfBrl(i.left) + "*." : "";
  if (i.daysLate > 0 && due) {
    return (
      "*" +
      greet +
      ", " +
      first +
      ".*\n\n" +
      "A parcela vencida em *" +
      due +
      " (há " +
      i.daysLate +
      (i.daysLate === 1 ? " dia" : " dias") +
      ")*, com valor atualizado de *" +
      cfBrl(dueAmt) +
      "*, permanece em aberto." +
      totalLine +
      "\nPrecisamos do seu retorno para regularização. Você pode pagar pelo portal abaixo ou responder esta mensagem para conversar." +
      access
    );
  }
  return (
    "*" +
    greet +
    ", " +
    first +
    "!* Tudo certo?\n\n" +
    "Lembrete amigo: sua parcela de *" +
    cfBrl(dueAmt) +
    "*" +
    (due ? (i.nextDue === todayManaus() ? " vence *hoje (" + due + ")*" : " vence *" + due + "*") : " está em aberto") +
    "." +
    totalLine +
    (d.portalUrl ? "\nPara facilitar, você pode pegar o código PIX ou enviar o comprovante direto pelo portal." : "") +
    access
  );
}
const cfCollectWaUrl = d =>
  d && d.phone ? "https://wa.me/" + d.phone + "?text=" + encodeURIComponent(cfCollectMessage(d)) : "";

/* card na ficha do empréstimo (loans.js): só contrato CapitalFlow em aberto */
function cfCollectCardHtml(l, i) {
  if (!String(l.id).startsWith("cf-loan-") || !i.open) return "";
  const d = cfCollectData(l.id);
  if (!d) return "";
  const reason = text => '<p class="muted small" style="margin:6px 0 0">' + esc(text) + "</p>";
  let h = '<div class="card out"><h3>' + TH("capitalflow.collectTitle") + "</h3>";
  if (d.extraActive)
    h +=
      '<p class="muted small" style="margin:0 0 10px">' +
      esc(T("capitalflow.collectExtraNote", { date: cfBrDate(d.extraUntil) })) +
      "</p>";
  h +=
    '<button class="btn" data-act="cf-collect-wa" data-v="' +
    l.id +
    '"' +
    (d.phone ? "" : " disabled") +
    ">" +
    TH("capitalflow.collectWhats") +
    "</button>";
  if (!d.phone) h += reason(T("capitalflow.collectNoPhone"));
  h +=
    '<div class="gap"></div><button class="btn tonal" data-act="cf-collect-portal" data-v="' +
    l.id +
    '"' +
    (d.portalUrl ? "" : " disabled") +
    ">" +
    TH("capitalflow.collectPortal") +
    "</button>";
  if (!d.portalUrl) h += reason(T("capitalflow.collectNoPortal"));
  const receipt = cfLastReceipt(d);
  h +=
    '<div class="gap"></div><button class="btn tonal" data-act="cf-collect-receipt" data-v="' +
    l.id +
    '"' +
    (receipt ? "" : " disabled") +
    ">" +
    TH("capitalflow.collectReceipt") +
    "</button>";
  if (!receipt) h += reason(T("capitalflow.collectNoReceipt"));
  return h + "</div>";
}

function cfCollectWhats(loanId) {
  const d = cfCollectData(loanId);
  const url = cfCollectWaUrl(d);
  if (!url) {
    snack(T("capitalflow.collectNoPhone"));
    return;
  }
  window.open(url, "_blank", "noopener");
}

/* copiar com o mesmo fallback manual das conexões com IA: clipboard recusou, mostra p/ copiar */
async function cfCopyText(text, okMsg) {
  try {
    if (!navigator.clipboard || !navigator.clipboard.writeText) throw new Error("no clipboard");
    await navigator.clipboard.writeText(text);
    snack(okMsg);
    return true;
  } catch (e) {
    const area = $("#cf-receipt-text");
    if (area) {
      area.focus();
      area.select();
    }
    snack(T("capitalflow.collectCopyFail"));
    return false;
  }
}
function cfCollectPortal(loanId) {
  const d = cfCollectData(loanId);
  if (!d || !d.portalUrl) {
    snack(T("capitalflow.collectNoPortal"));
    return;
  }
  cfCopyText(d.portalUrl, T("capitalflow.collectPortalCopied"));
}

/* comprovante simples em texto (pt-BR): cliente, contrato, valor, data, saldo restante */
function cfReceiptText(d, amount, dateIso, remaining) {
  const lines = [
    "*Comprovante de recebimento*",
    "",
    "Cliente: " + d.person,
    "Contrato: " + d.cfId.slice(0, 8),
    "Valor recebido: " + cfBrl(amount),
    "Data: " + (cfBrDate(dateIso) || cfBrDate(todayManaus())),
    remaining > 0.005 ? "Saldo restante: " + cfBrl(remaining) : "Saldo restante: " + cfBrl(0) + " (contrato quitado)",
  ];
  if (d.portalUrl) lines.push("", "Portal do cliente: " + d.portalUrl);
  return lines.join("\n");
}
/* último recebimento conhecido da ficha: parcela com lastPaymentDate mais recente no cache
   (valor pago acumulado dela). Sem data/valor no cache, null — comprovante não inventa dado. */
function cfLastReceipt(d) {
  const meta = typeof cfLoadMeta === "function" ? cfLoadMeta() : null;
  const insts = (meta && meta.installmentsByLoan.get(d.cfId)) || [];
  let best = /** @type {any} */ (null);
  insts.forEach(inst => {
    const date = String(inst.lastPaymentDate || "").slice(0, 10);
    const amount = Number(inst.paidTotal || 0);
    if (/^\d{4}-\d{2}-\d{2}$/.test(date) && amount > 0 && (!best || date > best.date)) best = { date, amount };
  });
  return best ? { amount: cfRound2(best.amount), date: best.date, remaining: d.info.left } : null;
}

let CF_RECEIPT = null; // {loanId, text} da folha aberta; fechar a folha descarta
/* data: snapshot de antes do recebimento — quitar remove o empréstimo da lista no pull */
function cfOpenReceiptSheet(loanId, receipt, note, data) {
  const d = data || cfCollectData(loanId);
  if (!d || !receipt) return;
  CF_RECEIPT = { loanId, text: cfReceiptText(d, receipt.amount, receipt.date, receipt.remaining) };
  showSheet(
    "#sheet",
    "sheet",
    "sheet-bg",
    "close",
    T("capitalflow.collectReceiptTitle"),
    (note ? '<p class="muted small" style="margin:0 0 10px">' + esc(note) + "</p>" : "") +
      '<label class="field"><span>' +
      TH("capitalflow.collectReceiptTitle") +
      '</span><textarea id="cf-receipt-text" class="ai-prompt" readonly autocomplete="off" spellcheck="false">' +
      esc(CF_RECEIPT.text) +
      '</textarea></label><button class="btn" data-act="cf-receipt-copy">' +
      TH("capitalflow.collectCopy") +
      '</button><div class="gap"></div><button class="btn tonal" data-act="cf-receipt-share">' +
      TH("capitalflow.collectShare") +
      "</button>" +
      (d.phone
        ? '<div class="gap"></div><button class="btn tonal" data-act="cf-receipt-wa">' +
          TH("capitalflow.collectReceiptWhats") +
          "</button>"
        : "")
  );
}
function cfCollectReceipt(loanId) {
  const d = cfCollectData(loanId);
  const receipt = d && cfLastReceipt(d);
  if (!receipt) {
    snack(T("capitalflow.collectNoReceipt"));
    return;
  }
  cfOpenReceiptSheet(loanId, receipt, "");
}
function cfReceiptCopy() {
  if (CF_RECEIPT) cfCopyText(CF_RECEIPT.text, T("capitalflow.collectCopied"));
}
async function cfReceiptShare() {
  if (!CF_RECEIPT) return;
  if (navigator.share) {
    try {
      await navigator.share({ text: CF_RECEIPT.text });
      return;
    } catch (e) {
      if (e && e.name === "AbortError") return; // usuário cancelou o compartilhamento
    }
  }
  cfCopyText(CF_RECEIPT.text, T("capitalflow.collectCopied"));
}
function cfReceiptWhats() {
  if (!CF_RECEIPT) return;
  const d = cfCollectData(CF_RECEIPT.loanId);
  if (!d || !d.phone) {
    snack(T("capitalflow.collectNoPhone"));
    return;
  }
  window.open("https://wa.me/" + d.phone + "?text=" + encodeURIComponent(CF_RECEIPT.text), "_blank", "noopener");
}
