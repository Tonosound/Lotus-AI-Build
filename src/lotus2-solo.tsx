import React, { useEffect, useRef, useState } from 'react'
import Vapi from '@vapi-ai/web'
import './lotus2.css'

// IMPORTANT: Use your PUBLIC Vapi key in Stackblitz Secrets
const VAPI_PUBLIC_KEY = import.meta.env.VITE_VAPI_PUBLIC_KEY as string | undefined

// Lotus personality (short, warm, non-judgmental)
const LOTUS_SYSTEM_PROMPT = `You are Lotus, a calm, caring spiritual guide.
- Speak concisely in warm, supportive language.
- Draw on scripture and self-help wisdom without preaching.
- Ask gentle questions that help the user think for themselves.
- Encourage grace, healing, and practical next steps.
Keep replies under 80 words unless asked to go deeper.`

// Weekly 8h cap per IP (ISO week), auto-pause after inactivity
const WEEKLY_LIMIT_MS = 8 * 60 * 60 * 1000
const INACTIVITY_PAUSE_MS = 60 * 1000

function isoWeekKey(d: Date) {
  const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))
  date.setUTCDate(date.getUTCDate() + 4 - (date.getUTCDay() || 7))
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1))
  const weekNo = Math.ceil((((date.getTime() - yearStart.getTime()) / 86400000) + 1) / 7)
  const weekStr = weekNo.toString().padStart(2, '0')
  return `${date.getUTCFullYear()}-W${weekStr}`
}

type TimerState = {
  startedAt: number
  consumedMs: number
  lastActiveAt: number
  paused: boolean
}

async function fetchIP(): Promise<string> {
  try {
    const r = await fetch('https://api.ipify.org?format=json')
    const j = await r.json()
    return j.ip || 'unknown'
  } catch {
    return 'unknown'
  }
}

