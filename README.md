# Ghost Player

Ghost Player es una aplicacion web minimalista para compartir MP3 privados con clave. Desde un panel web puedes subir un archivo, elegir cuantas reproducciones permite y generar un link. La persona que recibe el link solo puede escuchar el audio ingresando la clave.

## Estructura

```text
ghost-player/
  public/
    index.html
    admin.html
    styles.css
    script.js
    admin.js
  canciones/
    uploads/
  data/
    codes.json
  server.js
  package.json
```

## Instalar

```bash
npm install
```

## Ejecutar localmente

```bash
npm start
```

Abre:

```text
http://localhost:3000
```

Panel para subir canciones:

```text
http://localhost:3000/admin.html
```

## Flujo de uso

1. Entra a `/admin.html`.
2. Selecciona un archivo `.mp3`.
3. Escribe el numero de reproducciones permitidas.
4. Define cuantas horas estara activo.
5. Presiona `Generar clave`.
6. Copia el link generado.
7. La persona abre el link, escribe la clave y escucha el audio.

## Borrado automatico

Cada codigo tiene:

```json
{
  "code": "GHOST-4821",
  "title": "Sesion privada",
  "originalName": "cancion.mp3",
  "expiresAt": "2026-05-24T18:30:00.000Z",
  "remainingUses": 3,
  "maxPlays": 3,
  "link": "http://localhost:3000/?code=GHOST-4821"
}
```

El servidor elimina automaticamente:

- Codigos expirados.
- Codigos sin reproducciones disponibles.
- Archivos MP3 asociados a esos codigos.

Cuando se usa la ultima reproduccion, el archivo queda unos minutos de gracia para que el reproductor termine de cargarlo y despues se borra.

## Endpoints

### `POST /subir`

Sube un MP3 y genera una clave.

Entrada JSON:

```json
{
  "title": "Sesion privada",
  "fileName": "cancion.mp3",
  "audioBase64": "data:audio/mpeg;base64,...",
  "maxPlays": 3,
  "ttlHours": 24
}
```

Respuesta:

```json
{
  "ok": true,
  "code": "GHOST-4821",
  "title": "Sesion privada",
  "expiresAt": "2026-05-24T18:30:00.000Z",
  "remainingUses": 3,
  "link": "http://localhost:3000/?code=GHOST-4821"
}
```

### `GET /codigo/:id`

Valida la clave y descuenta una reproduccion.

Respuesta valida:

```json
{
  "ok": true,
  "code": "GHOST-4821",
  "title": "Sesion privada",
  "audioUrl": "/audio/GHOST-4821",
  "expiresAt": "2026-05-24T18:30:00.000Z",
  "remainingUses": 2,
  "willDeleteAfterThisPlay": false
}
```

### `GET /audio/:id`

Entrega el MP3 asociado a la clave.

### `GET /codigos`

Lista las claves activas.

### `DELETE /codigo/:id`

Elimina manualmente una clave y su archivo.

## Para publicarlo en internet

Esta app ya esta preparada para correr en un servidor web, pero `localhost` solo funciona en tu computadora. Para tener un link publico necesitas subirla a un hosting de Node.js como Render, Railway, Fly.io, DigitalOcean, VPS u otro servicio similar.

Variables recomendadas:

```text
PORT=3000
PUBLIC_BASE_URL=https://tu-dominio.com
ADMIN_KEY=una-clave-larga-y-privada
```

`PUBLIC_BASE_URL` es importante para que el panel genere links publicos en vez de links `localhost`.
`ADMIN_KEY` protege el panel de subida y la lista de audios activos.

## Nota de seguridad

Define `ADMIN_KEY` antes de publicarlo. Si no la defines, el panel queda abierto para pruebas locales.
