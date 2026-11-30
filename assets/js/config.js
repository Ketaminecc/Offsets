/*
 * Ketamine.cc
 * Static game catalog. Names, icons, and brand colors live here; live builds
 * and offsets come from KittyHook and Dumpspace at runtime. Any game either
 * API adds later is appended automatically with a lettermark icon.
 */

window.KETAMINE_CONFIG = {
  apiBase: "https://offsets.kittyhook.vip",
  dumpspaceBase: "https://raw.githubusercontent.com/Spuckwaffel/dumpspace/refs/heads/main/",
  latestDays: 14,
  games: [
    {
      slug: "rust",
      name: "Rust",
      icon: "assets/icons/rust.png",
      colors: ["#d94f32", "#7a2418"]
    },
    {
      slug: "cs2",
      name: "Counter-Strike 2",
      icon: "assets/icons/counter-strike-2.svg",
      colors: ["#f5a623", "#b86b00"]
    },
    {
      slug: "valorant",
      name: "Valorant",
      icon: "assets/icons/valorant.svg",
      colors: ["#ff4655", "#9f2430"]
    },
    {
      slug: "apex",
      name: "Apex Legends",
      icon: "assets/icons/apex-legends.svg",
      colors: ["#da292a", "#ff7a00"]
    },
    {
      slug: "fortnite",
      name: "Fortnite",
      icon: "assets/icons/fortnite.svg",
      colors: ["#4f8dff", "#9b5cff"]
    },
    {
      slug: "deadlock",
      name: "Deadlock",
      icon: "assets/icons/deadlock.png",
      colors: ["#c9a24a", "#5f7a45"]
    },
    {
      slug: "fivem",
      name: "FiveM",
      icon: "assets/icons/fivem.svg",
      colors: ["#f26a21", "#a63a06"]
    },
    {
      slug: "roblox",
      name: "Roblox",
      icon: "assets/icons/roblox.svg",
      colors: ["#e2231a", "#8f0f0a"]
    },
    {
      slug: "overwatch2",
      name: "Overwatch 2",
      icon: "assets/icons/overwatch-2.svg",
      colors: ["#f99e1a", "#d45a12"]
    },
    {
      slug: "bloodstrike",
      name: "Blood Strike",
      icon: "assets/icons/bloodstrike.png",
      iconWide: true,
      colors: ["#e63946", "#7f1d1d"]
    },
    {
      slug: "robrun",
      name: "Rob Run",
      icon: "assets/icons/robrun.png",
      iconWide: true,
      colors: ["#2f7fd1", "#d9a441"]
    },
    {
      slug: "retrac",
      name: "Retrac",
      icon: "assets/icons/retrac.svg",
      colors: ["#4b6a8a", "#c9a15e"]
    },
    {
      slug: "wardogs",
      name: "Wardogs",
      icon: "assets/icons/wardogs.png",
      colors: ["#b91c1c", "#52525b"]
    }
  ],
  dumpspaceGames: [
    {
      name: "Arc Raiders",
      match: ["Arc Raiders", "Arc Raider Steam"],
      colors: ["#f2a33a", "#b83a17"]
    },
    {
      name: "Arena Breakout: Infinite",
      match: "ArenaBreakout Infinite",
      colors: ["#c8a24a", "#5b5d3a"]
    },
    {
      name: "Delta Force",
      colors: ["#7fbf3f", "#2f4f1f"]
    },
    {
      name: "The Finals",
      colors: ["#ffcc00", "#e05a00"]
    },
    {
      name: "Marvel Rivals",
      colors: ["#e23636", "#2f6fdb"]
    },
    {
      name: "BodyCam",
      colors: ["#38bdf8", "#475569"]
    },
    {
      name: "BattleBit Remastered",
      colors: ["#ff7a00", "#1e40af"]
    },
    {
      name: "Insurgency",
      colors: ["#c2a36b", "#8b1e1e"]
    },
    {
      name: "Hell Let Loose",
      colors: ["#8a9a5b", "#c9a227"]
    },
    {
      name: "Squad",
      colors: ["#6b7f3a", "#d97706"]
    },
    {
      name: "Ready or Not",
      match: "Ready Or Not",
      colors: ["#3b82f6", "#dc2626"]
    },
    {
      name: "Ground Branch",
      colors: ["#4d7c0f", "#a16207"]
    },
    {
      name: "SCUM",
      colors: ["#f97316", "#0f766e"]
    },
    {
      name: "Deadside",
      colors: ["#b91c1c", "#3f3f46"]
    },
    {
      name: "7 Days to Die",
      colors: ["#b45309", "#7c2d12"]
    },
    {
      name: "Palworld",
      colors: ["#3b82f6", "#22c55e"]
    },
    {
      name: "The Isle Evrima",
      colors: ["#4d7c0f", "#d97706"]
    },
    {
      name: "Subnautica",
      colors: ["#22d3ee", "#1d4ed8"]
    },
    {
      name: "Lethal Company",
      colors: ["#f59e0b", "#365314"]
    },
    {
      name: "Phasmophobia",
      colors: ["#14b8a6", "#6d28d9"]
    },
    {
      name: "REPO",
      colors: ["#facc15", "#3f3f46"]
    },
    {
      name: "Schedule I",
      colors: ["#22c55e", "#facc15"]
    },
    {
      name: "Dead by Daylight",
      colors: ["#dc2626", "#450a0a"]
    },
    {
      name: "Texas Chainsaw Massacre",
      colors: ["#eab308", "#991b1b"]
    },
    {
      name: "Killer Klowns from Outer Space",
      match: "Killer Klowns From Outer Space The Game",
      colors: ["#ec4899", "#06b6d4"]
    },
    {
      name: "Dark and Darker",
      match: "Dark And Darker",
      colors: ["#c9a227", "#5b3a1e"]
    },
    {
      name: "Dune Awakening",
      colors: ["#d4a373", "#1e40af"]
    },
    {
      name: "Deep Rock Galactic",
      colors: ["#f97316", "#0d9488"]
    },
    {
      name: "GTFO",
      colors: ["#ef4444", "#1f2937"]
    },
    {
      name: "Chivalry 2",
      match: "Chivalry2",
      colors: ["#b91c1c", "#d4a373"]
    },
    {
      name: "Mordhau",
      colors: ["#b91c1c", "#71717a"]
    },
    {
      name: "Strinova",
      colors: ["#ec4899", "#06b6d4"]
    },
    {
      name: "Grounded 2",
      colors: ["#65a30d", "#d97706"]
    },
    {
      name: "Borderlands 4",
      colors: ["#facc15", "#ea580c"]
    }
  ]
};
