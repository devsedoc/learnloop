import { useEffect, useState } from "react"
import { FiCreditCard, FiPlayCircle, FiStar, FiUsers } from "react-icons/fi"
import { Link } from "react-router-dom"

import learningImg from "../assets/Images/learning.svg"
import deskImg from "../assets/Images/study-desk.svg"
import teachingImg from "../assets/Images/teaching.svg"
import Footer from "../components/Common/Footer"
import ReviewSlider from "../components/Common/ReviewSlider"
import CourseCard from "../components/core/Catalog/Course_Card"
import { apiConnector } from "../services/apiConnector"
import { catalogData, categories } from "../services/apis"

const details = [
  {
    icon: FiUsers,
    term: "Separate student and instructor accounts",
    text: "Each role has its own dashboard, and the API checks the role on every protected route.",
  },
  {
    icon: FiCreditCard,
    term: "Payments through Razorpay",
    text: "The server verifies the payment signature before a course is unlocked.",
  },
  {
    icon: FiPlayCircle,
    term: "Saved progress",
    text: "Finished lectures are recorded per student, so a course reopens where it was left.",
  },
  {
    icon: FiStar,
    term: "Reviews from enrolled students only",
    text: "A course can be rated only by someone who has bought it.",
  },
]

const learnerSteps = [
  "Create an account and confirm it with the code sent to your email",
  "Choose a course and pay",
  "Watch the lectures and mark them complete",
  "Rate the course when you finish",
]

const instructorSteps = [
  "Sign up as an instructor",
  "Add sections and lectures to a new course",
  "Upload the videos and publish",
  "Check enrolments and income on your dashboard",
]

function StepList({ title, steps, image }) {
  return (
    <div className="overflow-hidden rounded-xl bg-white">
      <img
        src={image}
        alt=""
        width={560}
        height={220}
        className="h-auto w-full"
      />
      <h3 className="px-6 pt-6 text-xl font-medium">{title}</h3>
      <ol className="flex flex-col gap-4 px-6 pb-8 pt-5">
        {steps.map((step, i) => (
          <li key={step} className="flex gap-4 text-richblack-800">
            <span className="w-5 shrink-0 font-mono text-richblack-600">
              {i + 1}.
            </span>
            <span>{step}</span>
          </li>
        ))}
      </ol>
    </div>
  )
}

