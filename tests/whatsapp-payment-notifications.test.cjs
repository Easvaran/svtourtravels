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

const requiredWhatsAppEnvironment = {
  WHATSAPP_ACCESS_TOKEN: "test-access-token",
  WHATSAPP_PHONE_NUMBER_ID: "test-phone-number-id",
  WHATSAPP_BUSINESS_ACCOUNT_ID: "test-business-account-id",
  WHATSAPP_PAYMENT_SUCCESS_TEMPLATE_NAME: "payment_success",
  WHATSAPP_PAYMENT_FAILED_TEMPLATE_NAME: "payment_failed",
  WHATSAPP_OWNER_NUMBER: "+15551234567",
};

async function withEnvironment(values, callback) {
  const previous = Object.fromEntries(
    Object.keys(values).map((key) => [key, process.env[key]])
  );
  Object.assign(process.env, values);
  try {
    return await callback();
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

function createWhatsAppHarness({ consent = true } = {}) {
  const payment = {
    _id: "payment-record-1",
    bookingReference: "SVT-0123456789ABCDEF",
    totalAmount: 35000,
    amountPaise: 3500000,
    whatsappNotifications: [],
  };
  const booking = {
    _id: "booking-record-1",
    bookingReference: payment.bookingReference,
    name: "Actual Test Customer",
    phone: "+15559876543",
    whatsappNumber: "+15559876543",
    whatsappConsent: consent,
    pickupCity: "Chennai",
    dropCity: "Bengaluru",
    travelDate: "2027-01-15",
    time: "10:30",
    vehicleName: "Test Sedan",
    totalAmount: 35000,
    whatsappStatus: consent ? "pending" : "not_requested",
    whatsappAttemptCount: 0,
  };

  const Payment = {
    findById: async () => payment,
    updateOne: async (filter, update) => {
      if (update.$push) {
        const addition = update.$push.whatsappNotifications;
        const existing = payment.whatsappNotifications.some((entry) =>
          entry.paymentId === addition.paymentId && entry.recipient === addition.recipient
        );
        if (existing) return { modifiedCount: 0 };
        payment.whatsappNotifications.push({ ...addition });
        return { modifiedCount: 1 };
      }

      const identity = filter.whatsappNotifications?.$elemMatch;
      const entry = payment.whatsappNotifications.find((item) =>
        item.paymentId === identity?.paymentId && item.recipient === identity?.recipient
      );
      if (!entry) return { modifiedCount: 0 };

      for (const [key, value] of Object.entries(update.$set || {})) {
        const field = key.split(".").pop();
        entry[field] = value;
      }
      return { modifiedCount: 1 };
    },
  };
  const Enquiry = {
    findOne: async () => booking,
    updateOne: async (_filter, update) => {
      Object.assign(booking, update.$set || {});
      if (update.$inc?.whatsappAttemptCount) {
        booking.whatsappAttemptCount += update.$inc.whatsappAttemptCount;
      }
      return { modifiedCount: 1 };
    },
  };

  const sender = loadTypeScriptModule("lib/whatsapp.ts", {
    "@/lib/mongodb": { default: async () => {} },
    "@/lib/whatsapp-retry": {
      getWhatsAppRetryCutoff: () => new Date(),
      isWhatsAppRetryable: () => false,
    },
    "@/models/Enquiry": { default: Enquiry },
    "@/models/Payment": { default: Payment },
  });
  return { sender, payment, booking };
}

test("successful booking send without a message ID remains sending", async (t) => {
  const originalFetch = global.fetch;
  let fetchCalls = 0;
  global.fetch = async () => {
    fetchCalls += 1;
    return { ok: true, status: 200, json: async () => ({ messages: [{}] }) };
  };
  t.after(() => {
    global.fetch = originalFetch;
  });

  const booking = {
    _id: "booking-record-1",
    recordType: "taxi_booking",
    whatsappConsent: true,
    whatsappStatus: "pending",
    whatsappNumber: "+15559876543",
    name: "Actual Test Customer",
    bookingReference: "SVT-0123456789ABCDEF",
    pickupCity: "Chennai",
    dropCity: "Bengaluru",
    travelDate: "2027-01-15",
    vehicleName: "Test Sedan",
    paidAmount: 35000,
    save: async () => {},
  };
  const Enquiry = {
    findOne: async () => booking,
    findOneAndUpdate: async (_filter, update) => {
      Object.assign(booking, update.$set);
      booking.whatsappAttemptCount = (booking.whatsappAttemptCount || 0) + update.$inc.whatsappAttemptCount;
      return booking;
    },
  };
  const sender = loadTypeScriptModule("lib/whatsapp.ts", {
    "@/lib/mongodb": { default: async () => {} },
    "@/lib/whatsapp-retry": {
      getWhatsAppRetryCutoff: () => new Date(),
      isWhatsAppRetryable: () => false,
    },
    "@/models/Enquiry": { default: Enquiry },
    "@/models/Payment": { default: {} },
  });

  await withEnvironment({
    WHATSAPP_ACCESS_TOKEN: "test-access-token",
    WHATSAPP_PHONE_NUMBER_ID: "test-phone-number-id",
    WHATSAPP_BUSINESS_ACCOUNT_ID: "test-business-account-id",
    WHATSAPP_TEMPLATE_NAME: "booking_confirmation",
  }, async () => {
    const result = await sender.sendTaxiBookingConfirmation("booking-record-1");
    assert.equal(result.status, "sending");
    assert.equal(booking.whatsappStatus, "sending");
    assert.match(booking.whatsappLastError, /Delivery result is unknown/);
    assert.equal(fetchCalls, 1);
  });
});

test("verified payment notifications reach the opted-in customer and owner once with booking details", async (t) => {
  const originalFetch = global.fetch;
  const requests = [];
  global.fetch = async (_url, options) => {
    requests.push(JSON.parse(options.body));
    return { ok: true, status: 200, json: async () => ({ messages: [{ id: `wamid.${requests.length}` }] }) };
  };
  t.after(() => {
    global.fetch = originalFetch;
  });

  await withEnvironment(requiredWhatsAppEnvironment, async () => {
    const harness = createWhatsAppHarness();
    const first = await harness.sender.sendTaxiPaymentNotifications(
      "payment-record-1",
      "pay_456",
      "SUCCESS"
    );
    const duplicate = await harness.sender.sendTaxiPaymentNotifications(
      "payment-record-1",
      "pay_456",
      "SUCCESS"
    );

    assert.equal(requests.length, 2);
    assert.deepEqual(requests.map((request) => request.to), ["15551234567", "15559876543"]);
    assert.deepEqual(requests.map((request) => request.template.name), ["payment_success", "payment_success"]);
    assert.deepEqual(first.map((result) => result.status), ["sent", "sent"]);
    assert.deepEqual(duplicate.map((result) => result.status), ["already_processed", "already_processed"]);
    const parameters = requests[0].template.components[0].parameters.map((parameter) => parameter.text);
    assert.deepEqual(parameters, [
      "Actual Test Customer",
      "INR 35,000.00",
      "SVT-0123456789ABCDEF",
      "pay_456",
    ]);
  });
});

test("payment notifications require only template data and recipient routing", async (t) => {
  const originalFetch = global.fetch;
  const requests = [];
  global.fetch = async (_url, options) => {
    requests.push(JSON.parse(options.body));
    return { ok: true, status: 200, json: async () => ({ messages: [{ id: `wamid.${requests.length}` }] }) };
  };
  t.after(() => {
    global.fetch = originalFetch;
  });

  await withEnvironment(requiredWhatsAppEnvironment, async () => {
    for (const paymentStatus of ["SUCCESS", "FAILED"]) {
      const harness = createWhatsAppHarness();
      for (const field of ["phone", "pickupCity", "dropCity", "travelDate", "time", "vehicleName", "totalAmount"]) {
        delete harness.booking[field];
      }

      const results = await harness.sender.sendTaxiPaymentNotifications(
        "payment-record-1",
        `pay_${paymentStatus.toLowerCase()}`,
        paymentStatus
      );

      assert.deepEqual(results.map((result) => result.status), ["sent", "sent"]);
    }
  });

  assert.deepEqual(requests.map((request) => request.template.name), [
    "payment_success",
    "payment_success",
    "payment_failed",
    "payment_failed",
  ]);
  assert.deepEqual(
    requests[0].template.components[0].parameters.map((parameter) => parameter.text),
    ["Actual Test Customer", "INR 35,000.00", "SVT-0123456789ABCDEF", "pay_success"]
  );
  assert.deepEqual(
    requests[2].template.components[1].parameters.map((parameter) => parameter.text),
    ["Actual Test Customer", "35,000.00", "SVT-0123456789ABCDEF"]
  );
});

test("payment failure notifications reach only the owner when customer consent is absent", async (t) => {
  const originalFetch = global.fetch;
  const requests = [];
  global.fetch = async (_url, options) => {
    requests.push(JSON.parse(options.body));
    return { ok: true, status: 200, json: async () => ({ messages: [{ id: "wamid.owner" }] }) };
  };
  t.after(() => {
    global.fetch = originalFetch;
  });

  await withEnvironment(requiredWhatsAppEnvironment, async () => {
    const harness = createWhatsAppHarness({ consent: false });
    const results = await harness.sender.sendTaxiPaymentNotifications(
      "payment-record-1",
      "pay_failed_456",
      "FAILED"
    );
    assert.deepEqual(requests.map((request) => request.to), ["15551234567"]);
    assert.deepEqual(results, [{ recipient: "owner", status: "sent" }]);
    assert.equal(requests[0].template.name, "payment_failed");
    assert.deepEqual(requests[0].template.components.map((component) => component.type), ["header", "body"]);
    assert.equal(
      requests[0].template.components[0].parameters[0].image.link,
      "https://www.svtourandtravels.com/opengraph-image"
    );
    assert.deepEqual(
      requests[0].template.components[1].parameters.map((parameter) => parameter.text),
      ["Actual Test Customer", "35,000.00", "SVT-0123456789ABCDEF"]
    );
  });
});

test("missing owner number falls back to the SV Tours WhatsApp recipient", async (t) => {
  const originalFetch = global.fetch;
  const requests = [];
  global.fetch = async (_url, options) => {
    requests.push(JSON.parse(options.body));
    return { ok: true, status: 200, json: async () => ({ messages: [{ id: "wamid.owner-fallback" }] }) };
  };
  t.after(() => {
    global.fetch = originalFetch;
  });

  await withEnvironment({ ...requiredWhatsAppEnvironment, WHATSAPP_OWNER_NUMBER: "" }, async () => {
    const harness = createWhatsAppHarness({ consent: false });
    const results = await harness.sender.sendTaxiPaymentNotifications(
      "payment-record-1",
      "pay_failed_456",
      "FAILED"
    );
    assert.deepEqual(requests.map((request) => request.to), ["918668076871"]);
    assert.deepEqual(results, [{ recipient: "owner", status: "sent" }]);
  });
});

test("formatted owner number is normalized before template send", async (t) => {
  const originalFetch = global.fetch;
  const requests = [];
  global.fetch = async (_url, options) => {
    requests.push(JSON.parse(options.body));
    return { ok: true, status: 200, json: async () => ({ messages: [{ id: "wamid.owner-formatted" }] }) };
  };
  t.after(() => {
    global.fetch = originalFetch;
  });

  await withEnvironment({ ...requiredWhatsAppEnvironment, WHATSAPP_OWNER_NUMBER: "+91 86680 76871" }, async () => {
    const harness = createWhatsAppHarness({ consent: false });
    await harness.sender.sendTaxiPaymentNotifications(
      "payment-record-1",
      "pay_failed_456",
      "FAILED"
    );
    assert.deepEqual(requests.map((request) => request.to), ["918668076871"]);
  });
});

test("payment_failed template reaches the opted-in customer booking mobile", async (t) => {
  const originalFetch = global.fetch;
  const requests = [];
  global.fetch = async (_url, options) => {
    requests.push(JSON.parse(options.body));
    return { ok: true, status: 200, json: async () => ({ messages: [{ id: `wamid.${requests.length}` }] }) };
  };
  t.after(() => {
    global.fetch = originalFetch;
  });

  await withEnvironment(requiredWhatsAppEnvironment, async () => {
    const harness = createWhatsAppHarness();
    await harness.sender.sendTaxiPaymentNotifications("payment-record-1", "pay_failed_456", "FAILED");
    assert.deepEqual(requests.map((request) => request.to), ["15551234567", "15559876543"]);
    assert.deepEqual(requests.map((request) => request.template.name), ["payment_failed", "payment_failed"]);
    for (const request of requests) {
      assert.deepEqual(
        request.template.components.map((component) => component.type),
        ["header", "body"]
      );
      assert.equal(
        request.template.components[0].parameters[0].image.link,
        "https://www.svtourandtravels.com/opengraph-image"
      );
      assert.deepEqual(
        request.template.components[1].parameters.map((parameter) => parameter.text),
        ["Actual Test Customer", "35,000.00", "SVT-0123456789ABCDEF"]
      );
    }
  });
});

test("missing WhatsApp configuration never reports notifications as sent", async (t) => {
  const originalFetch = global.fetch;
  let fetchCalls = 0;
  global.fetch = async () => {
    fetchCalls += 1;
    throw new Error("Unexpected request");
  };
  t.after(() => {
    global.fetch = originalFetch;
  });

  await withEnvironment({ ...requiredWhatsAppEnvironment, WHATSAPP_ACCESS_TOKEN: "" }, async () => {
    const harness = createWhatsAppHarness();
    await assert.rejects(
      harness.sender.sendTaxiPaymentNotifications("payment-record-1", "pay_456", "SUCCESS"),
      /not configured/
    );
    assert.equal(fetchCalls, 0);
    assert.deepEqual(harness.payment.whatsappNotifications, []);
  });
});

test("Meta payment_failed parameter errors log details without personal data", async (t) => {
  const originalFetch = global.fetch;
  const originalConsoleError = console.error;
  const loggedErrors = [];
  global.fetch = async () => ({
    ok: false,
    status: 400,
    json: async () => ({
      error: {
        code: 132012,
        error_data: { details: "Variable parameter values formatted incorrectly." },
      },
    }),
  });
  console.error = (...args) => loggedErrors.push(args);
  t.after(() => {
    global.fetch = originalFetch;
    console.error = originalConsoleError;
  });

  await withEnvironment(requiredWhatsAppEnvironment, async () => {
    const harness = createWhatsAppHarness({ consent: false });
    await assert.rejects(
      harness.sender.sendTaxiPaymentNotifications("payment-record-1", "pay_failed_456", "FAILED"),
      /One or more WhatsApp payment notifications failed/
    );
  });

  assert.equal(loggedErrors.length, 1);
  const fields = loggedErrors[0][1];
  assert.equal(fields.errorCode, "132012");
  assert.equal(fields.errorDetails, "Variable parameter values formatted incorrectly.");
  assert.equal(Object.hasOwn(fields, "phoneNumber"), false);
  assert.equal(Object.hasOwn(fields, "parameters"), false);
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

test("only signed, matching payment.failed events dispatch failure notifications and duplicate events retry safely", async (t) => {
  const secretName = "RAZORPAY_WEBHOOK_SECRET";
  const originalSecret = process.env[secretName];
  process.env[secretName] = "test-webhook-secret";
  t.after(() => {
    if (originalSecret === undefined) delete process.env[secretName];
    else process.env[secretName] = originalSecret;
  });

  const payment = {
    _id: { toString: () => "payment-record-1" },
    bookingReference: "SVT-0123456789ABCDEF",
    razorpayOrderId: "order_123",
    amountPaise: 3500000,
    currency: "INR",
    paymentStatus: "pending",
    webhookEventIds: [],
    save: async function () {},
  };
  const notifications = [];
  const handler = loadTypeScriptModule("app/api/razorpay/webhook/route.ts", {
    "next/server": {
      NextResponse: {
        json: (body, options = {}) => ({ body, status: options.status || 200 }),
      },
    },
    "@/lib/mongodb": { default: async () => {} },
    "@/lib/payment-reconciliation": {
      confirmCapturedPayment: async () => {},
      confirmCapturedQrPayment: async () => {},
      PaymentReconciliationError: class PaymentReconciliationError extends Error {},
    },
    "@/lib/razorpay-signatures": loadTypeScriptModule("lib/razorpay-signatures.ts"),
    "@/lib/whatsapp": {
      sendTaxiPaymentNotifications: async (...args) => {
        notifications.push(args);
        return [{ recipient: "owner", status: "sent" }];
      },
    },
    "@/models/Enquiry": {
      default: {
        updateOne: async () => ({ modifiedCount: 1 }),
      },
    },
    "@/models/Payment": {
      default: {
        findOne: async () => payment,
        exists: async () => null,
        updateOne: async (_filter, update) => {
          if (update.$addToSet?.webhookEventIds) {
            payment.webhookEventIds.push(update.$addToSet.webhookEventIds);
          }
          return { modifiedCount: 1 };
        },
      },
    },
  });

  const rawBody = JSON.stringify({
    event: "payment.failed",
    payload: {
      payment: {
        entity: {
          id: "pay_failed456",
          order_id: "order_123",
          status: "failed",
          amount: 3500000,
          currency: "INR",
        },
      },
    },
  });
  const signature = crypto.createHmac("sha256", process.env[secretName]).update(rawBody).digest("hex");
  const invalid = await handler.POST(makeWebhookRequest(rawBody, "invalid", "evt_fail_1"));
  assert.equal(invalid.status, 401);
  assert.equal(notifications.length, 0);

  const first = await handler.POST(makeWebhookRequest(rawBody, signature, "evt_fail_1"));
  assert.equal(first.status, 200);
  assert.equal(payment.paymentStatus, "failed");
  assert.deepEqual(notifications[0], ["payment-record-1", "pay_failed456", "FAILED"]);

  const duplicate = await handler.POST(makeWebhookRequest(rawBody, signature, "evt_fail_1"));
  assert.equal(duplicate.body.duplicate, true);
  assert.deepEqual(notifications[1], [
    "payment-record-1",
    "pay_failed456",
    "FAILED",
    { retryFailed: true },
  ]);
});

test("signed payment.captured events reconcile once and retry only undelivered notifications", async (t) => {
  const secretName = "RAZORPAY_WEBHOOK_SECRET";
  const originalSecret = process.env[secretName];
  process.env[secretName] = "test-webhook-secret";
  t.after(() => {
    if (originalSecret === undefined) delete process.env[secretName];
    else process.env[secretName] = originalSecret;
  });

  const payment = {
    _id: { toString: () => "payment-record-1" },
    bookingReference: "SVT-0123456789ABCDEF",
    razorpayOrderId: "order_123",
    amountPaise: 3500000,
    currency: "INR",
    paymentStatus: "pending",
    webhookEventIds: [],
  };
  const reconciliations = [];
  const notificationRetries = [];
  const handler = loadTypeScriptModule("app/api/razorpay/webhook/route.ts", {
    "next/server": {
      NextResponse: {
        json: (body, options = {}) => ({ body, status: options.status || 200 }),
      },
    },
    "@/lib/mongodb": { default: async () => {} },
    "@/lib/payment-reconciliation": {
      confirmCapturedPayment: async (...args) => {
        reconciliations.push(args);
        payment.paymentStatus = "success";
        payment.razorpayPaymentId = args[2];
        payment.webhookEventIds.push(args[3]);
      },
      confirmCapturedQrPayment: async () => {},
      PaymentReconciliationError: class PaymentReconciliationError extends Error {},
    },
    "@/lib/razorpay-signatures": loadTypeScriptModule("lib/razorpay-signatures.ts"),
    "@/lib/whatsapp": {
      sendTaxiPaymentNotifications: async (...args) => {
        notificationRetries.push(args);
        return [{ recipient: "customer", status: "sent" }];
      },
    },
    "@/models/Enquiry": { default: { updateOne: async () => ({ modifiedCount: 1 }) } },
    "@/models/Payment": {
      default: {
        findOne: async () => payment,
        updateOne: async (_filter, update) => {
          if (update.$addToSet?.webhookEventIds) payment.webhookEventIds.push(update.$addToSet.webhookEventIds);
          return { modifiedCount: 1 };
        },
      },
    },
  });

  const rawBody = JSON.stringify({
    event: "payment.captured",
    payload: { payment: { entity: { id: "pay_456", order_id: "order_123" } } },
  });
  const signature = crypto.createHmac("sha256", process.env[secretName]).update(rawBody).digest("hex");
  const invalid = await handler.POST(makeWebhookRequest(rawBody, "invalid", "evt_capture_1"));
  assert.equal(invalid.status, 401);

  const first = await handler.POST(makeWebhookRequest(rawBody, signature, "evt_capture_1"));
  assert.equal(first.status, 200);
  assert.deepEqual(reconciliations, [["SVT-0123456789ABCDEF", "order_123", "pay_456", "evt_capture_1"]]);

  const duplicate = await handler.POST(makeWebhookRequest(rawBody, signature, "evt_capture_1"));
  assert.equal(duplicate.body.duplicate, true);
  assert.deepEqual(notificationRetries, [["payment-record-1", "pay_456", "SUCCESS", { retryFailed: true }]]);
});

test("payment success notifications run only after Razorpay confirms the captured payment", async () => {
  const payment = {
    _id: { toString: () => "payment-record-1" },
    bookingReference: "SVT-0123456789ABCDEF",
    razorpayOrderId: "order_123",
    amountPaise: 3500000,
    currency: "INR",
    paymentStatus: "pending",
    webhookEventIds: [],
  };
  const booking = {
    _id: { toString: () => "booking-record-1" },
    bookingReference: payment.bookingReference,
    totalAmount: 35000,
    paidAmount: 0,
    remainingAmount: 35000,
    bookingStatus: "payment_pending",
    save: async () => {},
  };
  const notifications = [];
  let remotePaymentStatus = "authorized";
  const reconciliation = loadTypeScriptModule("lib/payment-reconciliation.ts", {
    "@/lib/mongodb": { default: async () => {} },
    "@/lib/razorpay": {
      getRazorpayInstance: () => ({
        payments: {
          fetch: async (id) => ({
            id,
            order_id: "order_123",
            status: remotePaymentStatus,
            amount: 3500000,
            currency: "INR",
          }),
        },
        orders: {
          fetch: async (id) => ({
            id,
            status: "paid",
            amount: 3500000,
            currency: "INR",
          }),
        },
      }),
    },
    "@/models/Enquiry": { default: { findOne: async () => booking } },
    "@/models/Payment": {
      default: {
        findOne: async () => payment,
        updateOne: async (_filter, update) => {
          Object.assign(payment, update.$set || {});
          return { modifiedCount: 1 };
        },
        findById: async () => payment,
        aggregate: async () => [{ totalPaid: 35000 }],
      },
    },
    "@/lib/whatsapp": {
      sendTaxiPaymentNotifications: async (...args) => {
        notifications.push(args);
        return [{ recipient: "owner", status: "sent" }];
      },
    },
  });

  await assert.rejects(
    reconciliation.confirmCapturedPayment(payment.bookingReference, "order_123", "pay_456"),
    /not confirmed/
  );
  assert.equal(notifications.length, 0);

  remotePaymentStatus = "captured";
  await reconciliation.confirmCapturedPayment(payment.bookingReference, "order_123", "pay_456");
  assert.deepEqual(notifications, [["payment-record-1", "pay_456", "SUCCESS"]]);
});

test("WhatsApp delivery callbacks update per-payment notification tracking", async (t) => {
  const secretName = "WHATSAPP_APP_SECRET";
  const originalSecret = process.env[secretName];
  process.env[secretName] = "test-whatsapp-app-secret";
  t.after(() => {
    if (originalSecret === undefined) delete process.env[secretName];
    else process.env[secretName] = originalSecret;
  });

  const enquiryUpdates = [];
  const updates = [];
  const stored = { bookingStatus: "sending", notificationStatus: "sending" };
  const handler = loadTypeScriptModule("app/api/whatsapp/webhook/route.ts", {
    "next/server": {
      NextResponse: {
        json: (body, options = {}) => ({ body, status: options.status || 200 }),
      },
    },
    "@/lib/mongodb": { default: async () => {} },
    "@/models/Enquiry": {
      default: {
        updateOne: async (filter, update) => {
          enquiryUpdates.push([filter, update]);
          if (filter.whatsappStatus.$in.includes(stored.bookingStatus)) {
            stored.bookingStatus = update.$set.whatsappStatus;
          }
          return { modifiedCount: 1 };
        },
      },
    },
    "@/models/Payment": {
      default: {
        updateMany: async (...args) => {
          updates.push(args);
          const eligibleStatuses = args[2].arrayFilters[0]["notification.status"].$in;
          if (eligibleStatuses.includes(stored.notificationStatus)) {
            stored.notificationStatus = args[1].$set["whatsappNotifications.$[notification].status"];
          }
          return { modifiedCount: 1 };
        },
      },
    },
  });
  const rawBody = JSON.stringify({
    entry: [{
      changes: [{
        value: {
          statuses: [
            { id: "wamid.payment-customer", status: "failed" },
            { id: "wamid.payment-customer", status: "read" },
            { id: "wamid.payment-customer", status: "delivered" },
            { id: "wamid.payment-customer", status: "sent" },
            { id: "wamid.payment-customer", status: "failed" },
          ],
        },
      }],
    }],
  });
  const signature = crypto
    .createHmac("sha256", process.env[secretName])
    .update(rawBody)
    .digest("hex");
  const response = await handler.POST({
    text: async () => rawBody,
    headers: { get: (name) => name === "x-hub-signature-256" ? `sha256=${signature}` : null },
  });

  assert.equal(response.status, 200);
  assert.equal(enquiryUpdates.length, 5);
  assert.equal(updates.length, 5);
  assert.equal(stored.bookingStatus, "read");
  assert.equal(stored.notificationStatus, "read");
  assert.deepEqual(enquiryUpdates[0][0].whatsappStatus.$in, ["sending", "sent", "failed"]);
  assert.deepEqual(enquiryUpdates[1][0].whatsappStatus.$in, ["sending", "sent", "delivered", "read", "failed"]);
  assert.deepEqual(enquiryUpdates[2][0].whatsappStatus.$in, ["sending", "sent", "delivered", "failed"]);
  assert.deepEqual(enquiryUpdates[3][0].whatsappStatus.$in, ["sending", "sent"]);
  assert.deepEqual(enquiryUpdates[4][0].whatsappStatus.$in, ["sending", "sent", "failed"]);
  assert.deepEqual(
    updates[1][2].arrayFilters[0]["notification.status"].$in,
    ["sending", "sent", "delivered", "read", "failed"]
  );
  assert.equal(
    updates[1][1].$set["whatsappNotifications.$[notification].status"],
    "read"
  );
});
