-- Tasks & Checklist follow-up: pin search_path on the two pure helpers (advisor 0011), and tick
-- "Book a…" tasks for vendors already booked on the Budget page before the checklist existed.
alter function checklist_due(date, numeric) set search_path = '';
alter function checklist_book_title(text, text) set search_path = '';

select checklist_complete_category(project_id, category)
  from budget_items where coalesce(booked, 0) > 0;
select checklist_complete_category(project_id, category)
  from project_needs where status = 'booked';
