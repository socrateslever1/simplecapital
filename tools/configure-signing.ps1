# Configura a primeira chave permanente de produção no computador do proprietário.
# Requer GitHub CLI autenticado e JDK (keytool). Não envia a chave ao repositório.
$ErrorActionPreference = 'Stop'
$repo = 'socrateslever1/simplecapital'
function Require-Success { param([string]$Message) if ($LASTEXITCODE -ne 0) { throw $Message } }
Get-Command gh, keytool -ErrorAction Stop | Out-Null
gh auth status
Require-Success 'Autentique-se primeiro com gh auth login.'
$releases = gh api "repos/$repo/releases?per_page=100" --paginate --jq '.[] | select(.draft == false and .prerelease == false) | .tag_name'
Require-Success 'Não foi possível consultar as releases.'
if ($releases) { throw 'Já existe uma release oficial. Preserve a chave existente; não gere outra.' }
$secrets = gh secret list --repo $repo --json name --jq '.[].name'
Require-Success 'Não foi possível verificar os segredos. Confirme as permissões da conta.'
$vars = gh variable list --repo $repo --json name --jq '.[].name'
Require-Success 'Não foi possível verificar as variáveis.'
if (($secrets -contains 'RELEASE_KEYSTORE_BASE64') -or ($secrets -contains 'RELEASE_KEYSTORE_PASSWORD') -or ($vars -contains 'RELEASE_CERT_SHA256')) {
    throw 'Já existe configuração de assinatura. Não sobrescreva: recupere e valide a chave original.'
}
$folder = Join-Path $env:USERPROFILE 'SimpleCapital-signing'
New-Item -ItemType Directory -Force -Path $folder | Out-Null
$key = Join-Path $folder 'simplecapital-release.p12'
if (Test-Path -LiteralPath $key) { throw "Chave já existente: $key. Preserve-a; não gere outra." }
$secure = Read-Host 'Crie uma senha forte e guarde-a no gerenciador de senhas' -AsSecureString
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
    $env:SC_SIGN_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
    if ($env:SC_SIGN_PASSWORD.Length -lt 16) { throw 'A senha precisa ter pelo menos 16 caracteres.' }
    keytool -genkeypair -keystore $key -storetype PKCS12 -storepass:env SC_SIGN_PASSWORD -alias simplecapital -keyalg RSA -keysize 4096 -sigalg SHA384withRSA -validity 10000 -dname 'CN=SimpleCapital'
    Require-Success 'Não foi possível gerar a chave.'
    $cert = keytool -J-Duser.language=en -J-Duser.country=US -list -v -keystore $key -storepass:env SC_SIGN_PASSWORD -alias simplecapital
    Require-Success 'Não foi possível ler o certificado.'
    $match = [regex]::Match(($cert -join "`n"), 'SHA256:\s*([0-9A-Fa-f:]{95})')
    if (!$match.Success) { throw 'Impressão digital SHA-256 ausente.' }
    $fingerprint = $match.Groups[1].Value.Replace(':','').ToLowerInvariant()
    [Convert]::ToBase64String([IO.File]::ReadAllBytes($key)) | gh secret set RELEASE_KEYSTORE_BASE64 --repo $repo
    Require-Success 'Falha ao cadastrar a chave. Preserve o arquivo local.'
    $env:SC_SIGN_PASSWORD | gh secret set RELEASE_KEYSTORE_PASSWORD --repo $repo
    Require-Success 'Falha ao cadastrar a senha. Preserve o arquivo local e a senha.'
    gh variable set RELEASE_CERT_SHA256 --repo $repo --body $fingerprint
    Require-Success 'Falha ao cadastrar a impressão digital.'
    Write-Host "Chave permanente configurada. Backup obrigatório: $key"
    Write-Host "SHA-256 público: $fingerprint"
    gh workflow run build-apk.yml --repo $repo --ref main
    Require-Success 'Chave cadastrada, mas não foi possível iniciar a compilação.'
} finally {
    Remove-Item Env:SC_SIGN_PASSWORD -ErrorAction SilentlyContinue
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
    $secure.Dispose()
}
