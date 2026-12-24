// Adds a few published sample courses to a database, such as production, so the
// catalogue isn't empty. Also adds the topics they belong to, if missing.
//
// Safe to re-run: it skips courses this instructor already has.
// It never edits other courses and never deletes anything.
//
// Sign up on the site as an Instructor first; the courses are added to that account.
// Usage (from server/), PowerShell:
//   $env:MONGODB_URL = "<your production connection string>"
//   node scripts/add-sample-courses.js you@example.com          # dry run
//   node scripts/add-sample-courses.js you@example.com --yes    # actually adds them
//   Remove-Item Env:MONGODB_URL             # forget the string afterwards

require("dotenv").config()
const mongoose = require("mongoose")
const Category = require("../models/Category")
const Course = require("../models/Course")
const Section = require("../models/Section")
const SubSection = require("../models/Subsection")
const User = require("../models/User")

// Public sample media hosted on Cloudinary's demo account
const VIDEO = "https://res.cloudinary.com/demo/video/upload/dog.mp4"
const titleCard = (title, color) =>
  "https://res.cloudinary.com/demo/image/upload/w_640,h_360,c_fill,e_colorize:100," +
  `co_rgb:${color}/l_text:Arial_48_bold:${encodeURIComponent(title)},co_white,w_560,c_fit/fl_layer_apply/sample.jpg`

const TOPICS = {
  "Web Development": "Building websites and web apps, front end to back end.",
  "Programming Fundamentals": "Core programming and problem-solving skills.",
}

// None are free: Razorpay can't create an order for ₹0, so nobody could enroll.
const COURSES = [
  {
    topic: "Web Development",
    name: "React from the Ground Up",
    description: "Sample course. Components, state, effects and routing, by building a small notes app.",
    learn: "Build React components\nManage state with hooks\nAdd routing with React Router",
    price: 499,
    tags: ["react", "javascript", "frontend"],
    color: "0f766e",
    sections: [
      ["Getting started", ["Setting up the project", "Your first component", "Props"]],
      ["State and effects", ["useState", "useEffect", "Fetching data"]],
    ],
  },
  {
    topic: "Web Development",
    name: "REST APIs with Node and Express",
    description: "Sample course. Design and build a JSON API with authentication and a MongoDB database.",
    learn: "Structure an Express app\nModel data with Mongoose\nProtect routes with JWT",
    price: 699,
    tags: ["node", "express", "mongodb", "backend"],
    color: "1e3a8a",
    sections: [
      ["Express basics", ["Routes and middleware", "Request validation"]],
      ["Data and auth", ["Mongoose models", "Password hashing", "JWT sessions"]],
    ],
  },
  {
    topic: "Programming Fundamentals",
    name: "Data Structures in C++",
    description: "Sample course. Arrays, linked lists, stacks, queues and trees, with practice problems.",
    learn: "Pick the right data structure\nAnalyse time complexity\nSolve interview-style problems",
    price: 399,
    tags: ["cpp", "dsa"],
    color: "7c2d12",
    sections: [
      ["Linear structures", ["Arrays", "Linked lists", "Stacks and queues"]],
      ["Trees", ["Binary trees", "Binary search trees"]],
    ],
  },
]

async function addCourse(c, instructor) {
  const category = await Category.findOneAndUpdate(
    { name: c.topic },
    { $setOnInsert: { description: TOPICS[c.topic], courses: [] } },
    { upsert: true, returnDocument: "after" }
  )
  const courseContent = []
  for (const [sectionName, lectures] of c.sections) {
    const subs = await SubSection.insertMany(
      lectures.map((title) => ({
        title,
        description: "Sample lecture with a placeholder video.",
        timeDuration: "10",
        videoUrl: VIDEO,
      }))
    )
    courseContent.push(await Section.create({ sectionName, subSection: subs }))
  }
  const course = await Course.create({
    courseName: c.name,
    courseDescription: c.description,
    instructor,
    whatYouWillLearn: c.learn,
    courseContent,
    price: c.price,
    thumbnail: titleCard(c.name, c.color),
    tag: c.tags,
    category,
    instructions: ["A laptop with internet access", "No prior experience needed"],
    status: "Published",
  })
  await Category.updateOne({ _id: category._id }, { $addToSet: { courses: course._id } })
  await User.updateOne({ _id: instructor._id }, { $addToSet: { courses: course._id } })
}

async function main() {
  const url = process.env.MONGODB_URL
  const write = process.argv.includes("--yes")
  const email = process.argv.slice(2).find((a) => !a.startsWith("--"))
  if (!url || !email) {
    throw new Error("Set MONGODB_URL and pass the instructor's email. See the usage notes at the top of this file.")
  }

  await mongoose.connect(url)
  // Where we are connected, without the password
  console.log(`Database: ${mongoose.connection.host}/${mongoose.connection.name}`)

  const instructor = await User.findOne({ email, accountType: "Instructor" })
  if (!instructor) {
    throw new Error(`No Instructor account for ${email} in this database. Sign up on the site as an Instructor first.`)
  }

  const existing = await Course.distinct("courseName", { instructor: instructor._id })
  const missing = COURSES.filter((c) => !existing.includes(c.name))
  for (const c of missing) {
    if (write) await addCourse(c, instructor)
    console.log(`${write ? "Added" : "Would add"}: ${c.name} (${c.topic})`)
  }
  if (!missing.length) console.log("Nothing to add.")
  else if (!write) console.log("Dry run only. Run again with --yes to add them.")
}

main()
  .catch((err) => {
    console.error("Failed:", err.message)
    process.exitCode = 1
  })
  .finally(() => mongoose.disconnect())
