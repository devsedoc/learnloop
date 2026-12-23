// Checks that a student only gets the courses they paid for, and that the
// server doesn't log passwords or tokens. Razorpay and email are faked.
// Needs MongoDB on this computer:  npm test   (from server/)

const { test, before, after, beforeEach } = require("node:test")
const assert = require("node:assert/strict")
const crypto = require("node:crypto")
const util = require("node:util")

const url = process.env.TEST_MONGODB_URL || "mongodb://127.0.0.1:27017"
if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(url)) {
  throw new Error("TEST_MONGODB_URL must be a local MongoDB, without a database name.")
}

// Set before loading the app, so a real .env can't replace them
process.env.JWT_SECRET = "test-jwt-secret"
process.env.RAZORPAY_KEY = "rzp_test_key"
process.env.RAZORPAY_SECRET = "test-razorpay-secret"

const sentEmails = []
require.cache[require.resolve("../utils/mailSender")] = {
  exports: async (email, title, body) => {
    sentEmails.push({ email, title, body })
    return {}
  },
}

const express = require("express")
const cookieParser = require("cookie-parser")
const jwt = require("jsonwebtoken")
const mongoose = require("mongoose")
const { instance } = require("../config/razorpay")
const { auth, isInstructor } = require("../middleware/auth")
const { getAllUserDetails } = require("../controllers/profile")
const { resetPasswordToken } = require("../controllers/resetPassword")
const Course = require("../models/Course")
const CourseProgress = require("../models/CourseProgress")
const User = require("../models/User")

// A stand-in for Razorpay's servers
let orders, payments, captureCalls, onCapture
instance.orders.create = async ({ amount, currency }) => {
  const order = { id: `order_${orders.size + 1}`, amount, currency }
  orders.set(order.id, order)
  return order
}
instance.payments.fetch = async (id) => {
  if (!payments.has(id)) throw { statusCode: 400, error: { description: "no such payment" } }
  return { ...payments.get(id) }
}
instance.payments.capture = async (id, amount, currency) => {
  captureCalls.push({ id, amount, currency })
  return onCapture(id)
}

let server, base
before(async () => {
  await mongoose.connect(url, {
    dbName: `learnloop_test_${process.pid}`,
    serverSelectionTimeoutMS: 3000,
  })
  const app = express()
  app.use(express.json(), cookieParser())
  app.use("/payment", require("../routes/Payments"))
  app.get("/me", auth, getAllUserDetails)
  app.get("/instructor", auth, isInstructor, (req, res) => res.json({ success: true }))
  app.post("/reset", resetPasswordToken)
  server = app.listen(0, "127.0.0.1")
  await new Promise((resolve) => server.once("listening", resolve))
  base = `http://127.0.0.1:${server.address().port}`
})

after(async () => {
  server?.close()
  if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase()
  await mongoose.disconnect()
})

let student, otherStudent, cheap, expensive
beforeEach(async () => {
  await mongoose.connection.dropDatabase()
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()))
  orders = new Map()
  payments = new Map()
  captureCalls = []
  onCapture = (id) => {
    payments.get(id).status = "captured"
    return { ...payments.get(id) }
  }
  sentEmails.length = 0
  student = await addUser("student@example.test", "Student")
  otherStudent = await addUser("other@example.test", "Student")
  cheap = await addCourse("Cheap", 100)
  expensive = await addCourse("Expensive", 5000)
})

const addUser = (email, accountType) =>
  User.create({
    firstName: "Test",
    lastName: accountType,
    email,
    password: "HASH-THAT-MUST-NOT-BE-LOGGED",
    accountType,
    additionalDetails: new mongoose.Types.ObjectId(),
  })

const addCourse = (courseName, price) =>
  Course.create({
    courseName,
    price,
    tag: ["test"],
    instructor: new mongoose.Types.ObjectId(),
    status: "Published",
  })

const call = async (user, method, path, body) => {
  const token = jwt.sign(
    { id: user.id, email: user.email, accountType: user.accountType },
    process.env.JWT_SECRET
  )
  const response = await fetch(base + path, {
    method,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: body && JSON.stringify(body),
  })
  return { status: response.status, body: await response.json() }
}

// Places an order, "pays" it, and returns what the browser would send back
const pay = async (user, courses, payment = {}) => {
  const ids = courses.map((c) => c.id)
  const { status, body } = await call(user, "POST", "/payment/capturePayment", { courses: ids })
  assert.equal(status, 200)
  const order = body.data
  const paymentId = `pay_${payments.size + 1}`
  payments.set(paymentId, {
    id: paymentId,
    order_id: order.id,
    amount: order.amount,
    currency: order.currency,
    status: "captured",
    ...payment,
  })
  return {
    razorpay_order_id: order.id,
    razorpay_payment_id: paymentId,
    razorpay_signature: crypto
      .createHmac("sha256", process.env.RAZORPAY_SECRET)
      .update(`${order.id}|${paymentId}`)
      .digest("hex"),
    courses: ids,
  }
}

const verify = (user, body) => call(user, "POST", "/payment/verifyPayment", body)

const enrolledIn = async (user) => {
  const inCourses = await Course.find({ studentsEnroled: user._id }).sort("courseName")
  const { courses, courseProgress } = await User.findById(user._id)
  // The three places that record an enrollment must agree
  assert.deepEqual(courses.map(String).sort(), inCourses.map((c) => c.id).sort())
  assert.equal(courseProgress.length, inCourses.length)
  assert.equal(await CourseProgress.countDocuments({ userId: user._id }), inCourses.length)
  return inCourses.map((c) => c.courseName)
}

