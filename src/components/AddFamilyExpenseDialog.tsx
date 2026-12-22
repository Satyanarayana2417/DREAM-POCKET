import { useState } from "react";
import { Home as HomeIcon } from "lucide-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { playMoneyAnimation } from "@/components/MoneyAnimation";

import { createExpense, createFamilyExpense, queueGroupExpenseNote } from "@/lib/data";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/lib/auth";
import { formatDate, t, tk } from "@/lib/i18n";
import { todayISO } from "@/lib/expense-utils";
import { uploadToCloudinary } from "@/lib/cloudinary";
import { ExpenseForm, type ExpenseFormValues } from "@/components/ExpenseForm";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

/**
 * Add Family Expense — opens the app's single expense form full-screen and
 * saves the expense to the family (same data flow as before).
 */
export function AddFamilyExpenseDialog({
  familyId,
  customTrigger,
  onAdded,
  travel,
}: {
  familyId: string;
  customTrigger?: React.ReactNode;
  /** Travel Tracker Mode is on: the expense counts in its week; a paid week is closed (guard). */
  travel?: { guard: (date: string) => string | null };
  /** Called with the new expense so the chat can jump to it (it may be on an earlier day). */
  onAdded?: (e: { id: string; date: string; amount: number; month?: string }) => void;
}) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  // "Also add to my Home expenses": the same expense (same date and month) in your own expenses too.
  const [alsoHome, setAlsoHome] = useState(false);

  /** One save path for manual and voice entries (same guard, same fields, same push). */
  async function saveFamilyExpense(values: ExpenseFormValues, file: File | null) {
      if (!user) throw new Error(t("Not authenticated"));
      const blocked = travel?.guard(values.date);
      if (blocked) throw new Error(blocked);

      let imageUrl = null;
      if (file) {
        try {
          const res = await uploadToCloudinary(file, setUploadProgress);
          imageUrl = res.url;
        } catch (err) {
          throw new Error(t("Failed to upload image."));
        }
      }

      const finalCategory = values.category === "Other" && values.customCategory?.trim()
        ? values.customCategory.trim()
        : values.category;

      const finalPaymentMethod =
        values.paymentType === "UPI"
          ? (values.upiApp === "Others" && values.customUpiApp?.trim()
              ? values.customUpiApp.trim()
              : values.upiApp || "UPI")
          : values.paymentType;

      const common = {
        title: values.title,
        amount: values.amount,
        category: finalCategory,
        date: values.date,
        description: values.description || "",
        imageUrl,
        paymentType: values.paymentType,
        paymentMethod: finalPaymentMethod,
        // only set when chosen: Firestore rejects undefined fields
        ...(values.budgetMonth ? { budgetMonth: values.budgetMonth } : {}),
      };
      const id = await createFamilyExpense(familyId, user.uid, { ...common, ...(travel ? { travel: true } : {}) });
      if (alsoHome) {
        try {
          await createExpense(user.uid, { ...common, isBudgetExpense: false });
          void queryClient.invalidateQueries({ queryKey: ["expenses"] });
        } catch {
          toast.error(t("Added to the group, but not to your Home expenses. Add it there by hand."));
        }
      }
      return id;
  }

  const createMutation = useMutation({
    mutationFn: ({ values, file }: { values: ExpenseFormValues; file: File | null; next?: () => void }) => saveFamilyExpense(values, file),
    onSuccess: (id, { values, next }) => {
      queryClient.invalidateQueries({ queryKey: ["familyExpenses", familyId] });
      playMoneyAnimation({ type: "expense", amount: Number(values.amount) || 0 });
      toast.success(
        values.date === todayISO()
          ? t("Family expense added for today")
          : t("Family expense added for {date}", { date: formatDate(new Date(`${values.date}T00:00:00`), { day: "2-digit", month: "short", year: "numeric" }) }),
      );
      onAdded?.({ id, date: values.date, amount: Number(values.amount) || 0, month: values.budgetMonth || undefined });
      if (alsoHome) toast.success(t("Also added to your Home expenses"));
      // Every other member hears about it (several adds close together = one note).
      queueGroupExpenseNote(familyId, id);
      setUploadProgress(0);
      // More spoken expenses waiting: the form fills in the next one and stays open.
      if (next) next();
      else setOpen(false);
    },
    onError: (error: any) => {
      toast.error(error.message || t("Failed to add family expense"));
      setUploadProgress(0);
    },
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {customTrigger ? customTrigger : (
          <Button className="btn-pill btn-primary h-11 w-full rounded-full text-[15px] font-medium shadow-none hover:bg-primary/90 hover:shadow-none hover:brightness-100 sm:w-auto">
            <Plus className="size-4" /> {t("Add Family Expense")}
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="!left-0 !top-0 block h-[100dvh] w-full max-w-none !translate-x-0 !translate-y-0 overflow-y-auto rounded-none border-0 bg-background p-0 shadow-none sm:max-w-none sm:rounded-none data-[state=open]:zoom-in-100 md:left-[248px]! md:w-[calc(100%-248px)] [&>button:last-child]:hidden">
        <DialogTitle className="sr-only">{t("Add Family Expense")}</DialogTitle>
        <DialogDescription className="sr-only">{t("Add an expense to this family")}</DialogDescription>
        {open && (
          <ExpenseForm
            draftKey={`family-add:${familyId}:${travel ? "travel" : "group"}`}
            titleKey={travel ? tk("Add <accent>Travel Expense</accent>") : tk("Add <accent>Family Expense</accent>")}
            subtitle={travel ? t("Travel expense · counts in the week of the date you pick") : t("Shared with everyone in this family")}
            defaultValues={{
              title: "",
              amount: "" as unknown as number,
              category: "Food",
              customCategory: "",
              date: todayISO(),
              paymentType: "UPI",
              upiApp: "PhonePe",
              customUpiApp: "",
              description: "",
              isBudgetExpense: false,
            }}
            quickDates
            noFutureDates
            dateLabel={t("Expense date")}
            submitLabel={t("Add Expense")}
            pendingLabel={t("Adding Expense...")}
            isPending={createMutation.isPending}
            uploadProgress={uploadProgress}
            onBack={() => setOpen(false)}
            onSubmit={(values, { file, next }) => createMutation.mutate({ values, file, next })}
            voiceAdd
            monthChoice
            extra={
              <label className="flex cursor-pointer items-center gap-3 rounded-[1.25rem] bg-card p-4">
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
                  <HomeIcon className="size-[18px]" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-medium">{t("Also add to my Home expenses")}</span>
                  <span className="block text-[12.5px] text-muted-foreground">{t("Same amount and date, in your own expenses too")}</span>
                </span>
                <Switch checked={alsoHome} onCheckedChange={setAlsoHome} aria-label={t("Also add to my Home expenses")} />
              </label>
            }
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
