// Import the required modules
const express = require("express")
const router = express.Router()

// Import the required controllers and middleware functions
const {
  login,
  demoLogin,
  signup,
  sendotp,
  changePassword,
} = require("../controllers/Auth")
const {
  resetPasswordToken,
  resetPassword,
} = require("../controllers/resetPassword")

const { auth, notDemo, requireText } = require("../middleware/auth")

// Routes for Login, Signup, and Authentication

// ********************************************************************************************************
//                                      Authentication routes
// ********************************************************************************************************

// Route for user login
router.post("/login", requireText("email", "password"), login)

// Route for opening the shared demo student account
router.post("/demo-login", demoLogin)

// Route for user signup
router.post("/signup", requireText("email", "password", "otp"), signup)

// Route for sending OTP to the user's email
router.post("/sendotp", requireText("email"), sendotp)

// Route for Changing the password
router.post("/changepassword", auth, notDemo, changePassword)

// ********************************************************************************************************
//                                      Reset Password
// ********************************************************************************************************

// Route for generating a reset password token
router.post("/reset-password-token", requireText("email"), notDemo, resetPasswordToken)

// Route for resetting user's password after verification
router.post("/reset-password", requireText("token", "password"), resetPassword)

// Export the router for use in the main application
module.exports = router