test("a valid payment enrolls the student in every course on the order", async () => {
  const receipt = await pay(student, [cheap, expensive])
  assert.equal((await verify(student, receipt)).status, 200)
  assert.deepEqual(await enrolledIn(student), ["Cheap", "Expensive"])
  assert.equal(sentEmails.length, 2)
})

test("checkout gets the public key with the order, and never the secret", async () => {
  const { body } = await call(student, "POST", "/payment/capturePayment", { courses: [cheap.id] })
  assert.equal(body.key, process.env.RAZORPAY_KEY)
  assert.ok(!JSON.stringify(body).includes(process.env.RAZORPAY_SECRET))
})

test("paying for a cheap course and asking for an expensive one is rejected", async () => {
  const receipt = await pay(student, [cheap])
  for (const courses of [[expensive.id], [cheap.id, expensive.id]]) {
    assert.equal((await verify(student, { ...receipt, courses })).status, 400)
  }
  assert.deepEqual(await enrolledIn(student), [])
  // The honest request still works afterwards
  assert.equal((await verify(student, receipt)).status, 200)
  assert.deepEqual(await enrolledIn(student), ["Cheap"])
})

test("another student's payment is rejected", async () => {
  const receipt = await pay(student, [cheap])
  assert.equal((await verify(otherStudent, receipt)).status, 400)
  assert.deepEqual(await enrolledIn(otherStudent), [])
})

test("a forged signature is rejected", async () => {
  const receipt = await pay(student, [cheap])
  const razorpay_signature = "0".repeat(64)
  assert.equal((await verify(student, { ...receipt, razorpay_signature })).status, 400)
  assert.deepEqual(await enrolledIn(student), [])
})

for (const [what, payment] of [
  ["a different amount", { amount: 100 }],
  ["a different currency", { currency: "USD" }],
  ["a different order", { order_id: "order_other" }],
  ["a failed payment", { status: "failed" }],
  ["a refunded payment", { status: "refunded" }],
]) {
  test(`${what} is rejected`, async () => {
    const receipt = await pay(student, [cheap], payment)
    assert.equal((await verify(student, receipt)).status, 400)
    assert.deepEqual(await enrolledIn(student), [])
    assert.equal(captureCalls.length, 0)
  })
}

test("an authorized payment is captured for the order amount, then enrolled", async () => {
  const receipt = await pay(student, [cheap], { status: "authorized" })
  assert.equal((await verify(student, receipt)).status, 200)
  assert.deepEqual(captureCalls, [{ id: "pay_1", amount: 10000, currency: "INR" }])
  assert.deepEqual(await enrolledIn(student), ["Cheap"])
})

test("if auto-capture gets there first, the student is still enrolled", async () => {
  const receipt = await pay(student, [cheap], { status: "authorized" })
  onCapture = (id) => {
    payments.get(id).status = "captured"
    throw { statusCode: 400, error: { description: "already captured" } }
  }
  assert.equal((await verify(student, receipt)).status, 200)
  assert.deepEqual(await enrolledIn(student), ["Cheap"])
})

test("a payment that can't be captured does not enroll", async () => {
  const receipt = await pay(student, [cheap], { status: "authorized" })
  onCapture = () => {
    throw { statusCode: 400, error: { description: "capture failed" } }
  }
  assert.equal((await verify(student, receipt)).status, 400)
  assert.deepEqual(await enrolledIn(student), [])
})

test("verifying twice, or many times at once, enrolls and emails once", async () => {
  const receipt = await pay(student, [cheap])
  const results = await Promise.all(Array.from({ length: 10 }, () => verify(student, receipt)))
  results.push(await verify(student, receipt))
  assert.deepEqual(results.map((r) => r.status), Array(11).fill(200))
  assert.deepEqual(await enrolledIn(student), ["Cheap"])
  assert.equal(sentEmails.length, 1)
})

test("a retry finishes an enrollment that stopped halfway", async (t) => {
  const receipt = await pay(student, [cheap])
  const failOnce = t.mock.method(User, "findByIdAndUpdate", () => {
    throw new Error("database went away")
  })
  assert.equal((await verify(student, receipt)).status, 500)
  failOnce.mock.restore()
  assert.equal((await verify(student, receipt)).status, 200)
  assert.deepEqual(await enrolledIn(student), ["Cheap"])
})

test("password hashes and tokens are not logged", async (t) => {
  let logged = ""
  for (const level of ["log", "info", "warn", "error", "debug"]) {
    t.mock.method(console, level, (...args) => {
      logged += util.format(...args) + "\n"
    })
  }
  const instructor = await addUser("teacher@example.test", "Instructor")
  assert.equal((await call(instructor, "GET", "/instructor")).status, 200)
  assert.equal((await call(student, "GET", "/me")).status, 200)
  assert.equal((await call(student, "POST", "/reset", { email: student.email })).body.success, true)

  const { token } = await User.findById(student._id)
  assert.match(token, /^[0-9a-f]{40}$/)
  assert.ok(!logged.includes("HASH-THAT-MUST-NOT-BE-LOGGED"), "a password hash was logged")
  assert.ok(!logged.includes(token), "a password reset token was logged")
  assert.ok(!logged.includes(student.email), "an email address was logged")
})
