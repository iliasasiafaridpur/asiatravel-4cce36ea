import { Link, useRouterState } from "@tanstack/react-router";
import brand_markImg from "@/assets/brand/brand-mark.png";
const logoAsset = { url: brand_markImg };
import {
  LayoutDashboard,
  ClipboardList,
  Plane,
  IdCard,
  FileText,
  Globe2,
  Wallet,
  Settings as SettingsIcon,
  MessageSquare,
  ShieldCheck,
  Crown,
  HandCoins,
  BookOpen,
  Package,
  NotebookText,
  BookUser,
  Users,



} from "lucide-react";
import { useRole } from "@/hooks/useRole";
import { useHrAccess } from "@/lib/hr";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";

type NavItem = {
  to: string;
  title: string;
  icon: typeof LayoutDashboard;
  color: string; // tailwind text color class
  bg: string; // tailwind bg color class (soft)
};

const NAV: NavItem[] = [
  { to: "/", title: "Dashboard", icon: LayoutDashboard, color: "text-sky-400", bg: "bg-sky-500/15" },
  { to: "/action-board", title: "Action Board", icon: ClipboardList, color: "text-amber-400", bg: "bg-amber-500/15" },
  { to: "/tickets", title: "Air Ticket", icon: Plane, color: "text-cyan-400", bg: "bg-cyan-500/15" },
  { to: "/bmet", title: "BMET Card", icon: IdCard, color: "text-emerald-400", bg: "bg-emerald-500/15" },
  { to: "/saudi-visa", title: "Saudi Visa", icon: Globe2, color: "text-green-400", bg: "bg-green-500/15" },
  { to: "/kuwait-visa", title: "Kuwait Visa", icon: Globe2, color: "text-red-400", bg: "bg-red-500/15" },
  { to: "/other", title: "Other", icon: Package, color: "text-fuchsia-400", bg: "bg-fuchsia-500/15" },
  { to: "/agency-ledger", title: "Agency Ledger", icon: BookUser, color: "text-purple-400", bg: "bg-purple-500/15" },
  { to: "/vendor-ledger", title: "Vendor Ledger", icon: NotebookText, color: "text-amber-400", bg: "bg-amber-500/15" },
  { to: "/accounts", title: "My Accounts", icon: Wallet, color: "text-yellow-400", bg: "bg-yellow-500/15" },
  { to: "/md-panel", title: "MD Panel", icon: Crown, color: "text-amber-400", bg: "bg-amber-500/15" },
  { to: "/my-handover", title: "My Cash Handover", icon: HandCoins, color: "text-sky-400", bg: "bg-sky-500/15" },
  { to: "/hr", title: "HR & Payroll", icon: Users, color: "text-rose-400", bg: "bg-rose-500/15" },
  { to: "/invoice", title: "Invoice", icon: FileText, color: "text-pink-400", bg: "bg-pink-500/15" },
  { to: "/help", title: "Help", icon: BookOpen, color: "text-teal-400", bg: "bg-teal-500/15" },
  { to: "/users", title: "User Management", icon: ShieldCheck, color: "text-indigo-400", bg: "bg-indigo-500/15" },
  { to: "/sms", title: "SMS", icon: MessageSquare, color: "text-emerald-400", bg: "bg-emerald-500/15" },
  { to: "/settings", title: "Settings", icon: SettingsIcon, color: "text-slate-300", bg: "bg-slate-500/20" },
];

// A thin line and a little space before these menus groups the list without headings.
const GROUP_STARTS = new Set(["/tickets", "/agency-ledger", "/accounts", "/help"]);

export function AppSidebar() {
  const path = useRouterState({ select: (r) => r.location.pathname });
  const isActive = (to: string) => (to === "/" ? path === "/" : path === to || path.startsWith(to + "/"));
  const { isMd, isAdmin } = useRole();
  const { allowed: hasHr } = useHrAccess();
  const { isMobile, setOpenMobile } = useSidebar();
  const closeOnMobile = () => { if (isMobile) setOpenMobile(false); };

  // MD Panel: MD only. HR & Payroll: MD or permitted users. User Management: admin only.
  const items = NAV.filter((i) =>
    i.to === "/md-panel" ? isMd : i.to === "/hr" ? hasHr : i.to === "/users" ? isAdmin : true);

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="border-b border-sidebar-border">
        <div className="flex items-center gap-2 px-2 py-1.5">
          <div
            className="h-11 w-11 shrink-0 rounded-lg overflow-hidden flex items-center justify-center ring-1 ring-sidebar-border"
            style={{ boxShadow: "var(--shadow-glow)" }}
          >
            <img src={logoAsset.url} alt="Asia Tours and Travel" className="h-full w-full scale-125 object-contain" width={44} height={44} />
          </div>

          <div className="min-w-0 group-data-[collapsible=icon]:hidden">
            <p className="font-bold text-sm leading-tight">Travel Manager</p>
            <p className="text-[10px] text-muted-foreground leading-tight truncate">All-in-one Office</p>
          </div>
        </div>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup className="py-1">
          <SidebarGroupContent>
            <SidebarMenu className="gap-0.5">
                {items.map((item) => (
                  <SidebarMenuItem key={item.to} className={GROUP_STARTS.has(item.to) ? "mt-1 border-t border-sidebar-border pt-1" : undefined}>
                    <SidebarMenuButton
                      asChild
                      isActive={isActive(item.to)}
                      tooltip={item.title}
                      className="h-[clamp(28px,calc((100dvh-180px)/18),40px)] text-[15px] group-data-[collapsible=icon]:!size-11 group-data-[collapsible=icon]:!p-1.5 data-[active=true]:bg-primary/20 data-[active=true]:text-primary data-[active=true]:font-semibold data-[active=true]:ring-1 data-[active=true]:ring-primary/40 data-[active=true]:shadow-[0_0_12px_-2px_var(--primary)] data-[active=true]:border-l-4 data-[active=true]:border-primary"
                    >
                      <Link to={item.to} onClick={closeOnMobile} className="flex items-center gap-2">
                        <span
                          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md ${item.bg} ring-1 ring-inset ring-white/5 shadow-sm transition-transform group-hover/menu-item:scale-105 group-data-[collapsible=icon]:h-8 group-data-[collapsible=icon]:w-8`}
                        >
                          <item.icon className={`h-[18px] w-[18px] ${item.color} group-data-[collapsible=icon]:h-[22px] group-data-[collapsible=icon]:w-[22px]`} strokeWidth={2.25} />
                        </span>
                        <span className="truncate">{item.title}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
    </Sidebar>
  );
}
