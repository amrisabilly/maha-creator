// Line icons for the navigation rail: 24px grid, 1.6 stroke, currentColor.
// Decorative — every control that shows one also carries a text label.
type IconProps = { className?: string };

function Svg({ className = "w-5 h-5", children }: IconProps & { children: React.ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6}
         strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      {children}
    </svg>
  );
}

export const HomeIcon = (p: IconProps) => (
  <Svg {...p}><path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z" /></Svg>
);
export const PeopleIcon = (p: IconProps) => (
  <Svg {...p}><circle cx="9" cy="8.5" r="3.2" /><path d="M3.5 19c.6-3 2.8-4.8 5.5-4.8s4.9 1.8 5.5 4.8" />
    <path d="M15.5 5.6a3 3 0 0 1 0 5.8M17.5 14.6c1.6.6 2.7 2.1 3 4.4" /></Svg>
);
export const CalendarIcon = (p: IconProps) => (
  <Svg {...p}><rect x="4" y="5.5" width="16" height="14.5" rx="3" /><path d="M8 3.5v4M16 3.5v4M4 10h16" />
    <path d="M8.5 13.5h.01M12 13.5h.01M15.5 13.5h.01M8.5 16.5h.01M12 16.5h.01" /></Svg>
);
/** Import: a spreadsheet page with an arrow coming into it. */
export const ImportIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M14 3.5H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8.5z" />
    <path d="M14 3.5v5h5" />
    <path d="M12 11v6.5M9.25 14.75 12 17.5l2.75-2.75" />
  </Svg>
);
export const SendIcon = (p: IconProps) => (
  <Svg {...p}><path d="M20.5 3.5 10 14" /><path d="m20.5 3.5-6.5 17-4-6.5-6.5-4z" /></Svg>
);
export const SettingsIcon = (p: IconProps) => (
  <Svg {...p}><path d="M9.45,5.48 L10.35,2.75 L13.65,2.75 L14.55,5.48 L14.81,5.59 L17.37,4.29 L19.71,6.63 L18.41,9.19 L18.52,9.45 L21.25,10.35 L21.25,13.65 L18.52,14.55 L18.41,14.81 L19.71,17.37 L17.37,19.71 L14.81,18.41 L14.55,18.52 L13.65,21.25 L10.35,21.25 L9.45,18.52 L9.19,18.41 L6.63,19.71 L4.29,17.37 L5.59,14.81 L5.48,14.55 L2.75,13.65 L2.75,10.35 L5.48,9.45 L5.59,9.19 L4.29,6.63 L6.63,4.29 L9.19,5.59Z" /><circle cx="12" cy="12" r="3" /></Svg>
);
/** Light/dark appearance: a circle half filled. */
export const ThemeIcon = (p: IconProps) => (
  <Svg {...p}><circle cx="12" cy="12" r="8.5" /><path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor" /></Svg>
);
export const LogoutIcon = (p: IconProps) => (
  <Svg {...p}><path d="M14 4.5h3.5a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H14" /><path d="M10 16.5 5.5 12 10 7.5M5.5 12H15" /></Svg>
);
export const SearchIcon = (p: IconProps) => (
  <Svg {...p}><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></Svg>
);
export const MenuIcon = (p: IconProps) => (
  <Svg {...p}><path d="M4 7h16M4 12h16M4 17h10" /></Svg>
);
export const ArrowUpRightIcon = (p: IconProps) => (
  <Svg {...p}><path d="M7 17 17 7M8 7h9v9" /></Svg>
);
