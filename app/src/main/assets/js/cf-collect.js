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
 * valor citado é o restante da condição (remaining), nunca o saldo com encargos correndo; sem
 * remaining no cache, o valor da concessão (frozenAmount) só entra rotulado como concessão —
 * após pagamento parcial ele superestima o saldo — e sem nenhum dos dois a mensagem não cita
 * valor. Sem congelar, os encargos seguem correndo por regra e o saldo citado é o do motor.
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
  if (!Number.isFinite(hour)) hour = new Date().getHours();
  hour %= 24; // hourCycle h24 devolve 24 à meia-noite em alguns motores: 24h é 0h, "Bom dia"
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
  const openRows = (info.cf && info.cf.openRows) || null;
  return {
    loan: l,
    info,
    cfId,
    contract,
    /* clientId is authoritative. l.person is a local presentation snapshot and
       may belong to an older sync (or to a contract before it was unified). */
    person: String((client && client.name) || l.person || "Cliente").trim(),
    /* telefone inválido em clientes.phone não bloqueia a reserva válida de debtor_phone:
       valida cada fonte, na ordem, e usa a primeira que serve p/ wa.me */
    phone: cfWaPhone(client && client.phone) || cfWaPhone(contract && contract.debtorPhone),
    portalUrl: cfPortalUrl(contract),
    extraActive: !!info.extraActive,
    extraUntil: et ? et.until : "",
    extraFreeze: !!(et && et.freeze),
    /* remaining é o saldo congelado de hoje; frozenAmount é só o snapshot da concessão
       (superestima após parcial) — os dois separados p/ a mensagem não confundir */
    frozenRemaining: et && et.freeze ? et.remaining : null,
    frozenAmount: et && et.freeze ? et.frozenAmount : null,
    agreementActive: !!(info.cf && info.cf.agreementActive),
    /* parcelas que o dueAmt soma até hoje (null sem resumo do motor: texto no plural) */
    overdueCount: openRows
      ? openRows.filter(r => r.due && r.due <= todayManaus() && r.debt && r.debt.total > 0.005).length
      : null,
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
    /* prazo extra vigente: mensagem neutra, sem cobrança de atraso. Congelado nunca cita
       i.left (encargos correndo furam o congelamento): remaining quando houver; sem ele, o
       valor da concessão rotulado como concessão (parcial já pago abate, então não é o saldo
       de hoje); sem nenhum, nenhum valor — saldo congelado que não se conhece não se afirma. */
    let balance;
    if (!d.extraFreeze) balance = "o saldo de *" + cfBrl(i.left) + "* do seu contrato";
    else if (d.frozenRemaining !== null && d.frozenRemaining !== undefined)
      balance = "o saldo congelado restante de *" + cfBrl(d.frozenRemaining) + "* do seu contrato";
    else if (d.frozenAmount !== null && d.frozenAmount !== undefined)
      balance =
        "o saldo do seu contrato, congelado em *" +
        cfBrl(d.frozenAmount) +
        "* na concessão do prazo (pagamentos parciais já feitos abatem desse valor)";
    else balance = "o saldo congelado do seu contrato";
    return (
      "*" +
      greet +
      ", " +
      first +
      "!* Tudo certo?\n\n" +
      "Passando para lembrar do nosso combinado: prazo extra até *" +
      cfBrDate(d.extraUntil) +
      "* para regularizar " +
      balance +
      "." +
      (d.portalUrl ? "\nVocê pode acompanhar pelo portal abaixo ou responder esta mensagem." : "") +
      access
    );
  }
  const dueAmt = i.dueAmt > 0 ? i.dueAmt : i.left;
  const due = cfBrDate(i.nextDue);
  const totalLine = i.left > dueAmt + 0.005 ? "\nSaldo total do contrato hoje: *" + cfBrl(i.left) + "*." : "";
  if (i.daysLate > 0 && due) {
    /* dueAmt soma TODAS as parcelas vencidas até hoje: com mais de uma (ou sem a contagem do
       motor), o texto é "parcelas vencidas desde <a mais antiga>", não uma parcela só */
    const single = d.overdueCount === 1;
    return (
      "*" +
      greet +
      ", " +
      first +
      ".*\n\n" +
      (single ? "A parcela vencida em *" : "As parcelas vencidas desde *") +
      due +
      " (há " +
      i.daysLate +
      (i.daysLate === 1 ? " dia" : " dias") +
      ")*, com valor atualizado de *" +
      cfBrl(dueAmt) +
      (single ? "*, permanece em aberto." : "*, permanecem em aberto.") +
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
  if (!receipt)
    h += reason(T(d.agreementActive ? "capitalflow.collectReceiptAgreementNote" : "capitalflow.collectNoReceipt"));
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

/* comprovante simples em texto (pt-BR): cliente, contrato, valor, data, saldo restante.
   accumulated (comprovante da ficha): o valor é o acumulado pago na parcela até a data, pode
   somar mais de um pagamento — rotulado como tal p/ não parecer um recebimento único. */
function cfReceiptText(d, amount, dateIso, remaining, accumulated) {
  const lines = [
    "*Comprovante de recebimento*",
    "",
    "Cliente: " + d.person,
    "Contrato: " + d.cfId.slice(0, 8),
    (accumulated ? "Valor recebido acumulado nesta parcela: " : "Valor recebido: ") + cfBrl(amount),
    "Data: " + (cfBrDate(dateIso) || cfBrDate(todayManaus())),
    remaining > 0.005 ? "Saldo restante: " + cfBrl(remaining) : "Saldo restante: " + cfBrl(0) + " (contrato quitado)",
  ];
  if (d.portalUrl) lines.push("", "Portal do cliente: " + d.portalUrl);
  return lines.join("\n");
}
/* último recebimento conhecido da ficha: parcela com lastPaymentDate mais recente no cache
   (valor pago ACUMULADO dela, accumulated:true). Sem data/valor no cache, null — comprovante
   não inventa dado. Acordo ativo: null sempre — o cronograma que vale é o do acordo, cujas
   parcelas o cache guarda sem data de pagamento, e o das parcelas originais nem é cacheado;
   misturar os dois geraria comprovante do cronograma errado (a ficha avisa onde ele fica). */
function cfLastReceipt(d) {
  if (d.agreementActive) return null;
  const meta = typeof cfLoadMeta === "function" ? cfLoadMeta() : null;
  const insts = (meta && meta.installmentsByLoan.get(d.cfId)) || [];
  let best = /** @type {any} */ (null);
  insts.forEach(inst => {
    const date = String(inst.lastPaymentDate || "").slice(0, 10);
    const amount = Number(inst.paidTotal || 0);
    if (/^\d{4}-\d{2}-\d{2}$/.test(date) && amount > 0 && (!best || date > best.date)) best = { date, amount };
  });
  return best ? { amount: cfRound2(best.amount), date: best.date, remaining: d.info.left, accumulated: true } : null;
}

let CF_RECEIPT = null; // {loanId, text, phone} da folha aberta; logout descarta (cfClearReceipt)
/* descarta o comprovante em memória (texto com link do portal + telefone): sbClearLocalData */
function cfClearReceipt() {
  CF_RECEIPT = null;
}
/* data: snapshot de antes do recebimento — quitar remove o empréstimo da lista no pull, e o
   telefone vai junto no CF_RECEIPT: re-derivar cfCollectData depois da quitação devolve null
   e o botão de WhatsApp nasceria morto mesmo com telefone válido no snapshot */
function cfOpenReceiptSheet(loanId, receipt, note, data) {
  const d = data || cfCollectData(loanId);
  if (!d || !receipt) return;
  CF_RECEIPT = {
    loanId,
    phone: d.phone || "",
    text: cfReceiptText(d, receipt.amount, receipt.date, receipt.remaining, receipt.accumulated),
  };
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
  cfOpenReceiptSheet(loanId, receipt, T("capitalflow.collectReceiptAccumNote"), d);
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
  /* telefone do snapshot da abertura, não re-derivado: pós-quitação o empréstimo some no pull
     e cfCollectData devolve null (botão morto com telefone válido na folha) */
  if (!CF_RECEIPT.phone) {
    snack(T("capitalflow.collectNoPhone"));
    return;
  }
  window.open(
    "https://wa.me/" + CF_RECEIPT.phone + "?text=" + encodeURIComponent(CF_RECEIPT.text),
    "_blank",
    "noopener"
  );
}
