# Página pública de versões e APKs — desenho

## Intenção

Criar uma página pública do GitHub Pages para que qualquer pessoa encontre as versões publicadas do SimpleCapital/SimpleCapital e baixe os APKs correspondentes.

## Objetivos

- Mostrar a versão mais recente em destaque.
- Listar versões anteriores e versões de teste/pre-release.
- Exibir data, notas da versão e arquivos disponíveis.
- Oferecer download do APK e do arquivo SHA-256 quando publicados no Release.
- Funcionar em celular e desktop, sem framework ou etapa de build.
- Usar o visual e os tokens já existentes na interface web do projeto.

## Fora do escopo

- Não armazenar APKs dentro da branch principal ou da pasta `docs`.
- Não criar autenticação, banco de dados ou backend próprio.
- Não substituir o workflow existente de build e Release.
- Não inventar versões: a página usará os Releases reais do GitHub.

## Abordagens consideradas

1. **Página estática com GitHub Releases API — escolhida.**
   Carrega os Releases públicos do repositório no navegador e monta a lista de versões e assets. É simples, sempre atualizada e evita duplicar APKs.

2. **Manifesto JSON versionado no repositório.**
   Daria controle total sobre a apresentação, mas exigiria atualizar o manifesto a cada Release e poderia ficar desatualizado.

3. **Backend ou CMS para catálogo.**
   Permitiria mais recursos, mas adicionaria hospedagem, manutenção e uma dependência desnecessária para um catálogo de Releases.

## Desenho escolhido

- Arquivo principal: `docs/index.html`.
- GitHub Pages: publicação da pasta `docs` a partir da branch principal.
- Dados: endpoint público `https://api.github.com/repos/socrateslever1/simplecapital/releases?per_page=30`.
- Destaque: primeiro Release não-draft; mostrar aviso visual para pre-release.
- Cada versão: tag, nome, data, trecho das notas e botões para `.apk` e `.sha256`.
- Estados: carregando, sucesso, nenhum Release e erro de API com link direto para Releases.
- Acessibilidade: HTML semântico, foco visível, botões com nomes claros, contraste adequado e layout responsivo.
- Segurança: escapar todo texto recebido da API e gerar links somente com URLs HTTPS do GitHub.

## Critério de sucesso

Abrir a URL pública do GitHub Pages em uma tela pequena ou grande, ver os Releases atuais e conseguir baixar o APK e verificar seu hash sem editar a página manualmente.
