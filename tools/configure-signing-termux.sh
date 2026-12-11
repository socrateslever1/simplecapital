#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail
umask 077
repo=socrateslever1/simplecapital
command -v gh >/dev/null
command -v keytool >/dev/null
gh auth status
stable=$(gh api "repos/$repo/releases?per_page=100" --paginate --jq '.[] | select(.draft == false and .prerelease == false) | .tag_name')
secrets=$(gh secret list --repo "$repo" --json name --jq '.[].name')
variables=$(gh variable list --repo "$repo" --json name --jq '.[].name')
if [[ -n "$stable" ]] || grep -qxE 'RELEASE_KEYSTORE_BASE64|RELEASE_KEYSTORE_PASSWORD' <<<"$secrets" || grep -qx 'RELEASE_CERT_SHA256' <<<"$variables"; then
  echo "Já existe configuração de assinatura ou release oficial. Não substitua a chave." >&2
  exit 1
fi
folder="$HOME/SimpleCapital-signing"
mkdir -p "$folder"
key="$folder/simplecapital-release.p12"
[[ ! -e "$key" ]] || { echo "Chave existente: $key. Preserve-a." >&2; exit 1; }
read -rsp "Crie uma senha (mínimo 16 caracteres): " SC_SIGN_PASSWORD
echo
read -rsp "Repita a senha: " confirmation
echo
[[ ${#SC_SIGN_PASSWORD} -ge 16 && "$SC_SIGN_PASSWORD" == "$confirmation" ]] || { echo "Senhas inválidas ou diferentes." >&2; exit 1; }
unset confirmation
export SC_SIGN_PASSWORD
trap 'unset SC_SIGN_PASSWORD' EXIT
keytool -genkeypair -keystore "$key" -storetype PKCS12 -storepass:env SC_SIGN_PASSWORD -alias simplecapital -keyalg RSA -keysize 4096 -sigalg SHA384withRSA -validity 10000 -dname 'CN=SimpleCapital'
fingerprint=$(keytool -exportcert -keystore "$key" -storepass:env SC_SIGN_PASSWORD -alias simplecapital | sha256sum | cut -d ' ' -f 1)
[[ "$fingerprint" =~ ^[0-9a-f]{64}$ ]] || { echo "Certificado inválido." >&2; exit 1; }
base64 -w 0 "$key" | gh secret set RELEASE_KEYSTORE_BASE64 --repo "$repo"
printf '%s' "$SC_SIGN_PASSWORD" | gh secret set RELEASE_KEYSTORE_PASSWORD --repo "$repo"
gh variable set RELEASE_CERT_SHA256 --repo "$repo" --body "$fingerprint"
echo "Chave cadastrada. Preserve o arquivo $key e a senha."
echo "SHA-256 público: $fingerprint"
gh workflow run build-apk.yml --repo "$repo" --ref main
echo "Compilação solicitada: https://github.com/$repo/actions"
