/*
 * Ketamine.cc
 * Static game catalog. Names, icons, and brand colors live here; mirror
 * metadata supplies the live build and offsets at runtime. Any game the
 * catalog adds later is appended automatically with a lettermark icon.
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
      colors: ["#4f8dff", "#9b5cff"],
      source: "fortnite",
      mirror: "data/fortnite.json",
      mirrorMeta: "data/fortnite-meta.json",
      keyOffsets: [
        "Core.gEngine",
        "Core.GameViewport",
        "Player.LocalPlayers",
        "Player.LocalPawn",
        "Weapon.CurrentWeapon",
        "Aim.TargetedFortPawn"
      ]
    },
    {
      slug: "deadlock",
      name: "Deadlock",
      icon: "assets/icons/deadlock.svg",
      iconWide: true,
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
      colors: ["#e2231a", "#8f0f0a"],
      source: "imtheo",
      liveVersion: "roblox",
      modes: [
        {
          id: "external",
          label: "External",
          provider: "Theo",
          source: "imtheo",
          mirror: "data/roblox.json",
          mirrorMeta: "data/roblox-meta.json"
        },
        {
          id: "internal",
          label: "Internal",
          provider: "Valkz",
          source: "valkz",
          mirror: "data/roblox-internal.json",
          mirrorMeta: "data/roblox-internal-meta.json",
          // Internal-only data: executor RVAs, Hyperion PE metadata, and Luau
          // struct/encryption layouts. Keep these visible before the full dump.
          keyOffsets: [
            "Core.GetLuaState",
            "Core.Luau_Execute",
            "Core.LuaVM_Load",
            "Core.GetCapabilities",
            "Core.GetCurrentThreadIdentity",
            "Core.Impersonator",
            "Core.KTable",
            "Core.OpCodeLookupTable",
            "Globals.FFlagListPointer",
            "Globals.FakeDataModelPointer",
            "Globals.IdentityPtr",
            "Globals.BytecodeSignSeedPtr",
            "Globals.VmLoadTimerTls",
            "TaskScheduler.RawScheduler",
            "Hyperion.lua_rva",
            "Hyperion.identity_rva"
          ]
        }
      ]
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
      colors: ["#2f7fd1", "#d9a441"],
      steamAppId: 4262460,
      // KittyHook keeps its own Rob Run build label and can lag Steam by a
      // build even while the dump stays current. Trust the source instead of
      // flagging every Steam depot update as a new build.
      liveBuildCheck: false,
      // KittyHook has served Rob Run as both a large Unity class dump and a
      // compact Classes object. The scheduled mirror normalizes either shape
      // into one small file so the page never downloads a full engine dump.
      source: "robrun",
      mirror: "data/robrun.json",
      mirrorMeta: "data/robrun-meta.json",
      // Surface the game's most useful fields at the top of the page. These
      // names match KittyHook's current compact dump.
      keyOffsets: [
        "Classes.HealthModel._health",
        "Classes.HealthModel._isDead",
        "Classes.HealthModel._maxAmount",
        "Classes.WorldEntitiesModel._battleCharacters",
        "Classes.CharacterTransformModel.k__BackingField",
        "Classes.PlayerBattleModel.k__BackingField",
        "Classes.WeaponModel._itemInHands",
        "Classes.InVehicleModel._vehicleType",
        "Classes.CharacterInterruptModel._aimingModel"
      ]
    },
    {
      slug: "dayz",
      name: "DayZ",
      icon: "assets/icons/dayz.png",
      iconWide: true,
      colors: ["#8a9a55", "#2f3a22"],
      // dayz-data labels its cache by executable version, not Steam's numeric
      // build id, so do not compare the two.
      liveBuildCheck: false,
      // The newest public cache is still 1.29.163709. DayZ 1.30 shipped on
      // Oct 15, 2026, so warn until the upstream repo publishes a 1.30 cache.
      staleBuildPrefix: "1.29.",
      staleNote:
        "DayZ 1.30 (Badlands) shipped on Oct 15, 2026. This is the last validated 1.29.163709 cache, so some offsets may not work on the current client. The mirror updates automatically when dayz-data publishes a 1.30 cache.",
      source: "dayz",
      mirror: "data/dayz.json",
      mirrorMeta: "data/dayz-meta.json",
      keyOffsets: [
        "Symbols.camera.active_state",
        "Symbols.camera.fov_update",
        "Symbols.camera.manager",
        "Structs.camera.transform_position",
        "Structs.camera.transform_rotation",
        "Symbols.session.host_address",
        "Symbols.session.host_name",
        "Symbols.input.player_controller_aim",
        "Structs.event.handlers"
      ]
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
      icon: "assets/icons/arc-raiders.svg",
      iconWide: true,
      match: ["Arc Raiders", "Arc Raider Steam"],
      colors: ["#f2a33a", "#b83a17"]
    },
    {
      name: "Arena Breakout: Infinite",
      icon: "assets/icons/arena-breakout-infinite.png",
      iconWide: true,
      match: "ArenaBreakout Infinite",
      colors: ["#c8a24a", "#5b5d3a"]
    },
    {
      name: "Delta Force",
      icon: "assets/icons/delta-force.png",
      colors: ["#7fbf3f", "#2f4f1f"]
    },
    {
      name: "The Finals",
      icon: "assets/icons/the-finals.png",
      iconWide: true,
      colors: ["#ffcc00", "#e05a00"]
    },
    {
      name: "Marvel Rivals",
      icon: "assets/icons/marvel-rivals.png",
      iconWide: true,
      colors: ["#e23636", "#2f6fdb"]
    },
    {
      name: "BodyCam",
      icon: "assets/icons/bodycam.png",
      colors: ["#38bdf8", "#475569"]
    },
    {
      name: "BattleBit Remastered",
      icon: "assets/icons/battlebit-remastered.png",
      iconWide: true,
      colors: ["#ff7a00", "#1e40af"]
    },
    {
      name: "Insurgency",
      icon: "assets/icons/insurgency-sandstorm.png",
      colors: ["#c2a36b", "#8b1e1e"]
    },
    {
      name: "Hell Let Loose",
      icon: "assets/icons/hell-let-loose.png",
      iconWide: true,
      colors: ["#8a9a5b", "#c9a227"]
    },
    {
      name: "Squad",
      icon: "assets/icons/squad.png",
      iconWide: true,
      colors: ["#6b7f3a", "#d97706"]
    },
    {
      name: "Ready or Not",
      icon: "assets/icons/ready-or-not.png",
      iconWide: true,
      match: "Ready Or Not",
      colors: ["#3b82f6", "#dc2626"]
    },
    {
      name: "Ground Branch",
      icon: "assets/icons/ground-branch.png",
      iconWide: true,
      colors: ["#4d7c0f", "#a16207"]
    },
    {
      name: "SCUM",
      icon: "assets/icons/scum.png",
      iconWide: true,
      colors: ["#f97316", "#0f766e"]
    },
    {
      name: "Deadside",
      icon: "assets/icons/deadside.png",
      iconWide: true,
      colors: ["#b91c1c", "#3f3f46"]
    },
    {
      name: "7 Days to Die",
      icon: "assets/icons/7-days-to-die.png",
      iconWide: true,
      colors: ["#b45309", "#7c2d12"]
    },
    {
      name: "Palworld",
      icon: "assets/icons/palworld.png",
      iconWide: true,
      colors: ["#3b82f6", "#22c55e"]
    },
    {
      name: "The Isle Evrima",
      icon: "assets/icons/the-isle.png",
      iconWide: true,
      colors: ["#4d7c0f", "#d97706"]
    },
    {
      name: "Subnautica",
      icon: "assets/icons/subnautica.png",
      iconWide: true,
      colors: ["#22d3ee", "#1d4ed8"]
    },
    {
      name: "Lethal Company",
      icon: "assets/icons/lethal-company.png",
      iconWide: true,
      colors: ["#f59e0b", "#365314"]
    },
    {
      name: "Phasmophobia",
      icon: "assets/icons/phasmophobia.png",
      iconWide: true,
      colors: ["#14b8a6", "#6d28d9"]
    },
    {
      name: "REPO",
      icon: "assets/icons/repo.png",
      iconWide: true,
      colors: ["#facc15", "#3f3f46"]
    },
    {
      name: "Schedule I",
      icon: "assets/icons/schedule-i.png",
      iconWide: true,
      colors: ["#22c55e", "#facc15"]
    },
    {
      name: "Dead by Daylight",
      icon: "assets/icons/dead-by-daylight.png",
      iconWide: true,
      colors: ["#dc2626", "#450a0a"]
    },
    {
      name: "Texas Chainsaw Massacre",
      icon: "assets/icons/texas-chainsaw-massacre.png",
      colors: ["#eab308", "#991b1b"]
    },
    {
      name: "Killer Klowns from Outer Space",
      icon: "assets/icons/killer-klowns.png",
      match: "Killer Klowns From Outer Space The Game",
      colors: ["#ec4899", "#06b6d4"]
    },
    {
      name: "Dark and Darker",
      icon: "assets/icons/dark-and-darker.png",
      iconWide: true,
      match: "Dark And Darker",
      colors: ["#c9a227", "#5b3a1e"]
    },
    {
      name: "Dune Awakening",
      icon: "assets/icons/dune-awakening.png",
      iconWide: true,
      colors: ["#d4a373", "#1e40af"]
    },
    {
      name: "Deep Rock Galactic",
      icon: "assets/icons/deep-rock-galactic.png",
      iconWide: true,
      colors: ["#f97316", "#0d9488"]
    },
    {
      name: "GTFO",
      icon: "assets/icons/gtfo.png",
      iconWide: true,
      colors: ["#ef4444", "#1f2937"]
    },
    {
      name: "Chivalry 2",
      icon: "assets/icons/chivalry-2.png",
      iconWide: true,
      match: "Chivalry2",
      colors: ["#b91c1c", "#d4a373"]
    },
    {
      name: "Mordhau",
      icon: "assets/icons/mordhau.png",
      iconWide: true,
      colors: ["#b91c1c", "#71717a"]
    },
    {
      name: "Strinova",
      icon: "assets/icons/strinova.png",
      iconWide: true,
      colors: ["#ec4899", "#06b6d4"]
    },
    {
      name: "Grounded 2",
      icon: "assets/icons/grounded-2.png",
      colors: ["#65a30d", "#d97706"]
    },
    {
      name: "Borderlands 4",
      icon: "assets/icons/borderlands-4.png",
      iconWide: true,
      colors: ["#facc15", "#ea580c"]
    }
  ]
};
