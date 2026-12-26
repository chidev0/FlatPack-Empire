/** Simulation state. Plain data throughout, so it can be hashed, replayed and compared. */
import type { Sku, StockLoc } from './catalog.ts';
import type { Level, ZoneId } from './layout.ts';
import type { SimRandom } from './rng.ts';
import type { ArrayQueue, ArrayStack } from './structures.ts';
import type { Command } from '../commands/types.ts';

export type Cents = number;
export type StaffId = string;
export type ScenarioId = 'bay1-flood' | 'day-one';

// ---------------------------------------------------------------- people

/** Anything that walks. px/py/pz hold last tick's position so the renderer can interpolate. */
export interface Walker {
  x: number;
  y: number;
  z: number;
  px: number;
  py: number;
  pz: number;
  yaw: number;
  /** x, y, z, via: the last says whether this stretch is floor, escalator, stairs or lift. */
  path: number[];
  /** Corners turned since the last tick: x, y, z each. */
  trail: number[];
  at: number;
  /** How far to the right of the middle this person walks, -0.4 to 1, scaled by the room there is. */
  lean: number;
  /** Index of the place last reached, or being walked to. */
  place: number;
  /** 0 on foot, 1 waiting for the lift, 2 in it. */
  ride: 0 | 1 | 2;
  hurry: boolean;
}

/** The glass lift on the landing. One cabin, six people or one flatbed's worth of patience. */
export interface Lift {
  y: number;
  py: number;
  /** Doors: 1 open, 0 shut. */
  open: number;
  popen: number;
  dwell: number;
  calls: [boolean, boolean];
  going?: Level;
  aboard: (number | string)[];
}

export type ShopperState =
  // On the way.
  | 'riding'
  | 'arriving'
  | 'waiting'
  // In the store.
  | 'walking'
  | 'fetching'
  | 'looking'
  | 'picking'
  | 'inLine'
  | 'ordering'
  | 'eating'
  | 'toQueue'
  | 'queued'
  | 'paying'
  | 'atReturns'
  | 'lost'
  | 'leaving'
  // And home again.
  | 'outside'
  | 'loading'
  | 'cartBack'
  | 'seated';

export type StopKind = 'look' | 'cart' | 'pick' | 'order' | 'seat' | 'returns' | 'till' | 'second';

export interface Stop {
  place: number;
  kind: StopKind;
  dwell: number;
  want: number;
}

export type MissReason = 'stockout' | 'price' | 'closed' | 'queue';

export interface Want {
  sku: Sku;
  got: boolean;
  missed: MissReason | null;
}

export type Trolley = 'none' | 'basket' | 'cart' | 'flatbed';

/** What sort of visit this is. Nobody says it out loud; it shows in where they go. */
export type Journey = 'wander' | 'direct' | 'browse' | 'lunch' | 'snack' | 'return' | 'night';

/** Whoever came along. They do not shop; they have opinions. */
export interface Companion {
  kind: 'partner' | 'friend' | 'child' | 'elder';
  look: number;
}

/** One line of a visit. The sim writes down what happened; how to put it is up to whoever reads it out. */
export interface Moment {
  at: number;
  what: 'came' | 'in' | 'look' | 'trolley' | 'eat' | 'got' | 'without' | 'line' | 'paid' | 'gaveUp' | 'returned' | 'lost' | 'helped' | 'out' | 'packed';
  /** Where they were standing, as an index into the places people stand. */
  place: number;
  sku?: Sku;
  /** The pallet it came in on, the checkout, or how many: whichever the line is about. */
  n?: number;
  /** What it cost, or how long it took, in minutes. */
  paid?: Cents;
  waited?: number;
  why?: MissReason;
}

