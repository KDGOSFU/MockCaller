// src/app/api/sessions/[id]/end/route.ts
import { NextResponse } from 'next/server'
import { auth } from '@clerk/nextjs/server'
import { prisma } from '@/app/prisma'
import { Speaker } from '@prisma/client'

type TranscriptEntry = {
  speaker: 'caller' | 'alumni'
  text: string
  timestampMs: number
}

export async function POST(req: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params
  const { userId } = await auth()
  if (!userId) return NextResponse.json({ error: 'User not authenticated' }, { status: 401 })

  const { transcript, durationSec } = (await req.json()) as {
    transcript: TranscriptEntry[]
    durationSec: number
  }

  const session = await prisma.callSession.findUnique({ where: { id: sessionId } })
  if (!session) return NextResponse.json({ error: 'Session not found' }, { status: 404 })
  if (session.userId !== userId) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const sorted = [...(transcript ?? [])].sort((a, b) => a.timestampMs - b.timestampMs)

  const segments = sorted.map((entry, i) => {
    const startMs = entry.timestampMs
    const endMs = i < sorted.length - 1 ? sorted[i + 1].timestampMs : (durationSec ?? 0) * 1000
    return {
      sessionId,
      speaker: entry.speaker === 'caller' ? Speaker.REP : Speaker.PROSPECT,
      text: entry.text,
      startMs,
      endMs: Math.max(endMs, startMs),
      order: i,
    }
  })

  await prisma.$transaction([
    prisma.transcriptSegment.deleteMany({ where: { sessionId } }),
    prisma.transcriptSegment.createMany({ data: segments }),
    prisma.callSession.update({
      where: { id: sessionId },
      data: { status: 'COMPLETED', endedAt: new Date(), durationSec: durationSec ?? null },
    }),
  ])

  return NextResponse.json({ success: true })
}