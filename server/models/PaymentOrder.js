const mongoose = require("mongoose")

// What each Razorpay order was for, saved when the order is created.
// verifyPayment enrols from this record, not from what the browser sends.
const paymentOrderSchema = new mongoose.Schema(
  {
    orderId: { type: String, required: true, unique: true },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "user",
      required: true,
    },
    courses: [
      { type: mongoose.Schema.Types.ObjectId, ref: "Course", required: true },
    ],
    amount: { type: Number, required: true }, // in paise, as Razorpay counts it
    currency: { type: String, required: true },
  },
  { timestamps: true }
)

module.exports = mongoose.model("PaymentOrder", paymentOrderSchema)