export interface Shopper extends Walker {
  id: number;
  name: string;
  /** Appearance seed, read by the renderer only. */
  look: number;
  kind: 'shopper' | 'returner' | 'guest';
  journey: Journey;
  party: Companion[];
  /** Metres a minute. */
  pace: number;
  /** Pushing a pram or using a chair: the lift, not the stairs. */
  wheels: boolean;
  travel: 'car' | 'bus' | 'foot';
  /** Their car, while it is on the premises. */
  car: number;
  state: ShopperState;
  stops: Stop[];
  stop: number;
  timer: number;
  wants: Want[];
  /** Fixed draw compared against p_buy. One number per shopper keeps the formula auditable. */
  resolve: number;
  cart: Sku[];
  /** Which pallet each thing in the cart came in on. */
  lots: number[];
  /** Paid for, and still theirs all the way to the car. */
  bought: Sku[];
  trolley: Trolley;
  /** What they will need to carry it all, before they have fetched one. */
  needs: Trolley;
  spent: Cents;
  mood: number;
  patience: number;
  lane: number;
  queuedAt: number;
  enteredAt: number;
  thought: string;
  /** The manager stopped to help. Once is kind, twice is hovering. */
  helped: boolean;
  /** Tick they first found no way through, 0 while they know where they are going. */
  lostAt: number;
  /** Everything that has happened to them today, oldest first. */
  diary: Moment[];
}

/** A car on the premises. It arrives, it waits, and it leaves lower on its springs. */
export interface Car {
  id: number;
  look: number;
  bay: number;
  shopper: number;
  phase: 'arriving' | 'parked' | 'leaving';
  /** x, z with the corners taken off, and how far along it we are. */
  path: number[];
  run: number;
  prun: number;
  length: number;
  /** The first so many metres are in reverse. */
  backs: number;
  /** Minutes spent waiting for somebody else. */
  held: number;
  boot: boolean;
  load: Sku[];
}

/** Line 7: every half hour or so, more or less. */
export interface Bus {
  x: number;
  px: number;
  phase: 'away' | 'coming' | 'stopped' | 'going';
  timer: number;
  /** People to put down at the next stop. */
  aboard: number;
}

/** Trolleys are finite, and they do not walk back by themselves. */
export interface TrolleyPark {
  /** By the cart bays, ready to take. */
  carts: number;
  flatbeds: number;
  /** Left in the shelters outside: carts and flatbeds per shelter. */
  out: { carts: number; flatbeds: number }[];
}

/** The tray line upstairs. */
export interface Lunch {
  line: number[];
  /** Who is at each place along the counter; 0 is nobody. */
  slots: number[];
  /** Service carried over between ticks: a plate goes out when it reaches 1. */
  budget: number;
  servers: number;
}

export type Role = 'floor' | 'cashier' | 'warehouse' | 'forklift' | 'inventory' | 'returns' | 'bistro' | 'lead';

export type StaffAct = 'stand' | 'walk' | 'work' | 'scan' | 'serve' | 'drive' | 'haul' | 'usher' | 'judge';

export interface Staff extends Walker {
  id: StaffId;
  name: string;
  title: string;
  role: Role;
  named: boolean;
  look: number;
  /** Minutes after 04:00. */
  shiftStart: number;
  hours: number;
  baseHours: number;
  overtime: number;
  /** Cents per hour. */
  wage: Cents;
  onDuty: boolean;
  /** 0 while employed, otherwise the day they left. */
  leftOnDay: number;
  morale: number;
  fatigue: number;
  loyalty: number;
  stress: number;
  skill: number;
  lane: number;
  task: number;
  post: number;
  act: StaffAct;
  vehicle: 'none' | 'forklift' | 'jack';
  load: Sku | null;
  loadUnits: number;
  /** Pallet numbers behind `loadUnits`: id, units, id, units. */
  lots: number[];
  /** A whole pallet on the forks. */
  pallet: Pallet | null;
  /** The painted box they have spoken for: 0-11 staging, 100+ overflow, 200+ the cage. -1 is none. */
  slot: number;
  /** Trolleys in the train they are pushing. */
  train: number;
  /** Minutes left of getting a trolley round a blocked corner by hand. */
  snag: number;
  /** The last day they sat down with a coffee. */
  rested: number;
  /** Position in a haul loop: 0 to pick-up, 1 loading, 2 to drop-off, 3 unloading. */
  leg: number;
  timer: number;
  /** Walking to the staff room at the end of a shift. */
  clockingOff: boolean;
  lowDays: number;
  /** Off sick, sent home or walked out: not expected in on this day. */
  awayOnDay: number;
  /** Conversations today. Praise is worth less the fourth time. */
  talks: number;
  /** Helping out somewhere that is not their job until this tick. */
  loanedUntil: number;
}

// ---------------------------------------------------------------- stock, trucks, lanes

export interface FlowCounters {
  initial: number;
  received: number;
  sold: number;
  refunded: number;
  writtenOff: number;
}

