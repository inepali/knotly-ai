-- Wedding website templates, step 6 (wedding-site-templates-admin-spec.md): launch content.
-- Seeds the five tradition packs (hindu, sikh, gujarati, chinese, western) as IN REVIEW and the
-- three launch templates (Gathbandhan, Red Thread, Two Strands) as DRAFTS, so knotly.net and
-- production start the same. Nothing here goes live by itself:
--   * each pack needs a reviewer from that tradition (Admin → Tradition packs → Mark reviewed);
--   * each template needs a preview image and its motif uploaded, then Publish.
-- Re-running is safe (on conflict do nothing), and admin edits are never overwritten.
-- Additive only.

-- 1. Tradition packs ----------------------------------------------------------------------------

insert into tradition_packs (key, name, description, status) values
  ('hindu', 'Hindu (North Indian)', $q$Mehndi, Haldi, Sangeet, Baraat, the ceremony around the sacred fire, and the reception.$q$, 'in_review'),
  ('sikh', 'Sikh', $q$Mehndi, Sangeet, the Milni, the Anand Karaj in the gurdwara, and the reception.$q$, 'in_review'),
  ('gujarati', 'Gujarati', $q$Mehndi, Pithi, Garba and Raas, the ceremony, and the reception.$q$, 'in_review'),
  ('chinese', 'Chinese', $q$Door games, the tea ceremony and the wedding banquet.$q$, 'in_review'),
  ('western', 'Western', $q$Rehearsal dinner, ceremony and reception. A base for Christian, civil and interfaith weddings.$q$, 'in_review')
on conflict (key) do nothing;

