// Checks that course pages and reviews never send out anyone's email or phone.
// Needs MongoDB on this computer:  npm test   (from server/)

const { test, before, after } = require("node:test")
const assert = require("node:assert/strict")

const url = process.env.TEST_MONGODB_URL || "mongodb://127.0.0.1:27017"
if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(url)) {
  throw new Error("TEST_MONGODB_URL must be a local MongoDB, without a database name.")
}

// Set before loading the app, so a real .env can't replace it
process.env.JWT_SECRET = "test-jwt-secret"

const express = require("express")
const cookieParser = require("cookie-parser")
const jwt = require("jsonwebtoken")
const mongoose = require("mongoose")
const Category = require("../models/Category")
const Course = require("../models/Course")
const Profile = require("../models/Profile")
const RatingAndReview = require("../models/RatingandReview")
const User = require("../models/User")

let server, base, course, teacher

before(async () => {
  await mongoose.connect(url, {
    dbName: `learnloop_public_test_${process.pid}`,
    serverSelectionTimeoutMS: 3000,
  })

  const addUser = async (firstName, accountType) =>
    User.create({
      firstName,
      lastName: "Test",
      email: `${firstName.toLowerCase()}@private.test`,
      password: "not-a-real-hash",
      accountType,
      image: "https://example.test/photo.png",
      additionalDetails: await Profile.create({
        about: "Teaches things",
        contactNumber: 5550001111,
      }),
    })
  teacher = await addUser("Tara", "Instructor")
  const student = await addUser("Sam", "Student")

  const category = await Category.create({ name: "Testing", description: "Tests" })
  course = await Course.create({
    courseName: "Test course",
    courseDescription: "A course",
    instructor: teacher,
    price: 100,
    category,
    tag: ["test"],
    instructions: ["None"],
    status: "Published",
  })
  await RatingAndReview.create({ user: student, course, rating: 5, review: "Good" })

  const app = express()
  app.use(express.json(), cookieParser())
  app.use("/course", require("../routes/Course"))
  await new Promise((done) => (server = app.listen(0, "127.0.0.1", done)))
  base = `http://127.0.0.1:${server.address().port}/course`
})

after(async () => {
  server?.close()
  if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase()
  await mongoose.disconnect()
})

async function read(path, body, user) {
  const response = await fetch(base + path, {
    method: body ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      ...(user && {
        Authorization: `Bearer ${jwt.sign(
          { id: user._id, email: user.email },
          process.env.JWT_SECRET
        )}`,
      }),
    },
    body: body && JSON.stringify(body),
  })
  const text = await response.text()
  assert.equal(response.status, 200, text)
  assert.doesNotMatch(text, /@private\.test/)
  assert.doesNotMatch(text, /5550001111/)
  return JSON.parse(text).data
}

test("the course list shows the instructor's name but no email", async () => {
  const [listed] = await read("/getAllCourses")
  assert.equal(listed.instructor.firstName, "Tara")
})

test("a course page shows the instructor's name and bio but no email or phone", async () => {
  const { courseDetails } = await read("/getCourseDetails", { courseId: course._id })
  assert.equal(courseDetails.instructor.firstName, "Tara")
  assert.equal(courseDetails.instructor.additionalDetails.about, "Teaches things")
})

test("the full course and the edited course have no email or phone", async () => {
  const full = await read("/getFullCourseDetails", { courseId: course._id }, teacher)
  assert.equal(full.courseDetails.instructor.firstName, "Tara")
  const edited = await read("/editCourse", { courseId: course._id, courseName: "New name" }, teacher)
  assert.equal(edited.courseName, "New name")
})

test("reviews show the student's name but no email", async () => {
  const [review] = await read("/getReviews")
  assert.equal(review.user.firstName, "Sam")
})
