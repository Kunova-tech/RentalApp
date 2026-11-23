// Line icons used across the app. They take the current text color.
const base = {
  width: 22,
  height: 22,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
  focusable: false,
}

export function UserIcon(props) {
  return (
    <svg {...base} {...props}>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 20.5c1.2-3.6 4.3-5.5 8-5.5s6.8 1.9 8 5.5" />
    </svg>
  )
}

export function LockIcon(props) {
  return (
    <svg {...base} {...props}>
      <rect x="4.5" y="10.5" width="15" height="10" rx="2.5" />
      <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
      <path d="M12 14.5v2" />
    </svg>
  )
}

export function EyeIcon(props) {
  return (
    <svg {...base} {...props}>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  )
}

export function EyeOffIcon(props) {
  return (
    <svg {...base} {...props}>
      <path d="M10.6 5.6A9.6 9.6 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-2.9 3.7" />
      <path d="M6.4 6.9C3.9 8.6 2.5 12 2.5 12S6 18.5 12 18.5c1.9 0 3.5-.6 4.9-1.5" />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
      <path d="M3 3l18 18" />
    </svg>
  )
}

export function ArrowRightIcon(props) {
  return (
    <svg {...base} strokeWidth={2.2} {...props}>
      <path d="M5 12h14" />
      <path d="M13 6l6 6-6 6" />
    </svg>
  )
}

export function CheckIcon(props) {
  return (
    <svg {...base} strokeWidth={2.6} {...props}>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  )
}

// The app logo: an open box.
export function BoxIcon(props) {
  return (
    <svg {...base} strokeWidth={1.7} {...props}>
      <path d="M12 2.8 20.5 7.4v9.2L12 21.2l-8.5-4.6V7.4L12 2.8Z" />
      <path d="M3.5 7.4 12 12l8.5-4.6" />
      <path d="M12 12v9.2" />
      <path d="M7.8 5.1l8.5 4.7v3.4" />
      <path d="M6.2 14.2l2.6 1.4" />
    </svg>
  )
}

export function BatteryIcon(props) {
  return (
    <svg {...base} {...props}>
      <rect x="2.5" y="7" width="17" height="10" rx="2.5" />
      <path d="M21.5 10.5v3" />
      <path d="M6 10v4M9.5 10v4M13 10v4" />
    </svg>
  )
}

export function CalendarIcon(props) {
  return (
    <svg {...base} {...props}>
      <rect x="3.5" y="5" width="17" height="15.5" rx="3" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
      <path d="M8 14h.01M12 14h.01M16 14h.01M8 17h.01M12 17h.01" />
    </svg>
  )
}

export function RefreshIcon(props) {
  return (
    <svg {...base} {...props}>
      <path d="M20 7.5A8.5 8.5 0 0 0 5.2 6.2L3.5 8" />
      <path d="M3.5 3.5V8H8" />
      <path d="M4 16.5a8.5 8.5 0 0 0 14.8 1.3l1.7-1.8" />
      <path d="M20.5 20.5V16H16" />
    </svg>
  )
}

export function FileCheckIcon(props) {
  return (
    <svg {...base} {...props}>
      <path d="M14 3H7a2.5 2.5 0 0 0-2.5 2.5v13A2.5 2.5 0 0 0 7 21h10a2.5 2.5 0 0 0 2.5-2.5V8.5Z" />
      <path d="M14 3v5.5h5.5" />
      <path d="M8.5 14.5l2.3 2.3 4.7-4.8" />
    </svg>
  )
}

export function ChartIcon(props) {
  return (
    <svg {...base} {...props}>
      <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
    </svg>
  )
}

export function UsersIcon(props) {
  return (
    <svg {...base} {...props}>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c.8-3.4 3.3-5.5 6.5-5.5s5.7 2.1 6.5 5.5" />
      <path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.8c1.8.7 3 2.5 3.5 5.2" />
    </svg>
  )
}

// Lightning bolt: charging
export function ZapIcon(props) {
  return (
    <svg {...base} {...props}>
      <path d="M13 2.5 4.5 13.5H12l-1 8 8.5-11H12l1-8Z" />
    </svg>
  )
}

