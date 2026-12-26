const http = require("http");
const fs = require("fs");
const path = require("path");
const { obfuscateLua } = require("./js/obfuscator.js");

const ROOT = __dirname;
const PORT = Number(process.env.PORT || 8787);

const MIME = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".png": "image/png",
    ".webp": "image/webp",
    ".ico": "image/x-icon",
    ".txt": "text/plain; charset=utf-8"
};

function sendJson(res, status, payload) {
    const body = JSON.stringify(payload);
    res.writeHead(status, {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Length": Buffer.byteLength(body)
    });
    res.end(body);
}

const server = http.createServer((req, res) => {
    const urlPath = (req.url || "/").split("?")[0];

    if (req.method === "POST" && urlPath === "/api/obfuscate") {
        let raw = "";
        req.on("data", chunk => {
            raw += chunk;
            if (raw.length > 2 * 1024 * 1024) req.destroy();
        });
        req.on("end", () => {
            try {
                const parsed = JSON.parse(raw || "{}");
                const script = typeof parsed.script === "string" ? parsed.script : "";
                const level = parsed.level || "heavy";
                const obfuscated = obfuscateLua(script, { level });
                sendJson(res, 200, { obfuscated, engine: "lunyx-rc4-v2", level });
            } catch (err) {
                sendJson(res, 400, { reason: err && err.message ? err.message : "Obfuscation failed" });
            }
        });
        return;
    }

    const rel = urlPath === "/" ? "index.html" : urlPath.replace(/^\/+/, "");
    const safePath = path.normalize(rel);
    if (safePath.startsWith("..") || path.isAbsolute(safePath)) {
        res.writeHead(403);
        res.end("Forbidden");
        return;
    }

    const fullPath = path.join(ROOT, safePath);
    fs.readFile(fullPath, (err, data) => {
        if (err) {
            res.writeHead(404);
            res.end("Not found");
            return;
        }
        const ext = path.extname(fullPath).toLowerCase();
        res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
        res.end(data);
    });
});

server.listen(PORT, () => {
    console.log(`Lunyx Obfuscator server running at http://127.0.0.1:${PORT}`);
});
