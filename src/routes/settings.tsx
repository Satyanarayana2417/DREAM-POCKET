import { createFileRoute, useNavigate, Navigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Download,
  Search,
  User,
  Bell,
  Eye,
  Lock,
  Headphones,
  HelpCircle,
  ChevronRight,
  CheckCircle2,
  ExternalLink,
  Sparkles,
  Compass,
  Languages,
} from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AppShell } from "@/components/AppShell";
import { NotificationSettings } from "@/components/NotificationSettings";
import { openInstall, usePWAInstall } from "@/hooks/usePWAInstall";
import { toast } from "sonner";
import { t, tk } from "@/lib/i18n";

import { AccountSettings } from "@/components/settings/AccountSettings";
import { ChangePassword } from "@/components/settings/ChangePassword";
import { AppearanceSettings } from "@/components/settings/AppearanceSettings";
import { LanguageSettings } from "@/components/settings/LanguageSettings";
import { PrivacySettings } from "@/components/settings/PrivacySettings";
import { DataPrivacy } from "@/components/settings/DataPrivacy";
import { HelpSettings } from "@/components/settings/HelpSettings";
import { ContactSupport, ReportProblem, SendFeedback } from "@/components/settings/HelpForms";
import { AboutSettings } from "@/components/settings/AboutSettings";
import { OpenSourceLicenses } from "@/components/settings/AboutSubpages";
import { AppPermissions } from "@/components/settings/AppPermissions";

type SettingsSearch = {
  view?: string;
  subview?: string;
};

export const Route = createFileRoute("/settings")({
  validateSearch: (search: Record<string, unknown>): SettingsSearch => {
    return {
      view: search.view as string | undefined,
      subview: search.subview as string | undefined,
    };
  },
  component: SettingsRoute,
});

function getTitle(view?: string, subview?: string): string {
  if (subview) {
    const titles: Record<string, string> = {
      'change-password': tk("Change Password"),
      'data': tk("Data & Privacy"),
      'permissions': tk("App permissions"),
      'faq': tk("FAQ"),
      'how-to-use': tk("How to Use"),
      'contact': tk("Contact Support"),
      'report': tk("Report a Problem"),
      'feedback': tk("Send Feedback"),
      'whats-new': tk("What's New"),
      'privacy-policy': tk("Privacy Policy"),
      'terms': tk("Terms of Service"),
      'licenses': tk("Open Source Licenses")
    };
    return t(titles[subview] || tk("Settings"));
  }
  
  if (view) {
    const titles: Record<string, string> = {
      'account': tk("Account"),
      'notifications': tk("Notifications"),
      'appearance': tk("Appearance"),
      'language': tk("Language"),
      'privacy': tk("Privacy & Security"),
      'help': tk("Help and Support"),
      'about': tk("About")
    };
    return t(titles[view] || tk("Settings"));
  }
  
  return t("Settings");
}

