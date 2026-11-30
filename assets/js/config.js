/*
 * Ketamine.cc
 * Static game catalog. Names and icons live here; live builds and offsets
 * come from the KittyHook API at runtime. Any game the API adds later is
 * appended automatically with a lettermark icon.
 */

window.KETAMINE_CONFIG = {
  apiBase: "https://offsets.kittyhook.vip",
  latestDays: 14,
  games: [
    { slug: "rust", name: "Rust", icon: "assets/icons/rust.png" },
    { slug: "cs2", name: "Counter-Strike 2", icon: "assets/icons/counter-strike-2.svg" },
    { slug: "valorant", name: "Valorant", icon: "assets/icons/valorant.svg" },
    { slug: "apex", name: "Apex Legends", icon: "assets/icons/apex-legends.svg" },
    { slug: "fortnite", name: "Fortnite", icon: "assets/icons/fortnite.svg" },
    { slug: "deadlock", name: "Deadlock", icon: "assets/icons/deadlock.png" },
    { slug: "fivem", name: "FiveM", icon: "assets/icons/fivem.svg" },
    { slug: "roblox", name: "Roblox", icon: "assets/icons/roblox.svg" },
    { slug: "overwatch2", name: "Overwatch 2", icon: "assets/icons/overwatch-2.svg" },
    { slug: "bloodstrike", name: "Blood Strike", icon: "assets/icons/bloodstrike.png", iconWide: true },
    { slug: "robrun", name: "Rob Run", icon: "assets/icons/robrun.png", iconWide: true },
    { slug: "retrac", name: "Retrac", icon: "assets/icons/retrac.svg" },
    { slug: "wardogs", name: "Wardogs", icon: "assets/icons/wardogs.png" }
  ]
};
