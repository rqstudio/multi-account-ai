"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizeCountryCode, parseProxyList, readGeoIp, findVerifiedProxy } = require("../electron/proxy-intelligence");

test("normalizes country codes", () => {
  assert.equal(normalizeCountryCode(" us "), "US");
  assert.throws(() => normalizeCountryCode("USA"));
  assert.throws(() => normalizeCountryCode(""));
});

test("parses unique valid IPv4 proxy endpoints only", () => {
  assert.deepEqual(parseProxyList("1.2.3.4:8080\n1.2.3.4:8080\n999.1.1.1:80\n1.2.3.4:0\nexample.com:80\n8.8.8.8:65536"), ["http://1.2.3.4:8080"]);
});

test("reads GeoIP payload from supported field names", () => {
  assert.deepEqual(readGeoIp({ ip: "203.0.113.8", country_code: "us", country_name: "United States" }), {
    countryCode: "US", ip: "203.0.113.8", country: "United States"
  });
  assert.equal(readGeoIp({ ip: "203.0.113.8" }), null);
});

test("accepts a proxy only when GeoIP matches the requested country", async () => {
  const result = await findVerifiedProxy({
    candidates: ["http://1.1.1.1:80", "http://2.2.2.2:80"],
    countryCode: "US",
    testCandidate: async (proxy) => proxy.startsWith("http://1.") ?
      { countryCode: "SG", ip: "198.51.100.1" } :
      { countryCode: "US", ip: "203.0.113.2", country: "United States" }
  });
  assert.equal(result.ok, true);
  assert.equal(result.proxy, "http://2.2.2.2:80");
  assert.equal(result.tried, 2);
});

test("rejects all candidates when none match target country", async () => {
  const result = await findVerifiedProxy({
    candidates: ["http://1.1.1.1:80"],
    countryCode: "US",
    testCandidate: async () => ({ countryCode: "ID", ip: "203.0.113.3" })
  });
  assert.equal(result.ok, false);
  assert.equal(result.tried, 1);
});

test("continues after an unreachable proxy", async () => {
  const result = await findVerifiedProxy({
    candidates: ["http://1.1.1.1:80", "http://2.2.2.2:80"],
    countryCode: "US",
    testCandidate: async (proxy) => {
      if (proxy.includes("1.1.1.1")) throw new Error("timeout");
      return { countryCode: "US", ip: "203.0.113.4" };
    }
  });
  assert.equal(result.ok, true);
  assert.equal(result.tried, 2);
});

test("limits the number of candidates tested", async () => {
  let calls = 0;
  const result = await findVerifiedProxy({
    candidates: Array.from({ length: 8 }, (_, i) => "http://10.0.0." + (i + 1) + ":80"),
    countryCode: "US",
    maxCandidates: 3,
    testCandidate: async () => { calls += 1; return null; }
  });
  assert.equal(calls, 3);
  assert.equal(result.tried, 3);
});


test("allows only the countries exposed by the UI", () => {
  assert.equal(normalizeCountryCode("gb"), "GB");
  assert.equal(normalizeCountryCode("JP"), "JP");
  assert.throws(() => normalizeCountryCode("DE"));
  assert.throws(() => normalizeCountryCode("USA"));
});
