"use strict";

/*
 * Tema sazonal (correção de 22/12/2026): Natal de 01/12 até 26/12 às 12h e Ano Novo de 28/12 até
 * 02/01 às 12h, no fuso America/Manaus (UTC-4), voltando ao normal fora das janelas. A estação mora
 * no ícone de lançamento (SeasonalIcon.java, testado em SeasonalIconTest); dentro do app, só o
 * pisca-pisca na borda superior — nenhum ícone interno ganha gorro/estrela.
 */

const assert = require("assert");
const fs = require("fs");
const vm = require("vm");
// emblems.js é script de página (globais), sem module.exports: avalia o arquivo num contexto limpo
const code = fs.readFileSync(__dirname + "/../app/src/main/assets/js/emblems.js", "utf8");
const seasonalThemeAt = vm.runInNewContext(code + "\n;seasonalThemeAt;");

let checks = 0;
const eq = (got, want, msg) => {
  assert.strictEqual(got, want, msg);
  checks++;
};
// Manaus = UTC-4: 16:00Z = 12:00 em Manaus
eq(seasonalThemeAt(new Date("2026-12-22T13:15:00Z")), "natal", "22/12 de manhã é Natal");
eq(seasonalThemeAt(new Date("2026-12-01T04:00:00Z")), "natal", "01/12 00h Manaus abre o Natal");
eq(seasonalThemeAt(new Date("2026-11-30T23:59:00Z")), null, "30/11 19h59 Manaus ainda é normal");
eq(seasonalThemeAt(new Date("2026-12-26T15:59:00Z")), "natal", "26/12 11h59 Manaus ainda é Natal");
eq(seasonalThemeAt(new Date("2026-12-26T16:00:00Z")), null, "26/12 12h Manaus volta ao normal");
eq(seasonalThemeAt(new Date("2026-12-27T16:00:00Z")), null, "27/12 é normal");
eq(seasonalThemeAt(new Date("2026-12-28T03:59:00Z")), null, "27/12 23h59 Manaus ainda é normal");
eq(seasonalThemeAt(new Date("2026-12-28T04:00:00Z")), "ano-novo", "28/12 00h Manaus abre o Ano Novo");
eq(seasonalThemeAt(new Date("2027-01-01T16:00:00Z")), "ano-novo", "01/01 é Ano Novo");
eq(seasonalThemeAt(new Date("2027-01-02T15:59:00Z")), "ano-novo", "02/01 11h59 Manaus ainda é Ano Novo");
eq(seasonalThemeAt(new Date("2027-01-02T16:00:00Z")), null, "02/01 12h Manaus volta ao normal");
// 2027: Páscoa = 28/03 → Carnaval = 05/02..10/02 12h, Páscoa = 26/03..29/03 12h
eq(seasonalThemeAt(new Date("2027-02-05T04:00:00Z")), "carnaval", "sexta de Carnaval 2027 abre Carnaval");
eq(seasonalThemeAt(new Date("2027-02-10T15:59:00Z")), "carnaval", "Quarta de Cinzas 11h59 ainda é Carnaval");
eq(seasonalThemeAt(new Date("2027-02-10T16:00:00Z")), null, "Quarta de Cinzas 12h volta ao normal");
eq(seasonalThemeAt(new Date("2027-03-28T16:00:00Z")), "pascoa", "Domingo de Páscoa 2027");
eq(seasonalThemeAt(new Date("2027-03-29T16:00:00Z")), null, "segunda pós-Páscoa 12h volta ao normal");
// Dia das Mães 2027 = 2º domingo de maio (09/05)
eq(seasonalThemeAt(new Date("2027-05-09T16:00:00Z")), "dia-das-maes", "Dia das Mães 2027");
eq(seasonalThemeAt(new Date("2027-05-10T16:00:00Z")), null, "segunda pós-Dia das Mães 12h volta ao normal");
// Dia dos Namorados e São João
eq(seasonalThemeAt(new Date("2027-06-12T16:00:00Z")), "dia-dos-namorados", "12/06 é Dia dos Namorados");
eq(seasonalThemeAt(new Date("2027-06-14T16:00:00Z")), null, "14/06 é normal");
eq(seasonalThemeAt(new Date("2027-06-15T16:00:00Z")), "sao-joao", "15/06 abre São João");
eq(seasonalThemeAt(new Date("2027-06-30T16:00:00Z")), null, "30/06 12h encerra São João");
// Dia dos Pais 2027 = 2º domingo de agosto (08/08)
eq(seasonalThemeAt(new Date("2027-08-08T16:00:00Z")), "dia-dos-pais", "Dia dos Pais 2027");
// Independência e Halloween
eq(seasonalThemeAt(new Date("2027-09-07T16:00:00Z")), "independencia", "07/09 é Independência");
eq(seasonalThemeAt(new Date("2027-10-31T16:00:00Z")), "halloween", "31/10 é Halloween");
eq(seasonalThemeAt(new Date("2027-11-01T16:00:00Z")), null, "01/11 12h encerra Halloween");

// nenhum selo nos ícones internos: o pisca-pisca é o único enfeite dentro do app
const emblems = fs.readFileSync(__dirname + "/../app/src/main/assets/js/emblems.js", "utf8");
eq(emblems.includes("seasonal-badge"), false, "sem gorro/estrela nos emblemas internos");
eq(emblems.includes("seasonal-lights"), true, "pisca-pisca na borda superior presente");

console.log("seasonal-icons: " + checks + " checks ok");
