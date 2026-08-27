"use client"

import { useCallback, useEffect, useRef, useState } from "react"

/**
 * Achterbahn-Flucht — ein Endless-Runner im 8-Bit-Look.
 * Der dicke Junge mit Topfschnitt sitzt fest im Achterbahn-Wagon und
 * bewegt lediglich seine Hände nach links und rechts, um Bierflaschen
 * zu schnappen und Hindernissen auszuweichen. Der Papageien-Mann
 * verfolgt ihn auf der Schiene.
 */

type Lane = -1 | 0 | 1

type EntityType = "bottle" | "block"

interface Entity {
  id: number
  type: EntityType
  lane: Lane
  z: number // 0 = weit weg (Horizont), 1 = beim Spieler
  scored?: boolean
}

type Phase = "start" | "playing" | "over"

const LANE_X: Record<Lane, number> = { [-1]: -1, [0]: 0, [1]: 1 }

// Chunkiness of the 8-bit pixelation post-process.
const PIXEL = 4

// ---- 8-bit palette ----
const C = {
  skyTop: "#f2954a",
  skySun: "#fff1d6",
  hill: "#c97a3e",
  ground: "#5a8a3a",
  deck: "#5a3f2a",
  sleeper: "#3a2818",
  rail: "#d64545",
  railInner: "#a93434",
  wagonBody: "#8b3a2a",
  wagonTrim: "#d4a017",
  wheel: "#2a2a2a",
  hub: "#9a9a9a",
  shirt: "#e2483d",
  skin: "#f2c9a0",
  hair: "#3a2416",
  ink: "#222222",
  parrotBody: "#2fae5a",
  parrotBelly: "#f2c94c",
  parrotWing: "#d64545",
  parrotCrest: "#e2483d",
  beak: "#f2a71c",
  bottleBody: "#8a5a1e",
  bottleCap: "#d4a017",
  bottleLabel: "#f4e4c1",
  bottleStripe: "#b23b3b",
  blockBody: "#3a3a44",
  blockStripe: "#f2c94c",
}

