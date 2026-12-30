const assert = require("node:assert/strict");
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

function createBooking(overrides = {}) {
  return {
    name: "Test Customer",
    bookingReference: "SVT-0123456789ABCDEF",
    whatsappConsent: true,
    whatsappNumber: "+15559876543",
    bookingPendingWhatsAppStatus: "pending",
    bookingPendingWhatsAppMessageId: "",
    bookingPendingWhatsAppLastError: "",
    save: async () => {},
    ...overrides,
  };
}

function loadWhatsAppSender() {
  return loadTypeScriptModule("lib/whatsapp.ts", {
    "@/lib/mongodb": { default: async () => {} },
    "@/lib/whatsapp-retry": {
      getWhatsAppRetryCutoff: () => new Date(),
      isWhatsAppRetryable: () => false,
    },
    "@/models/Enquiry": { default: {} },
    "@/models/Payment": { default: {} },
  });
}

function loadBookingsRoute(sendNotification, state) {
  const mongoose = { isValidObjectId: (value) => /^[a-f\d]{24}$/i.test(value) };
  const Enquiry = {
    findOne: async () => state.booking,
    create: async (values) => {
      state.createCount += 1;
      state.booking = {
        ...values,
        _id: "booking-record-1",
        save: async () => {},
      };
      return state.booking;
    },
  };
  const Vehicle = {
    findOne: () => ({
      lean: async () => ({ _id: "507f1f77bcf86cd799439011", name: "Test Sedan", type: "sedan", seats: 4, oneWayPrice: 10, oneWayBeta: 100 }),
    }),
  };

  return loadTypeScriptModule("app/api/bookings/route.ts", {
    "next/server": {
      NextResponse: {
        json: (body, options = {}) => new Response(JSON.stringify(body), options),
      },
    },
    mongoose: { default: mongoose },
    "@/lib/mongodb": { default: async () => {} },
    "@/lib/booking-pricing": {
      calculateTaxiFare: () => ({ totalAmount: 1400, billableDistanceKm: 130 }),
      normalizeE164Phone: (value) => value,
    },
    "@/lib/booking-security": {
      createBookingAccessToken: () => "a".repeat(48),
      hashBookingAccessToken: () => "hashed-access-token",
      hasBookingAccess: () => true,
      isClientRequestId: () => true,
    },
    "@/lib/locationiq": {
      geocodeLocation: async () => ({ lat: 1, lng: 1 }),
      LocationIQError: class LocationIQError extends Error {},
    },
    "@/lib/osrm-routes": {
      computeDrivingRoute: async () => ({ distanceMeters: 100_000, durationSeconds: 3600 }),
      OSRMRoutesError: class OSRMRoutesError extends Error {},
    },
    "@/lib/whatsapp": {
      sendBookingPendingWhatsAppNotification: sendNotification,
    },
    "@/models/Enquiry": { default: Enquiry },
    "@/models/Vehicle": { default: Vehicle },
  });
}

function loadEnquiryRoute(sendNotification, state) {
  const Enquiry = {
    create: async (values) => {
      state.createCount += 1;
      state.enquiry = { ...values, _id: "enquiry-record-1", save: async () => {} };
      return state.enquiry;
    },
  };
  return loadTypeScriptModule("app/api/enquiry/route.ts", {
    "next/server": {
      NextResponse: {
        json: (body, options = {}) => new Response(JSON.stringify(body), options),
      },
    },
    "@/lib/mongodb": { default: async () => {} },
    "@/lib/mail": { sendEmail: async () => {} },
    "@/lib/whatsapp": {
      sendBookingPendingWhatsAppNotification: sendNotification,
    },
    "@/models/Enquiry": { default: Enquiry },
    "@/models/Settings": { default: { findOne: async () => null } },
  });
}

function bookingRequest(whatsappConsent = true) {
  const date = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  return new Request("https://example.test/api/bookings", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      clientRequestId: "request-12345678901234567890",
      accessToken: "a".repeat(48),
      name: "Test Customer",
      phone: "+15559876543",
      whatsappNumber: "+15559876543",
      whatsappConsent,
      pickupCity: "Chennai",
      dropCity: "Bengaluru",
      pickupLatitude: 13.08,
      pickupLongitude: 80.27,
      dropLatitude: 12.97,
      dropLongitude: 77.59,
      date,
      time: "10:30",
      tripType: "one-way",
      passengerCount: 1,
      vehicleId: "507f1f77bcf86cd799439011",
      paymentType: "advance",
    }),
  });
}

function taxiEnquiryRequest(whatsappConsent) {
  return new Request("https://example.test/api/enquiry", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Test Customer",
      phone: "+15559876543",
      whatsappNumber: "+15559876543",
      whatsappConsent,
      destination: "Taxi from Chennai to Bengaluru",
      travelDate: "2027-01-15",
      packageType: "taxi",
      paymentType: "enquiry",
      totalAmount: 1400,
    }),
  });
}

const senderEnvironment = {
  WHATSAPP_ACCESS_TOKEN: "test-token",
  WHATSAPP_PHONE_NUMBER_ID: "test-phone-number-id",
  WHATSAPP_BOOKING_PENDING_TEMPLATE_NAME: "booking_pending",
  WHATSAPP_TEMPLATE_NAME: "existing_booking_confirmation",
};

