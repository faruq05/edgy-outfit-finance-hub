// Admin-only guide text. Server-only: it is loaded by getGuideFn after an admin check,
// so the wording never ships in the browser bundle. Keep sentences short.
export interface GuideEntry {
  title: string;
  /** Name of the lucide icon shown next to the entry (mapped in GuidePage). */
  icon: string;
  /** Page to open from the guide, if the entry is a page. */
  to?: string;
  what: string;
  steps: string[];
  tip?: string;
}

// Plain-language help for every page and building block. Keep sentences short.
export const GUIDE_PAGES: GuideEntry[] = [
  {
    title: "Dashboard",
    icon: "LayoutDashboard",
    to: "/dashboard",
    what: "The home screen. It shows how the business is doing right now: what it is worth, how much cash you have, and who owes what.",
    steps: [
      "Tap any number card to jump to the page behind it.",
      "The line chart shows sales and profit for each month.",
      "The bar chart shows how much money sits in each account (bKash, bank, cash…).",
      "Low stock lists products that are almost sold out.",
      "Upcoming deadlines lists reminders and dues that are coming up or late (late ones are red).",
      "Quick add opens a blank form for a new order, expense, purchase or due in one tap.",
    ],
  },
  {
    title: "Orders",
    icon: "ShoppingBag",
    to: "/orders",
    what: "Every customer order. Only orders marked Delivered count as sales and profit.",
    steps: [
      "Press Add (or the N key) to record an order. Choosing a product fills in its price for you.",
      "The app works out the sale, product cost, profit and cash still to collect for each order.",
      "Tap the status pill (Delivered, Pending…) to change it without opening the form.",
      "Tap the Payment received pill to mark an order paid or unpaid.",
      "The receipt button makes a PDF receipt you can send to the customer.",
      "The app stops you selling more pieces than you have in stock.",
    ],
  },
  {
    title: "Customers",
    icon: "Contact",
    to: "/customers",
    what: "A list of your customers, built automatically from orders. You never type customers in by hand.",
    steps: [
      "Orders with the same phone number count as one customer.",
      "See how many orders each person made, how much they paid, and the profit they brought.",
      "Repeat customers are people with more than one delivered order.",
    ],
  },
  {
    title: "Products",
    icon: "Shirt",
    to: "/products",
    what: "Your product list with stock and break-even. Break-even means the product has earned back what you paid for it.",
    steps: [
      "Add each product once, with a selling price and (optionally) a SKU code and category.",
      "Stock = pieces bought − pieces delivered. Red stock means more was sold than bought, so a purchase is probably missing.",
      "Break-even status turns green once sales cover the total purchase cost.",
      "Profit after break-even does not include delivery, ads or other costs, so it is not your final profit.",
    ],
  },
  {
    title: "Purchases",
    icon: "PackagePlus",
    to: "/purchases",
    what: "Everything you buy: stock to sell, accessories (packets, tags…), and assets (machines, furniture…).",
    steps: [
      "Inventory purchases add stock to a product. Type a new name to create the product at the same time.",
      "Accessories and Assets are tracked separately because they are not sold.",
      "Pick which account paid, so the account balance stays right.",
    ],
  },
  {
    title: "Suppliers",
    icon: "Truck",
    to: "/suppliers",
    what: "The people and shops you buy from, with phone, email and address.",
    steps: ["Add a supplier once and keep their contact details in one place."],
  },
  {
    title: "Expenses",
    icon: "Receipt",
    to: "/expenses",
    what: "Money spent to run the business: rent, ads, salaries, bills and so on.",
    steps: [
      "Choose a category so reports can show where money goes. Categories are set in Settings.",
      "Choose which account paid, so balances stay right.",
      "Use the category chips to see one kind of expense, and the totals bar to see how much it adds up to.",
    ],
  },
  {
    title: "Cash & Accounts",
    icon: "Wallet",
    to: "/accounts",
    what: "Each place you keep money (cash box, bKash, bank…) and how much is in it now.",
    steps: [
      "Balance = starting balance + money in − money out + correction.",
      "Money in comes from paid orders, dues collected and owner money added.",
      "Money out comes from purchases, expenses, dues paid and withdrawals.",
      "If the real balance is different, enter the difference as a correction.",
    ],
  },
  {
    title: "Dues",
    icon: "HandCoins",
    to: "/dues",
    what: "Money people owe you (receivable) and money you owe others (payable).",
    steps: [
      "Add a due with the person, amount and a due date.",
      "When part is paid, press the money button and enter the amount. The balance goes down.",
      "A due is Settled when nothing is left to pay.",
      "Late dues show up in red on the dashboard.",
    ],
  },
  {
    title: "Reports",
    icon: "BarChart3",
    to: "/reports",
    what: "Monthly and yearly results: sales, profit, expenses by category and account balances.",
    steps: [
      "Pick a month or a year to see its numbers.",
      "Download as CSV (spreadsheet) or PDF.",
      "Save report keeps a copy in Report history so the numbers never change later.",
      "Reports are also saved automatically on the day set in Settings.",
    ],
  },
  {
    title: "Shareholders",
    icon: "Users",
    to: "/shareholders",
    what: "Who owns how much of the business, what the business is worth, and the value of one share.",
    steps: [
      "Business value = everything the business owns − everything it owes.",
      "Share issues, transfers and buybacks are recorded as transactions. Mistakes are fixed with a reversal, never deleted, so history stays honest.",
      "Capital entries are owner money put in or taken out without shares.",
      "Only admins can change share records.",
    ],
  },
  {
    title: "Calendar",
    icon: "CalendarDays",
    to: "/calendar",
    what: "Reminders for bills, payments, meetings and anything with a date.",
    steps: [
      "Add a reminder and choose if it repeats (monthly, yearly…).",
      "Tick it when done. Upcoming ones also appear on the dashboard.",
    ],
  },
  {
    title: "Documents",
    icon: "FileText",
    to: "/documents",
    what: "A safe place for files: invoices, receipts, agreements, photos.",
    steps: [
      "Upload a file and give it a category. You can link it to an order or purchase.",
      "Preview or download any time. Only admins can delete files.",
    ],
  },
  {
    title: "Excel Import",
    icon: "Upload",
    to: "/import",
    what: "Bring records from your old Excel tracker into the app.",
    steps: [
      "Choose the workbook. The app shows a preview first and changes nothing yet.",
      "Check the preview, then save. Rows it cannot read are skipped and counted.",
      "Imports by staff leave out the Settings, Wallets, Shareholders and Capital log sheets and never overwrite saved expenses or accessory and asset purchases. Import as an admin to update those.",
    ],
  },
  {
    title: "Activity log (admin)",
    icon: "History",
    to: "/activity",
    what: "A diary of who added, changed or deleted what, and when.",
    steps: ["Use it to check a change or find out what happened to a record."],
  },
  {
    title: "Settings",
    icon: "Settings",
    to: "/settings",
    what: "The setup of the app.",
    steps: [
      "Business: the tracker start month, reminder notice and the automatic report schedule.",
      "Wallets are managed in Cash & Accounts (cash, bKash, bank…).",
      "Expense categories: the list you pick from when adding an expense.",
      "Team: invite people by email and choose admin or staff.",
      "Guide: this page. Only admins see it.",
    ],
  },
];

