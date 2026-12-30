/** SI units, right-handed world with +Z up. Quaternions are scalar-first. */
export type Vec2 = [number, number]
export type Vec3 = [number, number, number]
export type Quat = [number, number, number, number]
export type Pose = { p: Vec3; q: Quat }
export type BallId = 'orange' | 'red'
export type CupId = 'blue' | 'white'
export type BlockedAction = 'reroute' | 'retreat' | 'wait'
export type MissionStep = { ball: BallId; cup: CupId; motion?: 'toss' }

export interface Policy {
  steps: MissionStep[]
  let: Record<string,string>
  state?: Record<string,string>
  aim: [string, string]
  release: string
  onBlocked?: BlockedAction
  retries?: number
  height?: number
}

/** This is the entire observation surface available to a controller. */
export interface Observation {
  cupX: number; cupY: number; vx: number; vy: number; ax: number; ay: number
  ballX: number; ballY: number; ballZ: number
  ballVx: number; ballVy: number; ballVz: number
  anchorX: number; anchorY: number
  rim: number; g: number; delay: number
  /** Inner radius minus ball radius, in metres. */
  clearance: number
  ready: boolean; blocked: boolean
  elapsed: number; attempt: number; step: number
  /** Lead time from starting a throw to opening the jaws. Zero on a vertical drop. */
  swing?: number
}
export interface Decision {
  aim: Vec2
  release: boolean
  /** Optional evaluated locals for inspection. */
  vars?: Record<string,number|boolean>
}
export type Controller = (obs: Observation) => Decision

export interface SimConfig {
  seed: number
  steps: MissionStep[]
  /** Position to hover above in the blue lane. */
  anchor: Vec2
  height: number
  onBlocked: BlockedAction
  retries: number
  /** Initial blue cup pose, in the same range as StepInput. */
  start: Vec2
  /** Drive the white cup on its own Y rail opposite the blue cup. */
  twin?: boolean
  /** Optional small offset of each ball stand, for paired trials. */
  offset?: Partial<Record<BallId,Vec2>>
}
export interface StepInput {
  /** Current blue cup position, velocity and acceleration from the independent drive. */
  cup: Vec2
  velocity: Vec2
  acceleration: Vec2
  barrier: boolean
  /** One-shot disturbance at the start of this step, never a policy observation. */
  disturbance?: 'nudge' | 'slip'
}
export interface SimEvent {
  t: number
  type: string
  detail?: string
  value?: number
  step?: number
}
export type Phase = 'idle' | 'approach' | 'grasp' | 'lift' | 'carry' | 'avoid' | 'hover' | 'swing' | 'release' | 'flight' | 'settle' | 'success' | 'failure'
export interface Frame {
  /** Seconds of simulated time since reset. */
  t: number
  phase: Phase
  /** 0-based mission step. */
  step: number
  bodies: Record<string, Pose>
  /** Only events from this step. */
  events: SimEvent[]
  observation?: Observation
  decision?: Decision
  /** Terminal summary. */
  result?: {success:boolean; reason:string; error?:number}
}
export interface Simulation {
  reset(config: SimConfig, controller: Controller): Frame
  /** Exactly 10 ms of simulated time per step. */
  step(input: StepInput): Frame
  dispose(): void
}

export const GEOMETRY = {
  blue: [0.46,0] as Vec2,
  white: [0.245,0.28] as Vec2,
  orange: [0.62,-0.24] as Vec2,
  red: [0.62,0.22] as Vec2,
  barrier: [0.61,-0.04] as Vec2,
  barrierSize: [0.014,0.11,0.25] as Vec3,
  ballRadius: 0.025, cupRadius: 0.077, rim: 0.12, clearance: 0.045,
  standRadius: 0.023,
  xMin: 0.405, xMax: 0.515, yMin: -0.34, yMax: 0.34,
} as const
