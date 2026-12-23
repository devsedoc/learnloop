// Checks that an instructor can change sections and lessons only in their own
// course. Video uploads are faked.
// Needs MongoDB on this computer:  npm test   (from server/)

const { test, before, after, beforeEach } = require("node:test")
const assert = require("node:assert/strict")

const url = process.env.TEST_MONGODB_URL || "mongodb://127.0.0.1:27017"
if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(url)) {
  throw new Error("TEST_MONGODB_URL must be a local MongoDB, without a database name.")
}

// Set before loading the app, so a real .env can't replace it
process.env.JWT_SECRET = "test-jwt-secret"

let uploads = 0
require.cache[require.resolve("../utils/imageUploader")] = {
  exports: {
    uploadImageToCloudinary: async () => {
      uploads++
      return { secure_url: "https://example.test/new.mp4", duration: 5 }
    },
  },
}

const express = require("express")
const cookieParser = require("cookie-parser")
const fileUpload = require("express-fileupload")
const jwt = require("jsonwebtoken")
const mongoose = require("mongoose")
const Course = require("../models/Course")
const Profile = require("../models/Profile")
const Section = require("../models/Section")
const SubSection = require("../models/Subsection")
const User = require("../models/User")

let server, base, mine, theirs

// An instructor with one course, one section and one lesson
async function addInstructor(firstName) {
  const user = await User.create({
    firstName,
    lastName: "Test",
    email: `${firstName.toLowerCase()}@test.test`,
    password: "not-a-real-hash",
    accountType: "Instructor",
    image: "https://example.test/photo.png",
    additionalDetails: await Profile.create({}),
  })
  const lesson = await SubSection.create({ title: "Lesson", videoUrl: "https://example.test/old.mp4" })
  const section = await Section.create({ sectionName: "Section", subSection: [lesson] })
  const course = await Course.create({
    courseName: `${firstName}'s course`,
    instructor: user,
    courseContent: [section],
    tag: ["test"],
    instructions: ["None"],
  })
  return {
    token: jwt.sign({ id: user._id, email: user.email }, process.env.JWT_SECRET),
    courseId: course.id,
    sectionId: section.id,
    subSectionId: lesson.id,
  }
}

before(async () => {
  await mongoose.connect(url, {
    dbName: `learnloop_ownership_test_${process.pid}`,
    serverSelectionTimeoutMS: 3000,
  })
  const app = express()
  app.use(express.json(), cookieParser(), fileUpload())
  app.use("/course", require("../routes/Course"))
  await new Promise((done) => (server = app.listen(0, "127.0.0.1", done)))
  base = `http://127.0.0.1:${server.address().port}/course`
})

beforeEach(async () => {
  await mongoose.connection.dropDatabase()
  uploads = 0
  mine = await addInstructor("Mina")
  theirs = await addInstructor("Theo")
})

after(async () => {
  server?.close()
  if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase()
  await mongoose.disconnect()
})

// Always signed in as Mina
async function send(path, fields) {
  const upload = path === "/addSubSection"
  let body = JSON.stringify(fields)
  if (upload) {
    body = new FormData()
    for (const [name, value] of Object.entries(fields)) body.append(name, value)
    body.append("video", new Blob(["video"]), "video.mp4")
  }
  const response = await fetch(base + path, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${mine.token}`,
      ...(!upload && { "Content-Type": "application/json" }),
    },
    body,
  })
  return { status: response.status, body: await response.json() }
}

const everything = async () =>
  JSON.stringify([await Course.find().lean(), await Section.find().lean(), await SubSection.find().lean()])

const text = { sectionName: "Changed", title: "Changed", description: "Changed" }
const ROUTES = [
  ["/addSection", ["courseId"]],
  ["/updateSection", ["courseId", "sectionId"]],
  ["/deleteSection", ["courseId", "sectionId"]],
  ["/addSubSection", ["sectionId"]],
  ["/updateSubSection", ["sectionId", "subSectionId"]],
  ["/deleteSubSection", ["sectionId", "subSectionId"]],
]
const pick = (from, fields) => Object.fromEntries(fields.map((f) => [f, from[f]]))

for (const [path, fields] of ROUTES) {
  test(`${path} works on your own course`, async () => {
    const before = await everything()
    const { status } = await send(path, { ...text, ...pick(mine, fields) })
    assert.equal(status, 200)
    assert.notEqual(await everything(), before)
  })

  test(`${path} is refused on someone else's course, and nothing changes`, async () => {
    const before = await everything()
    const { status } = await send(path, { ...text, ...pick(theirs, fields) })
    assert.equal(status, 403)
    assert.equal(await everything(), before)
    assert.equal(uploads, 0)
  })
}

test("your own course ID can't be used to reach someone else's section", async () => {
  const before = await everything()
  for (const path of ["/updateSection", "/deleteSection"]) {
    const { status } = await send(path, { ...text, courseId: mine.courseId, sectionId: theirs.sectionId })
    assert.equal(status, 403)
  }
  assert.equal(await everything(), before)
})

test("your own section ID can't be used to reach someone else's lesson", async () => {
  const before = await everything()
  for (const path of ["/updateSubSection", "/deleteSubSection"]) {
    const { status } = await send(path, { ...text, sectionId: mine.sectionId, subSectionId: theirs.subSectionId })
    assert.equal(status, 403)
  }
  assert.equal(await everything(), before)
})

test("missing IDs and query objects are refused", async () => {
  const before = await everything()
  for (const sectionId of [undefined, "", "abc", { $ne: null }]) {
    const { status } = await send("/deleteSection", { courseId: mine.courseId, sectionId })
    assert.equal(status, 400)
  }
  assert.equal(await everything(), before)
})