export const GUIDE_BLOCKS: GuideEntry[] = [
  {
    title: "Cards or table",
    icon: "LayoutGrid",
    what: "Every list can be shown as cards (easy to read, good on phones) or as a table (good for comparing many rows).",
    steps: [
      "Use the two small buttons next to CSV at the top right of a list.",
      "The app remembers your choice for each page.",
    ],
  },
  {
    title: "Record panel",
    icon: "BookOpen",
    what: "Tap any row or card to open a side panel with all the details of that record.",
    steps: [
      "Calculated figures (like profit) are shown at the top.",
      "Edit, Delete and extra buttons (receipt, record payment) are at the bottom.",
    ],
  },
  {
    title: "Status pills",
    icon: "ShoppingBag",
    what: "Small coloured labels. Green means good or done, amber means waiting, red means a problem (returned, cancelled, late).",
    steps: [
      "Pills with a small arrow can be tapped to change the value.",
      "Yes/No pills like Payment received flip with one tap.",
      "The page still checks the change, for example stock limits.",
    ],
  },
  {
    title: "Search, filters and dates",
    icon: "Search",
    what: "Find records fast.",
    steps: [
      "Type in the search box to look through every field. Press / to jump to it.",
      "Filter chips (like Delivered 12 or Pending 3) show one group and how many it has.",
      "Date chips pick This month, Last 30 days or This year. Or type your own from and to dates.",
      "Clear filters puts everything back.",
    ],
  },
  {
    title: "Totals bar",
    icon: "BarChart3",
    what: "The small boxes above a list add up the records you are looking at, such as total sales or total spent.",
    steps: [
      'They update as you search or filter, so you can answer questions like "how much did ads cost this month?"',
    ],
  },
  {
    title: "Selecting many records",
    icon: "LayoutGrid",
    what: "Tick boxes let you act on several records at once.",
    steps: [
      "Tick rows or cards, then change a field (like status) for all of them, or delete them together.",
      "Deleting always asks you to confirm first.",
    ],
  },
  {
    title: "Search everything",
    icon: "Search",
    what: "The search bar at the very top looks through orders, products, customers and more at once.",
    steps: ["Pick a result to open that page with the record already found."],
  },
  {
    title: "CSV download",
    icon: "FileText",
    what: "Saves the records you see as a spreadsheet file that opens in Excel or Google Sheets.",
    steps: ["Filter first if you only want some records. Hidden columns are included in the file."],
  },
  {
    title: "Keyboard shortcuts",
    icon: "Keyboard",
    what: "Quicker ways to work on a computer.",
    steps: [
      "N: add a new record on the current page.",
      "/: jump to the search box.",
      "Enter: save an open form.",
      "Esc: close a form or panel.",
    ],
  },
  {
    title: "Admin and staff",
    icon: "Users",
    what: "There are two kinds of team members.",
    steps: [
      "Admins can do everything, including team invites, share records, deleting documents, the activity log and this guide.",
      "Staff can add and edit orders, products, stock purchases and dues.",
      "Staff can add expenses and accessory or asset purchases, but only admins can change one after it is saved. Staff can still archive old purchases.",
      "Anything staff save with money going out must name the wallet in Paid from, so cash and business value stay in step.",
      "Only admins can change business settings, wallets, shareholders and capital entries. A staff Excel import skips those sheets.",
      "A person gets access only when an admin creates their account and picks their role. The role is set on the server by an admin, never by the person signing in.",
      "To sign in, open the site, press Sign in and type your email and password. Nobody can sign themselves up and no emails are sent.",
      "Admins add people in Settings, Team: choose the role, type their email and a password, press Create account, then copy the message or open WhatsApp to send them the email and password.",
      "A forgotten password is fixed in the same place with Reset a password. Everyone can change their own password with the key icon at the top.",
    ],
  },
];
