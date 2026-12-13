import { useState, useEffect } from "react";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Bell, Activity, Target, PieChart, Users } from "lucide-react";
import { SettingsGroup, SettingsRow } from "@/components/SettingsUI";
import { useAuth } from "@/lib/auth";
import { requestNotificationPermissionAndSaveToken, disableNotifications, defaultPreferences, pushHelp, pushStatus, pushTurnedOff, syncPushToken, type NotificationPreferences } from "@/lib/notifications";
import { doc, onSnapshot } from "firebase/firestore";
import { firebaseDb } from "@/lib/firebase";
import { toast } from "sonner";
import { Capacitor } from "@capacitor/core";
import { useIsMobile } from "@/hooks/use-mobile";
import { t } from "@/lib/i18n";

export function NotificationSettings() {
  const { user } = useAuth();
  const isMobile = useIsMobile();
  const [isEnabled, setIsEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [preferences, setPreferences] = useState<NotificationPreferences>(defaultPreferences);
  const [isMobilePrefsOpen, setIsMobilePrefsOpen] = useState(false);
  // Blocked / iPhone outside the installed app / no push support: the switch can't work here,
  // so the row says how to turn it on instead (no popup, no repeated asks).
  const [help, setHelp] = useState(() => pushHelp(Capacitor.isNativePlatform() ? "native" : pushStatus()));

  useEffect(() => {
    if (!user) return;

    let unsubscribe: (() => void) | undefined;

    // ON = the phone allows notifications and the user did not switch them off on this device.
    // The saved token is kept up to date here (syncPushToken), so a token the browser replaced
    // by itself no longer shows the switch as OFF (see the root-cause note in notifications.ts).
    const checkStatus = async () => {
      const on = pushStatus() === "granted" && !pushTurnedOff(user.uid);
      setIsEnabled(on);
      if (!on) {
        setLoading(false);
        return;
      }
      try {
        const token = await syncPushToken(user.uid, true);
        if (token) {
          // The token doc holds this device's preferences.
          unsubscribe = onSnapshot(doc(firebaseDb(), `users/${user.uid}/fcmTokens`, token), (snap) => {
            const data = snap.data();
            if (data && data['preferences']) setPreferences(data['preferences'] as NotificationPreferences);
          });
        }
      } catch (err) {
        console.warn("push token sync failed", err);
      } finally {
        setLoading(false);
      }
    };

    checkStatus();

    return () => {
      if (unsubscribe) unsubscribe();
    };
  }, [user]);

  const handleToggle = async (checked: boolean) => {
    if (!user) return;
    
    if (Capacitor.isNativePlatform()) {
      toast.error(t("Web push is not supported in the native app yet. Please use the website."));
      return;
    }

    // Optimistic UI update for immediate tactile feedback
    const previousState = isEnabled;
    setIsEnabled(checked);
    setLoading(true);

    try {
      if (checked) {
        const success = await requestNotificationPermissionAndSaveToken(user.uid, preferences);
        if (success) {
          toast.success(t("Push notifications enabled!"));
        } else {
          // Revert; the reason was already shown (blocked -> how to allow it in Settings).
          setIsEnabled(previousState);
          setHelp(pushHelp(pushStatus()));
        }
      } else {
        await disableNotifications(user.uid, true);
        toast.success(t("Push notifications disabled."));
      }
    } catch (err) {
      setIsEnabled(previousState);
      toast.error(t("An error occurred while changing settings."));
    } finally {
      setLoading(false);
    }
  };

  const updatePreference = async (key: keyof NotificationPreferences, checked: boolean) => {
    if (!user || !isEnabled) return;
    
    const newPrefs = { ...preferences, [key]: checked };
    setPreferences(newPrefs);
    
    // Save to Firestore by basically re-saving the token with new prefs
    const success = await requestNotificationPermissionAndSaveToken(user.uid, newPrefs);
    if (success) {
      toast.success(t("Notification preferences updated."));
    }
  };

  return (
    <>
      <SettingsGroup>
        <SettingsRow
          icon={Bell}
          iconBg="bg-red-500"
          title={t("Push Notifications")}
          description={help || t("Receive alerts for important activities")}
          onClick={isMobile ? () => setIsMobilePrefsOpen(!isMobilePrefsOpen) : () => {}}
          value={
            <div onClick={(e) => e.stopPropagation()} className="flex items-center">
              <Switch 
                checked={isEnabled} 
                onCheckedChange={handleToggle}
                disabled={loading || (!!help && !isEnabled)}
              />
            </div>
          }
        />
      </SettingsGroup>

      <div className={`md:block ${isMobilePrefsOpen ? 'block slide-down' : 'hidden'}`}>
        <SettingsGroup title={t("Notification Preferences")}>
        <SettingsRow
          icon={Target}
          iconBg="bg-orange-500"
          title={t("Expense Reminders")}
          value={
            <Switch 
              checked={preferences.expenseReminders} 
              onCheckedChange={(c) => updatePreference('expenseReminders', c)} 
              disabled={!isEnabled || loading}
            />
          }
        />
        <SettingsRow
          icon={Activity}
          iconBg="bg-green-500"
          title={t("Income Reminders")}
          value={
            <Switch 
              checked={preferences.incomeReminders} 
              onCheckedChange={(c) => updatePreference('incomeReminders', c)} 
              disabled={!isEnabled || loading}
            />
          }
        />
        <SettingsRow
          icon={Users}
          iconBg="bg-blue-500"
          title={t("Family Activity")}
          value={
            <Switch 
              checked={preferences.familyActivity} 
              onCheckedChange={(c) => updatePreference('familyActivity', c)} 
              disabled={!isEnabled || loading}
            />
          }
        />
        <SettingsRow
          icon={PieChart}
          iconBg="bg-purple-500"
          title={t("Monthly Summary")}
          value={
            <Switch 
              checked={preferences.monthlySummary} 
              onCheckedChange={(c) => updatePreference('monthlySummary', c)} 
              disabled={!isEnabled || loading}
            />
          }
        />
      </SettingsGroup>
      </div>
    </>
  );
}
