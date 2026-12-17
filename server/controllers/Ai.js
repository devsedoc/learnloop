const Anthropic = require("@anthropic-ai/sdk")

// The AI feature is optional: without a key the route reports it is off
// and the course form hides its "Draft with AI" button.
// Created on first use, because index.js loads .env after requiring routes.
let cachedClient
function getClient() {
  if (cachedClient === undefined) {
    cachedClient = process.env.ANTHROPIC_API_KEY ? new Anthropic() : null
  }
  return cachedClient
}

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
  additionalProperties: false,
}

exports.aiStatus = (req, res) => {
  return res.json({ success: true, enabled: Boolean(getClient()) })
}

exports.draftCourseCopy = async (req, res) => {
  const client = getClient()
  if (!client) {
    return res
      .status(503)
      .json({
        success: false,
        message: "AI drafting is not set up on this server.",
      })
  }

  const title = String(req.body.title || "").trim()
  const category = String(req.body.category || "").trim()
  const tags = Array.isArray(req.body.tags) ? req.body.tags.slice(0, 10) : []

  if (title.length < 3 || title.length > 120) {
    return res
      .status(400)
      .json({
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
    // fallbacks: "default" lets the API retry on another model if this one
    // declines, instead of the instructor just seeing an error.
    const response = await client.beta.messages.create({
      model: "claude-opus-5-5",
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      max_tokens: 16000,
      output_config: {
        effort: "low",
        format: { type: "json_schema", schema: OUTPUT_SCHEMA },
      },
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: details }],
    })

    if (response.stop_reason === "refusal") {
      return res
        .status(422)
        .json({
          success: false,
          message: "The AI could not draft copy for this title.",
        })
    }

    if (response.stop_reason === "max_tokens") {
      return res
        .status(502)
        .json({
          success: false,
          message: "The AI reply was cut off. Try again.",
        })
    }

    const text = response.content.find((b) => b.type === "text")?.text
    const draft = JSON.parse(text)

    return res.json({
      success: true,
      data: {
        description: draft.description,
        whatYouWillLearn: draft.whatYouWillLearn.join("\n"),
      },
    })
  } catch (error) {
    if (error instanceof Anthropic.RateLimitError) {
      return res
        .status(429)
        .json({
          success: false,
          message: "Too many AI requests. Try again in a minute.",
        })
    }
    console.error("AI draft error:", error.message)
    return res
      .status(500)
      .json({
        success: false,
        message: "AI drafting failed. Write it yourself or try again.",
      })
  }
}
