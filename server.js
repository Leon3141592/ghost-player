const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
let express;

try {
  express = require("express");
} catch (error) {
  express = require("./lib/mini-express");
}

const app = express();
const PORT = process.env.PORT || 3000;
const PUBLIC_BASE_URL = process.env.PUBLIC_BASE_URL || `http://localhost:${PORT}`;
const ADMIN_KEY = process.env.ADMIN_KEY || "";

const DATA_DIR = path.join(__dirname, "data");
const SONGS_DIR = path.join(__dirname, "canciones");
const UPLOADS_DIR = path.join(SONGS_DIR, "uploads");
const STORE_FILE = path.join(DATA_DIR, "codes.json");
const DELETE_GRACE_MINUTES = 10;

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

app.use(express.json({ limit: "80mb" }));
app.use(express.static(path.join(__dirname, "public")));

const CODES = new Map();
const DEFAULT_PREFIX = "GHOST";
const DEFAULT_TTL_HOURS = 24;

function saveStore() {
  const codes = Array.from(CODES.values());
  fs.writeFileSync(STORE_FILE, JSON.stringify({ codes }, null, 2));
}

function loadStore() {
  if (!fs.existsSync(STORE_FILE)) {
    saveStore();
    return;
  }

  const raw = fs.readFileSync(STORE_FILE, "utf8");
  const parsed = raw.trim() ? JSON.parse(raw) : { codes: [] };

  for (const entry of parsed.codes || []) {
    CODES.set(entry.code.toUpperCase(), entry);
  }
}

function generateCode(prefix = DEFAULT_PREFIX) {
  const cleanPrefix = String(prefix)
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 8) || DEFAULT_PREFIX;

  const number = crypto.randomInt(1000, 10000);
  return `${cleanPrefix}-${number}`;
}

function isExpired(entry) {
  return Date.now() > new Date(entry.expiresAt).getTime();
}

function deleteAudioFile(entry) {
  if (!entry || !entry.filePath) {
    return;
  }

  const resolvedPath = path.resolve(entry.filePath);
  if (!resolvedPath.startsWith(path.resolve(UPLOADS_DIR))) {
    return;
  }

  if (fs.existsSync(resolvedPath)) {
    fs.unlinkSync(resolvedPath);
  }
}

function deleteCode(code) {
  const entry = CODES.get(code.toUpperCase());
  deleteAudioFile(entry);
  CODES.delete(code.toUpperCase());
  saveStore();
}

function cleanupExpiredCodes() {
  let changed = false;

  for (const [code, entry] of CODES.entries()) {
    const shouldDeleteForUses =
      entry.remainingUses <= 0 &&
      (!entry.deleteAfter || Date.now() > new Date(entry.deleteAfter).getTime());

    if (isExpired(entry) || shouldDeleteForUses || !fs.existsSync(entry.filePath)) {
      deleteAudioFile(entry);
      CODES.delete(code);
      changed = true;
    }
  }

  if (changed) {
    saveStore();
  }
}

function safeOriginalName(fileName) {
  const original = typeof fileName === "string" && fileName.trim() ? fileName.trim() : "audio.mp3";
  return path.basename(original).replace(/[^a-zA-Z0-9._-]/g, "_");
}

function parseAudioBase64(audioBase64) {
  if (typeof audioBase64 !== "string" || !audioBase64.trim()) {
    throw new Error("No se recibio ningun archivo MP3.");
  }

  const match = audioBase64.match(/^data:audio\/(?:mpeg|mp3);base64,(.+)$/);
  const base64 = match ? match[1] : audioBase64;
  return Buffer.from(base64, "base64");
}

function publicLinkFor(code) {
  return `${PUBLIC_BASE_URL}/?code=${encodeURIComponent(code)}`;
}

function requireAdmin(req, res, next) {
  if (!ADMIN_KEY) {
    next();
    return;
  }

  if (req.headers["x-admin-key"] === ADMIN_KEY) {
    next();
    return;
  }

  res.status(401).json({
    ok: false,
    error: "ADMIN_NO_AUTORIZADO",
    message: "Clave de administrador incorrecta."
  });
}

loadStore();
setInterval(cleanupExpiredCodes, 60 * 1000);

