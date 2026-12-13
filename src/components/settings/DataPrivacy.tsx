import { SettingsGroup, SettingsRow } from "@/components/SettingsUI";
import { FileText, Scale, ShieldCheck, KeyRound, Trash2 } from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { t } from "@/lib/i18n";

export function DataPrivacy() {
  const navigate = useNavigate();

  return (
    <div className="stagger animate-in fade-in slide-in-from-right-4 duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] space-y-7">
      <div className="flex flex-col items-center px-6 pt-2 text-center">
        <span aria-hidden className="mb-4 grid size-14 place-items-center rounded-[16px] bg-[#0a84ff] text-white">
          <ShieldCheck className="size-7" />
        </span>
        <p className="max-w-[300px] text-[15px] leading-snug text-muted-foreground">{t("Your financial information is private to your account.")}</p>
      </div>

      <SettingsGroup title={t("Personal Data")}>
        <SettingsRow
          icon={KeyRound}
          iconBg="bg-emerald-500"
          title={t("App permissions")}
          onClick={() => navigate({ to: "/settings", search: { view: "privacy", subview: "permissions" } })}
        />
        <SettingsRow
          icon={FileText}
          iconBg="bg-blue-500"
          title={t("Privacy Policy")}
          onClick={() => navigate({ to: "/privacy" })}
        />
        <SettingsRow
          icon={Scale}
          iconBg="bg-indigo-500"
          title={t("Terms of Service")}
          onClick={() => navigate({ to: "/terms" })}
        />
        <SettingsRow
          icon={Trash2}
          iconBg="bg-red-500"
          title={t("Delete Account")}
          onClick={() => navigate({ to: "/settings", search: { view: "account" } })}
        />
      </SettingsGroup>
    </div>
  );
}
