const form = document.querySelector("#codeForm");
const input = document.querySelector("#codeInput");
const statusBox = document.querySelector("#status");
const audioPlayer = document.querySelector("#audioPlayer");
const usesCounter = document.querySelector("#usesCounter");
const expiresAt = document.querySelector("#expiresAt");
const urlParams = new URLSearchParams(window.location.search);
const codeFromLink = urlParams.get("code");

function setStatus(message, type = "") {
  statusBox.textContent = message;
  statusBox.className = `status ${type}`.trim();
}

function formatDate(isoDate) {
  return new Intl.DateTimeFormat("es-MX", {
    dateStyle: "short",
    timeStyle: "short"
  }).format(new Date(isoDate));
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  const code = input.value.trim().toUpperCase();
  if (!code) {
    setStatus("Escribe un codigo para sintonizar.", "error");
    return;
  }

  const button = form.querySelector("button");
  button.disabled = true;
  setStatus("Buscando senal...");

  try {
    const response = await fetch(`/codigo/${encodeURIComponent(code)}`);
    const payload = await response.json();

    if (!response.ok) {
      audioPlayer.removeAttribute("src");
      audioPlayer.load();
      usesCounter.textContent = "--";
      expiresAt.textContent = "--";
      setStatus(payload.message || "Codigo invalido.", "error");
      return;
    }

    audioPlayer.src = payload.audioUrl;
    audioPlayer.load();
    usesCounter.textContent = String(payload.remainingUses);
    expiresAt.textContent = formatDate(payload.expiresAt);
    setStatus("Senal encontrada. Reproduccion lista.", "success");
  } catch (error) {
    setStatus("No se pudo contactar al servidor.", "error");
  } finally {
    button.disabled = false;
  }
});

if (codeFromLink) {
  input.value = codeFromLink.toUpperCase();
}
