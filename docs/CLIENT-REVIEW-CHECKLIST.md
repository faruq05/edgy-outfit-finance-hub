# Client meeting (video of 18 Dec 2026, 44 min): requirements checklist

Source: the Bangla meeting video, transcribed automatically (Whisper large-v3). The transcript is rough, so the
Bangla quotes below are the machine transcript, trimmed to the key phrase, and may have spelling errors. Timestamps are mm:ss.
Status key: BUILT (already in main), PARTIAL, MISSING, UPDATE (change or reduce what exists).
"This PR" = done in the branch opened from this thread.

| # | Time | Requirement (English) | Client wording (Bangla, as heard) | Status in repo | This PR |
|---|------|-----------------------|-----------------------------------|----------------|---------|
| 1 | 00:21-00:40 | Purchase has an Old / New choice. New stock uses cash. Old stock (already owned) is added to inventory but never touches cash or expenses. | "ওল্ড এবং নিয়... ওল্ড হলে ক্যাশ এফেক্ট পড়বে না" (05:55) | PARTIAL. Only through Products opening qty or the Adjust stock dialog; the purchase forms have no Old/New choice. | Done: Old/New on inventory, accessories and asset purchases |
| 2 | 01:34-02:04 | Total inventory updates automatically after a purchase. | "টোটাল ইনভেন্টরি অটোমেটিক" | BUILT (stock and value from ledger) | - |
| 3 | 03:57-04:46 | Enter per-unit cost OR total cost; the rest calculates. Old and new stock of the same product merge at average cost. | "পার ইউনিট কস্ট... অথবা টোটাল... average cost" | BUILT (weighted average) | - |
| 4 | 05:06 | Remove the fixed selling price from Products; online prices are not fixed. | "ফিক্সড প্রাইস না... এ অপশনটা বাদ" | UPDATE. Products still show a selling price field and the order picker prefills it. | Done: removed |
| 5 | 05:15-05:55 | Low stock status on products, with a minimum level you set. | "স্ট্যাটাস... লো স্টক" | PARTIAL. Low stock is a fixed number (3 and 5 in different places). | Done: per-product level and a default in Settings |
| 6 | 06:29-08:38 | Accessories have their own screen and fields, separate from products. Same Old/New idea. | "এক্সেসরিজ... আলাদা ইন্টারফেস" | BUILT (Accessories page) | Old/New added (#1) |
| 7 | 07:37-08:17 | Add Asset: Old/New, name, category, cost, when and from whom bought, paid from which wallet. | "add asset এ গেলে old এবং new... কোন wallet থেকে pay" | PARTIAL. The asset form hides the Old/New flag. | Done: Old/New shown |
| 8 | 08:30 | Order status: delivered, return, cancel. | "ডেলিভার্ড, রিটার্ন, ক্যান্সেল" | BUILT | - |
| 9 | 09:08-09:55 | Order profit = selling price + delivery charge collected, minus courier, design, DTF, heat press and product cost. | "সেলিং প্রাইস + ডেলিভারি চার্জ... মাইনাস কুরিয়ার, ডিজাইন, ডিটিএফ, হিট প্রেস, প্রোডাক্ট কস্ট" | BUILT (net profit on every order) | - |
| 10 | 10:00-11:55 | Product selling price is typed per order, not taken from Products. | "সেলিং প্রাইস... অর্ডারেই" | UPDATE (follows #4) | Done |
| 11 | 11:07-16:43 | Accessory chosen on the order (zipper poly, courier poly) loads its cost price from Purchases; the cost shows only in costing. | "জিপার পলি... কস্ট প্রাইস অটো" | BUILT (packaging picked from Supplies) | - |
| 12 | 15:28-15:54 | Order product picker: type 2-3 letters, suggestions appear. | "দুই তিন নাম লেখার পরে সাজেস্ট" | BUILT | - |
| 13 | 17:35-22:42 | Order form: no design cost and no printing/DTF cost input, because they exist elsewhere (DTF used, stock cost). | "ডিজাইন কস্ট আসবে না, প্রিন্টিং ডিটিএফ কস্ট এটাও আসবে না" (21:04) | UPDATE. Design cost input is still on the order form. | Done: input removed (old values stay and still count) |
| 14 | 20:00-21:00 | Income = product sales + delivery charge collected. Cost = product cost, accessories, courier, DTF. | "ডেলিভারি চার্জ collected from customer এটা income" | BUILT | - |
| 15 | 22:37-23:05 | Order breakdown in three parts: Product, Accessories, DTF (COGS) versus selling expenses. | "প্রোডাক্ট, এক্সেসরিজ এন্ড ডিটিএফ... COGS" | PARTIAL. Preview lumps packaging and DTF in one line. | Not in this PR (needs the profit SQL function changed). Listed below. |
| 16 | 24:32-24:38 | Commission: named people (4-5), tied to orders. | "কমিশন... পার্সন... চার-পাঁচ জন" | BUILT (Commission, person on order) | - |
| 17 | 25:46-26:34 | Assets lose value; the asset needs an active/inactive status. | "অ্যাসেটটা একটিভ না ইনঅ্যাকটিভ" | PARTIAL. Status is active / disposed only. | Done: Inactive added |
| 18 | 28:00-28:37 | Products get an Active/Inactive status instead of deleting. | "ডিলিট না করে ইনঅ্যাকটিভ" | MISSING (Products "active" is only stock above zero) | Done |
| 19 | 28:37 | Expenses pick a category from a list. | "এক্সপেন্স... ক্যাটাগরি সিলেক্ট" | BUILT (expense_categories) | - |
| 20 | 29:12-30:04 | Opening balance per wallet; total cash is the sum of wallets. | "ওপেনিং ব্যালেন্স... টোটাল ক্যাশ" | BUILT (starting balance on Wallets) | - |
| 21 | 30:34-35:12 | Advance payments, receivables, loan received (adds cash and a liability), settle with an amount. | "সেটল বাটন... কত টাকা সেটল হয়েছে" | BUILT (Receivables and Payables, Pay button) | - |
| 22 | 36:12 | Commission earned per person. | "টোটাল আর্ন কমিশন" | BUILT | - |
| 23 | 37:14-38:34 | Shareholders: ownership %, investment; valuation = assets (fixed + inventory) minus liabilities. | "shareholders, investment and valuation... টোটাল অ্যাসেট মাইনাস লায়াবিলিটি" | BUILT | - |
| 24 | 39:46-40:30 | Reports: cleaner income/expense layout with gross and net profit. | "এক্সপেন্স, গ্রস প্রফিট, নেট প্রফিট" | BUILT (Reports) | - |
| 25 | 41:34 | Settings: wallets, expense categories, default low stock. | "সেটিংসে ওয়ালেট, এক্সপেন্স ক্যাটাগরি, ডিফল্ট লো স্টক" | PARTIAL (no low stock default) | Done (#5) |

Not covered: 02:17-03:24 (opening balance wording), 17:11 and 31:04-34:00 are mostly repeated explanations; no extra requirements found there.
Left for later (needs Omor): item 15 (split COGS into Product / Accessories / DTF in the profit view).
