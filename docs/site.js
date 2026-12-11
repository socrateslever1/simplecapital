const RELEASES_API = "https://api.github.com/repos/socrateslever1/simplecapital/releases?per_page=30";
const RELEASES_URL = "https://github.com/socrateslever1/simplecapital/releases";

const statusElement = document.getElementById("releases-status");
const listElement = document.getElementById("releases-list");

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>'"]/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "'": "&#39;",
    '"': "&quot;",
  })[character]);
}

function safeGithubUrl(value) {
  try {
    const url = new URL(value);
    return ["github.com", "objects.githubusercontent.com"].includes(url.hostname) && url.protocol === "https:" ? url.href : "#";
  } catch {
    return "#";
  }
}

function formatDate(value) {
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium" }).format(new Date(value));
}

function plainNotes(value) {
  return String(value ?? "").replace(/[`*_>#]/g, "").replace(/\s+/g, " ").trim().slice(0, 220);
}

function assetLink(asset, label, secondary = false) {
  if (!asset) return "";
  return `<a class="${secondary ? "secondary" : ""}" href="${escapeHtml(safeGithubUrl(asset.browser_download_url))}">${label}</a>`;
}

function releaseCard(release) {
  const apk = release.assets.find((asset) => asset.name.toLowerCase().endsWith(".apk"));
  const checksum = release.assets.find((asset) => /\.sha256(?:\.txt)?$/i.test(asset.name));
  const title = release.name || release.tag_name;
  const kind = release.prerelease ? "Pré-lançamento" : "Lançamento";
  return `<article class="release"><div><h3>${escapeHtml(title)}</h3><p class="release-meta">${kind} · ${escapeHtml(formatDate(release.published_at || release.created_at))}</p>${release.body ? `<p class="release-notes">${escapeHtml(plainNotes(release.body))}${release.body.length > 220 ? "…" : ""}</p>` : ""}</div><div class="release-actions">${assetLink(apk, "Baixar APK")}${assetLink(checksum, "SHA-256", true)}<a class="secondary" href="${escapeHtml(safeGithubUrl(release.html_url))}">Notas</a></div></article>`;
}

function showError() {
  statusElement.innerHTML = `Não foi possível carregar as versões agora. <button class="retry" type="button">Tentar novamente</button> · <a class="text-link" href="${RELEASES_URL}">abrir Releases no GitHub</a>`;
  statusElement.querySelector(".retry").addEventListener("click", loadReleases);
}

async function loadReleases() {
  statusElement.textContent = "Carregando versões…";
  listElement.replaceChildren();
  try {
    const response = await fetch(RELEASES_API, { headers: { Accept: "application/vnd.github+json" } });
    if (!response.ok) throw new Error(`GitHub respondeu ${response.status}`);
    const releases = (await response.json()).filter((release) => !release.draft);
    if (!releases.length) {
      statusElement.innerHTML = `Ainda não há uma versão publicada. <a class="text-link" href="${RELEASES_URL}">acompanhe as Releases no GitHub →</a>`;
      return;
    }
    statusElement.textContent = `${releases.length} versão${releases.length === 1 ? "" : "ões"} disponível${releases.length === 1 ? "" : "eis"}.`;
    listElement.innerHTML = releases.map(releaseCard).join("");
  } catch (error) {
    console.warn("Não foi possível carregar Releases", error);
    showError();
  }
}

loadReleases();
