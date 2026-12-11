-- Wedding website templates (20261210170000_site_templates.sql): seeded legacy templates, who can
-- read what, insert-only versions, and wedding_sites.template_id following the theme.
-- Fixtures: _setup.sql creates couple A's site 'tap-priya-and-sam' with the default theme.

create function tap_tests.template_fixtures() returns void language plpgsql as $$
begin
  insert into site_templates (id, key, name, design, status) values
    (tap_tests.id('f1'), 'tap_draft', 'Draft one', '{"palettes":[]}', 'draft');
  insert into tradition_packs (key, name, status) values ('tap_pack', 'Tap pack', 'draft');
  insert into tradition_pack_items (pack_key, kind, item_key, title) values ('tap_pack', 'event', 'mehndi', 'Mehndi');
end $$;

create function tap_tests.test_seeded_templates() returns setof text language plpgsql as $$
begin
  return next is((select count(*)::int from site_templates
                   where key in ('classic', 'garden', 'modern', 'blush', 'midnight') and status = 'published' and published_version = 1),
                 5, 'the five legacy themes are published templates');
  return next is((select count(*)::int from site_template_versions v join site_templates t on t.id = v.template_id
                   where t.key in ('classic', 'garden', 'modern', 'blush', 'midnight') and v.version = 1),
                 5, '... each with a version 1 snapshot');
  return next is((select site_template_design(id) -> 'palettes' -> 0 ->> 'bg' from site_templates where key = 'midnight'),
                 '#14182b', 'site_template_design returns the published colors');
  return next is((select t.key from wedding_sites s join site_templates t on t.id = s.template_id where s.slug = 'tap-priya-and-sam'),
                 'classic', 'a new site points at its theme''s template');
end $$;

create function tap_tests.test_theme_sync() returns setof text language plpgsql as $$
begin
  update wedding_sites set theme = 'midnight', palette = 'x' where slug = 'tap-priya-and-sam';
  return next is((select t.key from wedding_sites s join site_templates t on t.id = s.template_id where s.slug = 'tap-priya-and-sam'),
                 'midnight', 'changing the theme moves template_id with it');
  return next is((select palette from wedding_sites where slug = 'tap-priya-and-sam'), null, '... and resets the palette');
end $$;

create function tap_tests.test_template_visibility() returns setof text language plpgsql as $$
begin
  perform tap_tests.template_fixtures();

  perform tap_tests.login_anon();
  return next is((select count(*)::int from site_templates where key = 'classic'), 1, 'anyone can read published templates');
  return next is((select count(*)::int from site_templates where key = 'tap_draft'), 0, 'drafts are hidden');
  return next is((select count(*)::int from tradition_pack_items where pack_key = 'tap_pack'), 0, 'unpublished pack items are hidden');
  return next is((select site_template_design(tap_tests.id('f1'))), null, 'no design for a never-published template');
  perform tap_tests.logout();

  perform tap_tests.login(tap_tests.id('a1'));
  -- No update policy: the update matches no rows, so the name must stay the same.
  update site_templates set name = 'Hacked' where key = 'classic';
  return next is((select name from site_templates where key = 'classic'), 'Classic', '... the name is unchanged');
  return next is(tap_tests.sqlstate_of('insert into site_templates (key, name, design) values (''tap_x'', ''X'', ''{}'')'), '42501',
                 'couples can''t create templates');
  perform tap_tests.logout();
end $$;

create function tap_tests.test_versions_insert_only() returns setof text language plpgsql as $$
begin
  return next is(tap_tests.sqlstate_of(format(
                   'update site_template_versions set snapshot = ''{}'' where template_id = %L',
                   (select id from site_templates where key = 'classic'))),
                 'KN422', 'published snapshots can''t be edited');
end $$;

create function tap_tests.test_pack_publish_needs_review() returns setof text language plpgsql as $$
begin
  perform tap_tests.template_fixtures();
  return next is(tap_tests.sqlstate_of('update tradition_packs set status = ''published'' where key = ''tap_pack'''),
                 '23514', 'a pack can''t be published without a reviewer');
  -- Since 20261211040000 couples read a pack's reviewed snapshot, never the working items.
  update tradition_packs set status = 'published', reviewed_by_name = 'Reviewer', reviewed_at = now(),
         published_snapshot = '{"name":"Tap pack","items":[]}' where key = 'tap_pack';
  perform tap_tests.login_anon();
  return next is((select count(*)::int from tradition_packs where key = 'tap_pack'), 1, 'a pack with live content is readable');
  return next is((select count(*)::int from tradition_pack_items where pack_key = 'tap_pack'), 0, '... its working items are not');
  perform tap_tests.logout();
end $$;

select * from runtests('tap_tests'::name, '^test_');
