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

async function findVerifiedProxy({ candidates, countryCode, testCandidate, maxCandidates = 25 }) {
  const target = normalizeCountryCode(countryCode);
  if (typeof testCandidate !== "function") throw new Error("Fungsi pengujian proxy wajib tersedia.");
  const unique = [...new Set((Array.isArray(candidates) ? candidates : []).filter((v) => typeof v === "string" && v.startsWith("http://")))];
  let tried = 0;
  for (const proxy of unique.slice(0, Math.max(1, Number(maxCandidates) || 25))) {
    tried += 1;
    try {
      const result = await testCandidate(proxy);
      if (result && result.countryCode === target && result.ip) {
        return { ok: true, proxy, ip: result.ip, countryCode: target, country: result.country || "", tried };
      }
    } catch {
      // Continue with the next public proxy candidate.
    }
  }
  return { ok: false, tried, countryCode: target, error: "Tidak ditemukan proxy yang lolos verifikasi GeoIP untuk negara " + target + "." };
}

module.exports = { SUPPORTED_COUNTRIES, normalizeCountryCode, parseProxyList, readGeoIp, findVerifiedProxy };
