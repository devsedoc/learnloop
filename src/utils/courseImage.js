import dataStructures from "../assets/Images/covers/data-structures.svg"
import git from "../assets/Images/covers/git.svg"
import react from "../assets/Images/covers/react.svg"
import restApi from "../assets/Images/covers/rest-api.svg"

// Drawn covers for the sample courses that the server scripts add.
const covers = {
  "React from the Ground Up": react,
  "REST APIs with Node and Express": restApi,
  "Data Structures in C++": dataStructures,
  "Git and GitHub for Beginners": git,
}

const PLACEHOLDER = "https://res.cloudinary.com/demo/"

// An uploaded thumbnail always wins. Only the scripts' placeholder is replaced.
export default function courseImage(course) {
  const { thumbnail, courseName } = course || {}
  if (thumbnail?.startsWith(PLACEHOLDER)) return covers[courseName] || thumbnail
  return thumbnail
}
