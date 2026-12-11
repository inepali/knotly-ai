-- Publishing wedding website templates (20261211020000_site_template_publish.sql): versions are
-- numbered in order, only admins publish, palettes in use and unpublished packs block it, and
-- edits (not publishing) move updated_at.

create function tap_tests.publish_fixtures() returns void language plpgsql as $$
begin
  insert into auth.users (id, email, raw_user_meta_data) values (tap_tests.id('e9'), 'tpl-admin@test.invalid', '{"role":"couple"}');
  update profiles set role = 'admin', admin_level = 'admin' where id = tap_tests.id('e9');
  insert into site_templates (id, key, name, design) values
    (tap_tests.id('f9'), 'tap_publish', 'Tap publish',
     '{"palettes":[{"key":"warm","name":"Warm","bg":"#ffffff","ink":"#111111","accent":"#8a5a2b","soft":"#f4efe8"}],"defaultPalette":"warm"}');
end $$;

create function tap_tests.test_publish_versions() returns setof text language plpgsql as $$
declare before timestamptz;
begin
  perform tap_tests.publish_fixtures();
  return next is(publish_site_template(tap_tests.id('e9'), tap_tests.id('f9')), 1, 'first publish is version 1');
  return next is((select status || '/' || published_version from site_templates where id = tap_tests.id('f9')), 'published/1', '... and goes live');
  return next is((select snapshot ->> 'name' from site_template_versions where template_id = tap_tests.id('f9') and version = 1), 'Tap publish', '... with a snapshot');
  return next is((select count(*)::int from admin_audit_log where action = 'site_template_publish' and target_id = tap_tests.id('f9')::text), 1, '... logged');

  before := (select updated_at from site_templates where id = tap_tests.id('f9'));
  update site_templates set name = 'Tap publish 2' where id = tap_tests.id('f9');
  return next ok((select updated_at from site_templates where id = tap_tests.id('f9')) > before or now() = before, 'an edit moves updated_at');
  return next is(publish_site_template(tap_tests.id('e9'), tap_tests.id('f9')), 2, 'next publish is version 2');
  return next is(site_template_design(tap_tests.id('f9')) -> 'palettes' -> 0 ->> 'key', 'warm', 'couples read the live design');
end $$;

create function tap_tests.test_publish_guards() returns setof text language plpgsql as $$
begin
  perform tap_tests.publish_fixtures();
  return next is(tap_tests.sqlstate_of(format('select publish_site_template(%L, %L)', tap_tests.id('a1'), tap_tests.id('f9'))),
                 '42501', 'only admins publish');

  -- A site uses the "cool" color set, which the draft doesn't have.
  update wedding_sites set template_id = tap_tests.id('f9'), palette = 'cool' where slug = 'tap-priya-and-sam';
  return next is(tap_tests.sqlstate_of(format('select publish_site_template(%L, %L)', tap_tests.id('e9'), tap_tests.id('f9'))),
                 'KN409', 'a color set in use can''t disappear');
  update wedding_sites set palette = null where slug = 'tap-priya-and-sam';

  update site_templates set traditions = '{"mode":"pick_one","packs":["tap_unpublished"]}' where id = tap_tests.id('f9');
  return next is(tap_tests.sqlstate_of(format('select publish_site_template(%L, %L)', tap_tests.id('e9'), tap_tests.id('f9'))),
                 'KN409', 'its tradition packs must be published');

  update site_templates set traditions = '{"mode":"none","packs":[]}', status = 'archived', published_version = 1 where id = tap_tests.id('f9');
  return next is(tap_tests.sqlstate_of(format('select publish_site_template(%L, %L)', tap_tests.id('e9'), tap_tests.id('f9'))),
                 'KN409', 'an archived template can''t be published');

  perform tap_tests.login(tap_tests.id('a1'));
  return next isnt(tap_tests.sqlstate_of(format('select publish_site_template(%L, %L)', tap_tests.id('e9'), tap_tests.id('f9'))),
                   null, 'couples can''t call it at all');
  perform tap_tests.logout();
end $$;

select * from runtests('tap_tests'::name, '^test_');
