import {
  ChartLine,
  LayoutDashboard,
  PencilLine,
  Search,
  Send,
  Settings2,
  SquareTerminal,
  Target,
  Users,
  Workflow,
  type LucideIcon
} from 'lucide-react'

/** Navigation areas, brand guide §7 and §9. The id doubles as the `nav` message key. */
export const modules = [
  { id: 'overview', icon: LayoutDashboard },
  { id: 'research', icon: Search },
  { id: 'strategy', icon: Target },
  { id: 'contentStudio', icon: PencilLine },
  { id: 'publishing', icon: Send },
  { id: 'analytics', icon: ChartLine },
  { id: 'community', icon: Users },
  { id: 'automation', icon: Workflow },
  { id: 'agent', icon: SquareTerminal },
  { id: 'settings', icon: Settings2 }
] as const satisfies readonly { id: string; icon: LucideIcon }[]

export type ModuleId = (typeof modules)[number]['id']