function SettingsRoute() {
  const navigate = useNavigate({ from: Route.fullPath });
  const { view, subview } = Route.useSearch();
  const [searchQuery, setSearchQuery] = useState('');

  const { installStatus, isInstalled } = usePWAInstall();

  const handleInstallClick = () => {
    if (isInstalled) toast.info(t("Dream Pocket is already installed on your device."));
    else openInstall();
  };

  const menuItems = [
    { id: 'account', icon: User, label: tk("Account") },
    { id: 'notifications', icon: Bell, label: tk("Notifications") },
    { id: 'appearance', icon: Eye, label: tk("Appearance") },
    { id: 'language', icon: Languages, label: tk("Language") },
    { id: 'privacy', icon: Lock, label: tk("Privacy & Security") },
    { id: 'help', icon: Headphones, label: tk("Help and Support") },
    { id: 'about', icon: HelpCircle, label: tk("About") },
  ];

  // Match the label as shown (translated), and the English one too.
  const filteredMenuItems = menuItems.filter(m =>
    [t(m.label), m.label].some((l) => l.toLowerCase().includes(searchQuery.toLowerCase().trim()))
  );

  const renderContent = () => {
    if (!view) {
      return (
        <>
          {/* Search */}
          <div className="slide-down mb-6 px-4 md:hidden">
            <div className="group/search relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 z-10 size-[17px] -translate-y-1/2 text-muted-foreground transition-colors duration-200 group-focus-within/search:text-primary" strokeWidth={2.2} />
              <Input
                placeholder={t("Search for a setting...")}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="h-10 w-full rounded-[11px] border-0 bg-secondary/80 pl-9 text-[16px] text-foreground shadow-none transition-[background-color,box-shadow] duration-200 placeholder:text-muted-foreground focus-visible:bg-card focus-visible:ring-4 focus-visible:ring-primary/15 md:text-[15px]"
              />
            </div>
          </div>

          {/* Menu List */}
          <div className="mb-7 px-4 md:hidden">
            <div className="stagger group-list flex flex-col">
              {filteredMenuItems.map((item) => (
                <div
                  key={item.id}
                  className="group relative flex min-h-[52px] cursor-pointer items-center justify-between gap-3 px-4 py-2.5 shadow-none transition-[background-color] duration-150 after:pointer-events-none after:absolute after:bottom-0 after:start-[60px] after:end-0 after:h-px after:bg-border last:after:hidden hover:bg-muted/70 active:bg-secondary/80"
                  onClick={() => navigate({ search: { view: item.id } })}
                >
                  <div className="flex min-w-0 items-center gap-3.5">
                    <span
                      className={`grid size-[30px] shrink-0 place-items-center rounded-[8px] text-white ${
                        item.id === "account"
                          ? "bg-[#0a84ff]"
                          : item.id === "notifications"
                          ? "bg-[#ff3b30]"
                          : item.id === "appearance"
                          ? "bg-[#5e5ce6]"
                          : item.id === "language"
                          ? "bg-[#30b0c7]"
                          : item.id === "privacy"
                          ? "bg-primary"
                          : item.id === "help"
                          ? "bg-[#ff9500]"
                          : "bg-[#8e8e93]"
                      }`}
                    >
                      <item.icon className="size-[17px]" strokeWidth={2.1} />
                    </span>
                    <span className="text-[16px] font-normal tracking-[-0.012em] text-foreground">{t(item.label)}</span>
                  </div>
                  <ChevronRight className="size-[17px] text-muted-foreground/45 transition-[translate] duration-200 group-hover:translate-x-0.5" strokeWidth={2.4} />
                </div>
              ))}
            </div>
          </div>

          {/* ========================================================================= */}
          {/* INSTALL DREAM POCKET CARD (Moved to bottom of settings)                   */}
          {/* ========================================================================= */}
          <div className="fade-in mb-6 px-4 md:px-0">
            <div
              onClick={handleInstallClick}
              className="group hero-card cursor-pointer p-5 transition-[scale] duration-200 active:scale-[0.98] md:rounded-[28px] md:p-10 md:transition-[scale,box-shadow] md:duration-500 md:hover:scale-[1.015] md:hover:shadow-[4px_12px_40px_6px_rgb(0_0_0/0.09)]"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3.5">
                  <div className="grid size-12 shrink-0 place-items-center rounded-[13px] bg-primary text-primary-foreground">
                    {isInstalled ? (
                      <CheckCircle2 className="size-6 stroke-[2]" />
                    ) : (
                      <Download className="size-6 stroke-[2]" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display text-[17px] font-semibold leading-tight tracking-tight text-foreground">
                        {t("Install Dream Pocket")}
                      </h3>
                      {/* Status indicator badge */}
                      {installStatus === "Installed" ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-0.5 text-[12px] font-medium text-primary">
                          <CheckCircle2 className="size-3 stroke-[2.5]" />
                          {t("Installed")}
                        </span>
                      ) : installStatus === "Installation Available" ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-0.5 text-[12px] font-medium text-primary">
                          <Sparkles className="size-3" />
                          {t("Installation Available")}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-0.5 text-[12px] font-medium text-muted-foreground">
                          {t("Not Installed")}
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 text-[13px] leading-snug text-muted-foreground">
                      {t("Install Dream Pocket on your device for a faster, app-like experience.")}
                    </p>
                  </div>
                </div>

                <div className="shrink-0 self-center">
                  <ChevronRight className="size-[18px] text-muted-foreground/50 transition-[translate] duration-200 group-hover:translate-x-0.5" strokeWidth={2.4} />
                </div>
              </div>
            </div>
          </div>
        </>
      );
    }

    if (view === 'account') {
      if (subview === 'change-password') return <div className="px-4 md:px-0 md:max-w-[680px]"><ChangePassword /></div>;
      return <div className="px-4 md:px-0 md:max-w-[680px]"><AccountSettings /></div>;
    }
    if (view === 'notifications') {
      return <div className="px-4 md:px-0 md:max-w-[680px]"><NotificationSettings /></div>;
    }
    if (view === 'appearance') {
      return <div className="px-4 md:px-0 md:max-w-[680px]"><AppearanceSettings /></div>;
    }
    if (view === 'language') {
      return <div className="px-4 md:px-0 md:max-w-[680px]"><LanguageSettings /></div>;
    }
    if (view === 'privacy') {
      if (subview === 'data') return <div className="px-4 md:px-0 md:max-w-[680px]"><DataPrivacy /></div>;
      if (subview === 'permissions') return <div className="px-4 md:px-0 md:max-w-[680px]"><AppPermissions /></div>;
      return <div className="px-4 md:px-0 md:max-w-[680px]"><PrivacySettings /></div>;
    }
    if (view === 'help') {
      // FAQ and How to use are full pages now (searchable); old links land there.
      if (subview === 'faq') return <Navigate to="/faq" replace />;
      if (subview === 'how-to-use') return <Navigate to="/how-to-use" replace />;
      if (subview === 'contact') return <div className="px-4 md:px-0 md:max-w-[680px]"><ContactSupport /></div>;
      if (subview === 'report') return <div className="px-4 md:px-0 md:max-w-[680px]"><ReportProblem /></div>;
      if (subview === 'feedback') return <div className="px-4 md:px-0 md:max-w-[680px]"><SendFeedback /></div>;
      return <div className="px-4 md:px-0 md:max-w-[680px]"><HelpSettings /></div>;
    }
    if (view === 'about') {
      // What's New, Privacy Policy and Terms are full pages now; About / Data & Privacy links land there.
      if (subview === 'whats-new') return <Navigate to="/whats-new" replace />;
      if (subview === 'privacy-policy') return <Navigate to="/privacy" replace />;
      if (subview === 'terms') return <Navigate to="/terms" replace />;
      if (subview === 'licenses') return <div className="px-4 md:px-0 md:max-w-[680px]"><OpenSourceLicenses /></div>;
      return <div className="px-4 md:px-0 md:max-w-[680px]"><AboutSettings /></div>;
    }

    return null;
  };

  return (
    <AppShell>
      <div className="mx-auto min-h-screen max-w-xl pb-12 md:relative md:max-w-[1100px] md:pb-24 md:pl-[320px]">
        {/* Desktop sidebar — macOS System Settings */}
        <aside className="hidden md:absolute md:left-0 md:top-0 md:block md:w-[280px]">
          <div className="sticky top-36">
            <div className="group/search relative mb-4">
              <Search className="pointer-events-none absolute left-3 top-1/2 z-10 size-[16px] -translate-y-1/2 text-muted-foreground" strokeWidth={2.2} />
              <Input
                placeholder={t("Search for a setting...")}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="h-9 w-full rounded-[10px] border-0 bg-secondary/80 pl-8 text-[14px] shadow-none placeholder:text-muted-foreground focus-visible:bg-card focus-visible:ring-4 focus-visible:ring-primary/15"
              />
            </div>
            <nav className="flex flex-col gap-0.5">
              {filteredMenuItems.map((item) => (
                <div
                  key={item.id}
                  className={`flex min-h-10 cursor-pointer items-center gap-3 rounded-[10px] px-2.5 py-1.5 text-[15px] transition-[background-color] duration-150 ${
                    view === item.id ? "bg-primary text-primary-foreground" : "text-foreground hover:bg-secondary/70"
                  }`}
                  onClick={() => navigate({ search: { view: item.id } })}
                >
                  <span
                    className={`grid size-[26px] shrink-0 place-items-center rounded-[7px] text-white ${
                      item.id === "account"
                        ? "bg-[#0a84ff]"
                        : item.id === "notifications"
                        ? "bg-[#ff3b30]"
                        : item.id === "appearance"
                        ? "bg-[#5e5ce6]"
                        : item.id === "language"
                        ? "bg-[#30b0c7]"
                        : item.id === "privacy"
                        ? "bg-primary ring-1 ring-white/40"
                        : item.id === "help"
                        ? "bg-[#ff9500]"
                        : "bg-[#8e8e93]"
                    }`}
                  >
                    <item.icon className="size-[15px]" strokeWidth={2.1} />
                  </span>
                  <span className="truncate" title={t(item.label)}>{t(item.label)}</span>
                </div>
              ))}
            </nav>
          </div>
        </aside>

        {/* Header */}
        <div className="mb-5 px-4 pt-1 md:mb-10 md:px-0 md:pt-0">
          <Button 
            variant="ghost" 
            size="icon" 
            onClick={() => window.history.back()} 
            className="group grid size-10 place-items-center rounded-full bg-secondary text-foreground shadow-none transition-[background-color,scale] duration-200 hover:bg-secondary/80 active:scale-90"
          >
            <ArrowLeft className="size-[19px] text-foreground transition-[translate] duration-200 group-hover:-translate-x-0.5" strokeWidth={2.3} />
          </Button>
          <h1 className="mt-4 font-display text-[32px] font-semibold leading-tight tracking-tight text-foreground md:mt-6 md:text-[48px] md:leading-[1.07] md:tracking-[-0.025em] lg:text-[56px]">
            {getTitle(view, subview)}
          </h1>
        </div>
        
        {renderContent()}
      </div>
    </AppShell>
  );
}
