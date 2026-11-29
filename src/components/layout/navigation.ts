import {
  FolderGit2Icon,
  LayoutDashboardIcon,
  ListChecksIcon,
  ScrollTextIcon,
  ServerIcon,
  SettingsIcon,
  ShieldCheckIcon,
  SparklesIcon,
  UsersIcon,
  type LucideIcon,
} from "lucide-react"

type NavigationItem = {
  title: string
  href: string
  icon: LucideIcon
  instanceOnly?: boolean
}

const navigation: NavigationItem[] = [
  { title: "Dashboard", href: "#/app/dashboard", icon: LayoutDashboardIcon },
  { title: "Repositories", href: "#/app/repos", icon: FolderGit2Icon },
  { title: "Triage", href: "#/app/triage", icon: ListChecksIcon },
  { title: "Reviews", href: "#/app/reviews", icon: ShieldCheckIcon },
  { title: "Learning", href: "#/app/learning", icon: SparklesIcon, instanceOnly: true },
  { title: "MCP servers", href: "#/app/mcp", icon: ServerIcon, instanceOnly: true },
  { title: "Users", href: "#/app/users", icon: UsersIcon },
  { title: "Audit log", href: "#/app/audit", icon: ScrollTextIcon },
  { title: "Settings", href: "#/app/settings", icon: SettingsIcon, instanceOnly: true },
]

export { navigation }
export type { NavigationItem }
