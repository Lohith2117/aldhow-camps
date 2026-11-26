-- 004: printed form footer (issue / revision no, issue date, form no). Safe to run more than once.
BEGIN;

CREATE TABLE IF NOT EXISTS form_settings (
    id INT PRIMARY KEY CHECK (id = 1),
    issue_no VARCHAR(60) NOT NULL DEFAULT 'Issue 2.0',
    issue_date VARCHAR(40) NOT NULL DEFAULT '13-Apr-2025',
    form_no VARCHAR(60) NOT NULL DEFAULT 'MSP 150/ Form 04',
    updated_by VARCHAR(150),
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO form_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

COMMIT;
