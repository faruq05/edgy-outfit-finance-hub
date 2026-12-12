import { useQueryClient } from "@tanstack/react-query";
import { Banknote, Receipt } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { downloadReceipt } from "@/lib/receipt";
import type { Order } from "@/lib/finance";

/** Adds a part payment to a due by raising its settled amount, never beyond the amount owed. */
export function DuePayButton({ row }: { row: Record<string, unknown> & { id: string } }) {
  const qc = useQueryClient();
  const amount = Number(row["amount"] ?? 0);
  const settled = Number(row["settled"] ?? 0);
  const left = amount - settled;
  if (left <= 0) return null;
  return (
    <Button
      size="icon"
      variant="ghost"
      aria-label="Record payment"
      title="Record a payment"
      onClick={async () => {
        const input = window.prompt(`Payment received or made (৳). Remaining: ${left}`, String(left));
        if (input === null) return;
        const pay = Number(input);
        if (!Number.isFinite(pay) || pay <= 0) return void toast.error("Enter an amount greater than zero.");
        if (pay > left) return void toast.error(`That is more than the remaining ${left}.`);
        const { error } = await supabase.from("dues").update({ settled: settled + pay }).eq("id", row.id);
        if (error) return void toast.error(error.message);
        await qc.invalidateQueries({ queryKey: ["table"] });
        toast.success("Payment recorded");
      }}
    >
      <Banknote className="size-4" />
    </Button>
  );
}

export function ReceiptButton({ row }: { row: Record<string, unknown> & { id: string } }) {
  return (
    <Button
      size="icon"
      variant="ghost"
      aria-label="Download receipt"
      title="Download customer receipt (PDF)"
      onClick={() => void downloadReceipt(row as unknown as Order).catch((e: Error) => toast.error(`Receipt failed: ${e.message}`))}
    >
      <Receipt className="size-4" />
    </Button>
  );
}
