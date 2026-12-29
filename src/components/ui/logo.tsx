import Svg, { G, Path, Rect } from "react-native-svg";

/**
 * The FLS logo, drawn from the brand files in assets/brand (fls-icon.svg and
 * fls-logo.svg). Keep the paths and colours here in step with those files.
 */
const F = "M20 0H80V24H24V48H68V72H24V144H0V20A20 20 0 0 1 20 0Z";
const L = "M80 0H104V120H188V144H80Z";
const S = "M184 12H140a24 24 0 0 0 0 48H152a24 24 0 0 1 0 48H104";

export const brandColors = {
  navy: "#12243F",
  amber: "#F59E0B",
  blue: "#1D4ED8",
  skyBlue: "#7FB0FF",
} as const;

/** The app icon: the monogram on a navy rounded tile (fls-icon.svg). */
export function FlsIcon({ size = 34 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 256 256" accessibilityLabel="FLS">
      <Rect width={256} height={256} rx={56} fill={brandColors.navy} />
      <G transform="translate(34 56)">
        <Path d={F} fill="#FFFFFF" />
        <Path d={L} fill={brandColors.amber} />
        <Path d={S} fill="none" stroke={brandColors.skyBlue} strokeWidth={24} />
      </G>
    </Svg>
  );
}

/** The monogram alone, for light backgrounds (fls-logo.svg). `height` sets the size. */
export function FlsLogo({ height = 32 }: { height?: number }) {
  return (
    <Svg width={(height * 188) / 144} height={height} viewBox="0 0 188 144" accessibilityLabel="FLS">
      <Path d={F} fill={brandColors.navy} />
      <Path d={L} fill={brandColors.amber} />
      <Path d={S} fill="none" stroke={brandColors.blue} strokeWidth={24} />
    </Svg>
  );
}
