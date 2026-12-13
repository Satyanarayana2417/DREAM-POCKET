import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { GroupAvatar } from "@/components/GroupAvatar";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Check, Clock, Download, MoreVertical, PlusSquare, Share, Users } from "lucide-react";
import { toast } from "sonner";

import { useAuth, isUserEmailVerificationRequired } from "@/lib/auth";
import { fetchInviteLink, fetchFamilyIfMember, joinFamilyByLink, fetchMyJoinRequest, cancelJoinRequest } from "@/lib/data";
import { usePWAInstall } from "@/hooks/usePWAInstall";
import { t } from "@/lib/i18n";

export const Route = createFileRoute("/join/$code")({
  // ?via=qr: opened by scanning the group's QR code (the chat says "joined using the QR code").
  validateSearch: (s: Record<string, unknown>): { via?: "qr" } => (s.via === "qr" ? { via: "qr" } : {}),
  component: JoinRoute,
});

/** Remembered while the person installs the app / signs up, then AppShell brings them back here. */
export const PENDING_JOIN_KEY = "dp-join-code";
const SKIP_INSTALL_KEY = "dp-join-skip-install";

function JoinRoute() {
  const { code } = Route.useParams();
  const { via } = Route.useSearch();
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const install = usePWAInstall();
  // "Continue in the browser" is remembered for this tab, so coming back after login / sign-up
  // does not show the install steps again.
  const [skipInstall, setSkipInstall] = useState(() => {
    try {
      return sessionStorage.getItem(SKIP_INSTALL_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [joining, setJoining] = useState(false);

  // Signed-out visitors: remember the invite so the app can bring them back after sign-up / login.
  useEffect(() => {
    if (loading) return;
    try {
      // Kept until the person can really join (signed in AND email verified), then AppShell brings them back.
      if (!user || isUserEmailVerificationRequired(user)) localStorage.setItem(PENDING_JOIN_KEY, code);
      else localStorage.removeItem(PENDING_JOIN_KEY);
    } catch {
      /* private mode */
    }
  }, [code, user, loading]);

  const { data: link, isLoading, isError } = useQuery({
    queryKey: ["joinLink", code],
    queryFn: () => fetchInviteLink(code),
    enabled: !loading,
    retry: 1,
  });
  // Only members can read the group itself (it carries the link code); the link shows name + photo.
  const { data: family } = useQuery({
    queryKey: ["joinFamily", link?.familyId, user?.uid],
    queryFn: () => fetchFamilyIfMember(link!.familyId),
    enabled: !!user && !!link?.active,
  });
  const { data: requested = false, refetch: refetchRequest } = useQuery({
    queryKey: ["joinRequest", link?.familyId, user?.uid],
    queryFn: () => fetchMyJoinRequest(link!.familyId, user!.uid),
    enabled: !!user && !!link?.active && !!link?.approve,
  });
  const already = !!user && !!family?.memberIds?.includes(user.uid);
  const groupName = family?.familyName || link?.familyName || "";
  const groupPhoto = family?.photoUrl || link?.photoUrl;

  const signedIn = !!user && !isUserEmailVerificationRequired(user);
  // Android visitors without the app see the install steps first (the installed app opens links).
  // iPhone: an installed web app never opens links and has its own storage, so installing first was
  // a dead end there: join here in Safari, the app shows the family after sign-in (founder, 2026-12-07).
  const showInstall = !install.isInstalled && !install.isDesktop && !install.isIOS && !skipInstall;
  const needsVerify = !!user && isUserEmailVerificationRequired(user);

  async function join() {
    if (!user) return;
    setJoining(true);
    try {
      const { familyId, requested: asked } = await joinFamilyByLink(code, user.uid, via === "qr" ? "qr" : "link");
      localStorage.removeItem(PENDING_JOIN_KEY);
      if (asked) {
        await refetchRequest();
        toast.success(t("Request sent. The group admin will let you in."));
        setJoining(false);
        return;
      }
      await queryClient.invalidateQueries({ queryKey: ["families", user.uid] });
      toast.success(groupName ? t("You joined {family}", { family: groupName }) : t("You joined the family"));
      navigate({ to: "/family-budget/$familyId", params: { familyId }, replace: true });
    } catch (e: any) {
      toast.error(e?.message || t("Could not join. Try again."));
      setJoining(false);
    }
  }

  async function cancelRequest() {
    if (!user || !link) return;
    try {
      await cancelJoinRequest(link.familyId, user.uid);
      await refetchRequest();
    } catch {
      toast.error(t("Could not save. Check your internet and try again."));
    }
  }

  function openGroup() {
    localStorage.removeItem(PENDING_JOIN_KEY);
    navigate({ to: "/family-budget/$familyId", params: { familyId: link!.familyId }, replace: true });
  }

  const invalid = !isLoading && !loading && (isError || !link || !link.active);
  // The link keeps the name it was made with; once signed in, the group itself has the current name and photo.

  return (
    <div className="min-h-dvh bg-[radial-gradient(90%_60%_at_50%_0%,rgb(10_138_95/0.14),transparent_70%)] bg-background px-5 pb-[max(env(safe-area-inset-bottom),24px)] pt-[max(env(safe-area-inset-top),24px)] font-[Inter,ui-sans-serif,system-ui,sans-serif]">
      <div className="mx-auto flex max-w-[440px] flex-col">
        <Link to="/" className="flex items-center gap-2.5 self-center">
          <span className="grid size-10 place-items-center rounded-xl bg-white p-1.5 shadow-[0_4px_14px_-4px_rgb(0_0_0/0.2)] ring-1 ring-black/5">
            <img src="/logo.png" alt="" className="size-full object-contain" />
          </span>
          <span className="text-[18px] font-semibold tracking-tight">DreamPocket</span>
        </Link>

        <div className="mt-8 rounded-[28px] bg-card p-6 text-center shadow-[0_20px_50px_-24px_rgb(0_0_0/0.35)] ring-1 ring-black/[0.05] dark:ring-white/10">
          {isLoading || loading ? (
            <div className="py-10 text-[15px] text-muted-foreground">{t("Opening invite…")}</div>
          ) : invalid ? (
            <div className="py-4">
              <span className="mx-auto grid size-16 place-items-center rounded-full bg-secondary text-muted-foreground">
                <Users className="size-7" />
              </span>
              <h1 className="mt-4 text-[21px] font-semibold tracking-tight">{t("This invite link doesn't work")}</h1>
              <p className="mt-1.5 text-[14.5px] leading-relaxed text-muted-foreground">
                {t("It may have been reset by the group admin. Ask them to send you a new link.")}
              </p>
              <Link to="/" className="btn-pill btn-primary mt-6 inline-flex h-12 items-center justify-center rounded-full px-6 text-[15px] font-semibold">
                {t("Open DreamPocket")}
              </Link>
            </div>
          ) : (
            <>
              <GroupAvatar
                name={groupName}
                photoUrl={groupPhoto}
                letters={1}
                className="mx-auto size-20 bg-[#e3f8f0] text-[32px] font-semibold text-[#059669] ring-4 ring-white dark:bg-[#10b981]/15 dark:text-[#34d399] dark:ring-card"
              />
              <p className="mt-4 text-[14px] text-muted-foreground">
                {link!.createdByName ? t("{name} invited you to join", { name: link!.createdByName }) : t("You're invited to join")}
              </p>
              <h1 className="mt-0.5 text-[26px] font-semibold tracking-tight">{groupName}</h1>
              <p className="mt-1 text-[14px] text-muted-foreground">{t("Family budget on DreamPocket")}</p>

              {showInstall ? (
                <InstallSteps
                  isIOS={install.isIOS}
                  canPrompt={install.installStatus === "Installation Available" && !install.isIOS}
                  onInstall={() => void install.promptInstall()}
                  onSkip={() => {
                    setSkipInstall(true);
                    try {
                      sessionStorage.setItem(SKIP_INSTALL_KEY, "1");
                    } catch {
                      /* private mode */
                    }
                  }}
                />
              ) : needsVerify ? (
                <div className="mt-6 flex flex-col gap-2.5">
                  <p className="text-[14px] leading-relaxed text-muted-foreground">{t("Verify your email first. You'll come back here to join.")}</p>
                  <Link to="/verify-email" className="btn-pill btn-primary flex h-12 items-center justify-center rounded-full text-[15.5px] font-semibold">
                    {t("Verify email")}
                  </Link>
                </div>
              ) : !signedIn ? (
                <div className="mt-6 flex flex-col gap-2.5">
                  <p className="text-[14px] leading-relaxed text-muted-foreground">{t("Create a free account or log in. You'll come back here to join.")}</p>
                  <Link to="/signup" className="btn-pill btn-primary flex h-12 items-center justify-center rounded-full text-[15.5px] font-semibold">
                    {t("Create account")}
                  </Link>
                  <Link to="/login" className="flex h-12 items-center justify-center rounded-full bg-secondary text-[15.5px] font-medium">
                    {t("I already have an account")}
                  </Link>
                </div>
              ) : already ? (
                <button type="button" onClick={openGroup} className="btn-pill btn-primary mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-full text-[15.5px] font-semibold">
                  <Check className="size-5" /> {t("You're a member · Open family")}
                </button>
              ) : requested ? (
                <div className="mt-6 flex flex-col items-center gap-2.5">
                  <span className="inline-flex items-center gap-2 rounded-full bg-amber-500/12 px-4 py-2 text-[14.5px] font-medium text-amber-700 dark:text-amber-300">
                    <Clock className="size-4" /> {t("Waiting for the admin to approve")}
                  </span>
                  <p className="text-[13.5px] leading-relaxed text-muted-foreground">{t("You'll get a notification when the admin lets you in.")}</p>
                  <button type="button" onClick={cancelRequest} className="flex h-11 items-center justify-center rounded-full px-5 text-[14.5px] font-medium text-muted-foreground hover:text-foreground">
                    {t("Cancel request")}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={join}
                  disabled={joining}
                  className="btn-pill btn-primary mt-6 flex h-12 w-full items-center justify-center rounded-full text-[15.5px] font-semibold disabled:opacity-70"
                >
                  {joining ? t("Joining…") : link?.approve ? t("Ask to join {family}", { family: groupName }) : t("Join {family}", { family: groupName })}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function InstallSteps({
  isIOS,
  canPrompt,
  onInstall,
  onSkip,
}: {
  isIOS: boolean;
  canPrompt: boolean;
  onInstall: () => void;
  onSkip: () => void;
}) {
  const steps = isIOS
    ? [
        { icon: Share, text: t("Tap the Share button at the bottom of Safari") },
        { icon: PlusSquare, text: t("Choose \"Add to Home Screen\", then tap Add") },
        { icon: Users, text: t("Open DreamPocket from your Home Screen and open this link again") },
      ]
    : [
        { icon: MoreVertical, text: t("Tap the ⋮ menu at the top right of Chrome") },
        { icon: Download, text: t("Choose \"Install app\" (or \"Add to Home screen\")") },
        { icon: Users, text: t("Open DreamPocket and tap this link again to join") },
      ];
  return (
    <div className="mt-6 text-left">
      <p className="text-center text-[15px] font-semibold">{t("First, install the DreamPocket app")}</p>
      <ol className="mt-3.5 flex flex-col gap-2.5">
        {steps.map((s, i) => (
          <li key={i} className="flex items-center gap-3 rounded-2xl bg-secondary/70 px-3.5 py-3 dark:bg-white/[0.05]">
            <span className="num grid size-7 shrink-0 place-items-center rounded-full bg-primary text-[13px] font-semibold text-primary-foreground">{i + 1}</span>
            <s.icon className="size-[18px] shrink-0 text-muted-foreground" />
            <span className="text-[14px] leading-snug">{s.text}</span>
          </li>
        ))}
      </ol>
      {canPrompt && (
        <button type="button" onClick={onInstall} className="btn-pill btn-primary mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-full text-[15.5px] font-semibold">
          <Download className="size-5" /> {t("Install DreamPocket")}
        </button>
      )}
      <button type="button" onClick={onSkip} className="mt-2 flex h-11 w-full items-center justify-center rounded-full text-[14.5px] font-medium text-primary">
        {t("Continue in the browser")}
      </button>
    </div>
  );
}
