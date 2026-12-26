(function (global) {
    "use strict";

    const LUA_KEYWORDS = new Set([
        "and", "break", "do", "else", "elseif", "end", "false", "for",
        "function", "goto", "if", "in", "local", "nil", "not", "or",
        "repeat", "return", "then", "true", "until", "while"
    ]);

    const LUAU_SOFT_KEYWORDS = new Set([
        "continue", "export", "type"
    ]);

    const PROTECTED_GLOBALS = new Set([
        "_G", "_VERSION", "assert", "collectgarbage", "coroutine", "debug",
        "dofile", "error", "getfenv", "getmetatable", "ipairs", "load",
        "loadfile", "loadstring", "math", "next", "os", "pairs", "pcall",
        "print", "rawequal", "rawget", "rawlen", "rawset", "require",
        "select", "setfenv", "setmetatable", "string", "table", "tonumber",
        "tostring", "type", "unpack", "xpcall", "task", "game", "workspace",
        "script", "Enum", "Instance", "Vector3", "Vector2", "CFrame",
        "Color3", "UDim2", "UDim", "TweenInfo", "RaycastParams", "OverlapParams",
        "shared", "plugin", "warn", "tick", "time", "typeof", "getgenv",
        "getrenv", "hookmetamethod", "hookfunction", "newcclosure", "checkcaller",
        "identifyexecutor", "getexecutorname", "firesignal", "fireproximityprompt",
        "firetouchinterest", "cloneref", "request", "http_request", "syn"
    ]);

    function createRng(seed) {
        let s = (seed >>> 0) || 0x9e3779b9;
        return function next() {
            s = (s + 0x6d2b79f5) >>> 0;
            let t = Math.imul(s ^ (s >>> 15), 1 | s);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    function randInt(rng, min, max) {
        return Math.floor(rng() * (max - min + 1)) + min;
    }

    function makeIdent(rng, used, idx) {
        const head = "lIl1O0_";
        const body = "lIl1O0_abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
        let name = "";
        for (let attempt = 0; attempt < 200; attempt++) {
            const len = randInt(rng, 6, 14) + Math.floor(idx / 64);
            let s = head[randInt(rng, 0, head.length - 1)];
            for (let i = 1; i < len; i++) {
                s += body[randInt(rng, 0, body.length - 1)];
            }
            if (!LUA_KEYWORDS.has(s) && !LUAU_SOFT_KEYWORDS.has(s) && !used.has(s)) {
                name = s;
                break;
            }
        }
        if (!name) {
            name = "_L" + idx + "_" + randInt(rng, 1000, 9999);
        }
        used.add(name);
        return name;
    }

    function matchLongBracketClose(src, pos, eqCount) {
        const n = src.length;
        for (let i = pos; i < n; i++) {
            if (src[i] === "]") {
                let k = 0;
                while (i + 1 + k < n && src[i + 1 + k] === "=") k++;
                if (k === eqCount && i + 1 + k < n && src[i + 1 + k] === "]") {
                    return i + 2 + k;
                }
            }
        }
        return -1;
    }

    function tokenizeLua(src) {
        const tokens = [];
        const n = src.length;
        let i = 0;

        while (i < n) {
            const ch = src[i];

            // Whitespace
            if (/\s/.test(ch)) {
                const start = i;
                while (i < n && /\s/.test(src[i])) i++;
                tokens.push({ type: "ws", value: src.slice(start, i) });
                continue;
            }

            // Comments
            if (ch === "-" && src[i + 1] === "-") {
                const start = i;
                i += 2;
                if (src[i] === "[") {
                    let eq = 0;
                    let p = i + 1;
                    while (p < n && src[p] === "=") { eq++; p++; }
                    if (src[p] === "[") {
                        const end = matchLongBracketClose(src, p + 1, eq);
                        if (end !== -1) {
                            tokens.push({ type: "comment", value: src.slice(start, end) });
                            i = end;
                            continue;
                        }
                    }
                }
                while (i < n && src[i] !== "\n") i++;
                tokens.push({ type: "comment", value: src.slice(start, i) });
                continue;
            }

            // Long string
            if (ch === "[") {
                let eq = 0;
                let p = i + 1;
                while (p < n && src[p] === "=") { eq++; p++; }
                if (src[p] === "[") {
                    const end = matchLongBracketClose(src, p + 1, eq);
                    if (end !== -1) {
                        const raw = src.slice(p + 1, end - 2 - eq);
                        tokens.push({ type: "string", value: raw, raw: src.slice(i, end), long: true });
                        i = end;
                        continue;
                    }
                }
            }

            // Quoted string
            if (ch === '"' || ch === "'") {
                const quote = ch;
                const start = i;
                i++;
                let bytes = "";
                let closed = false;
                while (i < n) {
                    const c = src[i];
                    if (c === "\\") {
                        i++;
                        if (i >= n) break;
                        const esc = src[i];
                        if (esc === "a") { bytes += "\x07"; i++; }
                        else if (esc === "b") { bytes += "\b"; i++; }
                        else if (esc === "f") { bytes += "\f"; i++; }
                        else if (esc === "n") { bytes += "\n"; i++; }
                        else if (esc === "r") { bytes += "\r"; i++; }
                        else if (esc === "t") { bytes += "\t"; i++; }
                        else if (esc === "v") { bytes += "\v"; i++; }
                        else if (esc === "\\") { bytes += "\\"; i++; }
                        else if (esc === '"') { bytes += '"'; i++; }
                        else if (esc === "'") { bytes += "'"; i++; }
                        else if (esc === "\r") {
                            bytes += "\n";
                            i++;
                            if (src[i] === "\n") i++;
                        } else if (esc === "\n") {
                            bytes += "\n";
                            i++;
                        } else if (esc === "x" && /[0-9a-fA-F]{2}/.test(src.slice(i + 1, i + 3))) {
                            bytes += String.fromCharCode(parseInt(src.slice(i + 1, i + 3), 16));
                            i += 3;
                        } else if (/[0-9]/.test(esc)) {
                            let digits = esc;
                            i++;
                            for (let k = 0; k < 2 && i < n && /[0-9]/.test(src[i]); k++) {
                                digits += src[i++];
                            }
                            bytes += String.fromCharCode(parseInt(digits, 10) & 0xff);
                        } else {
                            bytes += esc;
                            i++;
                        }
                    } else if (c === quote) {
                        closed = true;
                        i++;
                        break;
                    } else {
                        bytes += c;
                        i++;
                    }
                }
                if (!closed) {
                    throw new Error("Unterminated string literal");
                }
                tokens.push({ type: "string", value: bytes, raw: src.slice(start, i), long: false });
                continue;
            }

            // Numbers
            if (/[0-9]/.test(ch) || (ch === "." && /[0-9]/.test(src[i + 1] || ""))) {
                const start = i;
                if (ch === "0" && (src[i + 1] === "x" || src[i + 1] === "X")) {
                    i += 2;
                    while (i < n && /[0-9a-fA-F_]/.test(src[i])) i++;
                } else if (ch === "0" && (src[i + 1] === "b" || src[i + 1] === "B")) {
                    i += 2;
                    while (i < n && /[01_]/.test(src[i])) i++;
                } else {
                    while (i < n && /[0-9._]/.test(src[i])) i++;
                    if (src[i] === "e" || src[i] === "E") {
                        i++;
                        if (src[i] === "+" || src[i] === "-") i++;
                        while (i < n && /[0-9_]/.test(src[i])) i++;
                    }
                }
                tokens.push({ type: "number", value: src.slice(start, i) });
                continue;
            }

            // Identifiers / keywords
            if (/[A-Za-z_]/.test(ch)) {
                const start = i;
                while (i < n && /[A-Za-z0-9_]/.test(src[i])) i++;
                const word = src.slice(start, i);
                tokens.push({
                    type: LUA_KEYWORDS.has(word) ? "keyword" : "ident",
                    value: word
                });
                continue;
            }

            // Multi-char operators
            const two = src.slice(i, i + 2);
            if (["==", "~=", "<=", ">=", "..", "::", "//", "+=", "-=", "*=", "/=", "%=", "^="].includes(two)) {
                if (two === ".." && src[i + 2] === ".") {
                    tokens.push({ type: "punct", value: "..." });
                    i += 3;
                } else {
                    tokens.push({ type: "punct", value: two });
                    i += 2;
                }
                continue;
            }

            tokens.push({ type: "punct", value: ch });
            i++;
        }

        return tokens;
    }

    function needsSpace(prev, curr) {
        if (!prev || !curr) return false;
        const a = prev.type;
        const b = curr.type;
        const wordLikeA = a === "ident" || a === "keyword" || a === "number";
        const wordLikeB = b === "ident" || b === "keyword" || b === "number";
        if (wordLikeA && wordLikeB) return true;
        if (a === "number" && b === "punct" && curr.value === "..") return true;
        if (a === "punct" && prev.value === "." && b === "number") return true;
        if (a === "punct" && prev.value === "-" && b === "punct" && curr.value === "-") return true;
        return false;
    }

    function rc4Crypt(bytes, keyBytes) {
        const S = new Uint8Array(256);
        for (let i = 0; i < 256; i++) S[i] = i;
        let j = 0;
        for (let i = 0; i < 256; i++) {
            j = (j + S[i] + keyBytes[i % keyBytes.length]) & 0xff;
            const tmp = S[i]; S[i] = S[j]; S[j] = tmp;
        }
        // Warmup discard
        let i = 0;
        j = 0;
        for (let k = 0; k < 64; k++) {
            i = (i + 1) & 0xff;
            j = (j + S[i]) & 0xff;
            const tmp = S[i]; S[i] = S[j]; S[j] = tmp;
        }
        const out = new Array(bytes.length);
        for (let k = 0; k < bytes.length; k++) {
            i = (i + 1) & 0xff;
            j = (j + S[i]) & 0xff;
            const tmp = S[i]; S[i] = S[j]; S[j] = tmp;
            const ks = S[(S[i] + S[j]) & 0xff];
            out[k] = bytes[k] ^ ks;
        }
        return out;
    }

    function fnv1a32(bytes) {
        let h = 0x811c9dc5;
        for (let i = 0; i < bytes.length; i++) {
            h ^= bytes[i];
            h = Math.imul(h, 0x01000193) >>> 0;
        }
        return h >>> 0;
    }

    function toByteEscapes(arr) {
        let s = '"';
        for (let i = 0; i < arr.length; i++) {
            const b = arr[i] & 0xff;
            s += "\\" + String(b).padStart(3, "0");
        }
        return s + '"';
    }

    function obfuscateLua(source, options) {
        if (typeof source !== "string" || !source.trim()) {
            throw new Error("Script is empty");
        }

        const opts = Object.assign({
            level: "heavy", // "balanced" | "heavy" | "vm-stub"
            seed: Date.now() ^ Math.floor(Math.random() * 0xffffffff)
        }, options || {});

        const rng = createRng(opts.seed);
        const tokens = tokenizeLua(source);

        // Filter comments & redundant ws
        const core = tokens.filter(t => t.type !== "comment" && t.type !== "ws");
        if (core.length === 0) {
            throw new Error("No executable Lua tokens found");
        }

        // Collect identifiers that are property keys (after '.' or ':') vs standalone
        const usedNames = new Set(PROTECTED_GLOBALS);
        const localRenameMap = new Map();

        // Scope-aware local mangling (conservative: skips Luau type annotations/self/method names)
        for (let i = 0; i < core.length; i++) {
            const t = core[i];
            if (t.type === "keyword" && t.value === "local") {
                if (core[i + 1] && core[i + 1].type === "keyword" && core[i + 1].value === "function") {
                    const fnTok = core[i + 2];
                    if (fnTok && fnTok.type === "ident" && !localRenameMap.has(fnTok.value)) {
                        localRenameMap.set(fnTok.value, makeIdent(rng, usedNames, localRenameMap.size));
                    }
                } else {
                    let j = i + 1;
                    while (j < core.length) {
                        const cur = core[j];
                        if (cur.type === "ident") {
                            if (!localRenameMap.has(cur.value)) {
                                localRenameMap.set(cur.value, makeIdent(rng, usedNames, localRenameMap.size));
                            }
                        } else if (cur.type === "punct" && cur.value === ",") {
                            // continue
                        } else {
                            break;
                        }
                        j++;
                    }
                }
            }
        }

        // String pool encryption (RC4-stream + FNV1a checksum)
        const keyLen = randInt(rng, 12, 24);
        const keyBytes = [];
        for (let i = 0; i < keyLen; i++) keyBytes.push(randInt(rng, 1, 254));

        const stringPool = [];
        const stringIndexMap = new Map();

        for (let i = 0; i < core.length; i++) {
            const t = core[i];
            if (t.type === "string") {
                const rawBytes = [];
                for (let k = 0; k < t.value.length; k++) {
                    rawBytes.push(t.value.charCodeAt(k) & 0xff);
                }
                const sig = rawBytes.join(",");
                let idx = stringIndexMap.get(sig);
                if (idx === undefined) {
                    const enc = rc4Crypt(rawBytes, keyBytes);
                    idx = stringPool.length;
                    stringPool.push(enc);
                    stringIndexMap.set(sig, idx);
                }
                t._poolIdx = idx;
            }
        }

        // Rebuild body with renamed locals + pool lookups + folded numbers
        const bodyParts = [];
        const poolVar = makeIdent(rng, usedNames, 9001);
        const keyVar = makeIdent(rng, usedNames, 9002);
        const decVar = makeIdent(rng, usedNames, 9003);
        const chkVar = makeIdent(rng, usedNames, 9004);
        const envVar = makeIdent(rng, usedNames, 9005);

        let prevOutTok = null;
        for (let i = 0; i < core.length; i++) {
            const t = core[i];
            const prev = core[i - 1];
            const next = core[i + 1];
            let outTok = t;

            if (t.type === "ident") {
                const isProp = prev && prev.type === "punct" && (prev.value === "." || prev.value === ":");
                if (!isProp && localRenameMap.has(t.value)) {
                    outTok = { type: "ident", value: localRenameMap.get(t.value) };
                }
            } else if (t.type === "string" && t._poolIdx !== undefined) {
                const callExpr = `${decVar}(${t._poolIdx + 1})`;
                if (needsSpace(prevOutTok, { type: "ident", value: callExpr })) {
                    bodyParts.push(" ");
                }
                bodyParts.push(callExpr);
                prevOutTok = { type: "ident", value: callExpr };
                continue;
            } else if (t.type === "number" && opts.level !== "balanced") {
                if (/^\d+$/.test(t.value)) {
                    const num = Number(t.value);
                    if (Number.isSafeInteger(num) && num > 0 && num < 100000000) {
                        const salt = randInt(rng, 17, 9999);
                        const folded = `(${num + salt}-${salt})`;
                        if (needsSpace(prevOutTok, { type: "punct", value: "(" })) {
                            bodyParts.push(" ");
                        }
                        bodyParts.push(folded);
                        prevOutTok = { type: "punct", value: ")" };
                        continue;
                    }
                }
            }

            if (needsSpace(prevOutTok, outTok)) {
                bodyParts.push(" ");
            }
            bodyParts.push(outTok.value);
            prevOutTok = outTok;
        }

        const bodyCode = bodyParts.join("");

        // Build encrypted pool table
        const poolEntries = stringPool.map(enc => toByteEscapes(enc));
        const checksum = fnv1a32(keyBytes.concat(stringPool.flat()));

        // Pure Lua 5.1/5.4/Luau-compatible RC4 + KSA decoder stub
        const stubParts = [
            "--[[ Lunyx Obfuscator v2 | RC4-Pool + Scope-Mangle ]]",
            `local ${keyVar}={${keyBytes.join(",")}}`,
            `local ${poolVar}={${poolEntries.join(",")}}`,
            `local ${chkVar}=${checksum}`,
            `local function ${decVar}(id)`,
            `local s,j,k={},0,${keyVar}`,
            `for i=0,255 do s[i]=i end`,
            `for i=0,255 do j=(j+s[i]+k[(i%#k)+1])%256;s[i],s[j]=s[j],s[i] end`,
            `local a,b=0,0`,
            `for _=1,64 do a=(a+1)%256;b=(b+s[a])%256;s[a],s[b]=s[b],s[a] end`,
            `local data=${poolVar}[id]`,
            `local out={}`,
            `for i=1,#data do a=(a+1)%256;b=(b+s[a])%256;s[a],s[b]=s[b],s[a];out[i]=string.char(bit32 and bit32.bxor(string.byte(data,i),s[(s[a]+s[b])%256]) or (function(x,y)local r,m=0,1;while x>0 or y>0 do local xm,ym=x%2,y%2;if xm~=ym then r=r+m end;x,y,m=(x-xm)/2,(y-ym)/2,m*2 end;return r end)(string.byte(data,i),s[(s[a]+s[b])%256])) end`,
            `return table.concat(out)`,
            `end`
        ];

        if (opts.level === "vm-stub") {
            // Wrap body in a chunked loader if loadstring is available, with direct fallback
            const chunkBytes = [];
            for (let i = 0; i < bodyCode.length; i++) {
                chunkBytes.push(bodyCode.charCodeAt(i) & 0xff);
            }
            const encChunk = rc4Crypt(chunkBytes, keyBytes);
            const chunkVar = makeIdent(rng, usedNames, 9010);
            const runnerVar = makeIdent(rng, usedNames, 9011);

            stubParts.push(
                `local ${chunkVar}=${toByteEscapes(encChunk)}`,
                `local function ${runnerVar}()`,
                `local s,j,k={},0,${keyVar}`,
                `for i=0,255 do s[i]=i end`,
                `for i=0,255 do j=(j+s[i]+k[(i%#k)+1])%256;s[i],s[j]=s[j],s[i] end`,
                `local a,b=0,0`,
                `for _=1,64 do a=(a+1)%256;b=(b+s[a])%256;s[a],s[b]=s[b],s[a] end`,
                `local out={}`,
                `for i=1,#${chunkVar} do a=(a+1)%256;b=(b+s[a])%256;s[a],s[b]=s[b],s[a];local c=string.byte(${chunkVar},i);local m=s[(s[a]+s[b])%256];local r,p=0,1;while c>0 or m>0 do local cm,mm=c%2,m%2;if cm~=mm then r=r+p end;c,m,p=(c-cm)/2,(m-mm)/2,p*2 end;out[i]=string.char(r) end`,
                `local src=table.concat(out)`,
                `local fn=(loadstring or load) and (loadstring or load)(src)`,
                `if fn then return fn() end`,
                `error("loadstring/load unavailable in runtime")`,
                `end`,
                `return ${runnerVar}()`
            );
            return stubParts.join("\n");
        }

        // Balanced / Heavy: emit decoder stub + mangled body directly (works even without loadstring)
        const guardVar = makeIdent(rng, usedNames, 9020);
        stubParts.push(
            `local ${guardVar}=type(${decVar})=="function" and ${chkVar}~=0`,
            `if not ${guardVar} then return nil end`,
            bodyCode
        );
        return stubParts.join("\n");
    }

    const api = {
        obfuscateLua: obfuscateLua,
        tokenizeLua: tokenizeLua,
        rc4Crypt: rc4Crypt,
        fnv1a32: fnv1a32
    };

    if (typeof module !== "undefined" && module.exports) {
        module.exports = api;
    }
    global.LunyxObfuscator = api;
})(typeof window !== "undefined" ? window : globalThis);
