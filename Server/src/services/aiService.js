const REQUEST_TIMEOUT_MS = 5000;

function getLlmConfig() {
  const apiKey = (process.env.LLM_API_KEY || "").trim();
  const baseUrl = (process.env.LLM_BASE_URL || "").trim().replace(/\/+$/, "");
  const model = (process.env.LLM_MODEL || "").trim();

  return {
    apiKey,
    baseUrl,
    model,
    configured: Boolean(apiKey && baseUrl && model),
  };
}

export function isLlmConfigured() {
  return getLlmConfig().configured;
}

async function callChatCompletion(
  messages,
  { maxTokens = 180, temperature = 0.2 } = {}
) {
  const { apiKey, baseUrl, model, configured } = getLlmConfig();
  if (!configured) return null;

  const isGroqGptOss =
    baseUrl.includes("api.groq.com") && model.includes("gpt-oss");

  const payload = {
    model,
    messages,
    temperature,
    ...(isGroqGptOss
      ? {
          max_completion_tokens: Math.max(maxTokens, 400),
          reasoning_effort: "low",
          include_reasoning: false,
        }
      : {
          max_tokens: maxTokens,
        }),
  };

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(
      `LLM request failed (${res.status})${errText ? `: ${errText.slice(0, 140)}` : ""}`
    );
  }

  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content;
  return typeof content === "string" ? content.trim() : null;
}

