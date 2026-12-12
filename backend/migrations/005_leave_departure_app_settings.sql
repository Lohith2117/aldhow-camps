-- 005: leave departure date + stayed-in-camp flag, and editable app settings. Safe to run more than once.
BEGIN;

ALTER TABLE leave_logs ADD COLUMN IF NOT EXISTS left_camp_date DATE;
ALTER TABLE leave_logs ADD COLUMN IF NOT EXISTS stayed_in_camp BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS app_settings (
    id INT PRIMARY KEY CHECK (id = 1),
    master_cost_center VARCHAR(50) NOT NULL DEFAULT '1ACD000',
    default_camp_area VARCHAR(150) NOT NULL DEFAULT '',
    updated_by VARCHAR(150),
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO app_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

COMMIT;
