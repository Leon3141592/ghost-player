const uploadForm = document.querySelector("#uploadForm");
const uploadStatus = document.querySelector("#uploadStatus");
const fileInput = document.querySelector("#fileInput");
const resultBox = document.querySelector("#resultBox");
const generatedCode = document.querySelector("#generatedCode");
const generatedLink = document.querySelector("#generatedLink");
const copyButton = document.querySelector("#copyButton");
const refreshButton = document.querySelector("#refreshButton");
const codesList = document.querySelector("#codesList");
const adminKeyInput = document.querySelector("#adminKeyInput");

adminKeyInput.value = localStorage.getItem("ghostAdminKey") || "";

function setUploadStatus(message, type = "") {
  uploadStatus.textContent = message;
  uploadStatus.className = `status ${type}`.trim();
}

function formatDate(isoDate) {
  return new Intl.DateTimeFormat("es-MX", {
    dateStyle: "short",
    timeStyle: "short"
  }).format(new Date(isoDate));
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("No se pudo leer el archivo."));
    reader.readAsDataURL(file);
  });
}

async function loadCodes() {
  const response = await fetch("/codigos", {
    headers: {
      "X-Admin-Key": adminKeyInput.value
    }
  });
  const payload = await response.json();

  codesList.innerHTML = "";

  if (!response.ok) {
    codesList.innerHTML = `<p class="empty-state">${payload.message || "No se pudo cargar la lista."}</p>`;
    return;
  }

  if (!payload.codes.length) {
    codesList.innerHTML = '<p class="empty-state">No hay audios activos.</p>';
    return;
  }

  for (const code of payload.codes) {
    const item = document.createElement("article");
    item.className = "code-item";
    item.innerHTML = `
      <strong>${code.code}</strong>
      <span>${code.title || code.originalName}</span>
      <small>${code.remainingUses}/${code.maxPlays} reproducciones - expira ${formatDate(code.expiresAt)}</small>
      <a href="${code.link}" target="_blank" rel="noreferrer">Abrir link</a>
    `;
    codesList.appendChild(item);
  }
}

uploadForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  const file = fileInput.files[0];
  if (!file) {
    setUploadStatus("Selecciona un archivo MP3.", "error");
    return;
  }

  if (!file.name.toLowerCase().endsWith(".mp3")) {
    setUploadStatus("El archivo debe ser MP3.", "error");
    return;
  }

  const button = uploadForm.querySelector("button");
  button.disabled = true;
  setUploadStatus("Subiendo archivo...");
  localStorage.setItem("ghostAdminKey", adminKeyInput.value);

  try {
    const audioBase64 = await readFileAsDataUrl(file);
    const formData = new FormData(uploadForm);
    const response = await fetch("/subir", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Admin-Key": adminKeyInput.value
      },
      body: JSON.stringify({
        title: formData.get("title"),
        fileName: file.name,
        audioBase64,
        maxPlays: Number(formData.get("maxPlays")),
        ttlHours: Number(formData.get("ttlHours"))
      })
    });
    const payload = await response.json();

    if (!response.ok) {
      setUploadStatus(payload.message || "No se pudo subir el archivo.", "error");
      return;
    }

    generatedCode.textContent = payload.code;
    generatedLink.value = payload.link;
    resultBox.hidden = false;
    setUploadStatus("Clave generada. El audio ya esta listo.", "success");
    uploadForm.reset();
    await loadCodes();
  } catch (error) {
    setUploadStatus(error.message || "No se pudo subir el archivo.", "error");
  } finally {
    button.disabled = false;
  }
});

copyButton.addEventListener("click", async () => {
  await navigator.clipboard.writeText(generatedLink.value);
  setUploadStatus("Link copiado.", "success");
});

refreshButton.addEventListener("click", loadCodes);
loadCodes();
