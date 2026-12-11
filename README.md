<p align="center">
  <img src="docs/logo.svg" width="112" height="112" alt="Logo do SimpleCapital">
</p>

<h1 align="center">SimpleCapital</h1>

<p align="center">
  <b>Um caderno de bolso para o seu dinheiro.</b><br>
  Registre gastos, receitas, transferências, empréstimos e dívidas com rapidez.
</p>

<p align="center">
  <a href="https://socrateslever1.github.io/simplecapital/"><img src="https://img.shields.io/badge/Página%20institucional-SimpleCapital-173b72?logo=github&logoColor=white" alt="Página institucional"></a>
  <a href="https://github.com/socrateslever1/simplecapital/releases"><img src="https://img.shields.io/badge/APKs-GitHub%20Releases-2ea44f?logo=android&logoColor=white" alt="APKs no GitHub Releases"></a>
  <a href="https://github.com/socrateslever1/simplecapital/actions/workflows/build-apk.yml"><img src="https://img.shields.io/badge/build-GitHub%20Actions-2088ff?logo=githubactions&logoColor=white" alt="Workflow de build"></a>
  <img src="https://img.shields.io/badge/Android-7.0%2B-3ddc84?logo=android&logoColor=white" alt="Android 7.0 ou superior">
  <a href="LICENSE"><img src="https://img.shields.io/badge/licença-MIT-blue" alt="Licença MIT"></a>
</p>

O SimpleCapital funciona como um caderno financeiro calmo e direto: os saldos ficam visíveis, cada lançamento tem seu
contexto e o histórico acompanha a evolução do dia. O app funciona localmente e pode se conectar opcionalmente ao
CapitalFlow para sincronizar contas, cartões, clientes, empréstimos e dívidas.

Este projeto é uma continuação independente do trabalho open source original de
[IamAndelib](https://github.com/IamAndelib), cujo crédito permanece preservado no app e na documentação.

## Destaques

- **Gastos em poucos toques:** categorias, calculadora, nota, data e conta no mesmo fluxo.
- **Contas e cartões separados:** cada conta mantém sua moeda, saldo e movimentações; cartões têm sua própria visão.
- **Receitas, transferências e taxas:** entradas, saídas e transferências entre contas sem misturar os saldos.
- **Empréstimos e dívidas:** registre dinheiro emprestado e tomado, parcelas, vencimentos, pagamentos e valores em aberto.
- **Histórico completo:** filtros por período, conta, categoria, pessoa e tipo de lançamento.
- **Resumo financeiro:** acompanhe gastos por dia, semana, mês ou ano.
- **Privacidade local:** sem anúncios e sem analytics; o modo local mantém os dados no aparelho.
- **Temas e acessibilidade:** modo claro/escuro, cores do sistema, texto ampliado, TalkBack e nove idiomas.

## CapitalFlow

O login é opcional. Há dois caminhos:

- **Entrar ou criar uma conta:** baixa os dados do CapitalFlow e mantém a sincronização automática.
- **Usar sem criar conta:** abre o caderno local, sem exigir cadastro.

Com uma conta conectada, a sincronização acontece ao abrir o app, ao retornar para ele e periodicamente. Lançamentos
feitos sem conexão entram em uma fila local e são enviados automaticamente quando a internet volta, usando operações
atômicas e identificadores contra duplicidade.

Ao sair da conta, o app apaga os dados deste aparelho. Ao entrar novamente, baixa um novo retrato do CapitalFlow.

## Instalação

### GitHub Releases

Abra a [página institucional](https://socrateslever1.github.io/simplecapital/) ou a
[página de Releases](https://github.com/socrateslever1/simplecapital/releases) e baixe o APK da versão desejada.
No Android, permita a instalação pelo navegador ou gerenciador de arquivos quando solicitado.

### F-Droid

A publicação no F-Droid está sendo preparada. O link será adicionado quando o repositório for aceito e a primeira
versão estiver indexada.

### Build local

Requisitos: JDK 17 ou superior, Android SDK com plataforma 35 e build-tools 35.0.0.

```sh
git clone https://github.com/socrateslever1/simplecapital.git
cd simplecapital
./gradlew assembleDebug
```

O APK de desenvolvimento é gerado em
`app/build/outputs/apk/debug/app-debug.apk` e instala como **SimpleCapital Dev**, separado da versão de produção.

## Privacidade e dados

Sem login, os dados permanecem no aparelho e não há necessidade de internet. Com CapitalFlow conectado, somente os
dados necessários para login e sincronização são enviados ao serviço Supabase do CapitalFlow.

O app não tem anúncios nem analytics. Use o backup do próprio SimpleCapital antes de trocar de aparelho ou sair de
uma conta com dados pendentes.

Leia a [política de privacidade](docs/privacy-policy.md) e a documentação de integração em
`docs/FDROID.md` e `docs/PLAY_STORE.md`.

## Contribuição

Relatos de bugs, sugestões, traduções e pull requests são bem-vindos. Consulte
[CONTRIBUTING.md](CONTRIBUTING.md), abra uma [issue](https://github.com/socrateslever1/simplecapital/issues) ou leia
[SECURITY.md](SECURITY.md) para problemas de segurança.

Para validar alterações:

```sh
cd tests
npm install
npm run lint
npm test
```

## Apoio e licença

O SimpleCapital é gratuito e mantido de forma independente. Se o app ajudar você, apoie o desenvolvimento pelo
[Ko-fi](https://ko-fi.com/iamandelib).

Distribuído sob a [Licença MIT](LICENSE). O projeto inclui Material Symbols (Apache 2.0), a fonte Onest (SIL Open Font
License 1.1) e dados Unicode CLDR (Unicode License).

Mantido por [socrateslever1](https://github.com/socrateslever1), com base no trabalho original de
[IamAndelib](https://github.com/IamAndelib).
