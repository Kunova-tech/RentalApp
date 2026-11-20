import { BatteryIcon, ChartIcon, FileCheckIcon, RefreshIcon, UsersIcon } from '../components/icons'

// The main menu. Order here is the order in the sidebar.
export const NAV_ITEMS = [
  { path: '/customer', labelKey: 'nav.customer', Icon: UsersIcon },
  { path: '/machine', labelKey: 'nav.machine', Icon: BatteryIcon },
  { path: '/employee', labelKey: 'nav.employee', Icon: UsersIcon, superAdminOnly: true },
  { path: '/process', labelKey: 'nav.process', Icon: RefreshIcon },
  { path: '/agreement', labelKey: 'nav.agreement', Icon: FileCheckIcon },
  { path: '/report', labelKey: 'nav.report', Icon: ChartIcon },
]
