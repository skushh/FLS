import Svg, { Circle, Path, Rect } from "react-native-svg";

import { colors } from "@/theme/tokens";

/** Line icons (24×24, 1.8 stroke) drawn with react-native-svg, so they work on web and Android alike. */
export type IconName =
  | "dashboard" | "users" | "user" | "idCard" | "shield" | "list" | "bell" | "logout" | "menu"
  | "close" | "search" | "plus" | "chevronLeft" | "chevronRight" | "chevronDown" | "check"
  | "lock" | "eye" | "eyeOff" | "key" | "alert" | "building" | "edit" | "unlock"
  | "folder" | "archive" | "restore" | "mapPin" | "binder" | "qr" | "printer" | "history"
  | "lend" | "receive" | "clock" | "trash";

export function Icon({ name, size = 20, color = colors.muted }: { name: IconName; size?: number; color?: string }) {
  const p = { stroke: color, strokeWidth: 1.8, fill: "none", strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === "dashboard" && (
        <>
          <Rect x={3} y={3} width={7} height={9} rx={1.5} {...p} />
          <Rect x={14} y={3} width={7} height={5} rx={1.5} {...p} />
          <Rect x={14} y={12} width={7} height={9} rx={1.5} {...p} />
          <Rect x={3} y={16} width={7} height={5} rx={1.5} {...p} />
        </>
      )}
      {name === "users" && (
        <>
          <Circle cx={9} cy={8} r={3.5} {...p} />
          <Path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6" {...p} />
          <Path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.4c2.1.7 3.5 2.8 3.5 5.6" {...p} />
        </>
      )}
      {name === "user" && (
        <>
          <Circle cx={12} cy={8} r={4} {...p} />
          <Path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" {...p} />
        </>
      )}
      {name === "idCard" && (
        <>
          <Rect x={2.5} y={5} width={19} height={14} rx={2} {...p} />
          <Circle cx={8.5} cy={11} r={2.2} {...p} />
          <Path d="M5.5 16c.5-1.6 1.6-2.4 3-2.4s2.5.8 3 2.4M14 10h4.5M14 13.5h3" {...p} />
        </>
      )}
      {name === "shield" && <Path d="M12 3l8 3v5.5c0 4.6-3.4 8.4-8 9.5-4.6-1.1-8-4.9-8-9.5V6l8-3z" {...p} />}
      {name === "list" && <Path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01" {...p} />}
      {name === "bell" && <Path d="M6 9a6 6 0 1 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9zM10 20a2.2 2.2 0 0 0 4 0" {...p} />}
      {name === "logout" && <Path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l-4-4 4-4M6 12h10" {...p} />}
      {name === "menu" && <Path d="M4 7h16M4 12h16M4 17h16" {...p} />}
      {name === "close" && <Path d="M6 6l12 12M18 6L6 18" {...p} />}
      {name === "search" && (
        <>
          <Circle cx={11} cy={11} r={6.5} {...p} />
          <Path d="M20 20l-4.2-4.2" {...p} />
        </>
      )}
      {name === "plus" && <Path d="M12 5v14M5 12h14" {...p} />}
      {name === "chevronLeft" && <Path d="M15 6l-6 6 6 6" {...p} />}
      {name === "chevronRight" && <Path d="M9 6l6 6-6 6" {...p} />}
      {name === "chevronDown" && <Path d="M6 9l6 6 6-6" {...p} />}
      {name === "check" && <Path d="M5 12.5l4.5 4.5L19 7.5" {...p} />}
      {name === "lock" && (
        <>
          <Rect x={5} y={11} width={14} height={10} rx={2} {...p} />
          <Path d="M8 11V8a4 4 0 0 1 8 0v3" {...p} />
        </>
      )}
      {name === "unlock" && (
        <>
          <Rect x={5} y={11} width={14} height={10} rx={2} {...p} />
          <Path d="M8 11V8a4 4 0 0 1 7.7-1.5" {...p} />
        </>
      )}
      {(name === "eye" || name === "eyeOff") && (
        <>
          <Path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" {...p} />
          <Circle cx={12} cy={12} r={3} {...p} />
        </>
      )}
      {name === "eyeOff" && <Path d="M4 4l16 16" {...p} />}
      {name === "key" && (
        <>
          <Circle cx={8} cy={15} r={4} {...p} />
          <Path d="M11 12l9-9M17 6l3 3M15 8l2 2" {...p} />
        </>
      )}
      {name === "alert" && <Path d="M12 4l9.5 16h-19L12 4zM12 10v4.5M12 17.5h.01" {...p} />}
      {name === "building" && <Path d="M4 21V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v16M15 9h4a1 1 0 0 1 1 1v11M3 21h18M8 8h3M8 12h3M8 16h3" {...p} />}
      {name === "edit" && <Path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4zM13.5 6.5l4 4" {...p} />}
      {name === "folder" && <Path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" {...p} />}
      {name === "archive" && <Path d="M3 5h18v4H3zM5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9M10 13h4" {...p} />}
      {name === "mapPin" && <Path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21zM12 12.2a2.6 2.6 0 1 0 0-5.2 2.6 2.6 0 0 0 0 5.2z" {...p} />}
      {name === "restore" && <Path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4h4M12 8v4l3 2" {...p} />}
      {name === "binder" && <Path d="M6 3h11a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM8 3v18M4 8h2M4 12h2M4 16h2M11 8h4" {...p} />}
      {name === "qr" && <Path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2M14 18h2M18 18h2v2M17 17h.01" {...p} />}
      {name === "printer" && <Path d="M7 8V3h10v5M7 17H5a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M7 14h10v7H7z" {...p} />}
      {name === "history" && <Path d="M12 7v5l3 2M3.5 12a8.5 8.5 0 1 0 2.5-6M3 4v4h4" {...p} />}
      {name === "lend" && <Path d="M14 4h5a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-5M3 12h11M10 8l4 4-4 4" {...p} />}
      {name === "receive" && <Path d="M10 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h5M21 12H10M14 8l-4 4 4 4" {...p} />}
      {name === "trash" && <Path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" {...p} />}
      {name === "clock" && (
        <>
          <Circle cx={12} cy={12} r={9} {...p} />
          <Path d="M12 7v5l3.5 2" {...p} />
        </>
      )}
    </Svg>
  );
}
