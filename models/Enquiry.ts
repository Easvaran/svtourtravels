import mongoose, { Schema, model, models } from "mongoose";

const EnquirySchema = new Schema(
  {
    recordType: { type: String, enum: ["enquiry", "taxi_booking"], default: "enquiry" },
    bookingReference: { type: String },
    bookingAccessTokenHash: { type: String },
    clientRequestId: { type: String },
    bookingStatus: {
      type: String,
      enum: ["pending", "payment_pending", "paid", "confirmed", "failed", "cancelled"],
      default: "pending",
    },
    name: { type: String, required: true },
    phone: { type: String, required: true },
    email: { type: String, default: "" },
    whatsappNumber: { type: String, default: "" },
    whatsappConsent: { type: Boolean, default: false },
    whatsappConsentAt: { type: Date },
    whatsappStatus: {
      type: String,
      enum: ["not_requested", "pending", "sending", "sent", "delivered", "read", "failed"],
      default: "not_requested",
    },
    bookingPendingWhatsAppStatus: {
      type: String,
      enum: ["not_requested", "pending", "sending", "sent", "failed"],
      default: "not_requested",
    },
    bookingPendingWhatsAppMessageId: { type: String, default: "" },
    bookingPendingWhatsAppLastAttemptAt: { type: Date },
    bookingPendingWhatsAppLastError: { type: String, default: "" },
    whatsappMessageId: { type: String, default: "" },
    whatsappAttemptCount: { type: Number, default: 0 },
    whatsappLastAttemptAt: { type: Date },
    whatsappLastError: { type: String, default: "" },
    destination: { type: String, required: true },
    pickupCity: { type: String, default: "" },
    dropCity: { type: String, default: "" },
    pickupPlaceId: { type: String, default: "" },
    dropPlaceId: { type: String, default: "" },
    travelDate: { type: String, required: true },
    time: { type: String },
    tripType: { type: String },
    returnDate: { type: String },
    days: { type: Number, default: 1 },
    people: { type: Number, default: 1 },
    packageType: { type: String, default: "taxi" },
    message: { type: String },
    vehicleName: { type: String },
    vehicleType: { type: String },
    vehiclePrice: { type: Number },
    vehicleSeats: { type: Number },
    paymentType: { type: String, enum: ["enquiry", "advance", "full"], default: "enquiry" },
    totalAmount: { type: Number, default: 0 },
    paidAmount: { type: Number, default: 0 },
    remainingAmount: { type: Number, default: 0 },
    paymentStatus: { type: String, enum: ["pending", "partially_paid", "fully_paid", "paid", "failed"], default: "pending" },
    distanceMeters: { type: Number },
    durationSeconds: { type: Number },
    billableDistanceKm: { type: Number },
    ratePerKm: { type: Number },
    driverAllowance: { type: Number },
    razorpayOrderId: { type: String },
    razorpayPaymentId: { type: String },
    hiddenFromDashboard: { type: Boolean, default: false },
  },
  { timestamps: true }
);

EnquirySchema.index({ bookingReference: 1 }, { unique: true, sparse: true });
EnquirySchema.index({ clientRequestId: 1 }, { unique: true, sparse: true });

// Delete the model if it exists to force a schema update in development
if (mongoose.models && mongoose.models.Enquiry) {
  delete mongoose.models.Enquiry;
}

const Enquiry = model("Enquiry", EnquirySchema);

export default Enquiry;
