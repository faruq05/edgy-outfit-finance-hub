import { FileText } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useFinance } from "@/lib/data";
import { productLedger } from "@/lib/breakeven";
import { exportPDF } from "@/lib/export";

/** Product-wise break-even report as a PDF, using the same figures as the Products page. */
export function BreakEvenReportButton() {
  const { data } = useFinance();
  return (
    <div className="flex items-center gap-3">
      <Button
        variant="secondary"
        size="sm"
        disabled={!data}
        onClick={() => {
          if (!data) return;
          const rows = productLedger(data).map((l) => [
            l.product.name, l.product.sku ?? "", l.product.category ?? "", l.purchaseQty, l.purchaseCost, l.soldQty, l.salesAmount,
            l.remainingStock, l.remainingStockCost, l.recovery, l.breakEvenRemaining, l.status, l.profit,
          ]);
          void exportPDF("Product break-even report", [
            {
              heading: "Purchase-cost recovery by product",
              headers: ["Product", "SKU", "Category", "Bought", "Purchase cost", "Sold", "Sales", "In stock", "Stock cost", "Recovered", "Still to recover", "Status", "Profit after break-even"],
              rows,
            },
          ]).catch((e: Error) => toast.error(`PDF export failed: ${e.message}`));
        }}
      >
        <FileText className="size-4" /> Break-even PDF
      </Button>
      <span className="text-xs text-muted-foreground">Profit here is sales above purchase cost, before delivery, packaging, ads and other expenses.</span>
    </div>
  );
}
