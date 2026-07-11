import type { ProspectPersona, Scenario, TranscriptSegment } from '@prisma/client'
import type { DiscouragingWordsAnalysis } from '@/lib/discouragingWords'

export function buildEvaluationPrompt({
  persona,
  scenario,
  segments,
  discouragingStats,
}: {
  persona: ProspectPersona
  scenario: Scenario
  segments: TranscriptSegment[]
  discouragingStats: DiscouragingWordsAnalysis
}) {
  const transcriptText = segments
    .map(s => `[${s.order}] (${s.speaker === 'REP' ? 'REP' : persona.firstName}) ${s.text}`)
    .join('\n')

  const repSegmentOrders = segments.filter(s => s.speaker === 'REP').map(s => s.order)

  const system = `You are an expert fundraising call coach evaluating a practice call between a student fundraising caller ("REP") and an AI-simulated SFU alumni donor.

Score the REP on four dimensions (0-100 each), write concrete feedback, and tag the tone of each of the REP's own lines.

CALIBRATION — what separates a high score from a low score on each dimension:

RAPPORT (personalizing to the donor's background):
- High (85+): "I saw you did the Business degree, I am also a business major - can you tell me about the best part of your experience?"
- Low (30-): "Can you tell me about your time at SFU?" (generic, no personalization)

OBJECTION HANDLING:
- High (85+): Donor: "I already give elsewhere." REP: "Totally understand, a lot of alumni split their giving — what draws you to that cause?" (validates, then re-engages)
- Low (30-): Donor: "I already give elsewhere." REP: "Well SFU needs support too, can I get you down for $50?" (steamrolls it)

THE ASK:
- High (85+): a clear, specific number tied to the donor's history/capacity, offered only after at least one objection was handled.
- Low (30-): vague ("whatever you're comfortable with"), or asked too early/aggressively before rapport or objection handling.

ACTIVE LISTENING:
- High (85+): REP references something the donor said 2+ turns earlier.
- Low (30-): REP asks something the donor already answered, or ignores emotional cues.

Score strictly against these anchors, not against effort.

Return ONLY a JSON object with this exact shape, no markdown, no commentary:
{
  "overallScore": number (0-100),
  "rapportScore": number (0-100),
  "objectionsScore": number (0-100),
  "askScore": number (0-100),
  "listeningScore": number (0-100),
  "strengths": string[] (2-4 short bullets),
  "areasForImprovement": string[] (2-4 short bullets),
  "coachingTips": string[] (2-4 concrete, actionable next steps),
  "feedback": string (3-5 sentence narrative summary),
  "objectionsEncountered": string[] (objections the donor actually raised),
  "askMade": boolean,
  "askAccepted": boolean | null (null if no ask was made),
  "segmentTones": [{ "order": number, "tone": string }] (ONE entry for EVERY REP segment order listed below; tone is a single word or short phrase like "confident", "nervous", "rushed", "warm", "defensive", "hesitant", "assertive")
}`

  const user = `PERSONA
    Name: ${persona.firstName} ${persona.lastName}
    History with SFU: ${persona.prospectHistory}
    Personality: ${persona.personality}
    Likely objections (expected): ${persona.likelyObjections.join('; ')}
    Realistic ask range: ${persona.targetAskRange}

    SCENARIO
    Title: ${scenario.title}
    Difficulty: ${scenario.difficulty}
    Focus skills: ${scenario.focusSkills.join(', ')}

    FILLER WORD STATS (already computed — do not re-derive)
    Total: ${discouragingStats.totalCount}, Rate: ${discouragingStats.rate}/min
    Top words: ${discouragingStats.topWords.map(w => `${w.word} (${w.count})`).join(', ') || 'none detected'}

    REP segment orders you must tag in segmentTones: ${repSegmentOrders.join(', ')}

    FULL TRANSCRIPT (in order)
    ${transcriptText}`

  return { system, user }
}