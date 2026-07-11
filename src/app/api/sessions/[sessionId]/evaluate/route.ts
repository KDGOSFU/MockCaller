// src/app/api/sessions/[id]/evaluate/route.ts
import { NextResponse } from 'next/server'
import { auth } from '@clerk/nextjs/server'
import { prisma } from '@/app/prisma'
import OpenAI from 'openai'
import { analyzeDiscouragingWords } from '@/lib/discouragingWords'
import { buildEvaluationPrompt } from '@/prompts/evaluationPrompt'

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY })

export async function POST(req: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params
  const { userId } = await auth()
  if (!userId) return NextResponse.json({ error: 'User not authenticated' }, { status: 401 })

  const session = await prisma.callSession.findUnique({
    where: { id: sessionId },
    include: {
      transcript: { orderBy: { order: 'asc' } },
      persona: true,
      scenario: true,
      evaluation: true,
    },
  })

  if (!session) return NextResponse.json({ error: 'Session not found' }, { status: 404 })
  if (session.userId !== userId) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  if (session.evaluation) {
    return NextResponse.json({ report: session.evaluation }) // already generated
  }
  if (session.status !== 'COMPLETED') {
    return NextResponse.json({ error: 'Session is not completed yet' }, { status: 400 })
  }

  const repSegments = session.transcript.filter(s => s.speaker === 'REP')
  if (repSegments.length === 0) {
    return NextResponse.json({ error: 'No rep speech found in transcript' }, { status: 400 })
  }

  const repText = repSegments.map(s => s.text).join(' ')
  const discouragingStats = analyzeDiscouragingWords(repText, session.durationSec ?? 0)

  const { system, user } = buildEvaluationPrompt({
    persona: session.persona,
    scenario: session.scenario,
    segments: session.transcript,
    discouragingStats,
  })

  const completion = await openai.chat.completions.create({
    model: 'gpt-4o-mini',
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
  })

  const raw = completion.choices[0]?.message?.content
  if (!raw) return NextResponse.json({ error: 'Evaluation model returned no content' }, { status: 502 })

  let parsed: any
  try {
    parsed = JSON.parse(raw)
  } catch {
    return NextResponse.json({ error: 'Failed to parse evaluation output' }, { status: 502 })
  }

  const segmentTones: { order: number; tone: string }[] = parsed.segmentTones ?? []

  await prisma.$transaction([
    ...segmentTones.map(({ order, tone }) =>
      prisma.transcriptSegment.updateMany({
        where: { sessionId, order, speaker: 'REP' },
        data: { tone },
      })
    ),
    prisma.evaluationReport.create({
      data: {
        sessionId,
        userId,
        overallScore: parsed.overallScore,
        rapportScore: parsed.rapportScore,
        objectionsScore: parsed.objectionsScore,
        askScore: parsed.askScore,
        listeningScore: parsed.listeningScore,
        strengths: parsed.strengths ?? [],
        areasForImprovement: parsed.areasForImprovement ?? [],
        coachingTips: parsed.coachingTips ?? [],
        feedback: parsed.feedback ?? '',
        objectionsEncountered: parsed.objectionsEncountered ?? [],
        askMade: parsed.askMade ?? false,
        askAccepted: parsed.askAccepted ?? null,
        discouragingWordCount: discouragingStats.totalCount,
        discouragingWordRate: discouragingStats.rate,
        topDiscouragingWords: discouragingStats.topWords,
      },
    }),
  ])

  const report = await prisma.evaluationReport.findUnique({ where: { sessionId } })
  return NextResponse.json({ report })
}