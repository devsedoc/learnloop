const express = require("express")
const router = express.Router()

const { aiStatus, draftCourseCopy } = require("../controllers/Ai")
const { auth, isInstructor } = require("../middleware/auth")

// Tells the client whether to show the AI button (no key -> hidden)
router.get("/status", aiStatus)

// Only signed-in instructors can spend AI calls
router.post("/course-draft", auth, isInstructor, draftCourseCopy)

module.exports = router
