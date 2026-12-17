import {
  Activity,
  Bookmark,
  Briefcase,
  History,
  LayoutDashboard,
  ListOrdered,
  Settings,
} from 'lucide-react';

export const DASHBOARD_NAV_ITEMS = [
  {
    key: 'overview',
    label: 'Overview',
    to: '/dashboard',
    end: true,
    icon: LayoutDashboard,
    eyebrow: 'Workspace',
    description: 'Virtual account summary, watchlist snapshot, and recent activity.',
  },
  {
    key: 'markets',
    label: 'Markets',
    to: '/dashboard/markets',
    end: false,
    icon: Activity,
    eyebrow: 'Equities Feed',
    description: 'Market instrument directory and charting workspace.',
  },
  {
    key: 'watchlist',
    label: 'Watchlist',
    to: '/dashboard/watchlist',
    end: false,
    icon: Bookmark,
    eyebrow: 'Tracked Symbols',
    description: 'Monitor selected instruments in your virtual workspace.',
  },
  {
    key: 'portfolio',
    label: 'Portfolio',
    to: '/dashboard/portfolio',
    end: false,
    icon: Briefcase,
    eyebrow: 'Simulated Holdings',
    description: 'Virtual positions, cost basis, and asset allocation.',
  },
  {
    key: 'orders',
    label: 'Orders',
    to: '/dashboard/orders',
    end: false,
    icon: ListOrdered,
    eyebrow: 'Execution Queue',
    description: 'Active and pending simulated order tickets.',
  },
  {
    key: 'history',
    label: 'Trade History',
    to: '/dashboard/history',
    end: false,
    icon: History,
    eyebrow: 'Audit Ledger',
    description: 'Historical record of completed virtual trades.',
  },
  {
    key: 'settings',
    label: 'Settings',
    to: '/dashboard/settings',
    end: false,
    icon: Settings,
    eyebrow: 'Account & Security',
    description: 'Verified profile details, session security, and workspace preferences.',
  },
];

export function getDashboardRouteMeta(pathname) {
  const exact = DASHBOARD_NAV_ITEMS.find((item) =>
    item.end ? pathname === item.to : pathname.startsWith(item.to),
  );
  return exact || DASHBOARD_NAV_ITEMS[0];
}