// Fast rule-based guard covering profanity, insults, threats, and obvious spam
const LOCAL_ABUSE_PATTERNS = [
  {
    regex: /\b(kill\s+yourself|kys|go\s+die|i\s+will\s+kill\s+you|i'?ll\s+kill\s+you)\b/i,
    reason: "Threats or encouragement of self-harm are not allowed.",
  },
  {
    regex: /\b(f+u+c+k\w*|s+h+i+t+(?:ty|head|hole)?|b+i+t+c+h\w*|a+s+s+h+o+l+e\w*|bastard\w*|stfu|dumbass\w*|dickhead\w*)\b/i,
    reason: "Profanity or abusive language is not allowed.",
  },
  {
    regex: /\b(you\s+are\s+(?:an?\s+)?(?:idiot|moron|stupid|loser|trash)|shut\s+up\s+(?:idiot|stupid|loser))\b/i,
    reason: "Personal insults and harassment are not allowed.",
  },
  {
    regex: /\b(idiot|moron|retard\w*|loser|trash\s+human)\b/i,
    reason: "Abusive or harassing language is not allowed.",
  },
];

function checkLocalModeration(text) {
  for (const rule of LOCAL_ABUSE_PATTERNS) {
    if (rule.regex.test(text)) {
      return { allowed: false, reason: rule.reason, source: "rules" };
    }
  }
  return { allowed: true, reason: "", source: "rules" };
}

function parseJsonObject(raw) {
  if (!raw) return null;
  const cleaned = raw
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch {
    return null;
  }
}

// M5: Moderate chat before saving or broadcasting
export async function moderateChatMessage(text) {
  const local = checkLocalModeration(text);
  if (!local.allowed) return local;

  if (!isLlmConfigured()) return local;

  try {
    const raw = await callChatCompletion(
      [
        {
          role: "system",
          content:
            'You are a strict live cricket fan-chat moderator. Flag hate speech, slurs, harassment, threats, explicit sexual content, or severe profanity. Allow normal cricket banter, excitement, and mild sports opinions (e.g., "bad bowling", "what a shot", "RCB choking"). Respond ONLY with JSON: {"flagged": boolean, "reason": string}.',
        },
        {
          role: "user",
          content: text,
        },
      ],
      { maxTokens: 80, temperature: 0 }
    );

    const parsed = parseJsonObject(raw);
    if (parsed && parsed.flagged === true) {
      return {
        allowed: false,
        reason:
          typeof parsed.reason === "string" && parsed.reason.trim()
            ? parsed.reason.trim()
            : "Message flagged by moderation.",
        source: "llm",
      };
    }

    return { allowed: true, reason: "", source: "llm" };
  } catch (err) {
    console.warn("Moderation LLM fallback:", err.message);
    return local;
  }
}

// M6(a): One line of commentary generated strictly from delivery fields
export async function generateBallCommentary(ball) {
  const fallback = ball.commentary || "Delivery bowled.";
  if (!isLlmConfigured()) return fallback;

  const facts = {
    innings: ball.innings,
    over: ball.over,
    ballInOver: ball.ballInOver,
    bowler: ball.bowler,
    batter: ball.batter,
    outcome: ball.outcome,
    runsOffBat: ball.runsOffBat,
    extras: ball.extras,
    extraType: ball.extraType,
    totalRuns: ball.totalRuns,
    isWicket: ball.isWicket,
    wicketType: ball.wicketType,
  };

  try {
    const line = await callChatCompletion(
      [
        {
          role: "system",
          content:
            "You are a cricket commentator. Write exactly ONE crisp line of plain-text commentary (max 22 words) using ONLY the delivery facts provided. Do not invent ball speeds, shot directions not implied, player stats, or crowd details. Never output JSON or curly braces.",
        },
        {
          role: "user",
          content: JSON.stringify(facts),
        },
      ],
      { maxTokens: 60, temperature: 0.5 }
    );

    if (!line || line.trim().startsWith("{")) return fallback;
    return line;
  } catch (err) {
    console.warn("Commentary LLM fallback:", err.message);
    return fallback;
  }
}

function answerFromFactsLocally(question, facts) {
  const q = question.toLowerCase();

  if (/\b(top\s*scor|highest\s*scor|most\s*runs|leading\s*scor)\b/.test(q)) {
    const top = facts.topScorer;
    if (!top) return "No batting run data is recorded in this match yet.";
    return `${top.name} is the top scorer with ${top.runs} run${top.runs === 1 ? "" : "s"} off ${top.balls} ball${top.balls === 1 ? "" : "s"} (${top.team}).`;
  }

  if (/\b(top\s*wicket|most\s*wicket|best\s*bowler|leading\s*wicket)\b/.test(q)) {
    const top = facts.topWicketTaker;
    if (!top || top.wickets === 0) {
      return "No wickets have fallen in this match data yet.";
    }
    return `${top.name} leads with ${top.wickets} wicket${top.wickets === 1 ? "" : "s"} for ${top.runsConceded} run${top.runsConceded === 1 ? "" : "s"} (${top.team}).`;
  }

  if (/\b(extra|wide|no\s*ball)\b/.test(q)) {
    return `Extras recorded so far: ${facts.extras?.total ?? 0} total (${facts.extras?.wides ?? 0} wides, ${facts.extras?.noBalls ?? 0} no-balls).`;
  }

  if (/\b(six|four|boundar)\b/.test(q)) {
    return `Boundaries in this cycle: ${facts.boundaries?.fours ?? 0} fours and ${facts.boundaries?.sixes ?? 0} sixes.`;
  }

  if (/\b(target|need|chase)\b/.test(q)) {
    if (facts.target == null) {
      return "No target is set yet because the 1st innings has not finished.";
    }
    return `The chase target is ${facts.target} runs.`;
  }

  if (/\b(winner|won|result)\b/.test(q)) {
    return facts.result
      ? `Match result: ${facts.result}.`
      : "This match does not have a final result yet.";
  }

  if (/\b(score|status|overs|run\s*rate|how\s+many\s+runs|how\s+many\s+wickets)\b/.test(q)) {
    if (!facts.scores || facts.scores.length === 0) {
      return "No deliveries have been bowled in the current cycle yet.";
    }
    const lines = facts.scores.map(
      (s) => `Innings ${s.innings}: ${s.runs}/${s.wickets} in ${s.overs} ov`
    );
    return `${lines.join(" | ")} (Status: ${facts.status}).`;
  }

  return "I can't answer that from the stored match data. Try asking about the score, overs, target, result, top scorer, top wicket-taker, boundaries, or extras.";
}

function formatPlainAnswer(raw, question, facts) {
  if (typeof raw !== "string") return "";
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  if (!cleaned) return "";

  if (!cleaned.startsWith("{") && !cleaned.startsWith("[")) {
    return cleaned;
  }

  const parsed = parseJsonObject(cleaned);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return answerFromFactsLocally(question, facts);
  }

  const target =
    typeof parsed.answer === "string"
      ? parsed.answer.trim()
      : parsed.topScorer && typeof parsed.topScorer === "object"
        ? parsed.topScorer
        : parsed.topWicketTaker && typeof parsed.topWicketTaker === "object"
          ? parsed.topWicketTaker
          : parsed;

  if (typeof target === "string" && target) {
    return target;
  }

  if (target && typeof target === "object") {
    if (target.name && typeof target.runs === "number") {
      const teamPart = target.team ? ` (${target.team})` : "";
      const ballsPart =
        typeof target.balls === "number"
          ? ` off ${target.balls} ball${target.balls === 1 ? "" : "s"}`
          : "";
      const boundaries = [];
      if (typeof target.fours === "number") {
        boundaries.push(
          `${target.fours} four${target.fours === 1 ? "" : "s"}`
        );
      }
      if (typeof target.sixes === "number") {
        boundaries.push(
          `${target.sixes} six${target.sixes === 1 ? "" : "es"}`
        );
      }
      const boundaryPart = boundaries.length
        ? `, including ${boundaries.join(" and ")}`
        : "";
      return `${target.name}${teamPart} has ${target.runs} run${target.runs === 1 ? "" : "s"}${ballsPart}${boundaryPart}.`;
    }

    if (target.name && typeof target.wickets === "number") {
      const teamPart = target.team ? ` (${target.team})` : "";
      const runsPart =
        typeof target.runsConceded === "number"
          ? ` for ${target.runsConceded} run${target.runsConceded === 1 ? "" : "s"}`
          : "";
      return `${target.name}${teamPart} has ${target.wickets} wicket${target.wickets === 1 ? "" : "s"}${runsPart}.`;
    }
  }

  const localFallback = answerFromFactsLocally(question, facts);
  if (!localFallback.startsWith("I can't answer that")) {
    return localFallback;
  }

  const entries = Object.entries(target)
    .filter(([, v]) => v !== null && v !== undefined && typeof v !== "object")
    .map(([k, v]) => `${k}: ${v}`);

  return entries.length ? entries.join(", ") : localFallback;
}

