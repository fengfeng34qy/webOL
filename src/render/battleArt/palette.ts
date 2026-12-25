export const BATTLE = {
  W: 960,
  H: 540,
  FLOOR_Y: 180,
  GROUND_Y: 440,
} as const;

export interface BattlePalette {
  sky: [string, string, string, string, string];
  aurora: string;
  moon: string;
  ridgeFar: number;
  ridgeMid: number;
  ridgeNear: number;
  rim: number;
  arenaTop: string;
  arenaBottom: string;
  rune: number;
  lantern: number;
  mist: number;
  petal: number;
}

export const PALETTES: Record<number, BattlePalette> = {
  1: {
    sky: ["#02040a", "#061324", "#0a2432", "#123640", "#071015"],
    aurora: "rgba(96,220,200,0.20)",
    moon: "rgba(238,244,224,0.95)",
    ridgeFar: 0x122a36,
    ridgeMid: 0x0b1c26,
    ridgeNear: 0x061018,
    rim: 0x9fe8d8,
    arenaTop: "#1b2d2d",
    arenaBottom: "#050a0c",
    rune: 0x8fe6c8,
    lantern: 0xffa964,
    mist: 0xa8d8d0,
    petal: 0xf0b3c0,
  },
  2: {
    sky: ["#120a14", "#2a1422", "#5a2f34", "#a85a42", "#160c10"],
    aurora: "rgba(255,176,120,0.18)",
    moon: "rgba(255,226,196,0.9)",
    ridgeFar: 0x3a2830,
    ridgeMid: 0x241822,
    ridgeNear: 0x120b10,
    rim: 0xffc08a,
    arenaTop: "#322326",
    arenaBottom: "#100b0e",
    rune: 0xffb06a,
    lantern: 0xffb06a,
    mist: 0xe0c8bc,
    petal: 0xf3c08a,
  },
  3: {
    sky: ["#03030a", "#0b0818", "#1a1330", "#34204a", "#08050c"],
    aurora: "rgba(150,110,255,0.20)",
    moon: "rgba(214,224,250,0.9)",
    ridgeFar: 0x1a1428,
    ridgeMid: 0x0d0a16,
    ridgeNear: 0x06040a,
    rim: 0xb49cff,
    arenaTop: "#181522",
    arenaBottom: "#07050c",
    rune: 0xb98cff,
    lantern: 0xb98cff,
    mist: 0xa9b6d6,
    petal: 0xbca6ff,
  },
};
