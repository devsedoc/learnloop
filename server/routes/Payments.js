// Import the required modules
const express = require("express")
const router = express.Router()
const {
  capturePayment,
  // verifySignature,
  verifyPayment,
  sendPaymentSuccessEmail,
} = require("../controllers/payments")
const { auth, isInstructor, isStudent, isAdmin, notDemo } = require("../middleware/auth")
router.post("/capturePayment", auth, notDemo, isStudent, capturePayment)
router.post("/verifyPayment", auth, notDemo, isStudent, verifyPayment)
router.post(
  "/sendPaymentSuccessEmail",
  auth,
  notDemo,
  isStudent,
  sendPaymentSuccessEmail
)
// router.post("/verifySignature", verifySignature)

module.exports = router
