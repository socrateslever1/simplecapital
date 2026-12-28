// Auditoria de identidade 28/12/2026: simplicidade. Checks estáticos de
// fonte (padrão de escopo IA, recolhidos, duplicidades fora).
const fs = require("fs");
let fails = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fails++;
};
const path = require("path");
const read = p => fs.readFileSync(path.join(__dirname, "../..", p), "utf8");
const ai = read("app/src/main/assets/js/ai-connections.js");
ok(
  /AI_DEFAULT_SCOPES = \["read", "write", "money", "report_admin"\]/.test(ai),
  "IA nasce com money (aprovação), sem money_direct"
);
ok(!ai.includes('data-act="sb-login"'), "sem botão Conectar duplicado na seção IA");
const sheets = read("app/src/main/assets/js/sheets.js");
ok(sheets.includes("parc-add"), "cartão sem reconhecimento: + Parcelada discreto");
ok(sheets.includes("bn-class-more"), "empréstimo/transferência recolhidos em É outra coisa?");
const screens = read("app/src/main/assets/js/screens.js");
ok(screens.includes('details class="bn-config"'), "configuração do radar recolhida");
ok((screens.match(/bank-notif-auto-toggle/g) || []).length === 1, "interruptor Avisos ao abrir uma vez só");
const sb = read("app/src/main/assets/js/supabase.js");
ok(sb.includes('details class="cf-more"'), "contrato: defaults em Mais opções");
ok(!sb.includes("Informe o principal para calcular"), "sem prévia vazia explicando o óbvio");
process.exit(fails ? 1 : 0);
