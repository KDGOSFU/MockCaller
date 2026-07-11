'use client'

import { Suspense, useCallback, useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { TraineeSidebar } from '@/components/TraineeSidebar'
import { ProgressBar } from '@/components/ProgressBar'
import { createClient } from '@/utils/supabase/client'
import type { TimelineEventData } from '@/types'
import styles from '@/app/feedback-analytics/feedback-analytics.module.css'
import traineeStyles from './TraineeDashboard.module.css'

type EvalReport = {
  overallScore: number
  rapportScore: number
  objectionsScore: number
  askScore: number
  listeningScore: number
  strengths: string[]
  areasForImprovement: string[]
  coachingTips: string[]
  feedback: string
  objectionsEncountered: string[]
  askMade: boolean
  askAccepted: boolean | null
  discouragingWordCount: number
  discouragingWordRate: number
  topDiscouragingWords: { word: string; count: number }[]
}

type RepSegment = { order: number; text: string; startMs: number; tone: string | null }

function scoreToGrade(score: number) {
  if (score >= 97) return 'A+'
  if (score >= 93) return 'A'
  if (score >= 90) return 'A-'
  if (score >= 87) return 'B+'
  if (score >= 83) return 'B'
  if (score >= 80) return 'B-'
  if (score >= 77) return 'C+'
  if (score >= 70) return 'C'
  return 'D'
}

function performanceLabel(score: number) {
  if (score >= 90) return 'Strong performance'
  if (score >= 75) return 'Solid attempt'
  if (score >= 60) return 'Room to grow'
  return 'Needs practice'
}

const POSITIVE_TONES = ['confident', 'warm', 'assertive', 'calm', 'friendly', 'engaged']
const NEGATIVE_TONES = ['nervous', 'hesitant', 'defensive', 'rushed', 'flustered', 'uncertain']

function toneToEventTone(tone: string): TimelineEventData['tone'] {
  const t = tone.toLowerCase()
  if (POSITIVE_TONES.some(p => t.includes(p))) return 'good'
  if (NEGATIVE_TONES.some(n => t.includes(n))) return 'warning'
  return 'peak'
}

function formatMs(ms: number) {
  const totalSec = Math.floor(ms / 1000)
  return `${String(Math.floor(totalSec / 60)).padStart(2, '0')}:${String(totalSec % 60).padStart(2, '0')}`
}

function TimelineEvent({ event }: { event: TimelineEventData }) {
  const toneClass = event.tone === 'peak' ? '' : styles[event.tone]
  return (
    <article className={[styles.timelineItem, toneClass].filter(Boolean).join(' ')}>
      <time>{event.time}</time>
      <div className={styles.timelineCard}>
        <span>{event.label}</span>
        <h3>{event.title}</h3>
        <p>{event.copy}</p>
      </div>
    </article>
  )
}

function useEvaluationReport(sessionId: string | null) {
  const [report, setReport]   = useState<EvalReport | null>(null)
  const [segments, setSegments] = useState<RepSegment[]>([])
  const [status, setStatus]   = useState<'loading' | 'generating' | 'ready' | 'error'>('loading')
  const [triggered, setTriggered] = useState(false)

  const fetchReport = useCallback(async () => {
    if (!sessionId) return false
    const supabase = createClient()

    const { data: reportRow } = await supabase
      .from('evaluation_reports')
      .select('*')
      .eq('sessionId', sessionId)
      .maybeSingle()

    if (reportRow) {
      setReport(reportRow as EvalReport)
      const { data: segRows } = await supabase
        .from('transcript_segments')
        .select('order, text, startMs, tone')
        .eq('sessionId', sessionId)
        .eq('speaker', 'REP')
        .not('tone', 'is', null)
        .order('order', { ascending: true })
      setSegments((segRows ?? []) as RepSegment[])
      setStatus('ready')
      return true
    }
    return false
  }, [sessionId])

  useEffect(() => {
    if (!sessionId) return
    let cancelled = false
    let pollId: ReturnType<typeof setInterval> | null = null

    ;(async () => {
      const found = await fetchReport()
      if (found || cancelled) return

      setStatus('generating')
      if (!triggered) {
        setTriggered(true)
        fetch(`/api/sessions/${sessionId}/evaluate`, { method: 'POST' }).catch(() => {})
      }

      pollId = setInterval(async () => {
        const ok = await fetchReport()
        if (ok && pollId) clearInterval(pollId)
      }, 3000)
    })()

    return () => {
      cancelled = true
      if (pollId) clearInterval(pollId)
    }
  }, [sessionId, fetchReport, triggered])

  return { report, segments, status }
}

function GeneratingState() {
  return (
    <div style={{ padding: '80px 0', textAlign: 'center', color: 'var(--outline)' }}>
      <p style={{ fontWeight: 600, marginBottom: 8 }}>Generating your results…</p>
      <p style={{ margin: 0, fontSize: 13 }}>This usually takes a few seconds.</p>
    </div>
  )
}

function AskBadge({ askMade, askAccepted }: { askMade: boolean; askAccepted: boolean | null }) {
  if (!askMade) {
    return <span className={styles.outcomeBadgeNeutral}>No ask made</span>
  }
  if (askAccepted === true) {
    return <span className={styles.outcomeBadgeGood}>Ask made — accepted</span>
  }
  if (askAccepted === false) {
    return <span className={styles.outcomeBadgeWarning}>Ask made — declined</span>
  }
  return <span className={styles.outcomeBadgeNeutral}>Ask made — outcome unclear</span>
}

function AnalysisContent({
  report, segments, sessionId, backHref, scenarioId,
}: {
  report: EvalReport; segments: RepSegment[]; sessionId: string; backHref: string; scenarioId: string | null
}) {
  const router = useRouter()
  const retakeHref = scenarioId ? `/call?scenarioId=${scenarioId}` : '/call'

  const metrics = [
    { id: 'rapport',    label: 'Rapport',            value: Math.round(report.rapportScore),    description: 'How well you personalized the call to this alum.' },
    { id: 'objections', label: 'Objection Handling', value: Math.round(report.objectionsScore), description: 'How you responded when the donor pushed back.' },
    { id: 'ask',        label: 'The Ask',            value: Math.round(report.askScore),        description: 'Clarity and confidence of your ask.' },
    { id: 'listening',  label: 'Active Listening',   value: Math.round(report.listeningScore),  description: 'How well you adapted based on donor cues.' },
  ]

  const timelineEvents: TimelineEventData[] = segments.map(seg => ({
    id: String(seg.order),
    time: formatMs(seg.startMs),
    label: seg.tone ?? 'Note',
    tone: toneToEventTone(seg.tone ?? ''),
    title: `Sounded ${seg.tone}`,
    copy: seg.text,
  }))

  return (
    <div className="manager-view manager-narrow-view">
      <div className={styles.breadcrumb}>Analysis / Session #{sessionId.slice(-6)}</div>
      <div className={styles.analysisHeading}>
        <div>
          <h1>Call Performance Review</h1>
          <p>{report.feedback}</p>
        </div>
        <div className={styles.buttonRow}>
          <button className="secondary-button" type="button" onClick={() => router.push(backHref)}>Back to Dashboard</button>
          <button className="primary-button" type="button" onClick={() => router.push(retakeHref)}>Retake Call</button>
        </div>
      </div>

      <section className={styles.analysisGrid}>
        <article className={styles.gradeCard}>
          <span>Overall Grade</span>
          <strong>{scoreToGrade(report.overallScore)}</strong>
          <p>{performanceLabel(report.overallScore)}</p>
        </article>
        <article className={`${styles.panel} ${styles.scorePanel}`}>
          {metrics.map((metric) => (
            <div key={metric.id}>
              <div className={styles.strengthRow}>
                <span>{metric.label}</span>
                <strong>{metric.value}%</strong>
              </div>
              <ProgressBar value={metric.value} />
              <p>{metric.description}</p>
            </div>
          ))}
        </article>
      </section>

      {/* Strengths / Areas for Improvement — side by side */}
      <section className={styles.analysisGrid} style={{ gridTemplateColumns: '1fr 1fr' }}>
        <article className={styles.panel}>
          <div className={styles.panelHeading}><div><h2>Strengths</h2></div></div>
          <ul style={{ margin: 0, paddingLeft: 18, color: 'var(--outline)', lineHeight: 1.7 }}>
            {report.strengths.map((s, i) => <li key={i}>{s}</li>)}
          </ul>
        </article>
        <article className={styles.panel}>
          <div className={styles.panelHeading}><div><h2>Areas for Improvement</h2></div></div>
          <ul style={{ margin: 0, paddingLeft: 18, color: 'var(--outline)', lineHeight: 1.7 }}>
            {report.areasForImprovement.map((s, i) => <li key={i}>{s}</li>)}
          </ul>
        </article>
      </section>

      {/* Call outcome — ask + objections encountered */}
      <section className={styles.panel}>
        <div className={styles.panelHeading}>
          <div><h2>Call Outcome</h2><p>What actually happened during the call.</p></div>
        </div>
        <div style={{ marginBottom: report.objectionsEncountered.length > 0 ? 16 : 0 }}>
          <AskBadge askMade={report.askMade} askAccepted={report.askAccepted} />
        </div>
        {report.objectionsEncountered.length > 0 && (
          <>
            <p style={{ fontSize: 12, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--outline)', marginBottom: 8 }}>
              Objections Raised
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {report.objectionsEncountered.map((obj, i) => (
                <span key={i} className={styles.objectionChip}>{obj}</span>
              ))}
            </div>
          </>
        )}
      </section>

      <section className={styles.panel}>
        <div className={styles.panelHeading}>
          <div><h2>Discouraging Words</h2><p>Based on your speech during the call.</p></div>
        </div>
        <p style={{ margin: 0 }}>
          <strong>{report.discouragingWordCount}</strong> discouraging words detected - about <strong>{report.discouragingWordRate}</strong> per minute.
        </p>
        {report.topDiscouragingWords?.length > 0 && (
          <p style={{ marginTop: 8, color: 'var(--outline)' }}>
            Most common: {report.topDiscouragingWords.map(w => `"${w.word}" (${w.count})`).join(', ')}
          </p>
        )}
      </section>

      {timelineEvents.length > 0 && (
        <section className={`${styles.panel} ${styles.timelinePanel}`}>
          <div className={styles.panelHeading}>
            <div><h2>Call Timeline Analysis</h2><p>AI-generated tone read on your delivery through the call.</p></div>
          </div>
          <div className={styles.timeline}>
            {timelineEvents.map((event) => <TimelineEvent event={event} key={event.id} />)}
          </div>
        </section>
      )}

      <section className={styles.panel}>
        <div className={styles.panelHeading}><div><h2>Coaching Tips</h2></div></div>
        <ul style={{ margin: 0, paddingLeft: 18, color: 'var(--outline)', lineHeight: 1.7 }}>
          {report.coachingTips.map((tip, i) => <li key={i}>{tip}</li>)}
        </ul>
      </section>
    </div>
  )
}

function TraineeAnalysisInner({ backHref }: { backHref: string }) {
  const searchParams = useSearchParams()
  const sessionId = searchParams.get('sessionId')
  const [scenarioId, setScenarioId] = useState<string | null>(null)
  const { report, segments, status } = useEvaluationReport(sessionId)

  useEffect(() => {
    if (!sessionId) return
    const supabase = createClient()
    supabase.from('call_sessions').select('scenarioId').eq('id', sessionId).single()
      .then(({ data }) => { if (data) setScenarioId(data.scenarioId) })
  }, [sessionId])

  if (!sessionId) return <p style={{ padding: 40, color: 'var(--outline)' }}>No session specified.</p>
  if (status === 'loading' || status === 'generating') return <GeneratingState />
  if (status === 'error' || !report) return <p style={{ padding: 40, color: 'var(--outline)' }}>Couldn&apos;t load results for this call.</p>

  return <AnalysisContent report={report} segments={segments} sessionId={sessionId} backHref={backHref} scenarioId={scenarioId} />
}

export default function TraineeAnalysisPage({ backHref = '/trainee/dashboard' }: { backHref?: string }) {
  return (
    <div className={traineeStyles.page}>
      <TraineeSidebar />
      <div className={traineeStyles.contentWrapper}>
        <Suspense fallback={<p style={{ padding: 40 }}>Loading...</p>}>
          <TraineeAnalysisInner backHref={backHref} />
        </Suspense>
      </div>
    </div>
  )
}