export type DamageCause = 'TRANSIT' | 'WATER' | 'RETURN';

export interface DamageEntry {
  tick: number;
  sku: Sku;
  units: number;
  cause: DamageCause;
}

/** Kept apart from sellable stock by construction, as in the Java DamagesManager. */
export interface DamagesStore {
  units: Record<Sku, number>;
  log: DamageEntry[];
}

export interface Pallet {
  id: number;
  sku: Sku;
  units: number;
  truck: number;
  /** Settled the moment it left the depot. Nobody knows until somebody looks. */
  hurt: boolean;
  checked: boolean;
}

export type FloorArea = 'staging' | 'overflow' | 'cage';

/** A pallet standing on a painted box. */
export interface FloorPallet {
  pallet: Pallet;
  area: FloorArea;
  slot: number;
  since: number;
  /** Whoever is on their way to it. */
  claimed: StaffId | null;
}

/** What one pallet has been through. Kept for the last hundred or so. */
export interface PalletStory {
  id: number;
  sku: Sku;
  units: number;
  dock: number;
  /** Nth off the truck; the last one loaded is first. */
  order: number;
  offAt: number;
  offBy: StaffId | 'driver';
  checkedAt: number;
  checkedBy: StaffId | '';
  hurt: boolean;
  /** Put away in reserve, or in the cage. */
  putAt: number;
  putBy: StaffId | '';
  loc: StockLoc | 'CAGE' | 'SECOND' | null;
  shelvedAt: number;
  shelvedBy: StaffId | '';
  sold: number;
  soldAt: number;
  soldTo: string;
  soldLane: number;
}

export type TruckStatus = 'EN_ROUTE' | 'DOCKED' | 'EMPTY' | 'DEPARTED';

export interface Truck {
  id: number;
  dock: 1 | 2 | 3;
  status: TruckStatus;
  arrivesAt: number;
  dockedAt: number;
  departsAt: number;
  cargo: ArrayStack<Pallet>;
  loaded: number;
  good: number;
  damaged: number;
  /** The driver helps when nobody else will: a pallet comes off when this reaches 1. */
  budget: number;
  lastPallet: Pallet | null;
}

export interface LaneTransaction {
  shopper: number;
  items: number;
  scanned: number;
  ticksLeft: number;
}

export interface Lane {
  id: number;
  open: boolean;
  wide: boolean;
  /** Shut on the player's order; routine staffing leaves it alone. */
  held: boolean;
  cashier: StaffId | null;
  queue: ArrayQueue<number>;
  current: LaneTransaction | null;
  served: number;
  takings: Cents;
  /** Expected minutes for someone joining now. */
  waitEstimate: number;
  longQueue: boolean;
  /** A scanner fault slows every item until this tick. */
  faultUntil: number;
}

// ---------------------------------------------------------------- work

export type TaskKind =
  | 'UNLOAD'
  | 'PUT_AWAY'
  | 'INSPECT'
  | 'CARTS'
  | 'RESTOCK'
  | 'MOVE_STOCK'
  | 'EVACUATE'
  | 'ISOLATE_WATER'
  | 'PUMP'
  | 'CLEAN'
  | 'REPAIR';

export type TaskStatus = 'open' | 'active' | 'done' | 'cancelled';

export interface Task {
  id: number;
  kind: TaskKind;
  title: string;
  detail: string;
  zone: ZoneId;
  status: TaskStatus;
  total: number;
  done: number;
  unit: string;
  crewMax: number;
  crew: StaffId[];
  priority: number;
  source: 'routine' | 'player' | 'director';
  createdAt: number;
  finishedAt: number;
  sku: Sku | null;
  from: StockLoc | null;
  to: StockLoc | null;
  ref: number;
}

// ---------------------------------------------------------------- incidents

export interface Flood {
  startedAt: number;
  /** Water volume, 0..1. Drives the puddle radius and the soak rate. */
  level: number;
  isolated: boolean;
  isolatedAt: number;
  resolvedAt: number;
  palletsAtStart: number;
  lifted: number;
  soaked: number;
  soldDuring: number;
  soak: number;
  slips: number;
  turnedAway: number;
  lostMargin: Cents;
  snags: number;
}

export interface Drones {
  count: number;
  dock: 1 | 2 | 3;
  since: number;
  until: number;
}

