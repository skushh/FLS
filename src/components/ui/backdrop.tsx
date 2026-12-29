import { StyleSheet, View } from "react-native";
import Svg, { Defs, Ellipse, RadialGradient, Rect, Stop } from "react-native-svg";

import { colors } from "@/theme/tokens";

type Glow = { id: string; cx: number; cy: number; rx: number; ry: number; color: string; opacity: number };

/**
 * Soft glows in the logo's blue and amber. Coordinates are in a
 * 100×100 box stretched to the screen, so the haze scales with any size.
 */
const GLOWS: Record<"app" | "auth", Glow[]> = {
  // Behind working pages: faint, so tables and forms stay calm.
  app: [
    { id: "a1", cx: 88, cy: 4, rx: 46, ry: 34, color: "#7FA6F5", opacity: 0.32 },
    { id: "a2", cx: 8, cy: 10, rx: 38, ry: 28, color: "#F8BD5A", opacity: 0.26 },
    { id: "a3", cx: 70, cy: 96, rx: 50, ry: 30, color: "#FBCF7E", opacity: 0.2 },
    { id: "a4", cx: 4, cy: 86, rx: 34, ry: 30, color: "#9DBCF7", opacity: 0.2 },
  ],
  // Sign-in and sign-up: richer, as the cooperative's front door.
  auth: [
    { id: "b1", cx: 92, cy: 12, rx: 52, ry: 48, color: "#6F98F2", opacity: 0.55 },
    { id: "b2", cx: 6, cy: 6, rx: 46, ry: 40, color: "#F6AE3C", opacity: 0.5 },
    { id: "b3", cx: 82, cy: 98, rx: 50, ry: 40, color: "#F9C267", opacity: 0.4 },
    { id: "b4", cx: 10, cy: 92, rx: 42, ry: 38, color: "#8FB2F6", opacity: 0.45 },
  ],
};

export function Backdrop({ variant = "app" }: { variant?: "app" | "auth" }) {
  const glows = GLOWS[variant];
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
        <Defs>
          {glows.map((g) => (
            <RadialGradient key={g.id} id={g.id} cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor={g.color} stopOpacity={g.opacity} />
              <Stop offset="1" stopColor={g.color} stopOpacity={0} />
            </RadialGradient>
          ))}
        </Defs>
        <Rect x={0} y={0} width={100} height={100} fill={colors.background} />
        {glows.map((g) => (
          <Ellipse key={g.id} cx={g.cx} cy={g.cy} rx={g.rx} ry={g.ry} fill={`url(#${g.id})`} />
        ))}
      </Svg>
    </View>
  );
}