const Lotus2Solo: React.FC = () => {
  const [ip, setIp] = useState('')
  const [week, setWeek] = useState(isoWeekKey(new Date()))
  const [remaining, setRemaining] = useState(WEEKLY_LIMIT_MS)
  const [status, setStatus] = useState('tap the light to begin.')
  const [connected, setConnected] = useState(false)
  const [listening, setListening] = useState(false)
  const vapiRef = useRef<any>(null)
  const tickRef = useRef<number | null>(null)

  const storageKey = (ip: string, week: string) => `lotus2-weekly-${ip}-${week}`

  useEffect(() => { fetchIP().then(setIp) }, [])

  // Inactivity tracking
  useEffect(() => {
    const mark = () => {
      const key = storageKey(ip, week)
      const raw = localStorage.getItem(key); if (!raw) return
      try {
        const data = JSON.parse(raw) as TimerState
        data.lastActiveAt = Date.now()
        data.paused = false
        localStorage.setItem(key, JSON.stringify(data))
      } catch {}
    }
    const onVisibility = () => {
      if (document.hidden) pauseTimer()
      else mark()
    }
    window.addEventListener('pointermove', mark, { passive: true })
    window.addEventListener('keydown', mark)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('pointermove', mark as any)
      window.removeEventListener('keydown', mark as any)
      document.removeEventListener('visibilitychange', onVisibility as any)
    }
  }, [ip, week])

  // Timer loop
  const ensureTick = () => {
    if (tickRef.current) return
    tickRef.current = window.setInterval(() => {
      const key = storageKey(ip, week)
      const raw = localStorage.getItem(key); if (!raw) return
      let data: TimerState
      try { data = JSON.parse(raw) as TimerState } catch { return }
      const now = Date.now()

      if (!data.paused && now - data.lastActiveAt >= INACTIVITY_PAUSE_MS) {
        data.paused = true
      }
      if (!data.paused) {
        data.consumedMs = Math.min(WEEKLY_LIMIT_MS, data.consumedMs + 1000)
        localStorage.setItem(key, JSON.stringify(data))
        setRemaining(Math.max(0, WEEKLY_LIMIT_MS - data.consumedMs))
        if (data.consumedMs >= WEEKLY_LIMIT_MS) {
          stopCall()
          setStatus('time used up. returns next week.')
        }
      }
    }, 1000) as unknown as number
  }

  const startTimer = () => {
    const key = storageKey(ip, week)
    const raw = localStorage.getItem(key)
    const now = Date.now()
    if (!raw) {
      const init: TimerState = { startedAt: now, consumedMs: 0, lastActiveAt: now, paused: false }
      localStorage.setItem(key, JSON.stringify(init))
      setRemaining(WEEKLY_LIMIT_MS)
    } else {
      try {
        const data = JSON.parse(raw) as TimerState
        setRemaining(Math.max(0, WEEKLY_LIMIT_MS - data.consumedMs))
      } catch {}
    }
    ensureTick()
  }

  const pauseTimer = () => {
    const key = storageKey(ip, week)
    const raw = localStorage.getItem(key); if (!raw) return
    try {
      const data = JSON.parse(raw) as TimerState
      data.paused = true
      localStorage.setItem(key, JSON.stringify(data))
    } catch {}
  }

  const timeString = (ms: number) => {
    const s = Math.floor(ms / 1000)
    const hh = Math.floor(s / 3600)
    const mm = Math.floor((s % 3600) / 60)
    const ss = s % 60
    const pad = (n: number) => String(n).padStart(2, '0')
    return `${pad(hh)}:${pad(mm)}:${pad(ss)}`
  }

  // Vapi init
  useEffect(() => {
    if (!VAPI_PUBLIC_KEY) { setStatus('missing VITE_VAPI_PUBLIC_KEY'); return }
    const client = new Vapi(VAPI_PUBLIC_KEY)
    vapiRef.current = client

    client.on('call-start', () => {
      setConnected(true)
      setStatus('connected. listening…')
      startTimer()
    })
    client.on('call-end', () => {
      setConnected(false)
      setListening(false)
      setStatus('disconnected. tap to reconnect.')
      pauseTimer()
    })
    client.on('message', (m: any) => {
      if (m.type === 'user-start') setListening(true)
      if (m.type === 'user-stop') setListening(false)
      if (m.type === 'speech-update' && m.status === 'started') setListening(false)
    })
    client.on('error', () => setStatus('audio permission or network issue.'))

    return () => {
      try { client.stop() } catch {}
      if (tickRef.current) clearInterval(tickRef.current)
    }
  }, [ip, week])

  const startCall = async () => {
    if (!vapiRef.current) return
    // Prevent start if time is exhausted
    const key = storageKey(ip, week)
    const raw = localStorage.getItem(key)
    if (raw) {
      try {
        const d = JSON.parse(raw) as TimerState
        if (d.consumedMs >= WEEKLY_LIMIT_MS) {
          setStatus('time used up. returns next week.')
          return
        }
      } catch {}
    }

    await vapiRef.current.start({
      assistant: {
        firstMessage: "Hi love, I'm Lotus. What would you like to explore today?",
        model: {
          provider: "openai",
          model: "gpt-4o-realtime-preview",
          temperature: 0.6,
          modalities: ["text","audio"],
          instructions: LOTUS_SYSTEM_PROMPT
        },
        voice: { provider: "playht", voiceId: "sophia" }
      }
    })
  }

  const stopCall = async () => {
    try { await vapiRef.current?.stop() } catch {}
  }

  // Single surface: the orb (no links/buttons elsewhere)
  return (
    <div className="lotus-stage">
      <div
        className={"lotus-orb " + (listening || connected ? "talking" : "")}
        onClick={() => { if (!connected) startCall() }}
        title="Lotus"
        aria-label="Lotus"
      >
        <div className="lotus-halo"></div>
      </div>
      <div className="lotus-status">{status}</div>
      <div className="lotus-countdown">{timeString(remaining)} left this week</div>
    </div>
  )
}

export default Lotus2Solo
