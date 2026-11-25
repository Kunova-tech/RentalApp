import { BatteryIcon, ChartIcon, FileCheckIcon, RefreshIcon, UsersIcon } from '../components/icons'

// The main menu. Order here is the order in the sidebar.
// An item with `children` is a group: it opens to show its pages.
export const NAV_ITEMS = [
  { path: '/customer', labelKey: 'nav.customer', Icon: UsersIcon },
  { path: '/machine', labelKey: 'nav.machine', Icon: BatteryIcon },
  { path: '/employee', labelKey: 'nav.employee', Icon: UsersIcon, superAdminOnly: true },
  { path: '/process', labelKey: 'nav.process', Icon: RefreshIcon },
  { path: '/agreement', labelKey: 'nav.agreement', Icon: FileCheckIcon },
  { path: '/report', labelKey: 'nav.report', Icon: ChartIcon, children: [
    { path: '/report/process', labelKey: 'nav.processReport' },
    { path: '/report/agreement', labelKey: 'nav.agreementReport' },
  ] },
]

// Every page you can open from the menu (groups replaced by their pages, which share the group's icon)
export const NAV_PAGES = NAV_ITEMS.flatMap((item) =>
  item.children ? item.children.map((child) => ({ ...child, Icon: item.Icon, superAdminOnly: item.superAdminOnly })) : [item])
