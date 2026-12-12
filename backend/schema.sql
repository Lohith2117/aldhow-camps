-- ============================================================================
-- DHOW ENGINEERING CAMP MANAGEMENT ERP - NORMALIZED POSTGRESQL DATABASE SCHEMA
-- Master Cost Center: 1ACD000
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. SYSTEM USERS & RBAC TABLE
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    staff_id VARCHAR(50) UNIQUE NOT NULL,
    name VARCHAR(150) NOT NULL,
    email VARCHAR(150) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL, -- C3 FIX: Store bcrypt hashes, NOT plaintext
    title VARCHAR(100),
    role VARCHAR(30) NOT NULL CHECK (role IN ('SUPER_ADMIN', 'CAMP_EDITOR', 'AUDITOR')),
    camp_scope VARCHAR(50) DEFAULT 'ALL',
    status VARCHAR(30) DEFAULT 'Active' CHECK (status IN ('Active', 'Suspended')),
    can_manage_users BOOLEAN DEFAULT FALSE,
    can_add_camps BOOLEAN DEFAULT FALSE,
    can_delete_camps BOOLEAN DEFAULT FALSE,
    can_edit_occupants BOOLEAN DEFAULT TRUE,
    can_export_reports BOOLEAN DEFAULT TRUE,
    can_approve_transfers BOOLEAN DEFAULT FALSE,
    last_login TIMESTAMP,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 2. PROJECT COST CENTERS TABLE
