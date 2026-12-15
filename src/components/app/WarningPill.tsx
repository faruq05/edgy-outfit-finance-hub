import { useState } from "react";
import { Info } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/** Plain-language warnings shown before a person saves or deletes. Wording comes from the owner's brief. */
export const WARNINGS = {
  credit: {
    pill: "Added to dues",
    text: "This purchase will automatically be added to your supplier dues. You don't need to add it again in the Dues section.",
  },
  assetRegister: {
    pill: "Record purchase first",
    text: "Adding an asset here only saves its details. To record a new asset purchase, add it through the Purchases section first.",
  },
  customerPayment: {
    pill: "Already counted as sales",
    text: "This order is already recorded as a sale. Adding a payment will only reduce the customer's outstanding balance. It won't create another sale.",
  },
  transfer: {
    pill: "Not new income",
    text: "Moving money between your own accounts is not new income or an expense. It only changes where your money is kept.",
  },
  commissionWithdrawal: {
    pill: "Already recorded",
    text: "This commission has already been counted as an expense. Recording the withdrawal won't create another expense.",
  },
  inventory: {
    pill: "Avoid duplicate stock",
    text: "If you've already recorded this stock purchase, don't enter it again. Doing so may increase your stock and purchase value twice.",
  },
  deleting: {
    pill: "Be careful before deleting",
    text: "Deleting a financial record can affect your reports and account balances. If something is wrong, use the correction or reversal option instead.",
  },
  checkBeforeSaving: {
    pill: "Check before saving",
    text: "Please check the details before saving. This action may affect your stock, payments, expenses, or financial reports.",
  },
} as const;

export type WarningKind = keyof typeof WARNINGS;

/** A small pill; hover or click shows the plain-language explanation. */
export function WarningPill({ kind }: { kind: WarningKind }) {
  const w = WARNINGS[kind];
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="inline-flex items-center gap-1 rounded-full border border-amber-300/60 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-900 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200"
          onMouseEnter={() => setOpen(true)}
          onMouseLeave={() => setOpen(false)}
          onClick={() => setOpen((o) => !o)}
        >
          <Info className="h-3 w-3" aria-hidden />
          {w.pill}
        </button>
      </PopoverTrigger>
      <PopoverContent className="max-w-xs text-sm leading-relaxed" onOpenAutoFocus={(e) => e.preventDefault()}>
        {w.text}
      </PopoverContent>
    </Popover>
  );
}

/** Row of pills under a page title. */
export function WarningPills({ kinds }: { kinds?: WarningKind[] | undefined }) {
  if (!kinds?.length) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {kinds.map((k) => (
        <WarningPill key={k} kind={k} />
      ))}
    </div>
  );
}
