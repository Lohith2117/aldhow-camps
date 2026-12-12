-- 006: Camp 1 rooms/flats are named "4-01-01-A" because its camp digit was saved as 4.
-- This renames them to "1-01-01-A" (camp digit 1) everywhere the names are stored.
-- Safe to run more than once (does nothing when the camp digit is already 1).
-- It stops with an error, changing nothing, if a "1-..." name already exists.
BEGIN;

DO $$
DECLARE
  v_camp text := 'CAMP-01';   -- camp to fix
  v_new  text := '1';         -- the digit it should use
  v_old  text;
  c record;
  n int;
BEGIN
  SELECT camp_digit INTO v_old FROM camps WHERE camp_no = v_camp;
  IF v_old IS NULL THEN RAISE EXCEPTION 'Camp % not found', v_camp; END IF;
  IF v_old = v_new THEN RAISE NOTICE 'Camp % already uses digit %, nothing to do', v_camp, v_new; RETURN; END IF;

  CREATE TEMP TABLE room_map ON COMMIT DROP AS
    SELECT rm.room_no AS old_no, regexp_replace(rm.room_no, '^' || v_old || '-', v_new || '-') AS new_no
    FROM rooms rm JOIN flats fl ON fl.id = rm.flat_id JOIN floors f ON f.id = fl.floor_id
    WHERE f.camp_no = v_camp AND rm.room_no LIKE v_old || '-%';

  CREATE TEMP TABLE flat_map ON COMMIT DROP AS
    SELECT fl.flat_code AS old_code, regexp_replace(fl.flat_code, '^' || v_old || '-', v_new || '-') AS new_code
    FROM flats fl JOIN floors f ON f.id = fl.floor_id
    WHERE f.camp_no = v_camp AND fl.flat_code LIKE v_old || '-%';

  IF EXISTS (SELECT 1 FROM room_map m JOIN rooms r ON r.room_no = m.new_no) THEN
    RAISE EXCEPTION 'A room named like the new names already exists, stopping';
  END IF;
  IF EXISTS (SELECT 1 FROM flat_map m JOIN flats f ON f.flat_code = m.new_code) THEN
    RAISE EXCEPTION 'A flat named like the new names already exists, stopping';
  END IF;

  -- every column that stores a room number (rooms itself last)
  FOR c IN SELECT table_name, column_name FROM information_schema.columns
           WHERE table_schema = 'public' AND column_name ~ 'room_no$' AND table_name <> 'rooms' LOOP
    EXECUTE format('UPDATE %I t SET %I = m.new_no FROM room_map m WHERE t.%I = m.old_no', c.table_name, c.column_name, c.column_name);
    GET DIAGNOSTICS n = ROW_COUNT;
    RAISE NOTICE '%.%: % rows', c.table_name, c.column_name, n;
  END LOOP;
  UPDATE rooms r SET room_no = m.new_no FROM room_map m WHERE r.room_no = m.old_no;

  -- flat codes (flats table and employees)
  FOR c IN SELECT table_name, column_name FROM information_schema.columns
           WHERE table_schema = 'public' AND column_name = 'flat_code' AND table_name <> 'flats' LOOP
    EXECUTE format('UPDATE %I t SET %I = m.new_code FROM flat_map m WHERE t.%I = m.old_code', c.table_name, c.column_name, c.column_name);
  END LOOP;
  UPDATE flats f SET flat_code = m.new_code FROM flat_map m WHERE f.flat_code = m.old_code;

  UPDATE camps SET camp_digit = v_new WHERE camp_no = v_camp;
END $$;

COMMIT;