test("sends the booking_pending template with only name and booking ID for an unpaid booking", async (t) => {
  const originalFetch = global.fetch;
  let requestBody;
  global.fetch = async (_url, options) => {
    requestBody = JSON.parse(options.body);
    return { ok: true, status: 200, json: async () => ({ messages: [{ id: "wamid.pending" }] }) };
  };
  t.after(() => {
    global.fetch = originalFetch;
  });

  await withEnvironment(senderEnvironment, async () => {
    const booking = createBooking();
    const result = await loadWhatsAppSender().sendBookingPendingWhatsAppNotification(booking);

    assert.deepEqual(result, { status: "sent" });
    assert.equal(booking.bookingPendingWhatsAppStatus, "sent");
    assert.equal(requestBody.template.name, "booking_pending");
    assert.deepEqual(
      requestBody.template.components[0].parameters.map((parameter) => parameter.text),
      ["Test Customer", "SVT-0123456789ABCDEF"]
    );
    assert.equal(requestBody.template.components[0].parameters.length, 2);
    assert.equal(requestBody.to, "15559876543");
    assert.equal(process.env.WHATSAPP_TEMPLATE_NAME, "existing_booking_confirmation");
  });
});

test("does not send when WhatsApp consent is absent", async (t) => {
  const originalFetch = global.fetch;
  let fetchCalls = 0;
  global.fetch = async () => {
    fetchCalls += 1;
    throw new Error("Unexpected fetch");
  };
  t.after(() => {
    global.fetch = originalFetch;
  });

  await withEnvironment(senderEnvironment, async () => {
    const result = await loadWhatsAppSender().sendBookingPendingWhatsAppNotification(
      createBooking({ whatsappConsent: false, bookingPendingWhatsAppStatus: "not_requested" })
    );
    assert.deepEqual(result, { status: "not_requested" });
    assert.equal(fetchCalls, 0);
  });
});

test("a WhatsApp API failure is recorded without throwing", async (t) => {
  const originalFetch = global.fetch;
  const originalConsoleError = console.error;
  const loggedErrors = [];
  global.fetch = async () => ({
    ok: false,
    status: 400,
    json: async () => ({
      error: {
        code: 132001,
        error_subcode: 2388007,
        message: "Rejected test-token +15559876543 15559876543 Test Customer SVT-0123456789ABCDEF",
        fbtrace_id: "trace-pending-123",
      },
    }),
  });
  console.error = (...args) => loggedErrors.push(args);
  t.after(() => {
    global.fetch = originalFetch;
    console.error = originalConsoleError;
  });

  await withEnvironment(senderEnvironment, async () => {
    const booking = createBooking();
    const result = await loadWhatsAppSender().sendBookingPendingWhatsAppNotification(booking);
    assert.deepEqual(result, { status: "failed" });
    assert.equal(booking.bookingPendingWhatsAppStatus, "failed");
    assert.match(booking.bookingPendingWhatsAppLastError, /400/);
    assert.equal(loggedErrors.length, 1);
    assert.equal(loggedErrors[0][0], "WhatsApp booking_pending request rejected by Meta.");
    assert.deepEqual(loggedErrors[0][1], {
      httpStatus: 400,
      metaErrorCode: 132001,
      metaErrorSubcode: 2388007,
      metaErrorMessage: "Rejected [REDACTED] [REDACTED] [REDACTED] [REDACTED] [REDACTED]",
      fbtraceId: "trace-pending-123",
    });
  });
});

test("duplicate booking requests do not send the pending notification again", async () => {
  const state = { booking: null, createCount: 0 };
  let sendCount = 0;
  const route = loadBookingsRoute(async () => {
    sendCount += 1;
    return { status: "sent" };
  }, state);

  const first = await route.POST(bookingRequest());
  const duplicate = await route.POST(bookingRequest());

  assert.equal(first.status, 201);
  assert.equal(duplicate.status, 200);
  assert.equal(state.createCount, 1);
  assert.equal(sendCount, 1);
  assert.equal(state.booking.paymentStatus, "pending");
  assert.equal(state.booking.paidAmount, 0);
});

test("notification failure does not turn a successfully saved booking into an error", async () => {
  const state = { booking: null, createCount: 0 };
  const route = loadBookingsRoute(async () => {
    throw new Error("Simulated notification failure");
  }, state);

  const response = await route.POST(bookingRequest());
  const payload = await response.json();

  assert.equal(response.status, 201);
  assert.equal(state.createCount, 1);
  assert.equal(payload.bookingReference, state.booking.bookingReference);
});

test("unpaid taxi enquiries send booking_pending only when consent is true", async () => {
  for (const consent of [true, false]) {
    const state = { enquiry: null, createCount: 0 };
    let sendCount = 0;
    const route = loadEnquiryRoute(async (enquiry) => {
      sendCount += 1;
      assert.equal(enquiry.name, "Test Customer");
      assert.match(enquiry.bookingReference, /^SVT-[A-F0-9]{16}$/);
      return { status: "sent" };
    }, state);

    const response = await route.POST(taxiEnquiryRequest(consent));
    const payload = await response.json();

    assert.equal(response.status, 201);
    assert.equal(state.createCount, 1);
    assert.equal(state.enquiry.paymentStatus, "pending");
    assert.equal(sendCount, consent ? 1 : 0);
    assert.equal(payload.bookingReference, state.enquiry.bookingReference);
  }
});

test("taxi enquiry notification failure does not lose the saved enquiry", async () => {
  const state = { enquiry: null, createCount: 0 };
  const route = loadEnquiryRoute(async () => {
    throw new Error("Simulated notification failure");
  }, state);

  const response = await route.POST(taxiEnquiryRequest(true));
  const payload = await response.json();

  assert.equal(response.status, 201);
  assert.equal(state.createCount, 1);
  assert.equal(payload.success, true);
  assert.equal(payload.bookingReference, state.enquiry.bookingReference);
});