function Home() {
  const [topics, setTopics] = useState([])
  const [popular, setPopular] = useState([])
  const [status, setStatus] = useState("loading")

  // An extra: if it fails, the topic links are still there.
  const loadPopular = async (categoryId) => {
    try {
      const res = await apiConnector("POST", catalogData.CATALOGPAGEDATA_API, {
        categoryId,
      })
      setPopular((res?.data?.data?.mostSellingCourses || []).slice(0, 3))
    } catch (error) {
      setPopular([])
    }
  }

  const loadTopics = async () => {
    setStatus("loading")
    try {
      const res = await apiConnector("GET", categories.CATEGORIES_API)
      const withCourses = (res?.data?.data || []).filter(
        (c) => c?.courses?.length > 0
      )
      setTopics(withCourses)
      setStatus("ready")
      if (withCourses.length) loadPopular(withCourses[0]._id)
    } catch (error) {
      setStatus("failed")
    }
  }

  useEffect(() => {
    loadTopics()
  }, [])

  return (
    <div className="text-richblack-5">
      {/* Intro */}
      <section className="border-b border-richblack-700">
        <div className="mx-auto grid w-11/12 max-w-maxContent items-center gap-12 py-12 lg:grid-cols-2 lg:py-16">
          <div>
            <h1 className="text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">
              Take a video course, or publish one of your own
            </h1>
            <p className="mt-5 max-w-[600px] text-lg leading-relaxed text-richblack-50">
              Learnloop is a course platform. Students buy courses and work
              through them lecture by lecture. Instructors build courses, upload
              the videos and see who has enrolled.
            </p>
            <div className="mt-8 flex flex-wrap gap-4">
              <Link
                to="/signup"
                className="rounded-lg bg-yellow-50 px-6 py-3 text-base font-medium text-richblack-900 transition-colors duration-150 hover:bg-yellow-25 active:bg-yellow-100"
              >
                Create an account
              </Link>
              <Link
                to="/login"
                className="rounded-lg border border-richblack-400 px-6 py-3 text-base font-medium text-richblack-5 transition-colors duration-150 hover:bg-richblack-800 active:bg-richblack-700"
              >
                Log in
              </Link>
            </div>
          </div>
          <img
            src={deskImg}
            alt="A desk by a window in the evening, with a course open on a laptop"
            width={640}
            height={520}
            className="h-auto w-full rounded-2xl"
          />
        </div>
      </section>

      {/* Topics, hidden only when the catalogue has no courses */}
      {(status !== "ready" || topics.length > 0) && (
        <section className="border-b border-richblack-700">
          <div className="mx-auto w-11/12 max-w-maxContent py-12">
            <h2 className="text-2xl font-semibold">Courses by topic</h2>
            <div role="status" className="text-richblack-50">
              {status === "loading" && (
                <p className="mt-6">
                  Loading courses. The first visit can take up to a minute while
                  the server wakes up.
                </p>
              )}
              {status === "failed" && (
                <p className="mt-6">
                  The courses didn't load.{" "}
                  <button
                    type="button"
                    onClick={loadTopics}
                    className="font-medium text-yellow-50 hover:underline"
                  >
                    Try again
                  </button>
                </p>
              )}
            </div>
            <ul className="mt-6 flex flex-wrap gap-3">
              {topics.map((topic) => (
                <li key={topic._id}>
                  <Link
                    to={`/catalog/${topic.name
                      .split(" ")
                      .join("-")
                      .toLowerCase()}`}
                    className="block rounded-lg border border-richblack-400 px-5 py-3 text-richblack-5 transition-colors duration-150 hover:bg-richblack-800"
                  >
                    {topic.name}
                  </Link>
                </li>
              ))}
            </ul>
            {popular.length > 0 && (
              <div className="mt-10 grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
                {popular.map((course) => (
                  <CourseCard key={course._id} course={course} />
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* How it works */}
      <section className="bg-cream text-richblack-900">
        <div className="mx-auto w-11/12 max-w-maxContent py-14">
          <h2 className="text-2xl font-semibold sm:text-3xl">How it works</h2>
          <div className="mt-8 grid gap-6 md:grid-cols-2">
            <StepList
              title="If you are learning"
              steps={learnerSteps}
              image={learningImg}
            />
            <StepList
              title="If you are teaching"
              steps={instructorSteps}
              image={teachingImg}
            />
          </div>
        </div>
      </section>

      {/* What is in the app */}
      <section className="border-b border-richblack-700">
        <div className="mx-auto w-11/12 max-w-maxContent py-14">
          <h2 className="text-2xl font-semibold sm:text-3xl">
            What is in the app
          </h2>
          <dl className="mt-8 grid gap-x-12 md:grid-cols-2">
            {details.map(({ icon: Icon, term, text }) => (
              <div
                key={term}
                className="relative border-t border-richblack-700 py-6 pl-14"
              >
                <dt className="font-medium">
                  <span className="absolute left-0 top-6 grid h-10 w-10 place-items-center rounded-lg bg-richblack-700 text-brown-50">
                    <Icon aria-hidden="true" className="text-lg" />
                  </span>
                  {term}
                </dt>
                <dd className="mt-1 leading-relaxed text-richblack-50">
                  {text}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* Reviews */}
      <section className="mx-auto w-11/12 max-w-maxContent py-14">
        <h2 className="text-2xl font-semibold sm:text-3xl">
          Reviews from students
        </h2>
        <ReviewSlider />
      </section>

      <Footer />
    </div>
  )
}

export default Home
