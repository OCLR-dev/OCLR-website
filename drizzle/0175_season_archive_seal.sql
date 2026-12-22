-- Native operational archives keep their original foreign keys and read models.
ALTER TABLE edition_state ADD COLUMN archive_seal text
  CHECK (archive_seal IS NULL OR archive_seal ~ '^[0-9a-f]{64}$');
--> statement-breakpoint
CREATE FUNCTION oclr_guard_archive_state() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.archive_seal IS NULL THEN RETURN OLD; END IF;
  ELSIF TG_OP = 'INSERT' THEN
    IF NEW.archive_seal IS NULL THEN RETURN NEW; END IF;
  ELSIF OLD.archive_seal IS DISTINCT FROM NEW.archive_seal THEN
    -- The deployment owner must perform a separate, single-purpose transition.
    IF pg_has_role(current_user, (SELECT relowner FROM pg_class WHERE oid = TG_RELID), 'USAGE')
       AND (OLD.archive_seal IS NULL OR NEW.archive_seal IS NULL)
       AND OLD.configuration->>'status' = 'completed'
       AND OLD.configuration->>'published' = 'true'
       AND (to_jsonb(OLD) - 'archive_seal') = (to_jsonb(NEW) - 'archive_seal') THEN
      RETURN NEW;
    END IF;
  ELSIF OLD.archive_seal IS NULL THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Protected archive state' USING ERRCODE = '55000';
END $$;
--> statement-breakpoint
CREATE TRIGGER oclr_guard_archive_state BEFORE INSERT OR UPDATE OR DELETE ON edition_state
  FOR EACH ROW EXECUTE FUNCTION oclr_guard_archive_state();
--> statement-breakpoint
-- Shared row locks are compatible between ordinary writers. The operator's
-- FOR UPDATE waits for in-flight publications and excludes subsequent writes
-- until the new seal is committed. A stale RR writer gets a serialization error.
CREATE FUNCTION oclr_guard_archive_source() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  old_slug text;
  new_slug text;
  locked record;
BEGIN
  CASE TG_ARGV[0]
  WHEN 'edition' THEN
    old_slug := OLD.edition_slug;
    new_slug := NEW.edition_slug;
  WHEN 'fixture' THEN
    SELECT edition_slug INTO old_slug FROM fixtures WHERE id = OLD.fixture_id;
    SELECT edition_slug INTO new_slug FROM fixtures WHERE id = NEW.fixture_id;
  WHEN 'pool' THEN
    SELECT edition_slug INTO old_slug FROM mappools WHERE id = OLD.pool_id;
    SELECT edition_slug INTO new_slug FROM mappools WHERE id = NEW.pool_id;
  WHEN 'draft' THEN
    SELECT edition_slug INTO old_slug FROM draft_sessions WHERE id = OLD.session_id;
    SELECT edition_slug INTO new_slug FROM draft_sessions WHERE id = NEW.session_id;
  WHEN 'game' THEN
    SELECT f.edition_slug INTO old_slug FROM match_imports i JOIN fixtures f ON f.id=i.fixture_id WHERE i.id=OLD.import_id;
    SELECT f.edition_slug INTO new_slug FROM match_imports i JOIN fixtures f ON f.id=i.fixture_id WHERE i.id=NEW.import_id;
  END CASE;
  FOR locked IN SELECT archive_seal FROM edition_state
    WHERE slug IN (old_slug,new_slug) ORDER BY slug FOR KEY SHARE LOOP
    IF locked.archive_seal IS NOT NULL THEN
      RAISE EXCEPTION 'Sealed season source' USING ERRCODE = '55000';
    END IF;
  END LOOP;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
DO $$
DECLARE
  item record;
  target text;
BEGIN
  FOR item IN SELECT * FROM (VALUES
    ('edition', ARRAY['edition_revisions','registrations','captains','teams','memberships','team_coaches',
      'draft_sessions','tournament_stages','tournament_rounds','mappools','fixtures',
      'result_game_claims','award_settings','weekly_award_releases','referee_round_policies',
      'referee_round_key_rules','referee_sessions','imported_player_ratings']),
    ('fixture', ARRAY['fixture_recordings','fixture_referees','fixture_streams','fixture_commentators',
      'match_results','result_revisions','match_imports','referee_events']),
    ('pool', ARRAY['mappool_entries','mappool_showcase_recordings']),
    ('draft', ARRAY['draft_picks','draft_recordings','draft_pool_entries','draft_turn_slots']),
    ('game', ARRAY['match_games'])
  ) AS guards(kind,tables) LOOP
    FOREACH target IN ARRAY item.tables LOOP
      EXECUTE format('CREATE TRIGGER oclr_guard_archive_source BEFORE INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION oclr_guard_archive_source(%L)', target, item.kind);
    END LOOP;
  END LOOP;
END $$;
