import { BatteryIcon, ChartIcon, FileCheckIcon, RefreshIcon, UsersIcon } from '../components/icons'

// The main menu. Order here is the order in the sidebar.
// An item with `children` is a group: it opens to show its pages.
export const NAV_ITEMS = [
  { path: '/customer', labelKey: 'nav.customer', Icon: UsersIcon, module: 'company' },
  { path: '/machine', labelKey: 'nav.machine', Icon: BatteryIcon, module: 'machine' },
  { path: '/process', labelKey: 'nav.process', Icon: RefreshIcon, module: 'process' },
  { path: '/agreement', labelKey: 'nav.agreement', Icon: FileCheckIcon, module: 'agreement' },
  { path: '/employee', labelKey: 'nav.employee', Icon: UsersIcon, module: 'employee' },
  { path: '/report', labelKey: 'nav.report', Icon: ChartIcon, children: [
    { path: '/report/process', labelKey: 'nav.processReport', module: 'processReport' },
    { path: '/report/agreement', labelKey: 'nav.agreementReport', module: 'agreementReport' },
  ] },
]

// Every page you can open from the menu (groups replaced by their pages, which share the group's icon)
export const NAV_PAGES = NAV_ITEMS.flatMap((item) =>
  item.children ? item.children.map((child) => ({ ...child, Icon: item.Icon })) : [item])