export function HelpIcon(props) {
  return (
    <svg {...base} {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.4" />
      <path d="M12 17h.01" />
    </svg>
  )
}

export function LogoutIcon(props) {
  return (
    <svg {...base} {...props}>
      <path d="M14 4h3.5A2.5 2.5 0 0 1 20 6.5v11a2.5 2.5 0 0 1-2.5 2.5H14" />
      <path d="M10 16l-4-4 4-4" />
      <path d="M6 12h10" />
    </svg>
  )
}

export function BellIcon(props) {
  return (
    <svg {...base} {...props}>
      <path d="M6 9a6 6 0 1 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9Z" />
      <path d="M10 20a2 2 0 0 0 4 0" />
    </svg>
  )
}

export function MenuIcon(props) {
  return (
    <svg {...base} strokeWidth={2} {...props}>
      <path d="M4 7h16M4 12h16M4 17h16" />
    </svg>
  )
}

export function ChevronLeftIcon(props) {
  return (
    <svg {...base} strokeWidth={2.2} {...props}>
      <path d="M15 6l-6 6 6 6" />
    </svg>
  )
}

export function GlobeIcon(props) {
  return (
    <svg {...base} {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18" />
      <path d="M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3Z" />
    </svg>
  )
}

export function SearchIcon(props) {
  return (
    <svg {...base} strokeWidth={1.9} {...props}>
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20l-3.5-3.5" />
    </svg>
  )
}

export function FilterIcon(props) {
  return (
    <svg {...base} strokeWidth={1.9} {...props}>
      <path d="M4 5h16l-6 7.5V19l-4 1.5v-8L4 5Z" />
    </svg>
  )
}

export function PlusIcon(props) {
  return (
    <svg {...base} strokeWidth={2.2} {...props}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  )
}

// Arrow pointing up; rotate it for "descending"
export function SortIcon(props) {
  return (
    <svg {...base} strokeWidth={2.4} {...props}>
      <path d="M12 19V5M6 11l6-6 6 6" />
    </svg>
  )
}

export function MoreIcon(props) {
  return (
    <svg {...base} fill="currentColor" stroke="none" {...props}>
      <circle cx="5" cy="12" r="1.8" />
      <circle cx="12" cy="12" r="1.8" />
      <circle cx="19" cy="12" r="1.8" />
    </svg>
  )
}

export function CloseIcon(props) {
  return (
    <svg {...base} strokeWidth={2} {...props}>
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  )
}

export function AlertIcon(props) {
  return (
    <svg {...base} strokeWidth={2} {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7.5v5.5M12 16.5h.01" />
    </svg>
  )
}

export function CheckCircleIcon(props) {
  return (
    <svg {...base} strokeWidth={2.2} {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M8 12.5l2.8 2.8L16 10" />
    </svg>
  )
}

export function UserPlusIcon(props) {
  return (
    <svg {...base} {...props}>
      <circle cx="10" cy="8" r="3.8" />
      <path d="M3 20c.9-3.6 3.6-5.6 7-5.6 1.5 0 2.9.4 4 1.1" />
      <path d="M18.5 14.5v6M15.5 17.5h6" />
    </svg>
  )
}

export function BuildingIcon(props) {
  return (
    <svg {...base} {...props}>
      <rect x="4" y="3.5" width="11" height="17" rx="1.8" />
      <path d="M15 9h3.2A1.8 1.8 0 0 1 20 10.8v9.7H15" />
      <path d="M7.5 7.5h1M10.5 7.5h1M7.5 11h1M10.5 11h1M7.5 14.5h1M10.5 14.5h1" />
      <path d="M8.5 20.5v-3h2v3" />
    </svg>
  )
}

export function TagIcon(props) {
  return (
    <svg {...base} strokeWidth={2} {...props}>
      <path d="M3.5 12.5V4.5h8l8.5 8.5-8 8-8.5-8.5Z" />
      <circle cx="8" cy="9" r="1.4" />
    </svg>
  )
}

export function MapPinIcon(props) {
  return (
    <svg {...base} strokeWidth={2} {...props}>
      <path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21Z" />
      <circle cx="12" cy="9.5" r="2.5" />
    </svg>
  )
}

export function ChevronDownIcon(props) {
  return (
    <svg {...base} strokeWidth={2.2} {...props}>
      <path d="M6 9l6 6 6-6" />
    </svg>
  )
}

export function PencilIcon(props) {
  return (
    <svg {...base} strokeWidth={1.9} {...props}>
      <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4Z" />
      <path d="M13.5 6.5l4 4" />
    </svg>
  )
}

export function TrashIcon(props) {
  return (
    <svg {...base} strokeWidth={1.9} {...props}>
      <path d="M4 7h16" />
      <path d="M9 7V4.5h6V7" />
      <path d="M6 7l1 13h10l1-13" />
      <path d="M10 11v5M14 11v5" />
    </svg>
  )
}

export function ChevronRightIcon(props) {
  return (
    <svg {...base} strokeWidth={2.2} {...props}>
      <path d="M9 6l6 6-6 6" />
    </svg>
  )
}

// |‹ and ›| for first / last page
export function ChevronFirstIcon(props) {
  return (
    <svg {...base} strokeWidth={2.2} {...props}>
      <path d="M17 6l-6 6 6 6" />
      <path d="M8 6v12" />
    </svg>
  )
}

export function ChevronLastIcon(props) {
  return (
    <svg {...base} strokeWidth={2.2} {...props}>
      <path d="M7 6l6 6-6 6" />
      <path d="M16 6v12" />
    </svg>
  )
}

export function CartIcon(props) {
  return (
    <svg {...base} strokeWidth={2} {...props}>
      <path d="M3 4h2l2.2 10.2a2 2 0 0 0 2 1.6h7.6a2 2 0 0 0 2-1.5L20.5 8H6.2" />
      <circle cx="10" cy="20" r="1.3" />
      <circle cx="17" cy="20" r="1.3" />
    </svg>
  )
}

export function WrenchIcon(props) {
  return (
    <svg {...base} strokeWidth={2} {...props}>
      <path d="M14.7 6.3a4 4 0 0 0 5 5L21 13l-8 8-3.5-3.5 1.3-1.3a4 4 0 0 0-5-5L4.5 9.9 3 8.4l5-5 1.5 1.5-1.3 1.3a4 4 0 0 0 5 5" />
    </svg>
  )
}

export function MachineIcon(props) {
  return (
    <svg {...base} strokeWidth={2} {...props}>
      <rect x="3" y="8" width="18" height="10" rx="2" />
      <path d="M7 8V5h6v3M7 13h4M15 12v2" />
      <circle cx="7" cy="20" r="1" />
      <circle cx="17" cy="20" r="1" />
    </svg>
  )
}

export function SwapIcon(props) {
  return (
    <svg {...base} strokeWidth={2.2} {...props}>
      <path d="M7 4 3.5 7.5 7 11M3.5 7.5h13M17 13l3.5 3.5L17 20M20.5 16.5h-13" />
    </svg>
  )
}

export function CopyIcon(props) {
  return (
    <svg {...base} strokeWidth={2} {...props}>
      <rect x="8" y="8" width="12" height="12" rx="2.5" />
      <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
    </svg>
  )
}

export function ContactIcon(props) {
  return (
    <svg {...base} strokeWidth={2} {...props}>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M3 19.5c.8-3.2 3.2-5 6-5s5.2 1.8 6 5M16 7h5M16 11h5M18 15h3" />
    </svg>
  )
}

export function GripIcon(props) {
  return (
    <svg {...base} strokeWidth={2.4} {...props}>
      <path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" />
    </svg>
  )
}

export function ChevronUpIcon(props) {
  return (
    <svg {...base} strokeWidth={2.2} {...props}>
      <path d="M6 15l6-6 6 6" />
    </svg>
  )
}

export function SlidersIcon(props) {
  return (
    <svg {...base} strokeWidth={2} {...props}>
      <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
      <circle cx="16" cy="7" r="2" />
      <circle cx="10" cy="17" r="2" />
    </svg>
  )
}

export function PrinterIcon(props) {
  return (
    <svg {...base} strokeWidth={2} {...props}>
      <path d="M7 9V4h10v5M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2" />
      <path d="M7 14h10v6H7z" />
    </svg>
  )
}

export function ClockIcon(props) {
  return (
    <svg {...base} {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </svg>
  )
}
