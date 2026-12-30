const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const typescript = require("typescript");

function loadTypeScriptModule(relativePath, mocks = {}) {
  const filename = path.join(__dirname, "..", relativePath);
  const source = fs.readFileSync(filename, "utf8");
  const output = typescript.transpileModule(source, {
    compilerOptions: {
      module: typescript.ModuleKind.CommonJS,
      target: typescript.ScriptTarget.ES2020,
    },
  }).outputText;
  const module = { exports: {} };
  const mockedRequire = (name) =>
    Object.prototype.hasOwnProperty.call(mocks, name) ? mocks[name] : require(name);
  new Function("require", "module", "exports", output)(mockedRequire, module, module.exports);
  return module.exports;
}

const adminApiAuth = loadTypeScriptModule("lib/admin-api-auth.ts");
const signatures = loadTypeScriptModule("lib/razorpay-signatures.ts");
const whatsappRetry = loadTypeScriptModule("lib/whatsapp-retry.ts");

test("admin API access is required for all admin and payment operations", () => {
  assert.equal(adminApiAuth.requiresAdminForApi("/api/admin", "GET"), true);
  assert.equal(adminApiAuth.requiresAdminForApi("/api/admin/bookings", "GET"), true);
  assert.equal(adminApiAuth.requiresAdminForApi("/api/admin/bookings/123/whatsapp", "POST"), true);
  assert.equal(adminApiAuth.requiresAdminForApi("/api/payments", "GET"), true);
  assert.equal(adminApiAuth.requiresAdminForApi("/api/upload", "POST"), true);
  assert.equal(adminApiAuth.requiresAdminForApi("/api/migrate", "GET"), true);
  assert.equal(adminApiAuth.requiresAdminForApi("/api/enquiry", "GET"), true);
  assert.equal(adminApiAuth.requiresAdminForApi("/api/enquiry", "POST"), false);
  assert.equal(adminApiAuth.requiresAdminForApi("/api/razorpay/webhook", "POST"), false);
});

