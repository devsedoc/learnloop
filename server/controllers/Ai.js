const Anthropic = require("@anthropic-ai/sdk")

// The AI feature is optional. It uses whichever key is set:
// - GEMINI_API_KEY: Google Gemini, which has a free tier (key from aistudio.google.com)
// - ANTHROPIC_API_KEY: paid alternative
// With neither, the route reports it is off and the course form hides its button.
// Keys are read on each request, because index.js loads .env after requiring routes.

const GEMINI_MODEL_DEFAULT = "gemini-3.5-flash-lite"

const SYSTEM_PROMPT = `You write copy for an online course platform.
Given a course title (and sometimes a category and tags), write:
- "description": one or two plain sentences for the course card, under 220 characters. Say who it is for and what they get. No hype words like "ultimate", "master" or "unlock".
- "whatYouWillLearn": 4 to 6 short lines, one skill per line, each starting with a verb. No bullets or numbering.
Only describe things the title supports. Do not invent tools, certificates or durations.`

const OUTPUT_SCHEMA = {
  type: "object",
  properties: {
    description: { type: "string" },
    whatYouWillLearn: { type: "array", items: { type: "string" } },
  },
  required: ["description", "whatYouWillLearn"],
}

// An error whose message is safe to show the instructor.
class DraftError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

function activeProvider() {
  if (process.env.GEMINI_API_KEY) return "gemini"
  if (process.env.ANTHROPIC_API_KEY) return "anthropic"
  return null
}

// Calls the Gemini REST API directly with fetch (Node 18+), so the server
// needs no extra package and no newer Node version.
async function draftWithGemini(details) {
  const model = process.env.GEMINI_MODEL || GEMINI_MODEL_DEFAULT
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent`

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": process.env.GEMINI_API_KEY,
    },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents: [{ role: "user", parts: [{ text: details }] }],
      generationConfig: {
        responseMimeType: "application/json",
        responseJsonSchema: OUTPUT_SCHEMA,
      },
    }),
    signal: AbortSignal.timeout(30000),
  })

  const body = await response.json().catch(() => ({}))
  if (!response.ok) {
    console.error(`Gemini error ${response.status}:`, body?.error?.message)
    if (response.status === 429) {
      throw new DraftError(
        429,
        "The free AI limit was reached. Try again later."
      )
    }
    throw new DraftError(
      502,
      "AI drafting failed. Write it yourself or try again."
    )
  }

  const candidate = body.candidates?.[0]
  if (candidate?.finishReason === "MAX_TOKENS") {
    throw new DraftError(502, "The AI reply was cut off. Try again.")
  }
  const text = candidate?.content?.parts?.map((p) => p.text || "").join("")
  if (!text) {
    throw new DraftError(422, "The AI could not draft copy for this title.")
  }
  return JSON.parse(text)
}

async function draftWithAnthropic(details) {
  const client = new Anthropic()
  try {
    // fallbacks: "default" lets the API retry on another model if this one
    // declines, instead of the instructor just seeing an error.
    const response = await client.beta.messages.create({
      model: "claude-opus-5-6",
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      max_tokens: 16000,
      output_config: {
        effort: "low",
        format: {
          type: "json_schema",
          schema: { ...OUTPUT_SCHEMA, additionalProperties: false },
        },
      },
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: details }],
    })

    if (response.stop_reason === "refusal") {
      throw new DraftError(422, "The AI could not draft copy for this title.")
    }
    if (response.stop_reason === "max_tokens") {
      throw new DraftError(502, "The AI reply was cut off. Try again.")
    }
    // The reply never matched OUTPUT_SCHEMA, so its JSON may be incomplete.
    if (response.stop_reason === "schema_enforcement_failed") {
      throw new DraftError(
        502,
        "The AI reply was not in the expected format. Try again."
      )
    }
    const text = response.content.find((b) => b.type === "text")?.text
    return JSON.parse(text)
  } catch (error) {
    if (error instanceof Anthropic.RateLimitError) {
      throw new DraftError(429, "Too many AI requests. Try again in a minute.")
    }
    throw error
  }
}

exports.aiStatus = (req, res) => {
  return res.json({ success: true, enabled: Boolean(activeProvider()) })
}

exports.draftCourseCopy = async (req, res) => {
  const provider = activeProvider()
  if (!provider) {
    return res.status(503).json({
      success: false,
      message: "AI drafting is not set up on this server.",
    })
  }

  const title = String(req.body.title || "").trim()
  const category = String(req.body.category || "").trim()
  const tags = Array.isArray(req.body.tags) ? req.body.tags.slice(0, 10) : []

  if (title.length < 3 || title.length > 120) {
    return res.status(400).json({
      success: false,
      message: "Give the course a title first (3 to 120 characters).",
    })
  }

  const details = [
    `Title: ${title}`,
    category && `Category: ${category}`,
    tags.length && `Tags: ${tags.join(", ")}`,
  ]
    .filter(Boolean)
    .join("\n")

  try {
    const draft =
      provider === "gemini"
        ? await draftWithGemini(details)
        : await draftWithAnthropic(details)

    if (
      typeof draft?.description !== "string" ||
      !Array.isArray(draft?.whatYouWillLearn)
    ) {
      throw new DraftError(
        502,
        "The AI reply was not in the expected format. Try again."
      )
    }

    return res.json({
      success: true,
      data: {
        description: draft.description,
        whatYouWillLearn: draft.whatYouWillLearn.join("\n"),
      },
    })
  } catch (error) {
    if (error instanceof DraftError) {
      return res
        .status(error.status)
        .json({ success: false, message: error.message })
    }
    console.error("AI draft error:", error.message)
    return res.status(500).json({
      success: false,
      message: "AI drafting failed. Write it yourself or try again.",
    })
  }
}
