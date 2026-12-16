const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const typescript = require("typescript");

function loadTypeScriptModule(relativePath) {
  const filename = path.join(__dirname, "..", relativePath);
  const source = fs.readFileSync(filename, "utf8");
  const output = typescript.transpileModule(source, {
    compilerOptions: {
      module: typescript.ModuleKind.CommonJS,
      target: typescript.ScriptTarget.ES2020,
    },
  }).outputText;
  const module = { exports: {} };
  new Function("require", "module", "exports", output)(require, module, module.exports);
  return module.exports;
}

const pricing = loadTypeScriptModule("lib/booking-pricing.ts");
const bookingSecurity = loadTypeScriptModule("lib/booking-security.ts");

test("taxi fare preserves the 130 km minimum and rounds route distance up", () => {
  assert.deepEqual(pricing.calculateTaxiFare(48_200, 12.5, 250), {
    billableDistanceKm: 130,
    distanceCharge: 1625,
    allowance: 250,
    totalAmount: 1875,
  });
  assert.equal(pricing.calculateTaxiFare(130_001, 10, 0).billableDistanceKm, 131);
});

test("fare calculation rejects invalid distances and vehicle rates", () => {
  assert.throws(() => pricing.calculateTaxiFare(0, 10, 0), /driving distance/);
  assert.throws(() => pricing.calculateTaxiFare(1000, -1, 0), /configuration/);
});

test("server payable amount distinguishes advance from full payment", () => {
  assert.equal(pricing.calculatePayableAmount(2501, "advance"), 250);
  assert.equal(pricing.calculatePayableAmount(2501, "full"), 2501);
  assert.throws(() => pricing.calculatePayableAmount(0, "full"), /booking amount/);
});

test("phone normalization requires an international phone number", () => {
  assert.equal(pricing.normalizeE164Phone("+91 98765-43210"), "+919876543210");
  assert.throws(() => pricing.normalizeE164Phone("9876543210"), /international format/);
});

test("booking access tokens are stored as hashes and checked safely", () => {
  const token = bookingSecurity.createBookingAccessToken();
  const hash = bookingSecurity.hashBookingAccessToken(token);
  assert.notEqual(hash, token);
  assert.equal(bookingSecurity.hasBookingAccess(token, hash), true);
  assert.equal(bookingSecurity.hasBookingAccess(`${token}x`, hash), false);
  assert.equal(bookingSecurity.isBookingReference("SVT-0123456789ABCDEF"), true);
  assert.equal(bookingSecurity.isBookingReference("not-a-reference"), false);
});
