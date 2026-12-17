"use strict";

const SUPPORTED_COUNTRIES = new Set(["US", "GB", "SG", "JP"]);

function normalizeCountryCode(value) {
  const code = String(value || "").trim().toUpperCase();
  if (!SUPPORTED_COUNTRIES.has(code)) throw new Error("Unsupported proxy country.");
  return code;
}

function isValidIpv4(value) {
  const parts = String(value || "").split(".");
  return parts.length === 4 && parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) >= 0 && Number(part) <= 255);
}

function parseProxyList(rawText) {
  const found = new Set();
  for (const line of String(rawText || "").split(/\r?\n/)) {
    const value = line.trim();
    const match = value.match(/^(\d{1,3}(?:\.\d{1,3}){3}):(\d{1,5})$/);
    if (!match || !isValidIpv4(match[1])) continue;
    const port = Number(match[2]);
    if (port < 1 || port > 65535) continue;
    found.add("http://" + match[1] + ":" + port);
  }
  return [...found];
}

function readGeoIp(payload) {
  if (!payload || typeof payload !== "object") return null;
  const countryCode = String(payload.country_code || payload.countryCode || "").trim().toUpperCase();
  const ip = String(payload.ip || "").trim();
  if (!/^[A-Z]{2}$/.test(countryCode) || !ip) return null;
  return { countryCode, ip, country: String(payload.country_name || payload.country || "").trim() };
}

async function findVerifiedProxy({ candidates, countryCode, testCandidate, maxCandidates = 60, concurrency = 6 }) {
  const target = normalizeCountryCode(countryCode);
  if (typeof testCandidate !== "function") throw new Error("Fungsi pengujian proxy wajib tersedia.");
  const unique = [...new Set((Array.isArray(candidates) ? candidates : []).filter((v) => typeof v === "string" && v.startsWith("http://")))];
  const pool = unique.slice(0, Math.max(1, Number(maxCandidates) || 60));
  const batchSize = Math.max(1, Math.min(10, Number(concurrency) || 6));
  let tried = 0;
  for (let i = 0; i < pool.length; i += batchSize) {
    const batch = pool.slice(i, i + batchSize);
    tried += batch.length;
    const results = await Promise.all(batch.map(async (proxy) => {
      try {
        const result = await testCandidate(proxy);
        if (result && result.countryCode === target && result.ip) {
          return { ok: true, proxy, ip: result.ip, countryCode: target, country: result.country || "", tried };
        }
      } catch { /* dead candidate, keep searching */ }
      return null;
    }));
    const hit = results.find(Boolean);
    if (hit) return hit;
  }
  return { ok: false, tried, countryCode: target, error: "Tidak ditemukan proxy yang lolos verifikasi GeoIP untuk negara " + target + " dari " + tried + " kandidat." };
}

module.exports = { SUPPORTED_COUNTRIES, normalizeCountryCode, parseProxyList, readGeoIp, findVerifiedProxy };