test("Android PhonePe remains on Custom Checkout and cannot fall through to standard checkout", () => {
  const paymentPage = fs.readFileSync(path.join(__dirname, "..", "app/payment/page.tsx"), "utf8");
  assert.match(paymentPage, /if \(isAndroidDevice\) \{\s*launchPhonePeIntent\(\);\s*return;/);
  assert.match(paymentPage, /RazorpayCustom\.createPayment|intentCheckout\.createPayment/);
  assert.match(paymentPage, /\{ app: "phonepe" \}/);
  assert.match(paymentPage, /customCheckoutLoaded: intentScriptReady && Boolean\(window\.RazorpayCustom\)/);
  assert.match(paymentPage, /standard-checkout-open/);
  assert.doesNotMatch(paymentPage, /if \(isMobileDevice\) \{\s*launchPhonePeIntent\(\);/);
});

test("checkout signatures reject invalid signatures and bind both payment identifiers", () => {
  const secret = "test-key-secret";
  const signature = crypto.createHmac("sha256", secret).update("order_123|pay_456").digest("hex");
  assert.equal(signatures.verifyCheckoutSignature("order_123", "pay_456", signature, secret), true);
  assert.equal(signatures.verifyCheckoutSignature("order_123", "pay_other", signature, secret), false);
  assert.equal(signatures.verifyCheckoutSignature("order_123", "pay_456", "invalid", secret), false);
});

test("webhook signatures use the exact raw body", () => {
  const secret = "test-webhook-secret";
  const rawBody = '{"event":"payment.captured"}';
  const signature = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
  assert.equal(signatures.verifyWebhookSignature(rawBody, signature, secret), true);
  assert.equal(signatures.verifyWebhookSignature(`${rawBody} `, signature, secret), false);
  assert.equal(signatures.verifyWebhookSignature(rawBody, "not-a-signature", secret), false);
});

test("WhatsApp retries failed messages and only permits stale unknown deliveries after confirmation", () => {
  const now = Date.now();
  assert.equal(whatsappRetry.isWhatsAppRetryable("failed", null, now), true);
  assert.equal(whatsappRetry.isWhatsAppRetryable("pending", null, now), true);
  assert.equal(whatsappRetry.isWhatsAppRetryable("sending", new Date(now - 6 * 60 * 1000), now), true);
  assert.equal(whatsappRetry.isWhatsAppRetryable("sending", new Date(now - 60 * 1000), now), false);
  assert.equal(whatsappRetry.isWhatsAppRetryable("sending", null, now), false);
  assert.equal(whatsappRetry.isWhatsAppRetryable("sent", new Date(now - 60 * 60 * 1000), now), false);
});

const nextServerMock = {
  NextResponse: {
    json: (body, options = {}) => ({ body, status: options.status || 200 }),
  },
};

const makeRequest = (body) => ({ json: async () => body });

const validBookingRequest = (accessToken, clientRequestId = "d715248e-d8d1-4b88-a3b6-a2352bb8a4c1") => ({
  clientRequestId,
  accessToken,
  name: "Test Customer",
  phone: "+919876543210",
  whatsappNumber: "+919876543211",
  whatsappConsent: true,
  email: "customer@example.test",
  pickupCity: "Chennai",
  dropCity: "Bengaluru",
  pickupPlaceId: "place_origin",
  dropPlaceId: "place_destination",
  date: "2027-01-15",
  time: "10:30",
  tripType: "one-way",
  passengerCount: 2,
  vehicleId: "507f1f77bcf86cd799439011",
  instructions: "",
  paymentType: "advance",
  totalAmount: 1,
});

function createBookingRouteHarness({ connectError } = {}) {
  const accessTokenModule = loadTypeScriptModule("lib/booking-security.ts");
  const pricingModule = loadTypeScriptModule("lib/booking-pricing.ts");
  const persistedBookings = new Map();
  let routeCalls = 0;
  let createCalls = 0;
  const route = loadTypeScriptModule("app/api/bookings/route.ts", {
    "next/server": nextServerMock,
    "@/lib/mongodb": { default: async () => {
      if (connectError) throw connectError;
    } },
    "@/lib/booking-pricing": pricingModule,
    "@/lib/booking-security": accessTokenModule,
    mongoose: { default: { isValidObjectId: () => true } },
    "@/lib/locationiq": {
      geocodeLocation: async () => ({ placeId: "test", label: "Test", lat: 12.97, lng: 77.59 }),
      LocationIQError: class LocationIQError extends Error {},
    },
    "@/lib/osrm-routes": {
      computeDrivingRoute: async () => {
        routeCalls += 1;
        return { distanceMeters: 129100, durationSeconds: 7200 };
      },
      OSRMRoutesError: class OSRMRoutesError extends Error {},
    },
    "@/lib/whatsapp": {
      sendBookingPendingWhatsAppNotification: async () => ({ status: "sent" }),
    },
    "@/models/Enquiry": { default: {
      findOne: async ({ clientRequestId }) => persistedBookings.get(clientRequestId) || null,
      create: async (booking) => {
        createCalls += 1;
        const persisted = {
          ...booking,
          _id: { toString: () => "507f1f77bcf86cd799439012" },
        };
        persistedBookings.set(booking.clientRequestId, persisted);
        return persisted;
      },
    } },
    "@/models/Vehicle": { default: {
      findOne: () => ({
        lean: async () => ({
          _id: "507f1f77bcf86cd799439011",
          name: "Test Sedan",
          type: "Sedan",
          seats: 4,
          status: "active",
          oneWayPrice: 10,
          oneWayBeta: 200,
        }),
      }),
    } },
  });
  return { route, accessTokenModule, persistedBookings, get routeCalls() { return routeCalls; }, get createCalls() { return createCalls; } };
}

test("taxi booking validates input and derives fare on the server", async () => {
  const harness = createBookingRouteHarness();
  const accessToken = harness.accessTokenModule.createBookingAccessToken();
  const invalid = await harness.route.POST(makeRequest({
    ...validBookingRequest(accessToken),
    phone: "not-a-phone",
  }));
  assert.equal(invalid.status, 400);
  assert.equal(harness.routeCalls, 0);

  const response = await harness.route.POST(makeRequest(validBookingRequest(accessToken)));
  assert.equal(response.status, 201);
  assert.equal(response.body.totalAmount, 1500);
  const savedBooking = Array.from(harness.persistedBookings.values())[0];
  assert.equal(savedBooking.totalAmount, 1500);
  assert.equal(savedBooking.distanceMeters, 129100);
  assert.equal(harness.routeCalls, 1);
});

test("taxi booking accepts an omitted or empty optional email", async () => {
  for (const email of ["", undefined]) {
    const harness = createBookingRouteHarness();
    const accessToken = harness.accessTokenModule.createBookingAccessToken();
    const payload = { ...validBookingRequest(accessToken), email };
    const response = await harness.route.POST(makeRequest(payload));

    assert.equal(response.status, 201);
    const savedBooking = Array.from(harness.persistedBookings.values())[0];
    assert.equal(savedBooking.email, "");
  }
});

test("duplicate taxi booking requests return the original booking", async () => {
  const harness = createBookingRouteHarness();
  const accessToken = harness.accessTokenModule.createBookingAccessToken();
  const payload = validBookingRequest(accessToken);

  const first = await harness.route.POST(makeRequest(payload));
  const second = await harness.route.POST(makeRequest(payload));
  assert.equal(first.status, 201);
  assert.equal(second.status, 200);
  assert.equal(second.body.bookingReference, first.body.bookingReference);
  assert.equal(harness.createCalls, 1);
  assert.equal(harness.routeCalls, 1);
});

test("MongoDB connection failures do not return a success-shaped booking", async () => {
  const harness = createBookingRouteHarness({ connectError: new Error("database unavailable") });
  const accessToken = harness.accessTokenModule.createBookingAccessToken();
  const response = await harness.route.POST(makeRequest(validBookingRequest(accessToken)));
  assert.equal(response.status, 500);
  assert.equal(response.body.success, undefined);
  assert.equal(response.body.error, "We could not save your booking. Please try again.");
});

function makeWebhookRequest(rawBody, signature, eventId) {
  const headers = new Map([
    ["x-razorpay-signature", signature],
    ["x-razorpay-event-id", eventId],
  ]);
  return {
    text: async () => rawBody,
    headers: { get: (name) => headers.get(name) || null },
  };
}

test("duplicate Razorpay capture webhooks reconcile only once", async (t) => {
  const originalSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  process.env.RAZORPAY_WEBHOOK_SECRET = "test-webhook-secret";
  t.after(() => {
    if (originalSecret === undefined) delete process.env.RAZORPAY_WEBHOOK_SECRET;
    else process.env.RAZORPAY_WEBHOOK_SECRET = originalSecret;
  });

  const payment = {
    bookingReference: "SVT-0123456789ABCDEF",
    razorpayOrderId: "order_123",
    webhookEventIds: [],
  };
  let reconcileCalls = 0;
  const handler = loadTypeScriptModule("app/api/razorpay/webhook/route.ts", {
    "next/server": nextServerMock,
    "@/lib/mongodb": { default: async () => {} },
    "@/lib/payment-reconciliation": {
      PaymentReconciliationError: class PaymentReconciliationError extends Error {},
      confirmCapturedPayment: async (_reference, _orderId, _paymentId, eventId) => {
        reconcileCalls += 1;
        payment.webhookEventIds.push(eventId);
        return { paymentStatus: "fully_paid" };
      },
    },
    "@/lib/razorpay-signatures": signatures,
    "@/lib/whatsapp": { sendTaxiPaymentNotifications: async () => [] },
    "@/models/Enquiry": { default: {} },
    "@/models/Payment": { default: { findOne: async () => payment } },
  });

  const rawBody = JSON.stringify({
    event: "payment.captured",
    payload: { payment: { entity: { id: "pay_456", order_id: "order_123" } } },
  });
  const signature = crypto.createHmac("sha256", process.env.RAZORPAY_WEBHOOK_SECRET).update(rawBody).digest("hex");
  const first = await handler.POST(makeWebhookRequest(rawBody, signature, "evt_1"));
  const duplicate = await handler.POST(makeWebhookRequest(rawBody, signature, "evt_1"));

  assert.equal(first.status, 200);
  assert.equal(first.body.duplicate, undefined);
  assert.equal(duplicate.status, 200);
  assert.equal(duplicate.body.duplicate, true);
  assert.equal(reconcileCalls, 1);
});

test("Razorpay QR credit webhooks reconcile the captured QR payment", async (t) => {
  const originalSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  process.env.RAZORPAY_WEBHOOK_SECRET = "test-webhook-secret";
  t.after(() => {
    if (originalSecret === undefined) delete process.env.RAZORPAY_WEBHOOK_SECRET;
    else process.env.RAZORPAY_WEBHOOK_SECRET = originalSecret;
  });

  const payment = {
    bookingReference: "SVT-0123456789ABCDEF",
    razorpayQrCodeId: "qr_123",
    webhookEventIds: [],
  };
  let reconcileCalls = 0;
  const handler = loadTypeScriptModule("app/api/razorpay/webhook/route.ts", {
    "next/server": nextServerMock,
    "@/lib/mongodb": { default: async () => {} },
    "@/lib/payment-reconciliation": {
      PaymentReconciliationError: class PaymentReconciliationError extends Error {},
      confirmCapturedPayment: async () => {},
      confirmCapturedQrPayment: async (_reference, _qrCodeId, _paymentId, eventId) => {
        reconcileCalls += 1;
        payment.webhookEventIds.push(eventId);
      },
    },
    "@/lib/razorpay-signatures": signatures,
    "@/lib/whatsapp": { sendTaxiPaymentNotifications: async () => [] },
    "@/models/Enquiry": { default: {} },
    "@/models/Payment": { default: { findOne: async () => payment } },
  });

  const rawBody = JSON.stringify({
    event: "qr_code.credited",
    payload: {
      qr_code: { entity: { id: "qr_123" } },
      payment: { entity: { id: "pay_qr_456" } },
    },
  });
  const signature = crypto.createHmac("sha256", process.env.RAZORPAY_WEBHOOK_SECRET).update(rawBody).digest("hex");
  const first = await handler.POST(makeWebhookRequest(rawBody, signature, "evt_qr_1"));
  const duplicate = await handler.POST(makeWebhookRequest(rawBody, signature, "evt_qr_1"));

  assert.equal(first.status, 200);
  assert.equal(duplicate.status, 200);
  assert.equal(duplicate.body.duplicate, true);
  assert.equal(reconcileCalls, 1);
});

test("WhatsApp delivery failures remain retryable without resending after success", async (t) => {
  const names = [
    "WHATSAPP_ACCESS_TOKEN",
    "WHATSAPP_PHONE_NUMBER_ID",
    "WHATSAPP_BUSINESS_ACCOUNT_ID",
    "WHATSAPP_TEMPLATE_NAME",
    "WHATSAPP_TEMPLATE_LANGUAGE",
  ];
  const priorValues = Object.fromEntries(names.map((name) => [name, process.env[name]]));
  for (const [name, value] of Object.entries({
    WHATSAPP_ACCESS_TOKEN: "test-token",
    WHATSAPP_PHONE_NUMBER_ID: "test-phone-id",
    WHATSAPP_BUSINESS_ACCOUNT_ID: "test-business-id",
    WHATSAPP_TEMPLATE_NAME: "test_template",
    WHATSAPP_TEMPLATE_LANGUAGE: "en",
  })) process.env[name] = value;

  const originalFetch = global.fetch;
  const booking = {
    _id: { toString: () => "507f1f77bcf86cd799439012" },
    bookingReference: "SVT-0123456789ABCDEF",
    name: "Test Customer",
    pickupCity: "Chennai",
    dropCity: "Bengaluru",
    travelDate: "2027-01-15",
    vehicleName: "Test Sedan",
    paidAmount: 150,
    razorpayPaymentId: "pay_456",
    whatsappNumber: "+919876543211",
    whatsappConsent: true,
    whatsappStatus: "pending",
    whatsappAttemptCount: 0,
    whatsappLastError: "",
    save: async () => {},
  };
  let fetchCalls = 0;
  global.fetch = async () => {
    fetchCalls += 1;
    if (fetchCalls === 1) {
      return { ok: false, status: 400, json: async () => ({ error: { code: 131026 } }) };
    }
    return { ok: true, status: 200, json: async () => ({ messages: [{ id: "wamid.test-message" }] }) };
  };
  t.after(() => {
    global.fetch = originalFetch;
    for (const [name, value] of Object.entries(priorValues)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });

  const sender = loadTypeScriptModule("lib/whatsapp.ts", {
    "@/lib/mongodb": { default: async () => {} },
    "@/lib/whatsapp-retry": whatsappRetry,
    "@/models/Enquiry": { default: {
      findOne: async () => booking,
      findOneAndUpdate: async (_filter, update) => {
        Object.assign(booking, update.$set);
        booking.whatsappAttemptCount += update.$inc.whatsappAttemptCount;
        return booking;
      },
      findById: async () => booking,
    } },
    "@/models/Payment": { default: {} },
  });

  const failed = await sender.sendTaxiBookingConfirmation("507f1f77bcf86cd799439012");
  assert.equal(failed.status, "failed");
  assert.equal(booking.whatsappStatus, "failed");
  assert.equal(booking.whatsappAttemptCount, 1);

  const retried = await sender.sendTaxiBookingConfirmation("507f1f77bcf86cd799439012");
  assert.equal(retried.status, "sent");
  assert.equal(booking.whatsappStatus, "sent");
  assert.equal(booking.whatsappMessageId, "wamid.test-message");
  assert.equal(booking.whatsappAttemptCount, 2);

  const alreadySent = await sender.sendTaxiBookingConfirmation("507f1f77bcf86cd799439012");
  assert.equal(alreadySent.status, "sent");
  assert.equal(fetchCalls, 2);
});
