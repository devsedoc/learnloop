// Checks that a password can be reset only with the emailed link, and only once.
// Email is faked. Needs MongoDB on this computer:  npm test   (from server/)

const { test, before, after, beforeEach } = require("node:test")
const assert = require("node:assert/strict")

const url = process.env.TEST_MONGODB_URL || "mongodb://127.0.0.1:27017"
if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(url)) {
  throw new Error("TEST_MONGODB_URL must be a local MongoDB, without a database name.")
}

// Set before loading the app, so a real .env can't replace it
process.env.JWT_SECRET = "test-jwt-secret"

let mails = []
require.cache[require.resolve("../utils/mailSender")] = {
  exports: async (to, subject, body) => {
    mails.push({ to, body })
    return { response: "ok" }
  },
}

const bcrypt = require("bcrypt")
const express = require("express")
const cookieParser = require("cookie-parser")
const mongoose = require("mongoose")
const Profile = require("../models/Profile")
const User = require("../models/User")

const EMAIL = "asha@test.test"
let server, base

before(async () => {
  await mongoose.connect(url, {
    dbName: `learnloop_reset_test_${process.pid}`,
    serverSelectionTimeoutMS: 3000,
  })
  const app = express()
  app.use(express.json(), cookieParser())
  app.use("/auth", require("../routes/user"))
  await new Promise((done) => (server = app.listen(0, "127.0.0.1", done)))
  base = `http://127.0.0.1:${server.address().port}/auth`
})

beforeEach(async () => {
  await mongoose.connection.dropDatabase()
  mails = []
  await User.create({
    firstName: "Asha",
    lastName: "Test",
    email: EMAIL,
    password: await bcrypt.hash("old-password", 4),
    accountType: "Student",
    additionalDetails: await Profile.create({}),
  })
})

after(async () => {
  server?.close()
  if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase()
  await mongoose.disconnect()
})

async function send(path, body) {
  const response = await fetch(base + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
  return { status: response.status, body: await response.json() }
}

async function askForLink() {
  await send("/reset-password-token", { email: EMAIL })
  return mails.at(-1).body.match(/update-password\/([0-9a-f]+)/)[1]
}
const reset = (token, password = "new-password") =>
  send("/reset-password", { token, password, confirmPassword: password })
const passwordIs = async (password) =>
  bcrypt.compare(password, (await User.findOne({ email: EMAIL })).password)

test("the emailed link resets the password, and the new one logs in", async () => {
  const response = await reset(await askForLink())
  assert.equal(response.body.success, true)
  const login = await send("/login", { email: EMAIL, password: "new-password" })
  assert.equal(login.status, 200)
})

test("a link can't be used twice", async () => {
  const token = await askForLink()
  await reset(token)
  const again = await reset(token, "someone-else")
  assert.equal(again.body.success, false)
  assert.equal(await passwordIs("new-password"), true)
})

test("an expired link is refused", async () => {
  const token = await askForLink()
  await User.updateOne({ email: EMAIL }, { resetPasswordExpires: Date.now() - 1000 })
  assert.equal((await reset(token)).status, 403)
  assert.equal(await passwordIs("old-password"), true)
})

for (const token of [{ $ne: null }, { $regex: "." }, ["x"], null, "", undefined]) {
  test(`${JSON.stringify(token)} is refused as a reset token`, async () => {
    await askForLink()
    assert.equal((await reset(token)).status, 400)
    assert.equal(await passwordIs("old-password"), true)
  })
}

const anyone = { $ne: null }
for (const [path, body] of [
  ["/login", { email: anyone, password: "old-password" }],
  ["/sendotp", { email: anyone }],
  ["/signup", { email: anyone, password: "x", confirmPassword: "x", otp: "1", firstName: "A", lastName: "B", accountType: "Student" }],
  ["/reset-password-token", { email: anyone }],
]) {
  test(`${path} refuses a query object as the email`, async () => {
    assert.equal((await send(path, body)).status, 400)
    assert.equal(mails.length, 0)
  })
}
