export const product = {
  name: "Toolkit",
  tagline: "Good work, without the busywork.",
  plans: {
    free: { utilityRunsPerDay: 5, aiCreditsPerMonth: 10, maxFileMb: 10 },
    pro: { monthlyUsd: 20, utilityRunsPerDay: 1000, aiCreditsPerMonth: 1000, maxFileMb: 100 }
  },
  features: { ads: false, upgrades: true }
} as const;