// M6(b): Grounded Q&A strictly from MongoDB-computed facts
export async function answerMatchQuestion(question, facts) {
  if (!isLlmConfigured()) {
    return answerFromFactsLocally(question, facts);
  }

  try {
    const answer = await callChatCompletion(
      [
        {
          role: "system",
          content:
            "You are Krikbuzz Live's match Q&A assistant. Answer ONLY using the JSON match facts provided. Never invent, estimate, or pull outside numbers or cricket trivia. Reply in 1 to 3 concise, natural plain-English sentences with exact numbers. Never output JSON, curly braces, markdown code blocks, or raw key-value objects. If the stored facts cannot answer the question (e.g., weather, career records, pitch history, future predictions, or missing stats), refuse politely and explain what match data is unavailable.",
        },
        {
          role: "user",
          content: `Match facts:\n${JSON.stringify(facts)}\n\nQuestion: ${question}`,
        },
      ],
      { maxTokens: 180, temperature: 0.5 }
    );

    return (
      formatPlainAnswer(answer, question, facts) ||
      answerFromFactsLocally(question, facts)
    );
  } catch (err) {
    console.warn("Ask LLM fallback:", err.message);
    return answerFromFactsLocally(question, facts);
  }
}

// G2: 3 concise highlights when an innings concludes
export async function generateInningsHighlights(inningsStats) {
  const { team, runs, wickets, overs, topBatter, topBowler, fours, sixes, target } =
    inningsStats;

  const fallback = [
    `${team} finished on ${runs}/${wickets} in ${overs} overs${target ? ` (target set: ${target})` : ""}.`,
    topBatter
      ? `Top batter: ${topBatter.name} with ${topBatter.runs} off ${topBatter.balls} balls.`
      : `Boundary count: ${fours ?? 0} fours and ${sixes ?? 0} sixes.`,
    topBowler && topBowler.wickets > 0
      ? `Best bowler: ${topBowler.name} with ${topBowler.wickets}/${topBowler.runsConceded}.`
      : `Boundaries hit: ${fours ?? 0} fours and ${sixes ?? 0} sixes.`,
  ];

  if (!isLlmConfigured()) return fallback;

  try {
    const raw = await callChatCompletion(
      [
        {
          role: "system",
          content:
            'Write exactly 3 short cricket innings highlights using ONLY the provided JSON stats. Never invent numbers. Respond ONLY with JSON: {"highlights": ["...", "...", "..."]}.',
        },
        {
          role: "user",
          content: JSON.stringify(inningsStats),
        },
      ],
      { maxTokens: 160, temperature: 0.3 }
    );

    const parsed = parseJsonObject(raw);
    if (
      parsed &&
      Array.isArray(parsed.highlights) &&
      parsed.highlights.length === 3
    ) {
      return parsed.highlights.map((h) => String(h).trim()).filter(Boolean);
    }

    return fallback;
  } catch (err) {
    console.warn("Innings highlights LLM fallback:", err.message);
    return fallback;
  }
}