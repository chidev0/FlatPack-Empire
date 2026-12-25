/**
 * Every tunable number in one auditable table.
 *
 * Provenance follows the spec: [S] fixed by the spec or contract, [J] taken from
 * the Java core, [T] tuned here so the spec's sanity check holds (p_buy = 0.5,
 * ~$85 basket, ~$3,700 a day).
 */
export const CONFIG = {
  finance: {
    startingDebt: 300_000_00, // [S]
    startingCash: 18_500_00, // [T] what was left in Ilse's till
    weeklyInterest: 0.005, // [S]
    grossMargin: 0.6, // [S]
    headcount: 42, // [S]
    wagePerHour: 24_00, // [S]
    shiftHours: 8, // [S]
    fixedPerDay: 1_000_00, // [S]
    insolventDays: 7, // [S]
    /** Suppliers credit most of a pallet that arrives broken; the store eats the rest. */
    damageWriteOff: 0.3, // [T]
  },
  traffic: {
    base: 500, // [S]
    /** Monday to Sunday; averages exactly 1. */
    weekday: [0.8, 0.82, 0.88, 0.95, 1.08, 1.3, 1.17], // [T]
    reputationFloor: 0.7, // [T] m(R) = floor + slope * mean(R)
    reputationSlope: 0.6, // [T]
    noiseSigma: 0.09, // [T]
    maxPressure: 0.5, // [S]
    actTwoPressure: 0.35, // [S]
  },
  purchase: {
    beta0: -2.5, // [T]
    betaQ: 3, // [T]
    betaP: 3.2, // [T] puts the profit-maximising price near the reference price
    betaW: 0.09, // [T] per minute of expected wait
    /** Lines per basket and how often each happens; mean 1.5. */
    linesPerBasket: [0.6, 0.3, 0.1], // [T]
  },
  logistics: {
    /** Java UpgradeCatalog truck tiers: capacity and damage chance in percent. */
    tiers: {
      1: { capacity: 50, damageChance: 15, arrival: [45, 150] }, // [J]
      2: { capacity: 100, damageChance: 7.5, arrival: [30, 95] }, // [J]
    },
    tierTwoCost: 10_500_00, // [J]
    /** Pallets per tick when only the driver is unloading. Slowly, and with remarks. */
    unloadBase: 0.07, // [T]
    /** Minutes to look a pallet over properly: an inspector, or whoever is carrying it. */
    checkTicks: [2, 4], // [T]
    coverDays: 4, // [T]
  },
  checkout: {
    itemTicks: [2, 5], // [J] 10-50 sub-ticks per item, rounded to minutes
    paymentTicks: 2, // [T]
    longQueue: 5, // [T] people waiting before a lane is flagged
    longWait: 12, // [T] minutes
  },
  night: {
    lambda: 0.8, // [S]
    heatScale: 9_000_00, // [T] k
    heatThreshold: 3.05, // [T] H*
    heatSpread: 0.28, // [T] s
    salesMean: 5_200_00, // [T] S_n
    margin: 0.72, // [T]
    fine: 24_000_00, // [T]
    leveragePerRaid: 0.06, // [T] added Pallas pressure
  },
  player: { alpha: 0.05 }, // [S]
  reputation: { gamma: 0.1 }, // [S]
  endings: { triAxis: 0.7, dominance: 0.1 }, // [S]
  memory: { lambda: 0.02, topK: 5, moodClamp: 0.1 }, // [S]
  gate: { askCost: 1, wrongCost: { R1: 2, R2: 10 }, undoMs: 5_000, maxCommands: 4 }, // [S]
  latency: { barkMs: 150, modelTimeoutMs: 1_500, breakerCooldownMs: 30_000 }, // [S]
  /**
   * Metres per tick. One tick is 1.8 real seconds at normal speed, so these are
   * honest walking paces: 2.3 is a person looking at lamps, 3.2 is a person who
   * has seen the queue.
   */
  movement: { shopper: 2.3, staff: 2.55, forklift: 4.4, jack: 2.35, hurry: 3.2 }, // [T]
  lunch: {
    /** Plates per tick from one pair of hands. */
    perServer: 0.14, // [T]
    patience: [16, 34], // [T]
  },
  trolleys: { carts: 104, flatbeds: 40, low: 7 }, // [T]
} as const;