export interface Spill {
  id: number;
  zone: ZoneId;
  x: number;
  z: number;
  level: Level;
  since: number;
  cleaned: boolean;
}

export interface Claim {
  id: number;
  sku: Sku;
  claim: string;
  by: StaffId;
  deception: number;
  startedAt: number;
  active: boolean;
  exposures: number;
  discoveredAt: number;
}

/** The movable feature desk (design bible section 5): placement changes both sales and the trolley route. */
export interface Display {
  x: number;
  z: number;
  rot: 0 | 1 | 2 | 3;
  movedAt: number;
  /** Where it stood before, so the floor can show a clean patch in the dust. */
  from: { x: number; z: number; rot: 0 | 1 | 2 | 3 } | null;
}

// ---------------------------------------------------------------- money, days, reputation

export interface DayLedger {
  day: number;
  opening: Cents;
  revenue: Cents;
  cogs: Cents;
  wages: Cents;
  fixed: Cents;
  interest: Cents;
  night: Cents;
  closing: Cents;
  visitors: number;
}

export interface DayStats {
  plannedVisitors: number;
  visitors: number;
  finished: number;
  buyers: number;
  units: number;
  lostSales: Cents;
  stockouts: number;
  abandoned: number;
  returns: number;
  satisfactionSum: number;
  satisfactionCount: number;
  waitSum: number;
  waitCount: number;
  availabilitySum: number;
  availabilityCount: number;
  /** Plates sold, and people who gave up on the tray line. */
  plates: number;
  lunchLost: number;
  /** Customers who could not find a trolley, or a way through. */
  stranded: number;
  /** Crew minutes lost swinging trolleys past the feature desk. */
  snags: number;
  /** People who took one home from Second Round. */
  seconds: number;
  promisesKept: number;
  promisesBroken: number;
  quits: number;
  honestyPenalty: number;
  salesBySku: Record<Sku, Cents>;
  unitsBySku: Record<Sku, number>;
  stockoutSkus: Sku[];
}

export interface Money {
  cash: Cents;
  debt: Cents;
  negativeDays: number;
  today: DayLedger;
  history: DayLedger[];
  /** One-off costs waiting to be booked under fixed costs at settlement. */
  incidentals: Cents;
}

export interface PlayerVector {
  priceAggression: number;
  wageGenerosity: number;
  qualityStandard: number;
  riskTolerance: number;
  automationBias: number;
  staffEmpathy: number;
}

export interface Reputation {
  commercial: number;
  people: number;
  quality: number;
}

export interface DecisionRecord {
  tick: number;
  kind: string;
  x: Partial<PlayerVector>;
}

export type EndingId = 'BANKRUPTCY' | 'TRI_AXIS' | 'DOMINANT_COMMERCIAL' | 'DOMINANT_PEOPLE' | 'DOMINANT_QUALITY' | 'HOLDOUT';

export interface Ending {
  id: EndingId;
  day: number;
  reason: string;
  reputation: Reputation;
  cash: Cents;
  debtPaid: boolean;
}

// ---------------------------------------------------------------- director, story, night

export interface DirectorPick {
  tick: number;
  event: string;
  tension: number;
  target: number;
  roll: string;
}

export interface DirectorState {
  tension: number;
  target: number;
  readyAt: Record<string, number>;
  log: DirectorPick[];
}

export type BeatId = 'MARGO_FRAGMENT_1' | 'THE_OFFER' | 'SUPPLIER_SQUEEZE' | 'STAFF_CONFRONTATION' | 'THE_DIRECTIVE';

export interface SpineState {
  fired: Partial<Record<BeatId, number>>;
  offer: 'none' | 'open' | 'refused' | 'accepted';
  offerUntil: number;
  squeezeUntilDay: number;
  hoursCuts: number;
  walkoutRisk: boolean;
  directiveOpen: boolean;
  cleanDay: boolean;
}

export interface NightState {
  open: boolean;
  /** Decided during the day; the lights change at 22:00. */
  planned: boolean;
  heat: number;
  raidChance: number;
  /** Shadow stock on hand, at cost. */
  shadowStock: Cents;
  salesTonight: Cents;
  raidTick: number;
  raids: number;
  nights: number;
}

export type MargoPersona = 'GLITCHED' | 'CORPORATE' | 'CREW_PATCHED';

// ---------------------------------------------------------------- memory