export default function CoasterRunner() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const offscreenRef = useRef<HTMLCanvasElement | null>(null)
  const pixelRef = useRef<HTMLCanvasElement | null>(null)
  const [phase, setPhase] = useState<Phase>("start")
  const [score, setScore] = useState(0)
  const [best, setBest] = useState(0)

  // Mutable game state kept in refs so the loop never triggers re-renders.
  const stateRef = useRef({
    phase: "start" as Phase,
    lane: 0 as Lane,
    laneVisual: 0, // smoothly interpolated hand position for rendering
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
    s.lane = Math.max(-1, Math.min(1, s.lane + dir)) as Lane
  }, [])

  // keep a ref of phase for the render function
  const phaseRef = useRef<Phase>(phase)
  useEffect(() => {
    phaseRef.current = phase
  }, [phase])

  // ---- Input: keyboard ----
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (stateRef.current.phase !== "playing") {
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
      }
    }
    window.addEventListener("keydown", down)
    return () => window.removeEventListener("keydown", down)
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
      if (adx > ady) move(dx > 0 ? 1 : -1)
    }
    canvas.addEventListener("touchstart", onStart, { passive: true })
    canvas.addEventListener("touchend", onEnd, { passive: true })
    return () => {
      canvas.removeEventListener("touchstart", onStart)
      canvas.removeEventListener("touchend", onEnd)
    }
  }, [move, start])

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
      ctx.imageSmoothingEnabled = false
    }
    resize()
    window.addEventListener("resize", resize)

    const loop = (time: number) => {
      const dt = Math.min(0.05, (time - lastTimeRef.current) / 1000 || 0)
      lastTimeRef.current = time
      const W = canvas.clientWidth
      const H = canvas.clientHeight
      const s = stateRef.current

      // Skip frames before the canvas is laid out (avoids drawing to an
      // empty buffer, e.g. right after mount / hot-reload).
      if (W < 2 || H < 2) {
        rafRef.current = requestAnimationFrame(loop)
        return
      }

      if (s.phase === "playing") {
        update(s, dt)
      } else {
        // keep a gentle idle animation
        s.bob += dt * 4
        s.coasterPhase += dt * 0.6
      }

      // Render the scene at full resolution to an offscreen buffer ...
      let off = offscreenRef.current
      if (!off) {
        off = document.createElement("canvas")
        offscreenRef.current = off
      }
      if (off.width !== W || off.height !== H) {
        off.width = W
        off.height = H
      }
      const octx = off.getContext("2d")
      if (octx) {
        octx.setTransform(1, 0, 0, 1, 0, 0)
        octx.imageSmoothingEnabled = false
        octx.clearRect(0, 0, W, H)
        draw(octx, W, H, s, phaseRef.current)
      }

      // ... then pixelate it for the 8-bit look (downsample -> nearest upscale).
      const pw = Math.max(1, Math.round(W / PIXEL))
      const ph = Math.max(1, Math.round(H / PIXEL))
      let tmp = pixelRef.current
      if (!tmp) {
        tmp = document.createElement("canvas")
        pixelRef.current = tmp
      }
      if (tmp.width !== pw || tmp.height !== ph) {
        tmp.width = pw
        tmp.height = ph
      }
      const tctx = tmp.getContext("2d")
      if (tctx && octx) {
        tctx.setTransform(1, 0, 0, 1, 0, 0)
        tctx.imageSmoothingEnabled = false
        tctx.clearRect(0, 0, pw, ph)
        tctx.drawImage(off, 0, 0, W, H, 0, 0, pw, ph)
        ctx.imageSmoothingEnabled = false
        ctx.clearRect(0, 0, W, H)
        ctx.drawImage(tmp, 0, 0, pw, ph, 0, 0, W, H)
      }

      rafRef.current = requestAnimationFrame(loop)
    }
    rafRef.current = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(rafRef.current)
      window.removeEventListener("resize", resize)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ---- Update logic ----
  function update(s: typeof stateRef.current, dt: number) {
    s.distance += s.speed * dt
    s.speed = Math.min(1.5, 0.55 + s.distance * 0.006)
    s.bob += dt * (6 + s.speed * 6)
    s.coasterPhase += dt * 1.4

    // smooth hand position visual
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
    for (const e of s.entities) {
      if (e.scored) continue
      if (e.z >= 0.9 && e.z <= 1.06 && e.lane === s.lane) {
        e.scored = true
        if (e.type === "bottle") {
          s.score += 10
          setScore(s.score)
        } else {
          gameOver(s)
        }
      }
    }
    // remove passed entities
    s.entities = s.entities.filter((e) => e.z < 1.25)

    if (s.shake > 0) s.shake = Math.max(0, s.shake - dt * 3)
  }

  function spawn(s: typeof stateRef.current) {
    const roll = Math.random()
    const lanes: Lane[] = [-1, 0, 1]
    const chosen = lanes[Math.floor(Math.random() * 3)]
    const type: EntityType = roll < 0.55 ? "bottle" : "block"

    s.entities.push({ id: s.nextId++, type, lane: chosen, z: 0.02 })

    // sometimes add a bonus bottle in a different lane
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
    setBest((b) => Math.max(b, s.score))
  }

  // ---- Rendering helpers ----
  function project(
    W: number,
    H: number,
    lane: number,
    z: number,
    s: typeof stateRef.current,
  ) {
    const horizon = H * 0.34
    const p = Math.pow(z, 1.1)
    const y = horizon + (H - horizon) * p
    const hill = Math.sin(z * 6 - s.coasterPhase * 2) * (1 - p) * 46
    const roadHalf = W * 0.09 + W * 0.42 * p
    const x = W / 2 + lane * roadHalf
    const scale = 0.18 + p * 0.95
    return { x, y: y + hill, scale }
  }

  function draw(
    ctx: CanvasRenderingContext2D,
    W: number,
    H: number,
    s: typeof stateRef.current,
    ph: Phase,
  ) {
    const shakeX = s.shake > 0 ? (Math.random() - 0.5) * 10 * s.shake : 0
    const shakeY = s.shake > 0 ? (Math.random() - 0.5) * 10 * s.shake : 0
    ctx.save()
    ctx.translate(shakeX, shakeY)

    drawSky(ctx, W, H)
    drawScenery(ctx, W, H, s)
    drawTrack(ctx, W, H, s)

    // parrot chaser (drawn far behind)
    drawParrot(ctx, W, H, s)

    // sort entities far -> near
    const ents = [...s.entities].sort((a, b) => a.z - b.z)
    for (const e of ents) {
      if (e.scored && e.type === "bottle") continue
      const { x, y, scale } = project(W, H, LANE_X[e.lane], e.z, s)
      if (e.type === "bottle") drawBottle(ctx, x, y, scale)
      else drawBlock(ctx, x, y, scale)
    }

    // player (boy sitting in the wagon, hands reaching out)
    drawBoy(ctx, W, H, s)

    ctx.restore()
  }

  function drawSky(ctx: CanvasRenderingContext2D, W: number, H: number) {
    const horizon = H * 0.34
    ctx.fillStyle = C.skyTop
    ctx.fillRect(0, 0, W, horizon)
    // sun (round at full res, pixelated by the post-process)
    ctx.fillStyle = C.skySun
    ctx.beginPath()
    ctx.arc(W * 0.5, H * 0.24, Math.min(W, H) * 0.09, 0, Math.PI * 2)
    ctx.fill()
  }

  function drawScenery(
    ctx: CanvasRenderingContext2D,
    W: number,
    H: number,
    s: typeof stateRef.current,
  ) {
    const horizon = H * 0.34
    // distant hills
    ctx.fillStyle = C.hill
    ctx.beginPath()
    ctx.moveTo(0, horizon)
    for (let i = 0; i <= W; i += 40) {
      ctx.lineTo(i, horizon - 30 - Math.sin(i * 0.01 + 1) * 24)
    }
    ctx.lineTo(W, horizon)
    ctx.closePath()
    ctx.fill()

    // ground below horizon
    ctx.fillStyle = C.ground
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

  function drawTrack(
    ctx: CanvasRenderingContext2D,
    W: number,
    H: number,
    s: typeof stateRef.current,
  ) {
    const steps = 26
    const leftPts: { x: number; y: number }[] = []
    const rightPts: { x: number; y: number }[] = []
    const innerL: { x: number; y: number }[] = []
    const innerR: { x: number; y: number }[] = []
    for (let i = 0; i <= steps; i++) {
      const z = i / steps
      leftPts.push(project(W, H, -1.5, z, s))
      rightPts.push(project(W, H, 1.5, z, s))
      innerL.push(project(W, H, -0.5, z, s))
      innerR.push(project(W, H, 0.5, z, s))
    }

    // deck
    ctx.beginPath()
    ctx.moveTo(leftPts[0].x, leftPts[0].y)
    for (const p of leftPts) ctx.lineTo(p.x, p.y)
    for (let i = rightPts.length - 1; i >= 0; i--)
      ctx.lineTo(rightPts[i].x, rightPts[i].y)
    ctx.closePath()
    ctx.fillStyle = C.deck
    ctx.fill()

    // ties (sleepers)
    for (let i = 2; i < steps; i += 1) {
      const p = i / steps
      if (Math.sin(p * 40) < 0) continue
      const l = leftPts[i]
      const r = rightPts[i]
      ctx.strokeStyle = C.sleeper
      ctx.lineWidth = 1 + p * 4
      ctx.beginPath()
      ctx.moveTo(l.x, l.y)
      ctx.lineTo(r.x, r.y)
      ctx.stroke()
    }

    const drawRail = (pts: { x: number; y: number }[], color: string) => {
      ctx.strokeStyle = color
      ctx.lineWidth = 3
      ctx.beginPath()
      pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)))
      ctx.stroke()
    }
    drawRail(leftPts, C.rail)
    drawRail(rightPts, C.rail)
    drawRail(innerL, C.railInner)
    drawRail(innerR, C.railInner)
  }

  function drawBottle(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    scale: number,
  ) {
    const h = 54 * scale
    const w = 20 * scale
    ctx.save()
    ctx.translate(x, y - h)
    // body
    ctx.fillStyle = C.bottleBody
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
    // cap
    ctx.fillStyle = C.bottleCap
    ctx.fillRect(-w * 0.22, -h * 0.06, w * 0.44, h * 0.08)
    // label
    ctx.fillStyle = C.bottleLabel
    ctx.fillRect(-w / 2, h * 0.55, w, h * 0.22)
    ctx.fillStyle = C.bottleStripe
    ctx.fillRect(-w / 2, h * 0.6, w, h * 0.05)
    ctx.restore()
  }

  function drawBlock(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    scale: number,
  ) {
    const w = 90 * scale
    const h = 70 * scale
    ctx.save()
    ctx.translate(x, y - h)
    ctx.fillStyle = C.blockBody
    ctx.fillRect(-w / 2, 0, w, h)
    ctx.fillStyle = C.blockStripe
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

  function drawWagon(
    ctx: CanvasRenderingContext2D,
    cx: number,
    footY: number,
    scale: number,
  ) {
    const wW = 96 * scale
    const wH = 30 * scale
    const topY = footY - wH
    // body
    ctx.fillStyle = C.wagonBody
    ctx.fillRect(cx - wW / 2, topY, wW, wH)
    // trim
    ctx.fillStyle = C.wagonTrim
    ctx.fillRect(cx - wW / 2, topY, wW, 6 * scale)
    // wheels
    ctx.fillStyle = C.wheel
    ctx.fillRect(cx - wW / 2 + 6 * scale, footY - 4 * scale, 18 * scale, 18 * scale)
    ctx.fillRect(cx + wW / 2 - 24 * scale, footY - 4 * scale, 18 * scale, 18 * scale)
    // hubs
    ctx.fillStyle = C.hub
    ctx.fillRect(cx - wW / 2 + 11 * scale, footY + 2 * scale, 8 * scale, 8 * scale)
    ctx.fillRect(cx + wW / 2 - 19 * scale, footY + 2 * scale, 8 * scale, 8 * scale)
  }

  function drawBoy(
    ctx: CanvasRenderingContext2D,
    W: number,
    H: number,
    s: typeof stateRef.current,
  ) {
    // The boy sits fixed in the center wagon; only his hands move.
    const base = project(W, H, 0, 1.0, s)
    const cx = base.x
    const footY = base.y + 6
    const bobY = Math.sin(s.bob) * 3
    const scale = base.scale
    const sc = (n: number) => n * scale

    // shadow
    ctx.fillStyle = "rgba(0,0,0,0.25)"
    ctx.beginPath()
    ctx.ellipse(cx, footY + sc(10), sc(46), sc(10), 0, 0, Math.PI * 2)
    ctx.fill()

    // wagon
    drawWagon(ctx, cx, footY, scale, s)

    // torso (sitting)
    const torsoH = sc(42)
    const torsoW = sc(48)
    const torsoBottomY = footY - sc(8) + bobY
    const torsoTopY = torsoBottomY - torsoH
    ctx.fillStyle = C.shirt
    ctx.fillRect(cx - torsoW / 2, torsoTopY, torsoW, torsoH)

    // head
    const headR = sc(22)
    const headY = torsoTopY - headR + bobY
    ctx.fillStyle = C.skin
    ctx.fillRect(cx - headR, headY - headR, headR * 2, headR * 2)
    // bowl-cut hair (Topfschnitt)
    ctx.fillStyle = C.hair
    ctx.fillRect(cx - headR, headY - headR, headR * 2, sc(16))
    ctx.fillRect(cx - headR, headY - sc(2), headR * 2, sc(5))
    // eyes
    ctx.fillStyle = C.ink
    ctx.fillRect(cx - sc(9), headY - sc(2), sc(4), sc(4))
    ctx.fillRect(cx + sc(5), headY - sc(2), sc(4), sc(4))

    // ---- hands reach toward the active lane ----
    const handLane = s.laneVisual
    const hp = project(W, H, handLane, 1.0, s)
    const handX = hp.x
    const handY = footY - sc(26) + bobY
    const shY = torsoTopY + sc(12)
    const shL = cx - torsoW / 2 + sc(6)
    const shR = cx + torsoW / 2 - sc(6)

    // arms
    ctx.strokeStyle = C.shirt
    ctx.lineWidth = sc(10)
    ctx.lineCap = "butt"
    ctx.beginPath()
    ctx.moveTo(shL, shY)
    ctx.lineTo(handX - sc(4), handY + sc(4))
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(shR, shY)
    ctx.lineTo(handX + sc(4), handY + sc(8))
    ctx.stroke()

    // hands (fists)
    ctx.fillStyle = C.skin
    ctx.fillRect(handX - sc(7), handY - sc(7), sc(14), sc(14))
    ctx.fillRect(handX - sc(3), handY + sc(4), sc(12), sc(12))
  }

  function drawParrot(
    ctx: CanvasRenderingContext2D,
    W: number,
    H: number,
    s: typeof stateRef.current,
  ) {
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

    // wings (flapping)
    ctx.fillStyle = C.parrotWing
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

    // body
    ctx.fillStyle = C.parrotBody
    ctx.beginPath()
    ctx.ellipse(0, 40 * scale, 24 * scale, 34 * scale, 0, 0, Math.PI * 2)
    ctx.fill()
    // belly
    ctx.fillStyle = C.parrotBelly
    ctx.beginPath()
    ctx.ellipse(0, 48 * scale, 12 * scale, 20 * scale, 0, 0, Math.PI * 2)
    ctx.fill()

    // head
    ctx.fillStyle = C.parrotBody
    ctx.beginPath()
    ctx.arc(0, 4 * scale, 22 * scale, 0, Math.PI * 2)
    ctx.fill()
    // crest
    ctx.fillStyle = C.parrotCrest
    ctx.beginPath()
    ctx.moveTo(0, -20 * scale)
    ctx.lineTo(-6 * scale, -34 * scale)
    ctx.lineTo(2 * scale, -22 * scale)
    ctx.lineTo(6 * scale, -36 * scale)
    ctx.lineTo(8 * scale, -20 * scale)
    ctx.closePath()
    ctx.fill()
    // face
    ctx.fillStyle = C.skin
    ctx.beginPath()
    ctx.arc(0, 8 * scale, 12 * scale, 0, Math.PI * 2)
    ctx.fill()
    // angry eyes
    ctx.strokeStyle = C.ink
    ctx.lineWidth = 2 * scale
    ctx.beginPath()
    ctx.moveTo(-8 * scale, 2 * scale)
    ctx.lineTo(-2 * scale, 5 * scale)
    ctx.moveTo(8 * scale, 2 * scale)
    ctx.lineTo(2 * scale, 5 * scale)
    ctx.stroke()
    // beak
    ctx.fillStyle = C.beak
    ctx.beginPath()
    ctx.moveTo(-10 * scale, 12 * scale)
    ctx.lineTo(10 * scale, 12 * scale)
    ctx.lineTo(0, 24 * scale)
    ctx.closePath()
    ctx.fill()

    ctx.restore()
  }

  return (
    <div
      className="relative h-full w-full overflow-hidden bg-black select-none"
      style={{ imageRendering: "pixelated" }}
    >
      <canvas ref={canvasRef} className="block h-full w-full touch-none" style={{ imageRendering: "pixelated" }} />

      {/* HUD */}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between p-4">
        <div className="rounded-xl bg-black/50 px-4 py-2">
          <div className="text-xs font-medium uppercase tracking-widest text-amber-200/80">
            Bierflaschen
          </div>
          <div className="font-mono text-3xl font-bold text-amber-300">{score}</div>
        </div>
        <div className="rounded-xl bg-black/50 px-4 py-2 text-right">
          <div className="text-xs font-medium uppercase tracking-widest text-amber-200/80">
            Rekord
          </div>
          <div className="font-mono text-2xl font-bold text-white">
            {Math.max(best, score)}
          </div>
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
                Der Junge mit dem Topfschnitt sitzt im Achterbahn-Wagon und
                streckt nur die Hände nach links und rechts, um Bierflaschen zu
                schnappen. Weiche den Hindernissen aus!
              </p>
            </>
          ) : (
            <>
              <h2 className="text-balance text-4xl font-black text-red-400 drop-shadow-md sm:text-5xl">
                Erwischt!
              </h2>
              <p className="text-lg text-white/90">
                Bierflaschen gesammelt:{" "}
                <span className="font-mono font-bold text-amber-300">{score}</span>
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
            <span className="hidden sm:inline">
              ← → Hände bewegen · Leertaste starten
            </span>
            <span className="sm:hidden">Wischen zum Bewegen</span>
          </div>
        </div>
      )}

      {/* Touch controls */}
      {phase === "playing" && (
        <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-3 p-4 sm:hidden">
          <button
            aria-label="Nach links"
            onClick={() => move(-1)}
            className="flex h-16 w-24 items-center justify-center rounded-2xl bg-white/15 text-3xl text-white active:bg-white/30"
          >
            ←
          </button>
          <button
            aria-label="Nach rechts"
            onClick={() => move(1)}
            className="flex h-16 w-24 items-center justify-center rounded-2xl bg-white/15 text-3xl text-white active:bg-white/30"
          >
            →
          </button>
        </div>
      )}
    </div>
  )
}
