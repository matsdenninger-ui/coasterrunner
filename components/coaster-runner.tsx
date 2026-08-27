"use client"

import { useCallback, useEffect, useRef, useState } from "react"

/**
 * Achterbahn-Flucht — ein Endless-Runner im Subway-Surfers-Stil.
 * Ein dicker Junge mit Topfschnitt flieht auf einer Achterbahn vor dem
 * Papageien-Mann und sammelt Bierflaschen als Punkte.
 */

type Lane = -1 | 0 | 1

type EntityType = "bottle" | "block" | "overhead"

interface Entity {
  id: number
  type: EntityType
  lane: Lane
  z: number // 0 = weit weg (Horizont), 1 = beim Spieler
  scored?: boolean
}

type Phase = "start" | "playing" | "over"

const LANE_X: Record<Lane, number> = { [-1]: -1, [0]: 0, [1]: 1 }

export default function CoasterRunner() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [phase, setPhase] = useState<Phase>("start")
  const [score, setScore] = useState(0)
  const [best, setBest] = useState(0)

  // Mutable game state kept in refs so the loop never triggers re-renders.
  const stateRef = useRef({
    phase: "start" as Phase,
    lane: 0 as Lane,
    laneVisual: 0, // smoothly interpolated lane position for rendering
    ducking: false,
    duckTimer: 0,
    entities: [] as Entity[],
    speed: 0.55, // z-units per second
    spawnTimer: 0,
    spawnInterval: 0.9,
    distance: 0,
    score: 0,
    bob: 0, // running animation phase
    coasterPhase: 0, // vertical wobble of the whole track (rollercoaster hills)
    parrotDist: 0.9, // how far the parrot is behind (visual flavor)
    nextId: 1,
    shake: 0,
  })

  const lastTimeRef = useRef(0)
  const rafRef = useRef(0)

  const reset = useCallback(() => {
    const s = stateRef.current
    s.lane = 0
    s.laneVisual = 0
    s.ducking = false
    s.duckTimer = 0
    s.entities = []
    s.speed = 0.55
    s.spawnTimer = 0
    s.spawnInterval = 0.9
    s.distance = 0
    s.score = 0
    s.bob = 0
    s.coasterPhase = 0
    s.parrotDist = 0.9
    s.nextId = 1
    s.shake = 0
    setScore(0)
  }, [])

  const start = useCallback(() => {
    reset()
    stateRef.current.phase = "playing"
    setPhase("playing")
  }, [reset])

  const move = useCallback((dir: -1 | 1) => {
    const s = stateRef.current
    if (s.phase !== "playing") return
    const next = Math.max(-1, Math.min(1, s.lane + dir)) as Lane
    s.lane = next
  }, [])

  const setDuck = useCallback((on: boolean) => {
    const s = stateRef.current
    if (s.phase !== "playing") return
    s.ducking = on
    if (on) s.duckTimer = 0.6 // auto-stand after a moment on touch tap
  }, [])

  // ---- Input: keyboard ----
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const s = stateRef.current
      if (s.phase === "start" || s.phase === "over") {
        if (e.code === "Space" || e.code === "Enter") {
          e.preventDefault()
          start()
          return
        }
      }
      if (e.code === "ArrowLeft" || e.code === "KeyA") {
        e.preventDefault()
        move(-1)
      } else if (e.code === "ArrowRight" || e.code === "KeyD") {
        e.preventDefault()
        move(1)
      } else if (e.code === "ArrowDown" || e.code === "KeyS") {
        e.preventDefault()
        s.ducking = true
        s.duckTimer = 0
      }
    }
    const up = (e: KeyboardEvent) => {
      if (e.code === "ArrowDown" || e.code === "KeyS") {
        stateRef.current.ducking = false
      }
    }
    window.addEventListener("keydown", down)
    window.addEventListener("keyup", up)
    return () => {
      window.removeEventListener("keydown", down)
      window.removeEventListener("keyup", up)
    }
  }, [move, start])

  // ---- Input: touch swipe ----
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    let sx = 0
    let sy = 0
    let t0 = 0
    const onStart = (e: TouchEvent) => {
      const t = e.touches[0]
      sx = t.clientX
      sy = t.clientY
      t0 = performance.now()
    }
    const onEnd = (e: TouchEvent) => {
      const t = e.changedTouches[0]
      const dx = t.clientX - sx
      const dy = t.clientY - sy
      const adx = Math.abs(dx)
      const ady = Math.abs(dy)
      const s = stateRef.current
      if (adx < 24 && ady < 24 && performance.now() - t0 < 250) {
        // tap
        if (s.phase !== "playing") start()
        return
      }
      if (adx > ady) {
        move(dx > 0 ? 1 : -1)
      } else if (dy > 0) {
        setDuck(true)
      }
    }
    canvas.addEventListener("touchstart", onStart, { passive: true })
    canvas.addEventListener("touchend", onEnd, { passive: true })
    return () => {
      canvas.removeEventListener("touchstart", onStart)
      canvas.removeEventListener("touchend", onEnd)
    }
  }, [move, setDuck, start])

  // ---- Main loop ----
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext("2d")
    if (!ctx) return

    const resize = () => {
      const parent = canvas.parentElement
      if (!parent) return
      const w = parent.clientWidth
      const h = parent.clientHeight
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.floor(w * dpr)
      canvas.height = Math.floor(h * dpr)
      canvas.style.width = w + "px"
      canvas.style.height = h + "px"
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    resize()
    window.addEventListener("resize", resize)

    const loop = (time: number) => {
      const dt = Math.min(0.05, (time - lastTimeRef.current) / 1000 || 0)
      lastTimeRef.current = time
      const W = canvas.clientWidth
      const H = canvas.clientHeight
      const s = stateRef.current

      if (s.phase === "playing") {
        update(s, dt)
      } else {
        // keep a gentle idle animation
        s.bob += dt * 4
        s.coasterPhase += dt * 0.6
      }

      draw(ctx, W, H, s, phaseRef.current)

      rafRef.current = requestAnimationFrame(loop)
    }
    rafRef.current = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(rafRef.current)
      window.removeEventListener("resize", resize)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // keep a ref of phase for the render function
  const phaseRef = useRef<Phase>(phase)
  useEffect(() => {
    phaseRef.current = phase
  }, [phase])

  // ---- Update logic ----
  function update(s: typeof stateRef.current, dt: number) {
    // Speed ramps up over distance.
    s.distance += s.speed * dt
    s.speed = Math.min(1.5, 0.55 + s.distance * 0.006)
    s.bob += dt * (6 + s.speed * 6)
    s.coasterPhase += dt * 1.4

    // duck timer (touch)
    if (s.ducking && s.duckTimer > 0) {
      s.duckTimer -= dt
      if (s.duckTimer <= 0) s.ducking = false
    }

    // smooth lane visual
    const target = LANE_X[s.lane]
    s.laneVisual += (target - s.laneVisual) * Math.min(1, dt * 12)

    // parrot bobbing distance behind
    s.parrotDist = 0.86 + Math.sin(s.bob * 0.5) * 0.03

    // Spawning
    s.spawnTimer -= dt
    s.spawnInterval = Math.max(0.45, 0.9 - s.distance * 0.004)
    if (s.spawnTimer <= 0) {
      s.spawnTimer = s.spawnInterval
      spawn(s)
    }

    // Move entities toward player, handle collisions/scoring
    for (const e of s.entities) {
      e.z += s.speed * dt
    }
    const playerLane = s.lane
    for (const e of s.entities) {
      if (e.scored) continue
      // collision window near the player
      if (e.z >= 0.9 && e.z <= 1.06) {
        if (e.lane === playerLane) {
          if (e.type === "bottle") {
            e.scored = true
            s.score += 10
            setScore(s.score)
          } else if (e.type === "block") {
            e.scored = true
            gameOver(s)
          } else if (e.type === "overhead") {
            if (!s.ducking) {
              e.scored = true
              gameOver(s)
            }
          }
        }
      }
    }
    // remove passed entities
    s.entities = s.entities.filter((e) => e.z < 1.25)

    if (s.shake > 0) s.shake = Math.max(0, s.shake - dt * 3)
  }

  function spawn(s: typeof stateRef.current) {
    // choose 1-2 lanes, never fully block all three
    const roll = Math.random()
    const lanes: Lane[] = [-1, 0, 1]
    const chosen = lanes[Math.floor(Math.random() * 3)]
    let type: EntityType
    if (roll < 0.5) type = "bottle"
    else if (roll < 0.78) type = "block"
    else type = "overhead"

    s.entities.push({
      id: s.nextId++,
      type,
      lane: chosen,
      z: 0.02,
    })

    // sometimes add a bottle trail in a safe lane
    if (Math.random() < 0.35) {
      const other = lanes.filter((l) => l !== chosen)
      const l = other[Math.floor(Math.random() * other.length)]
      s.entities.push({ id: s.nextId++, type: "bottle", lane: l, z: 0.02 })
    }
  }

  function gameOver(s: typeof stateRef.current) {
    s.phase = "over"
    s.shake = 1
    setPhase("over")
    setBest((b) => {
      const nb = Math.max(b, s.score)
      return nb
    })
  }

  // ---- Rendering ----
  function project(W: number, H: number, lane: number, z: number, s: typeof stateRef.current) {
    const horizon = H * 0.34
    // perspective factor grows toward the player
    const p = Math.pow(z, 1.1)
    const y = horizon + (H - horizon) * p
    // rollercoaster vertical hills based on z + track phase
    const hill = Math.sin(z * 6 - s.coasterPhase * 2) * (1 - p) * 46
    const roadHalf = (W * 0.09) + (W * 0.42) * p
    const x = W / 2 + lane * roadHalf
    const scale = 0.18 + p * 0.95
    return { x, y: y + hill, scale }
  }

  function draw(ctx: CanvasRenderingContext2D, W: number, H: number, s: typeof stateRef.current, ph: Phase) {
    const shakeX = s.shake > 0 ? (Math.random() - 0.5) * 10 * s.shake : 0
    const shakeY = s.shake > 0 ? (Math.random() - 0.5) * 10 * s.shake : 0
    ctx.save()
    ctx.translate(shakeX, shakeY)

    drawSky(ctx, W, H)
    drawScenery(ctx, W, H, s)
    drawTrack(ctx, W, H, s)

    // sort entities far -> near
    const ents = [...s.entities].sort((a, b) => a.z - b.z)

    // parrot chaser (drawn far behind, in player's lane-ish)
    drawParrot(ctx, W, H, s)

    for (const e of ents) {
      if (e.scored && e.type === "bottle") continue
      const { x, y, scale } = project(W, H, LANE_X[e.lane], e.z, s)
      if (e.type === "bottle") drawBottle(ctx, x, y, scale)
      else if (e.type === "block") drawBlock(ctx, x, y, scale)
      else if (e.type === "overhead") drawOverhead(ctx, W, x, y, scale, s, e.z)
    }

    // player
    drawBoy(ctx, W, H, s)

    ctx.restore()
  }

  function drawSky(ctx: CanvasRenderingContext2D, W: number, H: number) {
    const g = ctx.createLinearGradient(0, 0, 0, H)
    g.addColorStop(0, "#ff9d5c")
    g.addColorStop(0.4, "#ffb27a")
    g.addColorStop(0.7, "#ffd9a0")
    ctx.fillStyle = g
    ctx.fillRect(0, 0, W, H)
    // sun
    ctx.fillStyle = "rgba(255,241,214,0.9)"
    ctx.beginPath()
    ctx.arc(W * 0.5, H * 0.24, Math.min(W, H) * 0.09, 0, Math.PI * 2)
    ctx.fill()
  }

  function drawScenery(ctx: CanvasRenderingContext2D, W: number, H: number, s: typeof stateRef.current) {
    const horizon = H * 0.34
    // distant hills
    ctx.fillStyle = "#e08a4f"
    ctx.beginPath()
    ctx.moveTo(0, horizon)
    for (let i = 0; i <= W; i += 40) {
      ctx.lineTo(i, horizon - 30 - Math.sin(i * 0.01 + 1) * 24)
    }
    ctx.lineTo(W, horizon)
    ctx.closePath()
    ctx.fill()

    // ground below horizon
    const g = ctx.createLinearGradient(0, horizon, 0, H)
    g.addColorStop(0, "#7fae4b")
    g.addColorStop(1, "#5c8a34")
    ctx.fillStyle = g
    ctx.fillRect(0, horizon, W, H - horizon)

    // amusement park ferris wheel silhouette
    const wx = W * 0.16
    const wy = horizon - 6
    const r = Math.min(W, H) * 0.11
    ctx.strokeStyle = "rgba(120,60,30,0.5)"
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.arc(wx, wy - r, r, 0, Math.PI * 2)
    ctx.stroke()
    for (let a = 0; a < 8; a++) {
      const ang = (a / 8) * Math.PI * 2 + s.coasterPhase * 0.2
      ctx.beginPath()
      ctx.moveTo(wx, wy - r)
      ctx.lineTo(wx + Math.cos(ang) * r, wy - r + Math.sin(ang) * r)
      ctx.stroke()
    }
    ctx.beginPath()
    ctx.moveTo(wx, wy - r)
    ctx.lineTo(wx, wy)
    ctx.stroke()
  }

  function drawTrack(ctx: CanvasRenderingContext2D, W: number, H: number, s: typeof stateRef.current) {
    // Build the coaster rail as two edges (lane -1.5 and 1.5) sampled over z.
    const steps = 26
    const leftPts: { x: number; y: number }[] = []
    const rightPts: { x: number; y: number }[] = []
    const midPts: { x: number; y: number }[] = []
    for (let i = 0; i <= steps; i++) {
      const z = i / steps
      const l = project(W, H, -1.5, z, s)
      const r = project(W, H, 1.5, z, s)
      const m = project(W, H, 0, z, s)
      leftPts.push({ x: l.x, y: l.y })
      rightPts.push({ x: r.x, y: r.y })
      midPts.push({ x: m.x, y: m.y })
    }

    // deck
    ctx.beginPath()
    ctx.moveTo(leftPts[0].x, leftPts[0].y)
    for (const p of leftPts) ctx.lineTo(p.x, p.y)
    for (let i = rightPts.length - 1; i >= 0; i--) ctx.lineTo(rightPts[i].x, rightPts[i].y)
    ctx.closePath()
    const dg = ctx.createLinearGradient(0, H * 0.34, 0, H)
    dg.addColorStop(0, "#6b4a33")
    dg.addColorStop(1, "#4a3120")
    ctx.fillStyle = dg
    ctx.fill()

    // ties (sleepers)
    for (let i = 2; i < steps; i += 1) {
      const p = i / steps
      if (Math.sin(p * 40) < 0) continue
      const l = leftPts[i]
      const r = rightPts[i]
      ctx.strokeStyle = "rgba(30,18,10,0.5)"
      ctx.lineWidth = 1 + p * 4
      ctx.beginPath()
      ctx.moveTo(l.x, l.y)
      ctx.lineTo(r.x, r.y)
      ctx.stroke()
    }

    // lane dividers (rails)
    const drawRail = (pts: { x: number; y: number }[], color: string) => {
      ctx.strokeStyle = color
      ctx.lineWidth = 3
      ctx.beginPath()
      pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)))
      ctx.stroke()
    }
    drawRail(leftPts, "#d64545")
    drawRail(rightPts, "#d64545")
    // inner lane lines at -0.5 and 0.5
    const innerL: { x: number; y: number }[] = []
    const innerR: { x: number; y: number }[] = []
    for (let i = 0; i <= steps; i++) {
      const z = i / steps
      innerL.push(project(W, H, -0.5, z, s))
      innerR.push(project(W, H, 0.5, z, s))
    }
    drawRail(innerL, "rgba(255,220,180,0.25)")
    drawRail(innerR, "rgba(255,220,180,0.25)")
  }

  function drawBottle(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number) {
    const h = 54 * scale
    const w = 20 * scale
    ctx.save()
    ctx.translate(x, y - h)
    // glow
    ctx.shadowColor = "rgba(255,200,60,0.8)"
    ctx.shadowBlur = 16 * scale
    // body
    ctx.fillStyle = "#8a5a1e"
    ctx.beginPath()
    ctx.moveTo(-w / 2, h)
    ctx.lineTo(-w / 2, h * 0.42)
    ctx.lineTo(-w * 0.22, h * 0.24)
    ctx.lineTo(-w * 0.22, 0)
    ctx.lineTo(w * 0.22, 0)
    ctx.lineTo(w * 0.22, h * 0.24)
    ctx.lineTo(w / 2, h * 0.42)
    ctx.lineTo(w / 2, h)
    ctx.closePath()
    ctx.fill()
    ctx.shadowBlur = 0
    // cap
    ctx.fillStyle = "#d4a017"
    ctx.fillRect(-w * 0.22, -h * 0.06, w * 0.44, h * 0.08)
    // label
    ctx.fillStyle = "#f4e4c1"
    ctx.fillRect(-w / 2, h * 0.55, w, h * 0.22)
    ctx.fillStyle = "#b23b3b"
    ctx.fillRect(-w / 2, h * 0.6, w, h * 0.05)
    ctx.restore()
  }

  function drawBlock(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number) {
    const w = 90 * scale
    const h = 70 * scale
    ctx.save()
    ctx.translate(x, y - h)
    // hazard barrier (rollercoaster car / crate)
    ctx.fillStyle = "#3a3a44"
    ctx.fillRect(-w / 2, 0, w, h)
    ctx.fillStyle = "#f2c94c"
    for (let i = -w / 2; i < w / 2; i += 18 * scale) {
      ctx.beginPath()
      ctx.moveTo(i, h * 0.35)
      ctx.lineTo(i + 9 * scale, h * 0.35)
      ctx.lineTo(i, h * 0.7)
      ctx.lineTo(i - 9 * scale, h * 0.7)
      ctx.closePath()
      ctx.fill()
    }
    ctx.strokeStyle = "#1f1f26"
    ctx.lineWidth = 2 * scale
    ctx.strokeRect(-w / 2, 0, w, h)
    ctx.restore()
  }

  function drawOverhead(
    ctx: CanvasRenderingContext2D,
    W: number,
    x: number,
    y: number,
    scale: number,
    s: typeof stateRef.current,
    z: number,
  ) {
    // a bar the player must duck under, spanning the lane, up high
    const w = 96 * scale
    const barY = y - 118 * scale
    ctx.save()
    // posts
    ctx.fillStyle = "#8a1f1f"
    ctx.fillRect(x - w / 2, barY, 8 * scale, 120 * scale)
    ctx.fillRect(x + w / 2 - 8 * scale, barY, 8 * scale, 120 * scale)
    // bar
    ctx.fillStyle = "#d64545"
    ctx.fillRect(x - w / 2, barY, w, 16 * scale)
    // stripes
    ctx.fillStyle = "#f4e4c1"
    for (let i = -w / 2; i < w / 2; i += 20 * scale) {
      ctx.fillRect(x + i, barY, 10 * scale, 16 * scale)
    }
    ctx.restore()
  }

  function drawBoy(ctx: CanvasRenderingContext2D, W: number, H: number, s: typeof stateRef.current) {
    const base = project(W, H, s.laneVisual, 1.0, s)
    const x = base.x
    const y = base.y + 6
    const scale = 1.15
    const bobY = Math.sin(s.bob) * 4
    const duck = s.ducking
    const bodyH = (duck ? 46 : 78) * scale
    const bodyW = (duck ? 74 : 62) * scale

    ctx.save()
    ctx.translate(x, y + bobY)

    // shadow
    ctx.fillStyle = "rgba(0,0,0,0.25)"
    ctx.beginPath()
    ctx.ellipse(0, 6, bodyW * 0.55, 12, 0, 0, Math.PI * 2)
    ctx.fill()

    // legs
    if (!duck) {
      const swing = Math.sin(s.bob) * 10
      ctx.fillStyle = "#2f3a56"
      ctx.fillRect(-18, -14, 15, 18 + swing)
      ctx.fillRect(4, -14, 15, 18 - swing)
      ctx.fillStyle = "#222"
      ctx.fillRect(-20, 2 + Math.max(0, swing), 20, 8)
      ctx.fillRect(2, 2 + Math.max(0, -swing), 20, 8)
    } else {
      ctx.fillStyle = "#2f3a56"
      ctx.fillRect(-24, -8, 20, 12)
      ctx.fillRect(6, -8, 20, 12)
    }

    // chubby body / shirt
    const shirtY = -bodyH
    ctx.fillStyle = "#e2483d"
    ctx.beginPath()
    ctx.moveTo(-bodyW / 2, 0)
    ctx.quadraticCurveTo(-bodyW / 2 - 6, shirtY / 2, -bodyW / 2 + 6, shirtY)
    ctx.lineTo(bodyW / 2 - 6, shirtY)
    ctx.quadraticCurveTo(bodyW / 2 + 6, shirtY / 2, bodyW / 2, 0)
    ctx.closePath()
    ctx.fill()

    // arms (swing out to the sides = steering)
    const armSwing = Math.sin(s.bob + 1) * 8
    ctx.strokeStyle = "#e2483d"
    ctx.lineWidth = 12 * scale
    ctx.lineCap = "round"
    const armY = shirtY + bodyH * 0.4
    ctx.beginPath()
    ctx.moveTo(-bodyW / 2 + 6, armY)
    ctx.lineTo(-bodyW / 2 - 16, armY + 8 + armSwing)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(bodyW / 2 - 6, armY)
    ctx.lineTo(bodyW / 2 + 16, armY + 8 - armSwing)
    ctx.stroke()
    // hands
    ctx.fillStyle = "#f2c9a0"
    ctx.beginPath()
    ctx.arc(-bodyW / 2 - 16, armY + 8 + armSwing, 6, 0, Math.PI * 2)
    ctx.arc(bodyW / 2 + 16, armY + 8 - armSwing, 6, 0, Math.PI * 2)
    ctx.fill()

    // head
    const headR = 26 * scale
    const headY = shirtY - headR * (duck ? 0.5 : 0.8)
    ctx.fillStyle = "#f2c9a0"
    ctx.beginPath()
    ctx.arc(0, headY, headR, 0, Math.PI * 2)
    ctx.fill()
    // cheeks (chubby)
    ctx.fillStyle = "rgba(230,140,120,0.4)"
    ctx.beginPath()
    ctx.arc(-headR * 0.5, headY + 6, 7, 0, Math.PI * 2)
    ctx.arc(headR * 0.5, headY + 6, 7, 0, Math.PI * 2)
    ctx.fill()
    // eyes
    ctx.fillStyle = "#222"
    ctx.beginPath()
    ctx.arc(-8, headY - 2, 3, 0, Math.PI * 2)
    ctx.arc(8, headY - 2, 3, 0, Math.PI * 2)
    ctx.fill()
    // bowl cut hair (Topfschnitt) — a rounded cap over the top half
    ctx.fillStyle = "#3a2416"
    ctx.beginPath()
    ctx.arc(0, headY, headR + 3, Math.PI, 0)
    ctx.lineTo(headR + 3, headY - 2)
    ctx.quadraticCurveTo(headR + 3, headY + 8, headR - 6, headY + 8)
    ctx.lineTo(-(headR - 6), headY + 8)
    ctx.quadraticCurveTo(-(headR + 3), headY + 8, -(headR + 3), headY - 2)
    ctx.closePath()
    ctx.fill()
    // straight fringe line
    ctx.fillStyle = "#3a2416"
    ctx.fillRect(-headR - 3, headY - 4, (headR + 3) * 2, 6)

    ctx.restore()
  }

  function drawParrot(ctx: CanvasRenderingContext2D, W: number, H: number, s: typeof stateRef.current) {
    // The chaser is behind the player, drawn near the horizon, weaving.
    const weave = Math.sin(s.bob * 0.7) * 0.5
    const p = project(W, H, weave, s.parrotDist, s)
    const scale = p.scale * 1.3
    const x = p.x
    const y = p.y
    const flap = Math.sin(s.bob * 1.4) * 14 * scale

    ctx.save()
    ctx.translate(x, y - 70 * scale)

    // shadow
    ctx.fillStyle = "rgba(0,0,0,0.2)"
    ctx.beginPath()
    ctx.ellipse(0, 70 * scale, 40 * scale, 8 * scale, 0, 0, Math.PI * 2)
    ctx.fill()

    // wings (flapping arms)
    ctx.fillStyle = "#d64545"
    ctx.beginPath()
    ctx.moveTo(-14 * scale, 20 * scale)
    ctx.quadraticCurveTo(-60 * scale, 10 * scale - flap, -50 * scale, 46 * scale - flap)
    ctx.quadraticCurveTo(-30 * scale, 34 * scale, -14 * scale, 40 * scale)
    ctx.closePath()
    ctx.fill()
    ctx.beginPath()
    ctx.moveTo(14 * scale, 20 * scale)
    ctx.quadraticCurveTo(60 * scale, 10 * scale - flap, 50 * scale, 46 * scale - flap)
    ctx.quadraticCurveTo(30 * scale, 34 * scale, 14 * scale, 40 * scale)
    ctx.closePath()
    ctx.fill()

    // body (green costume)
    ctx.fillStyle = "#2fae5a"
    ctx.beginPath()
    ctx.ellipse(0, 40 * scale, 24 * scale, 34 * scale, 0, 0, Math.PI * 2)
    ctx.fill()
    // belly feathers
    ctx.fillStyle = "#f2c94c"
    ctx.beginPath()
    ctx.ellipse(0, 48 * scale, 12 * scale, 20 * scale, 0, 0, Math.PI * 2)
    ctx.fill()

    // head
    ctx.fillStyle = "#2fae5a"
    ctx.beginPath()
    ctx.arc(0, 4 * scale, 22 * scale, 0, Math.PI * 2)
    ctx.fill()
    // head crest
    ctx.fillStyle = "#e2483d"
    ctx.beginPath()
    ctx.moveTo(0, -20 * scale)
    ctx.lineTo(-6 * scale, -34 * scale)
    ctx.lineTo(2 * scale, -22 * scale)
    ctx.lineTo(6 * scale, -36 * scale)
    ctx.lineTo(8 * scale, -20 * scale)
    ctx.closePath()
    ctx.fill()
    // human face inside beak opening
    ctx.fillStyle = "#f2c9a0"
    ctx.beginPath()
    ctx.arc(0, 8 * scale, 12 * scale, 0, Math.PI * 2)
    ctx.fill()
    // angry eyes
    ctx.strokeStyle = "#222"
    ctx.lineWidth = 2 * scale
    ctx.beginPath()
    ctx.moveTo(-8 * scale, 2 * scale)
    ctx.lineTo(-2 * scale, 5 * scale)
    ctx.moveTo(8 * scale, 2 * scale)
    ctx.lineTo(2 * scale, 5 * scale)
    ctx.stroke()
    // beak
    ctx.fillStyle = "#f2a71c"
    ctx.beginPath()
    ctx.moveTo(-10 * scale, 12 * scale)
    ctx.lineTo(10 * scale, 12 * scale)
    ctx.lineTo(0, 24 * scale)
    ctx.closePath()
    ctx.fill()

    ctx.restore()
  }

  return (
    <div className="relative h-full w-full overflow-hidden bg-black select-none">
      <canvas ref={canvasRef} className="block h-full w-full touch-none" />

      {/* HUD */}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between p-4">
        <div className="rounded-xl bg-black/40 px-4 py-2 backdrop-blur-sm">
          <div className="text-xs font-medium uppercase tracking-widest text-amber-200/80">Bierflaschen</div>
          <div className="font-mono text-3xl font-bold text-amber-300">{score}</div>
        </div>
        <div className="rounded-xl bg-black/40 px-4 py-2 text-right backdrop-blur-sm">
          <div className="text-xs font-medium uppercase tracking-widest text-amber-200/80">Rekord</div>
          <div className="font-mono text-2xl font-bold text-white">{Math.max(best, score)}</div>
        </div>
      </div>

      {/* Start / Game over overlay */}
      {phase !== "playing" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-6 bg-black/55 px-6 text-center backdrop-blur-sm">
          {phase === "start" ? (
            <>
              <h1 className="text-balance text-4xl font-black leading-tight text-amber-300 drop-shadow-md sm:text-5xl">
                Achterbahn-Flucht
              </h1>
              <p className="max-w-md text-pretty text-base leading-relaxed text-white/90">
                Der Junge mit dem Topfschnitt flieht auf der Achterbahn vor dem Mann im Papageienkostüm. Weiche
                Hindernissen aus und sammle Bierflaschen!
              </p>
            </>
          ) : (
            <>
              <h2 className="text-balance text-4xl font-black text-red-400 drop-shadow-md sm:text-5xl">Erwischt!</h2>
              <p className="text-lg text-white/90">
                Bierflaschen gesammelt: <span className="font-mono font-bold text-amber-300">{score}</span>
              </p>
            </>
          )}

          <button
            onClick={start}
            className="pointer-events-auto rounded-full bg-amber-400 px-10 py-4 text-lg font-bold text-black shadow-lg transition-transform hover:scale-105 active:scale-95"
          >
            {phase === "start" ? "Los geht's!" : "Nochmal fliehen"}
          </button>

          <div className="mt-2 text-sm text-white/70">
            <span className="hidden sm:inline">← → bewegen · ↓ ducken · Leertaste starten</span>
            <span className="sm:hidden">Wischen zum Bewegen · nach unten wischen zum Ducken</span>
          </div>
        </div>
      )}

      {/* Touch controls */}
      {phase === "playing" && (
        <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-3 p-4 sm:hidden">
          <button
            aria-label="Nach links"
            onClick={() => move(-1)}
            className="flex h-16 w-20 items-center justify-center rounded-2xl bg-white/15 text-3xl text-white backdrop-blur-sm active:bg-white/30"
          >
            ←
          </button>
          <button
            aria-label="Ducken"
            onTouchStart={() => setDuck(true)}
            onClick={() => setDuck(true)}
            className="flex h-16 flex-1 items-center justify-center rounded-2xl bg-white/15 text-lg font-bold text-white backdrop-blur-sm active:bg-white/30"
          >
            DUCKEN
          </button>
          <button
            aria-label="Nach rechts"
            onClick={() => move(1)}
            className="flex h-16 w-20 items-center justify-center rounded-2xl bg-white/15 text-3xl text-white backdrop-blur-sm active:bg-white/30"
          >
            →
          </button>
        </div>
      )}
    </div>
  )
}