CREATE TABLE IF NOT EXISTS cost_centers (
    code VARCHAR(50) PRIMARY KEY,
    name VARCHAR(200) NOT NULL,
    division VARCHAR(50) NOT NULL,
    status VARCHAR(30) DEFAULT 'Active' CHECK (status IN ('Active', 'Inactive')),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 3. CAMPS / APARTMENT BUILDINGS TABLE
CREATE TABLE IF NOT EXISTS camps (
    camp_no VARCHAR(50) PRIMARY KEY,
    camp_area VARCHAR(150) NOT NULL,
    cost_center VARCHAR(50) DEFAULT '1ACD000',
    camp_digit VARCHAR(10) NOT NULL,
    camp_start_date DATE NOT NULL,
    status VARCHAR(30) DEFAULT 'Active' CHECK (status IN ('Active', 'Decommissioned')),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 4. FLOORS TABLE 
CREATE TABLE IF NOT EXISTS floors (
    id SERIAL PRIMARY KEY,
    camp_no VARCHAR(50) NOT NULL REFERENCES camps(camp_no) ON DELETE CASCADE,
    floor_no INT NOT NULL,
    UNIQUE (camp_no, floor_no)
);

-- 5. FLATS TABLE 
CREATE TABLE IF NOT EXISTS flats (
    id SERIAL PRIMARY KEY,
    floor_id INT NOT NULL REFERENCES floors(id) ON DELETE CASCADE,
    flat_no INT NOT NULL,
    flat_code VARCHAR(50) UNIQUE NOT NULL,
    room_grade VARCHAR(30) NOT NULL CHECK (room_grade IN ('Non-Manual', 'Manual')),
    UNIQUE (floor_id, flat_no)
);

-- 6. ROOMS TABLE
CREATE TABLE IF NOT EXISTS rooms (
    id SERIAL PRIMARY KEY,
    flat_id INT NOT NULL REFERENCES flats(id) ON DELETE CASCADE,
    room_no VARCHAR(50) UNIQUE NOT NULL,
    capacity INT NOT NULL DEFAULT 3
);

-- 7. EMPLOYEES / OCCUPANTS MASTER TABLE
CREATE TABLE IF NOT EXISTS employees (
    employee_id VARCHAR(50) PRIMARY KEY,
    sr_no SERIAL,
    employee_name VARCHAR(200) NOT NULL,
    nationality VARCHAR(80) NOT NULL,
    title VARCHAR(120) NOT NULL,
    grade_type VARCHAR(30) NOT NULL CHECK (grade_type IN ('Non-Manual', 'Manual')),
    productive_type VARCHAR(60) DEFAULT 'Direct Employee (DE)',
    division VARCHAR(50) NOT NULL,
    cost_center VARCHAR(50) NOT NULL REFERENCES cost_centers(code),
    passport_no VARCHAR(50) NOT NULL,
    civil_id VARCHAR(50) NOT NULL,
    mobile_no VARCHAR(50) NOT NULL,
    emergency_contact_name VARCHAR(150),
    emergency_contact_phone VARCHAR(50),
    home_country_address TEXT,
    camp_no VARCHAR(50),
    room_no VARCHAR(50),
    entry_date DATE,
    afr_entry_ref VARCHAR(80),
    afr_log_no VARCHAR(80),
    employee_status VARCHAR(40) NOT NULL DEFAULT 'On Job'
        CHECK (employee_status IN ('Unassigned', 'On Job', 'On Leave') OR employee_status LIKE 'RTD%'),
    leave_start_date DATE,
    leave_end_date DATE,
    leave_return_date DATE,
    rtd_type VARCHAR(30),
    rtd_date DATE,
    afr_exit_ref VARCHAR(80),
    residency_company VARCHAR(200) DEFAULT 'Dhow Engineering General Trading & Contracting Company',
    remarks TEXT,
    materials_issued JSONB,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 8. LEAVE LOGS TABLE 
CREATE TABLE IF NOT EXISTS leave_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id VARCHAR(50) NOT NULL REFERENCES employees(employee_id) ON DELETE CASCADE,
    employee_name VARCHAR(200) NOT NULL,
    camp_no VARCHAR(50) NOT NULL,
    room_no VARCHAR(50) NOT NULL,
    leave_start_date DATE NOT NULL,
    expected_end_date DATE NOT NULL,
    actual_return_date DATE,
    afr_log_no VARCHAR(80),
    remarks TEXT,
    left_camp_date DATE,
    stayed_in_camp BOOLEAN NOT NULL DEFAULT FALSE,
    status VARCHAR(30) DEFAULT 'Active Leave' CHECK (status IN ('Active Leave', 'Returned', 'Closed (RTD)')),
    created_by VARCHAR(150),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 9. RTD LOGS TABLE
CREATE TABLE IF NOT EXISTS rtd_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id VARCHAR(50) NOT NULL REFERENCES employees(employee_id) ON DELETE CASCADE,
    employee_name VARCHAR(200) NOT NULL,
    rtd_type VARCHAR(30) NOT NULL CHECK (rtd_type IN ('Resigned', 'Terminated', 'Dismissed')),
    rtd_date DATE NOT NULL,
    vacated_camp_no VARCHAR(50),
    vacated_room_no VARCHAR(50),
    cost_center VARCHAR(50),
    afr_exit_ref VARCHAR(80),
    remarks TEXT,
    recorded_by VARCHAR(150),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 10. STAY & RELOCATION HISTORY TIMELINE TABLE
CREATE TABLE IF NOT EXISTS stay_history (
    id SERIAL PRIMARY KEY,
    employee_id VARCHAR(50) NOT NULL REFERENCES employees(employee_id) ON DELETE CASCADE,
    camp_no VARCHAR(50) NOT NULL,
    room_no VARCHAR(50) NOT NULL,
    cost_center VARCHAR(50),
    start_date DATE NOT NULL,
    end_date DATE,
    reason TEXT
);

-- 11. COST CENTER TRANSFER APPROVAL REQUESTS TABLE
CREATE TABLE IF NOT EXISTS transfer_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id VARCHAR(50) NOT NULL REFERENCES employees(employee_id) ON DELETE CASCADE,
    employee_name VARCHAR(200) NOT NULL,
    from_cost_center VARCHAR(50) NOT NULL,
    to_cost_center VARCHAR(50) NOT NULL,
    reason TEXT,
    requested_by VARCHAR(150) NOT NULL,
    requested_by_role VARCHAR(40) NOT NULL,
    request_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    status VARCHAR(30) DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
    reviewed_by VARCHAR(150),
    review_date TIMESTAMP,
    review_remarks TEXT
);

-- 12. BILLING "OTHERS" (MISCELLANEOUS CAMP COSTS) TABLE
CREATE TABLE IF NOT EXISTS billing_other_costs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    billing_period VARCHAR(50) NOT NULL,
    cost_center VARCHAR(50) NOT NULL REFERENCES cost_centers(code),
    other_cost_kwd NUMERIC(12, 3) DEFAULT 0.000 CHECK (other_cost_kwd >= 0),
    other_cost_description TEXT,
    updated_by VARCHAR(150),
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (billing_period, cost_center)
);

-- 13. CHROME-STYLE ACTIVITY TIME LOG TABLE
CREATE TABLE IF NOT EXISTS activity_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    actor_name VARCHAR(150) NOT NULL,
    actor_role VARCHAR(50) NOT NULL,
    category VARCHAR(50) NOT NULL,
    action_title VARCHAR(200) NOT NULL,
    details TEXT NOT NULL,
    camp_no VARCHAR(50)
);

-- 14. MAINTENANCE LOGS (M2 FIX)
CREATE TABLE IF NOT EXISTS maintenance_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    date DATE,
    issue_details TEXT NOT NULL,
    reported_by_emp_id VARCHAR(50),
    room_no VARCHAR(50),
    status VARCHAR(50) DEFAULT 'Pending',
    cost DECIMAL(10,3) DEFAULT 0.000 CHECK (cost >= 0)
);

-- 15. MISCONDUCT LOGS (M2 FIX)
CREATE TABLE IF NOT EXISTS misconduct_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id VARCHAR(50),
    incident_date DATE,
    type_of_violation VARCHAR(255) NOT NULL,
    remarks TEXT
);

