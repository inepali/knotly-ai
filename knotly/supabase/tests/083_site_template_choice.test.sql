-- Couples choosing a website template (20261211080000_site_template_choice.sql): a published
-- template only, a color set it really has, and the old theme mapping never overrides a choice.

create function tap_tests.choice_fixtures() returns void language plpgsql as $$
begin
  insert into site_templates (id, key, name, design, status, published_version) values
    (tap_tests.id('d7'), 'tap_live', 'Tap live', '{"palettes":[{"key":"warm"}]}', 'published', 1),
    (tap_tests.id('d8'), 'tap_draft2', 'Tap draft', '{"palettes":[]}', 'draft', null);
  insert into site_template_versions (template_id, version, snapshot) values
    (tap_tests.id('d7'), 1, '{"design":{"palettes":[{"key":"warm"},{"key":"cool"}]}}');
end $$;

create function tap_tests.test_template_choice() returns setof text language plpgsql as $$
begin
  perform tap_tests.choice_fixtures();
  -- The trigger rules apply to every writer; couples' own access is covered by 010_couple_owned.
  update wedding_sites set template_id = tap_tests.id('d7'), palette = 'cool' where slug = 'tap-priya-and-sam';
  return next is((select template_id::text || '/' || palette from wedding_sites where slug = 'tap-priya-and-sam'),
                 tap_tests.id('d7')::text || '/cool', 'a couple can pick a published template and one of its color sets');

  update wedding_sites set palette = 'neon' where slug = 'tap-priya-and-sam';
  return next is((select palette from wedding_sites where slug = 'tap-priya-and-sam'), null, 'a color set the design doesn''t have falls back to the default');

  return next is(tap_tests.sqlstate_of(format('update wedding_sites set template_id = %L where slug = %L', tap_tests.id('d8'), 'tap-priya-and-sam')),
                 'KN422', 'a draft template can''t be picked');

  update wedding_sites set theme = 'garden', template_id = tap_tests.id('d7') where slug = 'tap-priya-and-sam';
  return next is((select template_id from wedding_sites where slug = 'tap-priya-and-sam'), tap_tests.id('d7'),
                 'a theme sent with a template choice doesn''t override it');

  update wedding_sites set theme = 'blush' where slug = 'tap-priya-and-sam';
  return next is((select template_id from wedding_sites where slug = 'tap-priya-and-sam'), tap_tests.id('d7'),
                 'changing only the theme doesn''t undo a picked design');

  -- A site still following its theme (older clients send only the theme).
  update wedding_sites set theme = 'garden', template_id = (select id from site_templates where key = 'garden') where slug = 'tap-priya-and-sam';
  update wedding_sites set theme = 'midnight' where slug = 'tap-priya-and-sam';
  return next is((select t.key from wedding_sites s join site_templates t on t.id = s.template_id where s.slug = 'tap-priya-and-sam'),
                 'midnight', 'a theme alone (older clients) still maps to its template');
end $$;

create function tap_tests.test_choice_on_insert() returns setof text language plpgsql as $$
begin
  perform tap_tests.choice_fixtures();
  delete from wedding_sites where slug = 'tap-priya-and-sam';
  insert into wedding_sites (project_id, slug, template_id, palette) values (tap_tests.id('b1'), 'tap-new-site', tap_tests.id('d7'), 'warm');
  return next is((select template_id from wedding_sites where slug = 'tap-new-site'), tap_tests.id('d7'),
                 'a new site keeps the chosen template (not reset to Classic)');
end $$;

create function tap_tests.test_keep_archived() returns setof text language plpgsql as $$
begin
  perform tap_tests.choice_fixtures();
  update wedding_sites set template_id = tap_tests.id('d7') where slug = 'tap-priya-and-sam';
  update site_templates set status = 'archived' where id = tap_tests.id('d7');
  return next is(tap_tests.sqlstate_of(format('update wedding_sites set palette = %L, template_id = %L where slug = %L', 'warm', tap_tests.id('d7'), 'tap-priya-and-sam')),
                 null, 'a site can keep an archived template it already has');
end $$;

select * from runtests('tap_tests'::name, '^test_');