app.get("/codigo/:id", (req, res) => {
  cleanupExpiredCodes();

  const requestedCode = req.params.id.toUpperCase();
  const entry = CODES.get(requestedCode);

  if (!entry) {
    return res.status(404).json({
      ok: false,
      error: "CODIGO_NO_EXISTE",
      message: "La clave no existe o el audio ya fue eliminado."
    });
  }

  if (isExpired(entry)) {
    deleteCode(requestedCode);
    return res.status(410).json({
      ok: false,
      error: "CODIGO_EXPIRADO",
      message: "La clave expiro y el archivo fue eliminado."
    });
  }

  if (entry.remainingUses <= 0) {
    deleteCode(requestedCode);
    return res.status(403).json({
      ok: false,
      error: "SIN_REPRODUCCIONES",
      message: "La clave ya no tiene reproducciones disponibles."
    });
  }

  if (!fs.existsSync(entry.filePath)) {
    CODES.delete(requestedCode);
    saveStore();
    return res.status(410).json({
      ok: false,
      error: "ARCHIVO_ELIMINADO",
      message: "El archivo MP3 ya no existe."
    });
  }

  entry.remainingUses -= 1;
  entry.lastPlayedAt = new Date().toISOString();

  if (entry.remainingUses <= 0) {
    entry.deleteAfter = new Date(Date.now() + DELETE_GRACE_MINUTES * 60 * 1000).toISOString();
  }

  CODES.set(requestedCode, entry);
  saveStore();

  return res.json({
    ok: true,
    code: entry.code,
    title: entry.title,
    audioUrl: `/audio/${encodeURIComponent(entry.code)}`,
    expiresAt: entry.expiresAt,
    remainingUses: entry.remainingUses,
    willDeleteAfterThisPlay: entry.remainingUses <= 0
  });
});

app.get("/audio/:id", (req, res) => {
  cleanupExpiredCodes();

  const requestedCode = req.params.id.toUpperCase();
  const entry = CODES.get(requestedCode);

  if (!entry || isExpired(entry) || !fs.existsSync(entry.filePath)) {
    return res.status(404).json({
      ok: false,
      error: "AUDIO_NO_DISPONIBLE",
      message: "Audio no disponible."
    });
  }

  res.setHeader("Content-Type", "audio/mpeg");
  res.setHeader("Cache-Control", "no-store");

  const stream = fs.createReadStream(entry.filePath);
  stream.pipe(res);
});

app.post("/subir", requireAdmin, (req, res) => {
  cleanupExpiredCodes();

  try {
    const body = req.body || {};
    const maxPlays = Math.max(1, Number(body.maxPlays || 1));
    const ttlHours = Math.max(1, Number(body.ttlHours || DEFAULT_TTL_HOURS));
    const title = String(body.title || "Audio privado").trim().slice(0, 80);
    const originalName = safeOriginalName(body.fileName);

    if (!originalName.toLowerCase().endsWith(".mp3")) {
      return res.status(400).json({
        ok: false,
        error: "FORMATO_INVALIDO",
        message: "Solo se aceptan archivos MP3."
      });
    }

    const audioBuffer = parseAudioBase64(body.audioBase64);
    if (audioBuffer.length < 128) {
      return res.status(400).json({
        ok: false,
        error: "ARCHIVO_INVALIDO",
        message: "El archivo recibido parece estar vacio."
      });
    }

    let code = generateCode(body.prefix);
    while (CODES.has(code)) {
      code = generateCode(body.prefix);
    }

    const storedFileName = `${code}-${Date.now()}-${originalName}`;
    const filePath = path.join(UPLOADS_DIR, storedFileName);
    fs.writeFileSync(filePath, audioBuffer);

    const expiresAt = new Date(Date.now() + ttlHours * 60 * 60 * 1000).toISOString();
    const entry = {
      code,
      title,
      originalName,
      storedFileName,
      filePath,
      expiresAt,
      remainingUses: maxPlays,
      maxPlays,
      createdAt: new Date().toISOString()
    };

    CODES.set(code, entry);
    saveStore();

    return res.status(201).json({
      ok: true,
      code,
      title,
      expiresAt,
      remainingUses: maxPlays,
      link: publicLinkFor(code)
    });
  } catch (error) {
    return res.status(400).json({
      ok: false,
      error: "SUBIDA_FALLIDA",
      message: error.message
    });
  }
});

app.get("/codigos", requireAdmin, (req, res) => {
  cleanupExpiredCodes();
  res.json({
    ok: true,
    codes: Array.from(CODES.values()).map((entry) => ({
      code: entry.code,
      title: entry.title,
      originalName: entry.originalName,
      expiresAt: entry.expiresAt,
      remainingUses: entry.remainingUses,
      maxPlays: entry.maxPlays,
      link: publicLinkFor(entry.code)
    }))
  });
});

app.delete("/codigo/:id", requireAdmin, (req, res) => {
  const requestedCode = req.params.id.toUpperCase();

  if (!CODES.has(requestedCode)) {
    return res.status(404).json({
      ok: false,
      error: "CODIGO_NO_EXISTE",
      message: "La clave no existe."
    });
  }

  deleteCode(requestedCode);
  return res.json({ ok: true, message: "Audio y clave eliminados." });
});

app.listen(PORT, () => {
  console.log(`Ghost Player escuchando en ${PUBLIC_BASE_URL}`);
});