-- 16. INVOICE SNAPSHOTS (PHASE 4 PREP)
CREATE TABLE IF NOT EXISTS invoice_snapshots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    billing_period VARCHAR(50) NOT NULL,
    cost_center VARCHAR(50) NOT NULL,
    rates_used_json JSONB NOT NULL,
    bed_counts_json JSONB NOT NULL,
    total_amount_kwd NUMERIC(12, 3) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (billing_period, cost_center)
);
ALTER TABLE transfer_requests DROP CONSTRAINT IF EXISTS transfer_requests_employee_id_fkey;
ALTER TABLE transfer_requests ADD COLUMN IF NOT EXISTS request_type VARCHAR(30) DEFAULT 'EMPLOYEE_TRANSFER';
ALTER TABLE transfer_requests ADD COLUMN IF NOT EXISTS new_cost_center_name VARCHAR(150);
-- Added to match the backend code (see migrations/001_sync_production_schema.sql)
ALTER TABLE employees ADD COLUMN IF NOT EXISTS flat_code VARCHAR(50);
ALTER TABLE transfer_requests ADD COLUMN IF NOT EXISTS from_division VARCHAR(50);
ALTER TABLE transfer_requests ADD COLUMN IF NOT EXISTS to_division VARCHAR(50);


-- ===== 002: history, extra invoices, Others exit =====
-- 002: history, extra invoices, "Others" camp exit. Safe to run more than once.

-- room grade of each past stay (needed to bill past stays at the right rate)
ALTER TABLE stay_history ADD COLUMN IF NOT EXISTS room_grade VARCHAR(30);

-- every cost centre an employee has left (the current one lives on employees)
CREATE TABLE IF NOT EXISTS cost_center_history (
    id SERIAL PRIMARY KEY,
    employee_id VARCHAR(50) NOT NULL REFERENCES employees(employee_id) ON DELETE CASCADE,
    cost_center VARCHAR(50) NOT NULL,
    division VARCHAR(50),
    start_date DATE,
    end_date DATE NOT NULL,
    changed_by VARCHAR(150),
    reason TEXT
);

-- separate invoices for Transport / Consumables / other charges, per cost centre and month
CREATE TABLE IF NOT EXISTS extra_invoice_lines (
    id SERIAL PRIMARY KEY,
    billing_period VARCHAR(30) NOT NULL,
    cost_center VARCHAR(50) NOT NULL,
    category VARCHAR(40) NOT NULL,
    description TEXT NOT NULL,
    quantity NUMERIC(12,3) NOT NULL DEFAULT 1,
    unit_rate_kwd NUMERIC(12,3) NOT NULL DEFAULT 0,
    created_by VARCHAR(150),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- allow the 4th exit type
ALTER TABLE rtd_logs DROP CONSTRAINT IF EXISTS rtd_logs_rtd_type_check;
ALTER TABLE rtd_logs ADD CONSTRAINT rtd_logs_rtd_type_check CHECK (rtd_type IN ('Resigned', 'Terminated', 'Dismissed', 'Others'));


-- camp incharge details (the app already writes these; older schema files did not define them)
ALTER TABLE camps ADD COLUMN IF NOT EXISTS incharge_1_name VARCHAR(150);
ALTER TABLE camps ADD COLUMN IF NOT EXISTS incharge_1_contact VARCHAR(50);
ALTER TABLE camps ADD COLUMN IF NOT EXISTS incharge_2_name VARCHAR(150);
ALTER TABLE camps ADD COLUMN IF NOT EXISTS incharge_2_contact VARCHAR(50);


-- ===== 003: saved bed rates =====
-- 003: saved monthly bed rates (only a Super Admin can change them). Safe to run more than once.

CREATE TABLE IF NOT EXISTS billing_rates (
    id INT PRIMARY KEY CHECK (id = 1),
    non_manual_kwd NUMERIC(12,3) NOT NULL DEFAULT 120,
    manual_kwd NUMERIC(12,3) NOT NULL DEFAULT 45,
    updated_by VARCHAR(150),
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO billing_rates (id, non_manual_kwd, manual_kwd) VALUES (1, 120, 45) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS form_settings (
    id INT PRIMARY KEY CHECK (id = 1),
    issue_no VARCHAR(60) NOT NULL DEFAULT 'Issue 2.0',
    issue_date VARCHAR(40) NOT NULL DEFAULT '13-Apr-2025',
    form_no VARCHAR(60) NOT NULL DEFAULT 'MSP 150/ Form 04',
    updated_by VARCHAR(150),
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO form_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- App settings (master cost centre, default camp area for new camps)
CREATE TABLE IF NOT EXISTS app_settings (
    id INT PRIMARY KEY CHECK (id = 1),
    master_cost_center VARCHAR(50) NOT NULL DEFAULT '1ACD000',
    default_camp_area VARCHAR(150) NOT NULL DEFAULT '',
    updated_by VARCHAR(150),
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO app_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
