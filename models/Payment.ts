import mongoose, { Schema, model } from "mongoose";

const PaymentSchema = new Schema(
  {
    customerName: { type: String, required: true },
    phone: { type: String, required: true },
    tourName: { type: String, required: true },
    vehicleName: { type: String },
    travelDate: { type: String, required: true },
    paymentType: { 
      type: String, 
      enum: ["enquiry", "advance", "full"],
      required: true
    },
    totalAmount: { type: Number, required: true },
    paidAmount: { type: Number, required: true },
    remainingAmount: { type: Number, required: true },
    paymentStatus: { 
      type: String, 
      enum: ["success", "failed", "pending"],
      default: "pending"
    },
    bookingId: { type: Schema.Types.ObjectId, ref: "Enquiry" },
    bookingReference: { type: String, default: "" },
    idempotencyKey: { type: String },
    amountPaise: { type: Number },
    currency: { type: String, default: "INR" },
    webhookEventIds: { type: [String], default: [] },
    capturedAt: { type: Date },
    failureReason: { type: String, default: "" },
    razorpayOrderId: { type: String },
    razorpayQrCodeId: { type: String },
    razorpayQrCodeCreationToken: { type: String },
    razorpayQrCodeCreationStartedAt: { type: Date },
    razorpayPaymentId: { type: String },
    signatureVerifiedAt: { type: Date },
    whatsappNotifications: {
      type: [{
        paymentId: { type: String, required: true },
        recipient: { type: String, enum: ["customer", "owner"], required: true },
        phoneNumber: { type: String, default: "" },
        status: {
          type: String,
          enum: ["sending", "sent", "delivered", "read", "failed"],
          required: true,
        },
        messageId: { type: String, default: "" },
        lastError: { type: String, default: "" },
        attemptedAt: { type: Date, required: true },
      }],
      default: [],
    },
  },
  { timestamps: true }
);

PaymentSchema.index({ idempotencyKey: 1 }, { unique: true, sparse: true });
PaymentSchema.index({ razorpayOrderId: 1 }, { unique: true, sparse: true });
PaymentSchema.index({ razorpayQrCodeId: 1 }, { unique: true, sparse: true });
PaymentSchema.index({ razorpayPaymentId: 1 }, { unique: true, sparse: true });
PaymentSchema.index(
  { bookingReference: 1 },
  {
    unique: true,
    partialFilterExpression: {
      bookingReference: { $type: "string", $gt: "" },
      paymentStatus: "pending",
    },
  }
);

if (mongoose.models && mongoose.models.Payment) {
  delete mongoose.models.Payment;
}

const Payment = model("Payment", PaymentSchema);

export default Payment;
