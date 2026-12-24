// The shared student account behind "Try the demo account" on the login page.
// The address can't receive mail (.invalid is reserved for that), and the
// password is random, so the only way in is the demo-login route.
const crypto = require("crypto")
const bcrypt = require("bcrypt")
const Course = require("../models/Course")
const CourseProgress = require("../models/CourseProgress")
const Profile = require("../models/Profile")
const User = require("../models/User")

const DEMO_EMAIL = "demo.student@learnloop.invalid"

// Creates the account the first time, enrolls it in the two oldest published
// courses, and clears its progress so each visitor starts fresh.
async function prepare() {
  let user = await User.findOne({ email: DEMO_EMAIL })
  if (!user) {
    const profile = await Profile.create({
      gender: null,
      dateOfBirth: null,
      about: null,
      contactNumber: null,
    })
    user = await User.create({
      firstName: "Demo",
      lastName: "Student",
      email: DEMO_EMAIL,
      password: await bcrypt.hash(crypto.randomBytes(24).toString("hex"), 10),
      accountType: "Student",
      additionalDetails: profile._id,
      image: "",
    })
  }

  const courses = (
    await Course.find({ status: "Published" })
      .sort({ createdAt: 1 })
      .limit(2)
      .select("_id")
  ).map((course) => course._id)
  await Course.updateMany(
    { _id: { $in: courses } },
    { $addToSet: { studentsEnroled: user._id } }
  )
  for (const courseID of courses) {
    await CourseProgress.updateOne(
      { courseID, userId: user._id },
      { $set: { completedVideos: [] } },
      { upsert: true }
    )
  }
  return User.findByIdAndUpdate(
    user._id,
    { $addToSet: { courses: { $each: courses } } },
    { returnDocument: "after" }
  ).populate("additionalDetails")
}

// One at a time, so two first visitors can't create the account twice
let queue = Promise.resolve()
exports.prepareDemoUser = () => {
  const result = queue.then(prepare)
  queue = result.catch(() => {})
  return result
}

exports.DEMO_EMAIL = DEMO_EMAIL