export type FactEvent =
  | 'HOURS_CUT'
  | 'HOURS_RESTORED'
  | 'PRAISED'
  | 'OVERTIME'
  | 'BONUS'
  | 'RAISE'
  | 'PRICE_CHANGE'
  | 'CLAIM_ASKED'
  | 'CLAIM_REFUSED'
  | 'CLAIM_DISCOVERED'
  | 'FLOOD'
  | 'EVACUATED'
  | 'PROMISE_KEPT'
  | 'PROMISE_BROKEN'
  | 'COLLEAGUE_FIRED'
  | 'OFFER_REFUSED'
  | 'OFFER_ACCEPTED'
  | 'RUSH'
  | 'HELPED'
  | 'TIME_OFF'
  | 'DECISION'
  | 'RAID';

export interface Fact {
  id: number;
  npc: StaffId;
  day: number;
  tick: number;
  event: FactEvent;
  text: string;
  tags: string[];
  salience: number;
  /** -1 bitter, +1 fond. */
  valence: number;
  grudge: boolean;
}

export type CommitmentKind = 'RESTORE_HOURS' | 'BONUS' | 'RAISE' | 'TIME_OFF' | 'GENERAL';
export type CommitmentStatus = 'PENDING' | 'CONFIRMED' | 'DISMISSED' | 'LAPSED' | 'KEPT' | 'BROKEN';

export interface Commitment {
  id: number;
  npc: StaffId;
  kind: CommitmentKind;
  /** What the NPC heard, e.g. "hours restored by Friday". */
  heard: string;
  status: CommitmentStatus;
  madeAt: number;
  dueDay: number;
  /** For promises with a time on them; 0 means by the end of the day. */
  dueAt?: number;
  settledAt: number;
}

// ---------------------------------------------------------------- questions somebody needs answered

export type AskKind = 'STAGING' | 'DAMAGED' | 'LUNCH' | 'PROMO' | 'CARTS' | 'LAST_DESK' | 'LEAVE_EARLY';

export interface AskOption {
  id: string;
  label: string;
  /** What it will cost, said plainly before anybody chooses. */
  detail: string;
}

/** A decision an ordinary day puts in front of the manager. It has a deadline and a default. */
export interface Ask {
  id: number;
  kind: AskKind;
  who: StaffId;
  text: string;
  options: AskOption[];
  /** Picked by the crew when nobody answers. */
  fallback: string;
  openedAt: number;
  until: number;
  answer: string;
  answeredAt: number;
  /** Whether the manager chose, or time did. */
  byManager: boolean;
  /** What came of it, once something has. */
  outcome: string;
  ref: number;
  sku: Sku | null;
}

/** Lighting circuits, in the order Ilse used to switch them on. */
export type Circuit = 'lobby' | 'showroom' | 'restaurant' | 'market' | 'warehouse' | 'tills';

/** What the manager is personally holding or standing behind. */
export interface ManagerHands {
  pallet: Pallet | null;
  /** Where the pallet was taken from, in case it is put straight back. */
  from: FloorArea | 'truck' | null;
  /** The till they are working, or 0. */
  lane: number;
  served: number;
  /** Things done by hand today, for the closing summary. */
  chores: number;
}

// ---------------------------------------------------------------- output streams

export type FeedTone = 'info' | 'good' | 'warn' | 'alert' | 'pallas' | 'story';
export type FeedIcon =
  | 'box'
  | 'water'
  | 'drone'
  | 'queue'
  | 'truck'
  | 'price'
  | 'person'
  | 'broom'
  | 'moon'
  | 'coin'
  | 'spark'
  | 'shield'
  | 'handshake'
  | 'wrench';

export interface FeedEntry {
  id: number;
  tick: number;
  tone: FeedTone;
  icon: FeedIcon;
  title: string;
  detail: string;
  zone: ZoneId | null;
}

export type SpeechKind = 'bark' | 'reply' | 'radio' | 'refusal';

export interface Speech {
  id: number;
  tick: number;
  who: StaffId;
  kind: SpeechKind;
  text: string;
}

// ---------------------------------------------------------------- commands inside the sim

