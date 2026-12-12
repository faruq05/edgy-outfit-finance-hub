// Archiving moves old records out of the everyday lists. Archived records still count in every total
// (cash, profit, stock, break-even); they are only hidden from the working lists.
export const ARCHIVE_AFTER_DAYS = 30;

const DAY = 86400000;

/** Last record date that may be archived today: records must be more than a month old. */
export function archiveCutoff(today = new Date()): string {
  return new Date(today.getTime() - ARCHIVE_AFTER_DAYS * DAY).toISOString().slice(0, 10);
}

/** Why a record cannot be archived yet, or null when it can. Mirrors the database rule. */
export function archiveBlockReason(record: { date: string | null | undefined; status?: string | null | undefined; archived_at?: string | null | undefined }, today = new Date()): string | null {
  if (record.archived_at) return "Already archived.";
  if (!record.date) return "The record has no date.";
  if (record.status === "Pending") return "Pending orders cannot be archived. Deliver, return or cancel them first.";
  if (record.date > archiveCutoff(today)) return `Records can be archived once they are more than ${ARCHIVE_AFTER_DAYS} days old.`;
  return null;
}
