import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Briefcase, Calendar, Check, ChevronDown, ChevronLeft, ChevronRight, Gift, Home, Laptop, Loader2, Pencil, Trash2, Wallet, X, type LucideIcon } from "lucide-react";
import { toast } from "sonner";

import { playMoneyAnimation } from "@/components/MoneyAnimation";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Calendar as CalendarComponent } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useAuth } from "@/lib/auth";
import { changeIncome, fetchIncomes } from "@/lib/data";
import { currentMonthKey, formatINR, monthLabel, shiftMonth, todayISO, toISODate } from "@/lib/expense-utils";
import { formatDate, t, tk, tRich } from "@/lib/i18n";
import { addEntry, editEntry, incomeDays, incomeEntries, incomeTotal, isOldTotal, type IncomeEntry } from "@/lib/income";
import { friendlyError } from "@/lib/net-errors";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/add-income")({
  validateSearch: (search: Record<string, unknown>): { month?: string } => ({
    month: /^\d{4}-(0[1-9]|1[0-2])$/.test(String(search.month)) ? String(search.month) : undefined,
  }),
  component: AddIncomePage,
});

const SOURCES: { id: string; label: string; icon: LucideIcon }[] = [
  { id: "Salary", label: tk("Salary"), icon: Wallet },
  { id: "Business", label: tk("Business"), icon: Briefcase },
  { id: "Freelance", label: tk("Freelance"), icon: Laptop },
  { id: "Rent", label: tk("Rent"), icon: Home },
  { id: "Gift", label: tk("Gift"), icon: Gift },
];
const sourceOf = (id: string) => SOURCES.find((s) => s.id === id);
const dayDate = (iso: string) => new Date(`${iso}T00:00:00`);
const defaultDate = (month: string) => (month === currentMonthKey() ? todayISO() : `${month}-01`);

function AddIncomePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const search = Route.useSearch();
  const month = search.month ?? currentMonthKey();

  const [amount, setAmount] = useState("");
  const [source, setSource] = useState("");
  const [note, setNote] = useState("");
  const [date, setDate] = useState(() => defaultDate(month));
  const [dateOpen, setDateOpen] = useState(false);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<IncomeEntry | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [freshId, setFreshId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<IncomeEntry | null>(null);
  const amountRef = useRef<HTMLInputElement>(null);

  const { data: incomes, isLoading, isError, refetch } = useQuery({
    queryKey: ["incomes", user?.uid],
    queryFn: () => fetchIncomes(user!.uid),
    enabled: !!user,
  });
  const entries = useMemo(() => incomeEntries(incomes?.find((i) => i.month === month)), [incomes, month]);
  const days = useMemo(() => incomeDays(entries), [entries]);
  const total = incomeTotal(entries);

  const clear = () => {
    setAmount("");
    setSource("");
    setNote("");
    setDate(defaultDate(month));
    setError("");
    setEditing(null);
  };
  // Another month: the date and an open edit belong to the old one.
  useEffect(() => {
    setDate(defaultDate(month));
    setEditing(null);
    setOpenId(null);
  }, [month]);

  const save = useMutation({
    mutationFn: async (v: { id: string; edit: boolean; amount: number; source: string; note: string; date: string }) => {
      const { id, edit, ...input } = v;
      await changeIncome(user!.uid, month, (list) => (edit ? editEntry(list, id, input) : addEntry(list, id, input)));
      await queryClient.invalidateQueries({ queryKey: ["incomes"] });
    },
    onSuccess: (_d, v) => {
      clear();
      setOpenId(null);
      setFreshId(v.id);
      toast.success(v.edit ? t("Income updated successfully") : t("{amount} added to {month} income", { amount: formatINR(v.amount), month: monthLabel(month) }));
      if (!v.edit) playMoneyAnimation({ type: "income", amount: v.amount });
    },
    onError: (e) => toast.error(friendlyError(e, t("Failed to update income"))),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      await changeIncome(user!.uid, month, (list) => list.filter((e) => e.id !== id));
      await queryClient.invalidateQueries({ queryKey: ["incomes"] });
    },
    onSuccess: (_d, id) => {
      if (editing?.id === id) clear();
      setDeleting(null);
      setOpenId(null);
      toast.success(t("Income deleted"));
    },
    onError: (e) => toast.error(friendlyError(e, t("Failed to delete income"))),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!user || save.isPending) return;
    const value = Number(amount);
    if (!amount || !Number.isFinite(value) || value <= 0) {
      setError(t("Amount must be greater than 0"));
      amountRef.current?.focus();
      return;
    }
    save.mutate({ id: editing?.id ?? crypto.randomUUID(), edit: !!editing, amount: value, source, note: note.trim(), date });
  }

  function startEdit(e: IncomeEntry) {
    setEditing(e);
    setAmount(String(e.amount));
    setSource(e.source);
    setNote(e.note);
    setDate(e.date);
    setError("");
    window.scrollTo({ top: 0, behavior: "smooth" });
    amountRef.current?.focus({ preventScroll: true });
  }

  const lastDay = toISODate(new Date(Number(month.slice(0, 4)), Number(month.slice(5)), 0));
  const maxDay = month === currentMonthKey() ? todayISO() : lastDay;
  const goMonth = (by: number) => navigate({ to: "/add-income", search: { month: shiftMonth(month, by) }, replace: true });
  const canNext = month < shiftMonth(currentMonthKey(), 3);
  const dayName = (iso: string) => {
    if (iso === todayISO()) return t("Today");
    if (iso === toISODate(new Date(Date.now() - 86_400_000))) return t("Yesterday");
    return formatDate(dayDate(iso), { weekday: "short", day: "numeric", month: "short" });
  };
  const chip = (on: boolean) =>
    cn(
      "inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-[14px] font-medium transition-[background-color,color,scale] duration-200 active:scale-[0.96]",
      on ? "bg-primary text-primary-foreground" : "bg-secondary text-foreground hover:bg-secondary/80",
    );

  return (
    <div className="min-h-screen bg-background font-sans">
      <div className="slide-down mx-auto flex w-full max-w-xl items-center justify-between px-4 pb-2 pt-[max(env(safe-area-inset-top),14px)]">
        <button
          type="button"
          onClick={() => (window.history.length > 1 ? window.history.back() : navigate({ to: "/" }))}
          className="grid size-10 cursor-pointer place-items-center rounded-full bg-secondary text-foreground transition-[background-color,scale] duration-200 hover:bg-secondary/80 active:scale-90"
          aria-label={t("Back")}
        >
          <ArrowLeft className="size-5 rtl:rotate-180" />
        </button>
        <div className="flex items-center gap-2">
          <img src="/logo.png" alt="" className="size-7 shrink-0 object-contain" />
          <span className="text-[15px] font-semibold tracking-tight">Dream Pocket</span>
        </div>
        <div className="size-10" />
      </div>

      <main className="mx-auto w-full max-w-xl px-4 pb-[max(env(safe-area-inset-bottom),40px)]">
        <h1 className="slide-down pt-4 text-[28px] font-semibold leading-tight tracking-tight">
          {tRich(editing ? tk("Edit <accent>Income</accent>") : tk("Add <accent>Income</accent>"), { accent: (c) => <span className="text-primary">{c}</span> })}
        </h1>
        <div className="mt-2 flex items-center gap-1">
          <button type="button" onClick={() => goMonth(-1)} aria-label={t("Previous month")} className="-ms-2 grid size-10 cursor-pointer place-items-center rounded-full text-muted-foreground transition-[background-color,scale] hover:bg-secondary active:scale-90">
            <ChevronLeft className="size-5 rtl:rotate-180" />
          </button>
          <span aria-live="polite" className="text-[15px] font-medium">{monthLabel(month)}</span>
          <button type="button" onClick={() => goMonth(1)} disabled={!canNext} aria-label={t("Next month")} className="grid size-10 cursor-pointer place-items-center rounded-full text-muted-foreground transition-[background-color,scale] hover:bg-secondary active:scale-90 disabled:pointer-events-none disabled:opacity-30">
            <ChevronRight className="size-5 rtl:rotate-180" />
          </button>
        </div>

        <form onSubmit={submit} noValidate className="mt-3 space-y-5">
          <div className={cn("hero-card p-5 transition-shadow duration-300", editing && "ring-2 ring-primary/40")}>
            <label htmlFor="income-amount" className="flex items-center gap-2 text-[13px] font-medium text-muted-foreground">
              <span className="grid size-8 place-items-center rounded-lg bg-card/80 text-[15px] font-semibold text-primary shadow-[var(--shadow-card)]">₹</span>
              <span>
                {t("Amount")} <span className="text-destructive">*</span>
              </span>
            </label>
            <input
              ref={amountRef}
              id="income-amount"
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0"
              placeholder="₹ 0.00"
              value={amount}
              aria-invalid={!!error}
              aria-describedby={error ? "income-error" : undefined}
              onChange={(e) => {
                setAmount(e.target.value);
                setError("");
              }}
              className="num mt-4 block w-full min-w-0 bg-transparent text-[44px] font-semibold leading-none tracking-tight caret-primary outline-none placeholder:text-muted-foreground/35"
            />
            {error && <p id="income-error" role="alert" className="mt-2 text-[13px] text-destructive">{error}</p>}

            <div className="mt-5 flex items-center justify-between gap-3 border-t border-foreground/[0.08] pt-4">
              <span className="text-[13px] font-medium text-muted-foreground">{t("Date")}</span>
              <Popover open={dateOpen} onOpenChange={setDateOpen}>
                <PopoverTrigger asChild>
                  <button type="button" aria-label={t("Date")} className="inline-flex h-10 min-w-0 cursor-pointer items-center gap-2 rounded-full bg-secondary/70 px-4 text-[15px] font-medium transition-[background-color,scale] duration-200 hover:bg-secondary active:scale-[0.98] dark:bg-white/5">
                    <Calendar className="size-4 shrink-0 opacity-70" />
                    <span className="truncate">{formatDate(dayDate(date), { day: "2-digit", month: "short", year: "numeric" })}</span>
                  </button>
                </PopoverTrigger>
                <PopoverContent className="w-auto rounded-2xl border-0 p-0 shadow-[var(--shadow-soft)]" align="end">
                  <CalendarComponent
                    mode="single"
                    startMonth={dayDate(`${month}-01`)}
                    endMonth={dayDate(`${month}-01`)}
                    defaultMonth={dayDate(`${month}-01`)}
                    selected={dayDate(date)}
                    onSelect={(d) => {
                      if (d) setDate(toISODate(d));
                      setDateOpen(false);
                    }}
                    disabled={(d) => toISODate(d) < `${month}-01` || toISODate(d) > maxDay}
                  />
                </PopoverContent>
              </Popover>
            </div>
          </div>

          <fieldset>
            <legend className="px-1 text-[13px] text-muted-foreground">
              {t("Where did it come from?")} <span className="text-muted-foreground/70">{t("(Optional)")}</span>
            </legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {SOURCES.map((s) => (
                <button key={s.id} type="button" aria-pressed={source === s.id} onClick={() => setSource(source === s.id ? "" : s.id)} className={chip(source === s.id)}>
                  <s.icon className="size-4" />
                  {t(s.label)}
                </button>
              ))}
            </div>
          </fieldset>

          <div className="group-list">
            <div className="px-4 py-3 transition-colors duration-200 focus-within:bg-primary/[0.03]">
              <label htmlFor="income-note" className="text-[13px] text-muted-foreground">
                {t("Notes")} <span className="text-muted-foreground/70">{t("(Optional)")}</span>
              </label>
              <input
                id="income-note"
                type="text"
                maxLength={60}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={t("e.g., December bonus")}
                className="h-8 w-full bg-transparent text-[17px] font-medium caret-primary outline-none placeholder:font-normal placeholder:text-muted-foreground/50"
              />
            </div>
          </div>

          <div className="flex gap-2.5">
            {editing && (
              <button type="button" onClick={clear} className="btn-pill h-12 cursor-pointer bg-secondary px-5 text-[16px] font-medium">
                <X className="size-5" />
                {t("Cancel")}
              </button>
            )}
            <button type="submit" disabled={save.isPending || !user} className="btn-pill btn-primary h-12 min-w-0 flex-1 cursor-pointer border-0 text-[16px] font-semibold disabled:opacity-60">
              {save.isPending ? <Loader2 className="size-5 animate-spin" /> : <Check className="size-5" />}
              <span className="truncate">{save.isPending ? t("Saving...") : editing ? t("Save changes") : t("Add Income")}</span>
            </button>
          </div>
        </form>

        <section aria-labelledby="income-history" className="mt-10">
          <div className="flex items-end justify-between gap-4 border-b border-foreground/[0.08] pb-4">
            <div className="min-w-0">
              <h2 id="income-history" className="text-[20px] font-semibold tracking-tight">{t("Income history")}</h2>
              <p className="mt-0.5 text-[13.5px] text-muted-foreground">
                {entries.length === 1 ? t("Added once in {month}", { month: monthLabel(month) }) : t("Added {count} times in {month}", { count: entries.length, month: monthLabel(month) })}
              </p>
            </div>
            <p key={total} className="num pop-in shrink-0 text-[24px] font-semibold tracking-tight text-primary">{formatINR(total)}</p>
          </div>

          {isLoading || !user ? (
            <div className="grid place-items-center py-12 text-muted-foreground"><Loader2 className="size-5 animate-spin" /></div>
          ) : isError ? (
            <div className="py-10 text-center text-[15px] text-muted-foreground">
              <p>{t("Couldn't load your income history.")}</p>
              <button type="button" onClick={() => refetch()} className="mt-3 h-10 cursor-pointer rounded-full bg-secondary px-5 text-[14px] font-medium text-foreground">{t("Try again")}</button>
            </div>
          ) : !days.length ? (
            <p className="py-10 text-center text-[15px] leading-relaxed text-muted-foreground">{t("No income added this month yet. Each amount you add will show here with its day.")}</p>
          ) : (
            <ol key={month} className="stagger relative mt-5">
              <span aria-hidden className="absolute bottom-6 start-[19px] top-3 w-0.5 rounded-full bg-primary/20" />
              {days.map((day) => (
                <li key={day.date} className="relative pb-5">
                  <div className="flex items-center gap-3">
                    <span className="z-10 grid w-10 shrink-0 place-items-center" aria-hidden>
                      <span className="size-3 rounded-full bg-primary ring-4 ring-background" />
                    </span>
                    <h3 className="text-[14px] font-semibold">{dayName(day.date)}</h3>
                    {day.rows.length > 1 && <span className="num ms-auto pe-3 text-[13px] font-medium text-muted-foreground">{t("Day total {amount}", { amount: formatINR(day.total) })}</span>}
                  </div>
                  <ul>
                    {day.rows.map((e) => {
                      const src = sourceOf(e.source);
                      const Icon = src?.icon ?? Wallet;
                      const open = openId === e.id;
                      const name = isOldTotal(e.id) && !e.source && !e.note ? (e.id === "old-total" ? t("Income") : t("Total changed")) : e.note || t(src?.label ?? "Income");
                      return (
                        <li key={e.id} className={cn("ms-10 mt-1.5 overflow-hidden rounded-[1.25rem] bg-card transition-shadow duration-300", freshId === e.id && "income-fresh", open && "shadow-[var(--shadow-card)]")}>
                          <button type="button" aria-expanded={open} onClick={() => setOpenId(open ? null : e.id)} className="flex min-h-16 w-full cursor-pointer items-center gap-3 px-3 py-2.5 text-start transition-colors active:bg-secondary/60">
                            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><Icon className="size-[18px]" /></span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[15.5px] font-medium">{name}</span>
                              <span className="num block text-[12.5px] text-muted-foreground">{t("Total became {amount}", { amount: formatINR(e.running) })}</span>
                            </span>
                            <span className={cn("num shrink-0 text-[16.5px] font-semibold tracking-tight", e.amount < 0 ? "text-destructive" : "text-primary")}>
                              {e.amount > 0 && "+"}{formatINR(e.amount)}
                            </span>
                            <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground/60 transition-transform duration-300", open && "rotate-180")} />
                          </button>
                          <div className={cn("grid transition-[grid-template-rows] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]", open ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}>
                            <div className="min-h-0 overflow-hidden" inert={!open}>
                              <div className="space-y-1 border-t border-foreground/[0.07] px-3 pb-3 pt-3 text-[13.5px] text-muted-foreground">
                                {src && e.note && <p>{t(src.label)}</p>}
                                <p>{t("Saved on {date}", { date: formatDate(new Date(e.at), { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) })}</p>
                                {e.was !== undefined && e.editedAt && (
                                  <p>{t("Changed from {amount} on {date}", { amount: formatINR(e.was), date: formatDate(new Date(e.editedAt), { day: "numeric", month: "short" }) })}</p>
                                )}
                                <div className="flex gap-2 pt-2">
                                  {e.amount > 0 && (
                                    <button type="button" onClick={() => startEdit(e)} className="inline-flex h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-full bg-secondary text-[14.5px] font-medium text-foreground transition-[scale] active:scale-[0.97]">
                                      <Pencil className="size-4" />
                                      {t("Edit")}
                                    </button>
                                  )}
                                  <button type="button" onClick={() => setDeleting(e)} className="inline-flex h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-full bg-destructive/10 text-[14.5px] font-medium text-destructive transition-[scale] active:scale-[0.97]">
                                    <Trash2 className="size-4" />
                                    {t("Delete")}
                                  </button>
                                </div>
                              </div>
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </li>
              ))}
            </ol>
          )}
        </section>
      </main>

      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && !remove.isPending && setDeleting(null)}>
        <AlertDialogContent className="rounded-[1.75rem] border-0">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-[19px] font-semibold tracking-tight">{t("Delete this income?")}</AlertDialogTitle>
            <AlertDialogDescription>
              {deleting && t("{month} income will change from {from} to {to}. Your expenses are not affected.", { month: monthLabel(month), from: formatINR(total), to: formatINR(total - deleting.amount) })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={remove.isPending} className="h-11 rounded-full border-0 bg-secondary shadow-none hover:bg-secondary/80">{t("Cancel")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={remove.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (deleting) remove.mutate(deleting.id);
              }}
              className="h-11 rounded-full bg-destructive text-white shadow-none hover:bg-destructive/90"
            >
              {remove.isPending ? t("Deleting...") : t("Delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
