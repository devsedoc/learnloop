import { apiConnector } from "../apiConnector"
import { aiEndpoints } from "../apis"

const { AI_STATUS_API, AI_COURSE_DRAFT_API } = aiEndpoints

// True when the server has an AI key set. Any failure just hides the feature.
export const fetchAiEnabled = async () => {
  try {
    const response = await apiConnector("GET", AI_STATUS_API)
    return Boolean(response?.data?.enabled)
  } catch {
    return false
  }
}

// Returns { description, whatYouWillLearn } or throws with a readable message.
export const draftCourseCopy = async ({ title, category, tags }, token) => {
  try {
    const response = await apiConnector(
      "POST",
      AI_COURSE_DRAFT_API,
      { title, category, tags },
      { Authorization: `Bearer ${token}` }
    )
    if (!response?.data?.success) throw new Error(response?.data?.message)
    return response.data.data
  } catch (error) {
    throw new Error(
      error?.response?.data?.message || error.message || "AI drafting failed."
    )
  }
}
