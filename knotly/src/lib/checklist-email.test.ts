import { describe, it, expect } from "vitest";
import { taskReminderEmail } from "./checklist-email";

describe("taskReminderEmail", () => {
  const base = { to: "a@b.com", name: "Priya Shah", today: "2027-03-10", link: "https://knotly.net/client/dashboard/checklist" };
  it("leads with overdue tasks in the subject", () => {
    const e = taskReminderEmail({ ...base, tasks: [{ title: "Book a florist", due: "2027-03-01", mine: true }, { title: "Order invitations", due: "2027-03-15", mine: false, helper: "Sam Lee" }] });
    expect(e.subject).toBe("1 wedding task is overdue");
    expect(e.text).toContain("Hi Priya,");
    expect(e.text).toContain("Book a florist (overdue, was due Mar 1) · yours");
    expect(e.text).toContain("Order invitations (due Mar 15) · for Sam Lee");
  });
  it("caps the list and escapes titles", () => {
    const tasks = Array.from({ length: 12 }, (_, i) => ({ title: `<b>Task ${i}</b>`, due: "2027-03-20", mine: false }));
    const e = taskReminderEmail({ ...base, name: null, tasks });
    expect(e.subject).toBe("12 wedding tasks coming up");
    expect(e.text).toContain("…and 2 more.");
    expect(e.html).not.toContain("<b>Task");
  });
});
