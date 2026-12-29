// Clips in public/lectures for the sample lectures that the server scripts add.
const clips = {
  "Setting up the project": "setting-up-the-project",
  "Your first component": "your-first-component",
  Props: "props",
  useState: "use-state",
  useEffect: "use-effect",
  "Fetching data": "fetching-data",
  "Routes and middleware": "routes-and-middleware",
  "Request validation": "request-validation",
  "Mongoose models": "mongoose-models",
  "Password hashing": "password-hashing",
  "JWT sessions": "jwt-sessions",
  Arrays: "arrays",
  "Linked lists": "linked-lists",
  "Stacks and queues": "stacks-and-queues",
  "Binary trees": "binary-trees",
  "Binary search trees": "binary-search-trees",
  Commits: "commits",
  Branches: "branches",
  "Pull requests": "pull-requests",
}

const PLACEHOLDER = "https://res.cloudinary.com/demo/"

// An uploaded video always wins. Only the scripts' placeholder is replaced.
export default function sampleLecture(lecture) {
  const clip = clips[lecture?.title]
  if (!clip || !lecture.videoUrl?.startsWith(PLACEHOLDER)) return lecture
  return {
    ...lecture,
    videoUrl: `/lectures/${clip}.mp4`,
    poster: `/lectures/${clip}.png`,
    description: "Sample lecture: a 10-second summary with no sound.",
  }
}