-- kind, item_key, title, body, dress code, default visibility, vendor categories, sort
insert into tradition_pack_items (pack_key, kind, item_key, title, body, dress_code, default_visibility, vendor_categories, sort) values
  -- Hindu (North Indian)
  ('hindu', 'event', 'mehndi', 'Mehndi',
   $q$Henna designs are drawn on the bride's hands and feet while family and friends share music, snacks and plenty of laughter. Many guests get a small design too.$q$,
   $q$Bright, festive colors; green and yellow are popular$q$, 'invited', '{photographer,caterer}', 0),
  ('hindu', 'event', 'haldi', 'Haldi',
   $q$Family members gently apply a paste of turmeric to the couple, a blessing for good luck and a glow before the wedding. It can get a little messy, in the best way.$q$,
   $q$Yellow, and clothes you don't mind getting stained$q$, 'invited', '{photographer}', 10),
  ('hindu', 'event', 'sangeet', 'Sangeet',
   $q$An evening of music and dancing. Both families often prepare performances for the couple, and everyone is welcome on the dance floor.$q$,
   $q$Festive Indian wear or cocktail attire$q$, 'everyone', '{dj,live_band,mc,caterer,photographer,videographer}', 20),
  ('hindu', 'event', 'baraat', 'Baraat',
   $q$The groom's joyful procession to the ceremony, with music, dancing and sometimes a horse or a decorated car. Guests from the groom's side lead the way, and everyone is welcome to join in.$q$,
   $q$Indian festive or formal wear$q$, 'everyone', '{dj,transportation,photographer,videographer}', 30),
  ('hindu', 'event', 'ceremony', 'Wedding ceremony (Vivaah)',
   $q$The couple marry around a sacred fire, led by a priest. Look out for the exchange of garlands, the tying of the knot and the seven steps around the fire.$q$,
   $q$Indian formal or formal wear; many guests avoid all-white and all-black$q$, 'everyone', '{wedding_officiant,florist,event_rental,photographer,videographer}', 40),
  ('hindu', 'event', 'reception', 'Reception',
   $q$Dinner, toasts and dancing to celebrate the newly married couple.$q$,
   $q$Formal or Indian formal wear$q$, 'everyone', '{caterer,dj,baker,photographer,videographer}', 50),
  ('hindu', 'explainer', 'jaimala', 'Jaimala',
   $q$The couple exchange garlands of flowers, welcoming each other as partners. Friends sometimes lift the couple up to make the exchange playfully harder.$q$, null, 'everyone', '{}', 0),
  ('hindu', 'explainer', 'gathbandhan', 'Gathbandhan',
   $q$A knot is tied between the couple's garments, often the bride's scarf and the groom's sash, as a sign of the bond between two people and two families.$q$, null, 'everyone', '{}', 10),
  ('hindu', 'explainer', 'saat_phere', 'Saat phere',
   $q$The couple walk around the sacred fire seven times. With each round they make a promise to each other, for care, strength, family and lifelong friendship.$q$, null, 'everyone', '{}', 20),
  ('hindu', 'explainer', 'vidaai', 'Vidaai',
   $q$At the end of the wedding, the bride's family say a heartfelt goodbye as she leaves with her new spouse. It's often an emotional moment.$q$, null, 'everyone', '{}', 30),
  ('hindu', 'faq', 'what_to_wear', 'What should I wear?',
   $q$Bright colors are welcome! Each event has its own dress code on the schedule. Many guests avoid wearing all-white or all-black, and red is often worn by the bride.$q$, null, 'everyone', '{}', 0),
  ('hindu', 'faq', 'ceremony_length', 'How long is the ceremony?',
   $q$Many Hindu ceremonies last one to two hours. It's fine to step out quietly if you need to.$q$, null, 'everyone', '{}', 10),
  ('hindu', 'faq', 'food', 'What food will be served?',
   $q$Many Indian weddings serve vegetarian food, and some don't serve alcohol. The couple will share the details for each event.$q$, null, 'everyone', '{}', 20),

  -- Sikh
  ('sikh', 'event', 'mehndi', 'Mehndi',
   $q$Henna designs are drawn on the bride's hands and feet while family and friends share music, food and laughter.$q$,
   $q$Bright, festive colors$q$, 'invited', '{photographer,caterer}', 0),
  ('sikh', 'event', 'sangeet', 'Sangeet',
   $q$An evening of music, Punjabi songs and bhangra. Both families often perform, and everyone is welcome to dance.$q$,
   $q$Festive Punjabi or cocktail attire$q$, 'everyone', '{dj,live_band,caterer,photographer,videographer}', 10),
  ('sikh', 'event', 'milni', 'Milni',
   $q$On the morning of the wedding, the two families meet. Relatives greet their counterparts, often with a hug and a garland, joining the families together.$q$,
   $q$Modest formal wear$q$, 'everyone', '{photographer,videographer}', 20),
  ('sikh', 'event', 'anand_karaj', 'Anand Karaj',
   $q$The Sikh wedding ceremony, usually held in the morning at a gurdwara. The couple walk around the Guru Granth Sahib four times as hymns are sung.$q$,
   $q$Modest dress; everyone covers their head and removes their shoes in the gurdwara$q$, 'everyone', '{photographer,videographer}', 30),
  ('sikh', 'event', 'reception', 'Reception',
   $q$Dinner, toasts and dancing to celebrate the newly married couple.$q$,
   $q$Formal or Punjabi formal wear$q$, 'everyone', '{caterer,dj,baker,photographer,videographer}', 40),
  ('sikh', 'explainer', 'laavan', 'Laavan',
   $q$The heart of the Anand Karaj. Four hymns are sung, and with each one the couple walk around the Guru Granth Sahib, the Sikh holy scripture, marking stages of their life together.$q$, null, 'everyone', '{}', 0),
  ('sikh', 'explainer', 'langar', 'Langar',
   $q$After the ceremony, everyone shares a free vegetarian meal from the gurdwara's community kitchen, usually sitting together on the floor. All are welcome, whatever their background.$q$, null, 'everyone', '{}', 10),
  ('sikh', 'explainer', 'doli', 'Doli',
   $q$At the end of the wedding day, the bride's family say a heartfelt goodbye as she leaves with her new spouse.$q$, null, 'everyone', '{}', 20),
  ('sikh', 'faq', 'cover_head', 'Do I need to cover my head?',
   $q$Yes, in the gurdwara everyone covers their head, whatever their faith. Scarves are usually provided at the entrance, but you're welcome to bring your own.$q$, null, 'everyone', '{}', 0),
  ('sikh', 'faq', 'shoes', 'Will I need to take off my shoes?',
   $q$Yes. Shoes are left at the entrance of the gurdwara, so socks or easy-to-remove shoes help.$q$, null, 'everyone', '{}', 10),
  ('sikh', 'faq', 'gurdwara_rules', 'Is there anything else to know about the gurdwara?',
   $q$Alcohol and tobacco aren't allowed on gurdwara grounds. Guests usually sit on the floor during the ceremony; chairs are often available if you need one.$q$, null, 'everyone', '{}', 20),

  -- Gujarati
  ('gujarati', 'event', 'mehndi', 'Mehndi',
   $q$Henna designs are drawn on the bride's hands and feet while family and friends share music, snacks and laughter.$q$,
   $q$Bright, festive colors$q$, 'invited', '{photographer,caterer}', 0),
  ('gujarati', 'event', 'pithi', 'Pithi',
   $q$Family members apply a turmeric paste to the couple, a blessing for good luck before the wedding. It's playful, colorful and a little messy.$q$,
   $q$Yellow, and clothes you don't mind getting stained$q$, 'invited', '{photographer}', 10),
  ('gujarati', 'event', 'garba', 'Garba and Raas',
   $q$A night of folk dancing in big circles. Garba is danced with claps and turns, and Raas with pairs of decorated sticks called dandiya. No experience needed!$q$,
   $q$Colorful chaniya choli or kurta; comfortable shoes$q$, 'everyone', '{dj,live_band,caterer,photographer,videographer}', 20),
  ('gujarati', 'event', 'ceremony', 'Wedding ceremony',
   $q$The couple marry around a sacred fire, led by a priest, with the exchange of garlands, the tying of the knot and the steps around the fire.$q$,
   $q$Indian formal or formal wear; many guests avoid all-white and all-black$q$, 'everyone', '{wedding_officiant,florist,event_rental,photographer,videographer}', 30),
  ('gujarati', 'event', 'reception', 'Reception',
   $q$Dinner, toasts and dancing to celebrate the newly married couple.$q$,
   $q$Formal or Indian formal wear$q$, 'everyone', '{caterer,dj,baker,photographer,videographer}', 40),
  ('gujarati', 'explainer', 'mameru', 'Mameru',
   $q$Before the wedding, the bride's maternal uncle and his family bring gifts for her, often clothing and jewelry, as a blessing for her new life.$q$, null, 'everyone', '{}', 0),
  ('gujarati', 'explainer', 'ponkhvu', 'Ponkhvu',
   $q$When the groom arrives, the bride's mother welcomes him at the entrance with a small ritual of blessings, sometimes playfully trying to catch his nose.$q$, null, 'everyone', '{}', 10),
  ('gujarati', 'explainer', 'saptapadi', 'Saptapadi',
   $q$The couple take seven steps or walk around the sacred fire, making a promise with each one, for nourishment, strength, prosperity, family and lifelong friendship.$q$, null, 'everyone', '{}', 20),
  ('gujarati', 'faq', 'dance', 'Do I need to know how to dance garba?',
   $q$Not at all. The steps are easy to pick up by watching, and someone will happily show you. Just join the circle!$q$, null, 'everyone', '{}', 0),
  ('gujarati', 'faq', 'dandiya', 'Do I need to bring dandiya sticks?',
   $q$Usually not; sticks are often provided at Raas. The couple will say if you should bring your own.$q$, null, 'everyone', '{}', 10),
  ('gujarati', 'faq', 'what_to_wear', 'What should I wear?',
   $q$Bright colors are welcome. Each event has its own dress code on the schedule, and many guests avoid all-white or all-black.$q$, null, 'everyone', '{}', 20),

  -- Chinese
  ('chinese', 'event', 'door_games', 'Door games',
   $q$On the morning of the wedding, the groom and his friends must pass playful challenges set by the bride's friends before he can collect the bride. Usually close friends and family only.$q$,
   $q$Smart casual$q$, 'invited', '{photographer,videographer}', 0),
  ('chinese', 'event', 'tea_ceremony', 'Tea ceremony',
   $q$The couple serve tea to their parents and elders to show respect and gratitude. In return, they receive blessings and often red envelopes or jewelry. Usually for family.$q$,
   $q$Formal; the couple often wear traditional red$q$, 'invited', '{photographer,videographer}', 10),
  ('chinese', 'event', 'banquet', 'Wedding banquet',
   $q$A celebration dinner with many courses, toasts and speeches. The couple often change outfits during the evening and visit every table to toast their guests.$q$,
   $q$Formal; many guests avoid all-white and all-black$q$, 'everyone', '{caterer,mc,photographer,videographer,florist}', 20),
  ('chinese', 'explainer', 'tea_ceremony', 'The tea ceremony',
   $q$Serving tea is a sign of respect. The couple kneel or bow as they offer tea to each elder, who welcomes them into the family with blessings.$q$, null, 'everyone', '{}', 0),
  ('chinese', 'explainer', 'red_and_gold', 'Red and gold',
   $q$Red stands for joy and good luck, and gold for prosperity, so you'll see them everywhere, from decorations to the bride's dress.$q$, null, 'everyone', '{}', 10),
  ('chinese', 'explainer', 'double_happiness', 'Double happiness (囍)',
   $q$The character 囍 is two "joy" characters side by side: the happiness of two people coming together. It's a favorite wedding symbol.$q$, null, 'everyone', '{}', 20),
  ('chinese', 'explainer', 'red_envelopes', 'Red envelopes',
   $q$Many guests give a red envelope (hong bao) with a gift of money instead of a boxed present. The red brings luck to the couple.$q$, null, 'everyone', '{}', 30),
  ('chinese', 'faq', 'gift', 'What gift should I bring?',
   $q$A red envelope with money is traditional. Many families prefer even amounts and avoid amounts with the number 4, which sounds like the word for death. A registry gift is welcome too.$q$, null, 'everyone', '{}', 0),
  ('chinese', 'faq', 'what_to_wear', 'What should I wear?',
   $q$Formal wear. Many guests avoid all-white and all-black, which are linked with mourning, and leave bright red for the bride.$q$, null, 'everyone', '{}', 10),
  ('chinese', 'faq', 'banquet_length', 'How long is the banquet?',
   $q$Banquets often have eight or more courses served through the evening, so come hungry and pace yourself!$q$, null, 'everyone', '{}', 20),

  -- Western
  ('western', 'event', 'rehearsal_dinner', 'Rehearsal dinner',
   $q$After the ceremony rehearsal, the wedding party and close family share a relaxed dinner the night before the wedding.$q$,
   $q$Smart casual$q$, 'invited', '{caterer,photographer}', 0),
  ('western', 'event', 'ceremony', 'Ceremony',
   $q$The couple exchange vows and rings in front of their family and friends.$q$,
   $q$Formal or cocktail attire$q$, 'everyone', '{wedding_officiant,florist,ceremony_musicians,photographer,videographer,event_rental}', 10),
  ('western', 'event', 'reception', 'Reception',
   $q$Dinner, toasts, cake and dancing to celebrate the newly married couple.$q$,
   $q$Formal or cocktail attire$q$, 'everyone', '{caterer,dj,live_band,baker,bartending,photographer,videographer}', 20),
  ('western', 'explainer', 'vows_rings', 'Vows and rings',
   $q$The couple make promises to each other, in traditional words or their own, and exchange rings as a sign of a love with no beginning and no end.$q$, null, 'everyone', '{}', 0),
  ('western', 'explainer', 'first_dance', 'The first dance',
   $q$The couple share their first dance as a married pair, often to a song that means something to them, before everyone joins them on the dance floor.$q$, null, 'everyone', '{}', 10),
  ('western', 'faq', 'what_to_wear', 'What should I wear?',
   $q$The dress code for each event is on the schedule. Many guests avoid wearing white, which is traditionally the bride's color.$q$, null, 'everyone', '{}', 0),
  ('western', 'faq', 'plus_one', 'Can I bring a guest?',
   $q$Your invitation shows who's invited. If you're not sure, please ask the couple before you RSVP.$q$, null, 'everyone', '{}', 10)
on conflict (pack_key, item_key) do nothing;

-- 2. Launch templates (drafts) ------------------------------------------------------------------
-- Colors checked against the publish rules (text ≥ 4.5:1, accent ≥ 3:1, button text ≥ 4.5:1).

insert into site_templates (key, name, description, tags, status, sort, design, starter_sections, traditions) values
  ('gathbandhan', 'Gathbandhan',
   $q$Marigold and maroon, framed photos and paisley, for Hindu, Sikh and Gujarati weddings.$q$,
   '{South Asian,Hindu,Sikh,Gujarati}', 'draft', 1,
   $j${
     "palettes": [
       {"key": "marigold_maroon", "name": "Marigold & Maroon", "bg": "#fff8ec", "ink": "#3b1a14", "accent": "#8c1c13", "soft": "#fde7c2", "accent2": "#e8a317"},
       {"key": "rani_gold", "name": "Rani Pink & Gold", "bg": "#fff5f8", "ink": "#3a1029", "accent": "#b0186a", "soft": "#fbe3ee", "accent2": "#c99a2e"},
       {"key": "ivory_green", "name": "Ivory & Green", "bg": "#fbf8f0", "ink": "#1f2e22", "accent": "#1f6b3a", "soft": "#e6efdf", "accent2": "#b8862b"}
     ],
     "defaultPalette": "marigold_maroon",
     "fonts": {"display": "marcellus", "body": "lora", "headingWeight": 400, "headingCase": "normal"},
     "layout": {"hero": "framed", "sections": "cards", "divider": "motif", "radius": "soft", "photoFrame": "arch"},
     "pattern": {"kind": "builtin", "key": "paisley", "opacity": 0.06},
     "motif": {}
   }$j$,
   $j$[
     {"type": "hero", "enabled": true, "subtitle": "With the blessings of our families, we're getting married!"},
     {"type": "story", "enabled": true, "text": ""},
     {"type": "schedule", "enabled": true},
     {"type": "travel", "enabled": false, "items": []},
     {"type": "party", "enabled": false, "members": []},
     {"type": "faq", "enabled": true, "items": []},
     {"type": "gallery", "enabled": true},
     {"type": "rsvp", "enabled": true},
     {"type": "registry", "enabled": true},
     {"type": "photos", "enabled": true}
   ]$j$,
   '{"mode": "pick_one", "packs": ["hindu", "sikh", "gujarati"]}'),

  ('red_thread', 'Red Thread',
   $q$Red and gold, a full-height photo and a window-lattice pattern, for Chinese and East Asian weddings.$q$,
   '{Chinese,East Asian}', 'draft', 2,
   $j${
     "palettes": [
       {"key": "red_gold", "name": "Red & Gold", "bg": "#8e1b1b", "ink": "#fff6e5", "accent": "#f3c969", "soft": "#a52a26", "accent2": "#f3c969"},
       {"key": "ivory_red", "name": "Ivory & Red", "bg": "#fffaf2", "ink": "#2a1210", "accent": "#b3261e", "soft": "#f8e6d8", "accent2": "#c9a227"},
       {"key": "jade_gold", "name": "Jade & Gold", "bg": "#f4f8f5", "ink": "#12261d", "accent": "#1f6f54", "soft": "#dcebe3", "accent2": "#b8892c"}
     ],
     "defaultPalette": "red_gold",
     "fonts": {"display": "cormorant", "body": "source_serif", "headingWeight": 600, "headingCase": "normal"},
     "layout": {"hero": "photo_overlay", "sections": "bordered", "divider": "pattern_band", "radius": "soft", "photoFrame": "circle"},
     "pattern": {"kind": "builtin", "key": "lattice", "opacity": 0.05},
     "motif": {}
   }$j$,
   $j$[
     {"type": "hero", "enabled": true, "subtitle": "Tied by the red thread, we're getting married!"},
     {"type": "story", "enabled": true, "text": ""},
     {"type": "schedule", "enabled": true},
     {"type": "travel", "enabled": false, "items": []},
     {"type": "party", "enabled": false, "members": []},
     {"type": "faq", "enabled": true, "items": []},
     {"type": "gallery", "enabled": true},
     {"type": "rsvp", "enabled": true},
     {"type": "registry", "enabled": true},
     {"type": "photos", "enabled": true}
   ]$j$,
   '{"mode": "preselected", "packs": ["chinese"]}'),

  ('two_strands', 'Two Strands',
   $q$Clean and modern, photo beside the names, for interfaith and multicultural couples. Mix any traditions.$q$,
   '{Interfaith,Modern,Any}', 'draft', 3,
   $j${
     "palettes": [
       {"key": "ink_ivory", "name": "Ink & Ivory", "bg": "#fbfaf6", "ink": "#16161a", "accent": "#2c3e50", "soft": "#eeece4"},
       {"key": "sage_sand", "name": "Sage & Sand", "bg": "#f6f5ef", "ink": "#1f2a22", "accent": "#4f6b57", "soft": "#e4e8dc"},
       {"key": "dusk", "name": "Dusk", "bg": "#1c1f2b", "ink": "#eef0f6", "accent": "#e0b48a", "soft": "#2a2f40"}
     ],
     "defaultPalette": "ink_ivory",
     "fonts": {"display": "jakarta", "body": "dm_sans", "headingWeight": 700, "headingCase": "normal"},
     "layout": {"hero": "photo_split", "sections": "plain", "divider": "line", "radius": "round", "photoFrame": "none"},
     "pattern": {"kind": "builtin", "key": "knot_line", "opacity": 0.04},
     "motif": {}
   }$j$,
   $j$[
     {"type": "hero", "enabled": true, "subtitle": "Two families, one celebration."},
     {"type": "story", "enabled": true, "text": ""},
     {"type": "schedule", "enabled": true},
     {"type": "travel", "enabled": true, "items": []},
     {"type": "party", "enabled": false, "members": []},
     {"type": "faq", "enabled": true, "items": []},
     {"type": "gallery", "enabled": true},
     {"type": "rsvp", "enabled": true},
     {"type": "registry", "enabled": true},
     {"type": "photos", "enabled": true}
   ]$j$,
   '{"mode": "any", "packs": []}')
on conflict (key) do nothing;