export type UndoOp =
  | { op: 'cancelTask'; task: number }
  | { op: 'returnStock'; task: number }
  | { op: 'setStaff'; staff: StaffId; task: number; post: number; lane: number; timer: number }
  | { op: 'setLane'; lane: number; open: boolean; held: boolean; cashier: StaffId | null }
  | { op: 'setDisplay'; display: Display }
  | { op: 'setDock'; dock: 1 | 2 | 3; open: boolean }
  | { op: 'setClaim'; claim: number; active: boolean }
  | { op: 'setPriority'; task: number; priority: number; crewMax: number }
  | { op: 'setOverflow'; open: boolean }
  | { op: 'setLean'; sku: Sku; lean: number; inbound: { sku: Sku; units: number }[] }
  | { op: 'forgetDecision'; at: number };

export interface UndoRecord {
  seq: number;
  tick: number;
  label: string;
  ops: UndoOp[];
}

export interface LoggedCommand {
  tick: number;
  seq: number;
  command: Command;
}

/** Every 20 minutes while open, for the tablet's sparklines. */
export interface TrendPoint {
  tick: number;
  sales: Cents;
  visitors: number;
  inside: number;
  mood: number;
}

export interface Ids {
  shopper: number;
  pallet: number;
  truck: number;
  task: number;
  fact: number;
  commitment: number;
  claim: number;
  feed: number;
  speech: number;
  spill: number;
  command: number;
  car: number;
  ask: number;
}

export interface SimState {
  seed: number;
  scenario: ScenarioId;
  startTick: number;
  tick: number;
  status: 'RUNNING' | 'ENDED';
  ending: Ending | null;
  random: SimRandom;
  ids: Ids;

  money: Money;
  day: DayStats;
  /** Shelf price as a multiple of the reference price. */
  priceMultiplier: Record<Sku, number>;
  /** Supplier cost as a multiple of the normal unit cost. */
  costMultiplier: Record<Sku, number>;

  stock: Record<StockLoc, Partial<Record<Sku, number>>>;
  /** The same stock by the pallet it came on: id, units, id, units, oldest first. */
  lots: Record<StockLoc, Partial<Record<Sku, number[]>>>;
  flow: Record<Sku, FlowCounters>;
  damages: DamagesStore;
  demand: Record<Sku, number>;
  inbound: { sku: Sku; units: number }[][];
  trucks: Truck[];
  /** Everything standing on the receiving floor, the crossing or in the cage. */
  floor: FloorPallet[];
  /** Pallets ever sent, and how each ended up. */
  freight: { sent: number; good: number; damaged: number; second: number };
  stories: PalletStory[];
  /** What happens to a crushed corner when nobody is there to ask. */
  hurtPolicy: 'cage' | 'second' | 'shelf';
  /** Hurt goods that went out on the shelf anyway and are now in somebody's hallway. */
  comebacks: number;
  /** May pallets wait on the crossing, where the customers are? */
  overflowOpen: boolean;
  truckTier: 1 | 2;
  docksOpen: Record<1 | 2 | 3, boolean>;

  lanes: Lane[];
  lunch: Lunch;
  lift: Lift;
  trolleys: TrolleyPark;
  cars: Car[];
  bus: Bus;
  shoppers: Shopper[];
  staff: Staff[];
  tasks: Task[];

  closed: Partial<Record<ZoneId, number>>;
  flood: Flood | null;
  drones: Drones | null;
  spills: Spill[];
  claims: Claim[];
  display: Display;
  lights: Record<Circuit, boolean>;
  /** The product on the aisle ends this week, and why it keeps running out. */
  promo: { sku: Sku; until: number } | null;
  /** Leaned on at closing time: how much more or less than usual to order. */
  orderBias: Record<Sku, number>;
  /** A DESK-120 behind the service desk with somebody's name on it, until this tick. */
  heldDesk: number;
  asks: Ask[];
  /** When each kind of question may be asked again. */
  askAgain: Partial<Record<AskKind, number>>;
  hands: ManagerHands;

  player: PlayerVector;
  decisions: DecisionRecord[];
  /** The vector is always a plain fold of `decisions` over this, which makes undo exact. */
  playerBase: PlayerVector;
  reputation: Reputation;
  pallasPressure: number;
  pallasLeverage: number;
  director: DirectorState;
  spine: SpineState;
  night: NightState;
  margo: MargoPersona;

  facts: Fact[];
  commitments: Commitment[];

  feed: FeedEntry[];
  speech: Speech[];
  undo: UndoRecord[];
  commandLog: LoggedCommand[];
  trend: TrendPoint[];
}
