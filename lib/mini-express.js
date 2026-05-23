const fs = require("fs");
const http = require("http");
const path = require("path");
const { URL } = require("url");

const MIME_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".mp3": "audio/mpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp"
};

function createResponse(res) {
  res.status = function status(code) {
    res.statusCode = code;
    return res;
  };

  res.json = function json(payload) {
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify(payload));
  };

  return res;
}

function compileRoute(routePath) {
  const paramNames = [];
  const pattern = routePath
    .split("/")
    .map((part) => {
      if (part.startsWith(":")) {
        paramNames.push(part.slice(1));
        return "([^/]+)";
      }

      return part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    })
    .join("/");

  return {
    paramNames,
    regex: new RegExp(`^${pattern}$`)
  };
}

function createApp() {
  const middlewares = [];
  const routes = [];

  function app(req, res) {
    createResponse(res);

    const requestUrl = new URL(req.url, `http://${req.headers.host}`);
    req.path = requestUrl.pathname;
    req.query = Object.fromEntries(requestUrl.searchParams.entries());
    req.params = {};

    let index = 0;

    function runNext(error) {
      if (error) {
        res.status(500).json({ ok: false, error: "SERVER_ERROR", message: error.message });
        return;
      }

      const middleware = middlewares[index];
      index += 1;

      if (middleware) {
        if (middleware.prefix && !req.path.startsWith(middleware.prefix)) {
          runNext();
          return;
        }

        const originalPath = req.path;
        if (middleware.prefix) {
          req.path = req.path.slice(middleware.prefix.length) || "/";
        }

        middleware.handler(req, res, () => {
          req.path = originalPath;
          runNext();
        });
        return;
      }

      const route = routes.find((candidate) => {
        if (candidate.method !== req.method) {
          return false;
        }

        const match = req.path.match(candidate.regex);
        if (!match) {
          return false;
        }

        candidate.paramNames.forEach((name, paramIndex) => {
          req.params[name] = decodeURIComponent(match[paramIndex + 1]);
        });
        return true;
      });

      if (!route) {
        res.status(404).json({ ok: false, error: "NOT_FOUND", message: "Ruta no encontrada." });
        return;
      }

      route.handler(req, res);
    }

    runNext();
  }

  app.use = function use(prefixOrHandler, maybeHandler) {
    if (typeof prefixOrHandler === "string") {
      middlewares.push({ prefix: prefixOrHandler, handler: maybeHandler });
      return;
    }

    middlewares.push({ prefix: "", handler: prefixOrHandler });
  };

  app.get = function get(routePath, handler) {
    routes.push({ method: "GET", handler, routePath, ...compileRoute(routePath) });
  };

  app.post = function post(routePath, handler) {
    routes.push({ method: "POST", handler, routePath, ...compileRoute(routePath) });
  };

  app.listen = function listen(port, callback) {
    return http.createServer(app).listen(port, callback);
  };

  return app;
}

createApp.json = function json() {
  return function jsonMiddleware(req, res, next) {
    if (!["POST", "PUT", "PATCH"].includes(req.method)) {
      next();
      return;
    }

    let rawBody = "";

    req.on("data", (chunk) => {
      rawBody += chunk;
    });

    req.on("end", () => {
      if (!rawBody.trim()) {
        req.body = {};
        next();
        return;
      }

      try {
        req.body = JSON.parse(rawBody);
        next();
      } catch (error) {
        res.status(400).json({
          ok: false,
          error: "JSON_INVALIDO",
          message: "El cuerpo de la solicitud no es JSON valido."
        });
      }
    });
  };
};

createApp.static = function staticFiles(rootDir) {
  return function staticMiddleware(req, res, next) {
    if (req.method !== "GET" && req.method !== "HEAD") {
      next();
      return;
    }

    const decodedPath = decodeURIComponent(req.path);
    const requestedPath = decodedPath === "/" ? "index.html" : decodedPath.replace(/^[/\\]+/, "");
    const safePath = path.normalize(requestedPath).replace(/^(\.\.[/\\])+/, "");
    const filePath = path.join(rootDir, safePath);

    if (!filePath.startsWith(rootDir)) {
      res.status(403).json({ ok: false, error: "FORBIDDEN", message: "Archivo no permitido." });
      return;
    }

    fs.stat(filePath, (statError, stats) => {
      if (statError || !stats.isFile()) {
        next();
        return;
      }

      res.setHeader("Content-Type", MIME_TYPES[path.extname(filePath)] || "application/octet-stream");
      fs.createReadStream(filePath).pipe(res);
    });
  };
};

module.exports = createApp;
