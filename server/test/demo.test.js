// Checks the shared demo account: it opens without a password, starts fresh each
// time, and can't be changed, locked, used to pay, or used to post reviews.
// Needs MongoDB on this computer:  npm test   (from server/)

const { test, before, after, beforeEach } = require("node:test")
const assert = require("node:assert/strict")

const url = process.env.TEST_MONGODB_URL || "mongodb://127.0.0.1:27017"
if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(url)) {
  throw new Error("TEST_MONGODB_URL must be a local MongoDB, without a database name.")
}

// Set before loading the app, so a real .env can't replace it
process.env.JWT_SECRET = "test-jwt-secret"

let mails = 0
require.cache[require.resolve("../utils/mailSender")] = {
  exports: async () => {
    mails++
    return { response: "ok" }
  },
}

const express = require("express")
const cookieParser = require("cookie-parser")
const jwt = require("jsonwebtoken")
const mongoose = require("mongoose")
const Course = require("../models/Course")
const CourseProgress = require("../models/CourseProgress")
const Profile = require("../models/Profile")
const User = require("../models/User")
const { DEMO_EMAIL } = require("../utils/demoAccount")

let server, base

before(async () => {
  await mongoose.connect(url, {
    dbName: `learnloop_demo_test_${process.pid}`,
    serverSelectionTimeoutMS: 3000,
  })
  const app = express()
  app.use(express.json(), cookieParser())
  app.use("/auth", require("../routes/user"))
  app.use("/profile", require("../routes/profile"))
  app.use("/course", require("../routes/Course"))
  app.use("/payment", require("../routes/Payments"))
  await new Promise((done) => (server = app.listen(0, "127.0.0.1", done)))
  base = `http://127.0.0.1:${server.address().port}`
})

beforeEach(async () => {
  await mongoose.connection.dropDatabase()
  await CourseProgress.init()
  mails = 0
  const instructor = new mongoose.Types.ObjectId()
  const course = (courseName, status, day) => ({
    courseName,
    status,
    instructor,
    price: 499,
    tag: ["test"],
    instructions: ["None"],
    createdAt: new Date(2026, 0, day),
  })
  await Course.create([
    course("Third", "Published", 4),
    course("Draft", "Draft", 1),
    course("First", "Published", 2),
    course("Second", "Published", 3),
  ])
})

after(async () => {
  server?.close()
  if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase()
  await mongoose.disconnect()
})

async function send(method, path, body = {}, token) {
  const response = await fetch(base + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    ...(method !== "GET" && { body: JSON.stringify(body) }),
  })
  return { status: response.status, body: await response.json() }
}

const openDemo = async () => (await send("POST", "/auth/demo-login")).body

test("opens a student account with the two oldest published courses", async () => {
  const { success, token, user } = await openDemo()
  assert.equal(success, true)
  assert.equal(user.accountType, "Student")
  assert.equal(user.password, undefined)
  const enrolled = await send("GET", "/profile/getEnrolledCourses", {}, token)
  assert.deepEqual(enrolled.body.data.map((c) => c.courseName).sort(), ["First", "Second"])
})

test("visitors arriving together share one account", async () => {
  await Promise.all([openDemo(), openDemo(), openDemo()])
  assert.equal(await User.countDocuments({ email: DEMO_EMAIL }), 1)
  assert.equal(await CourseProgress.countDocuments(), 2)
  const first = await Course.findOne({ courseName: "First" })
  assert.equal(first.studentsEnroled.length, 1)
})

test("each visitor starts with no lessons finished", async () => {
  await openDemo()
  await CourseProgress.updateMany({}, { completedVideos: [new mongoose.Types.ObjectId()] })
  await openDemo()
  assert.equal(await CourseProgress.countDocuments({ completedVideos: { $size: 0 } }), 2)
})

test("works when there are no courses yet", async () => {
  await Course.deleteMany({})
  assert.equal((await openDemo()).success, true)
})

const BLOCKED = [
  ["DELETE", "/profile/deleteProfile"],
  ["PUT", "/profile/updateProfile"],
  ["PUT", "/profile/updateDisplayPicture"],
  ["POST", "/auth/changepassword"],
  ["POST", "/course/createRating"],
  ["POST", "/payment/capturePayment"],
  ["POST", "/payment/verifyPayment"],
  ["POST", "/payment/sendPaymentSuccessEmail"],
]
for (const [method, path] of BLOCKED) {
  test(`the demo account can't use ${path}`, async () => {
    const { token } = await openDemo()
    const before = JSON.stringify([await User.find().lean(), await Course.find().lean()])
    const response = await send(method, path, { firstName: "Changed" }, token)
    assert.equal(response.status, 403)
    assert.match(response.body.message, /demo account/)
    assert.equal(JSON.stringify([await User.find().lean(), await Course.find().lean()]), before)
    assert.equal(mails, 0)
  })
}

test("nobody can request a password reset for the demo account", async () => {
  await openDemo()
  const response = await send("POST", "/auth/reset-password-token", { email: DEMO_EMAIL })
  assert.equal(response.status, 403)
  assert.equal(mails, 0)
})

test("other students are not affected", async () => {
  const user = await User.create({
    firstName: "Asha",
    lastName: "Test",
    email: "asha@test.test",
    password: "not-a-real-hash",
    accountType: "Student",
    additionalDetails: await Profile.create({}),
  })
  const token = jwt.sign({ id: user._id, email: user.email }, process.env.JWT_SECRET)
  const response = await send("PUT", "/profile/updateProfile", { firstName: "Asha", lastName: "New" }, token)
  assert.equal(response.status, 200)
  const reset = await send("POST", "/auth/reset-password-token", { email: user.email })
  assert.equal(reset.body.success, true)
  assert.equal(mails, 1)
})
