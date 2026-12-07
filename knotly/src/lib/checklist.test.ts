import { describe, it, expect } from "vitest";
import { addDays, assigneeKey, matchesWho, parseAssignee, groupTasks, isOverdue, progress, taskLink, timeframeFor, type ChecklistTask } from "./checklist";

const task = (o: Partial<ChecklistTask>): ChecklistTask => ({
  id: o.id ?? "t", title: "Task", dueDate: null, status: "open", category: null, templateId: null, templateHref: null,
  notes: null, assigneeId: null, assigneeGuestId: null, snoozedUntil: null, monthsBefore: null, subtasks: [], ...o,
});

describe("timeframeFor", () => {
  it("uses the starter task's months", () => {
    expect(timeframeFor(task({ monthsBefore: 14 }), null)).toBe("12+");
    expect(timeframeFor(task({ monthsBefore: 12 }), null)).toBe("12+");
    expect(timeframeFor(task({ monthsBefore: 11 }), null)).toBe("9-12");
    expect(timeframeFor(task({ monthsBefore: 1.5 }), null)).toBe("1-3");
    expect(timeframeFor(task({ monthsBefore: 1 }), null)).toBe("month");
    expect(timeframeFor(task({ monthsBefore: 0.25 }), null)).toBe("week");
    expect(timeframeFor(task({ monthsBefore: -1 }), null)).toBe("after");
  });
  it("works out the couple's own tasks from the due date", () => {
    expect(timeframeFor(task({ dueDate: "2027-05-01" }), "2027-10-01")).toBe("3-6");
    expect(timeframeFor(task({ dueDate: "2027-10-05" }), "2027-10-01")).toBe("after");
    expect(timeframeFor(task({ dueDate: "2027-05-01" }), null)).toBe("undated");
  });
});

describe("groupTasks", () => {
  it("orders groups and tasks, and drops empty groups", () => {
    const g = groupTasks([task({ id: "b", monthsBefore: 1, dueDate: "2027-09-01" }), task({ id: "a", monthsBefore: 12, dueDate: "2026-10-01" }), task({ id: "c", monthsBefore: 1, dueDate: "2027-08-30" })], null);
    expect(g.map((x) => x.key)).toEqual(["12+", "month"]);
    expect(g[1].tasks.map((t) => t.id)).toEqual(["c", "b"]);
  });
});

describe("progress and overdue", () => {
  it("ignores hidden tasks", () => {
    expect(progress([task({ status: "done" }), task({}), task({ status: "hidden" })])).toEqual({ done: 1, total: 2, percent: 50 });
  });
  it("is overdue only when open and past due", () => {
    expect(isOverdue(task({ dueDate: "2026-01-01" }), "2026-02-01")).toBe(true);
    expect(isOverdue(task({ dueDate: "2026-01-01", status: "done" }), "2026-02-01")).toBe(false);
  });
});

describe("taskLink", () => {
  it("links pages and vendor searches", () => {
    expect(taskLink(task({ templateId: 1, templateHref: "/client/dashboard/budget" }), null)).toEqual({ href: "/client/dashboard/budget", label: "Open Budget" });
    expect(taskLink(task({ templateId: 6, category: "photographer" }), "charlotte-nc")?.href).toBe("/wedding-vendors/charlotte-nc/photographer");
    expect(taskLink(task({ templateId: 6, category: "photographer" }), null)?.href).toBe("/wedding-vendors");
    expect(taskLink(task({}), "charlotte-nc")).toBeNull();
  });
});

it("adds days", () => expect(addDays("2026-12-30", 7)).toBe("2027-01-06"));

describe("assignees", () => {
  const g = task({ assigneeGuestId: "g1" });
  const m = task({ assigneeId: "u1" });
  it("keys and parses", () => {
    expect(assigneeKey(g)).toBe("g:g1");
    expect(assigneeKey(m)).toBe("m:u1");
    expect(assigneeKey(task({}))).toBe("");
    expect(parseAssignee("g:g1")).toEqual({ assigneeId: null, assigneeGuestId: "g1" });
    expect(parseAssignee("")).toEqual({ assigneeId: null, assigneeGuestId: null });
  });
  it("filters by person", () => {
    expect(matchesWho(g, "guests")).toBe(true);
    expect(matchesWho(m, "guests")).toBe(false);
    expect(matchesWho(g, "g:g1")).toBe(true);
    expect(matchesWho(task({}), "unassigned")).toBe(true);
    expect(matchesWho(g, "unassigned")).toBe(false);
  });
});
