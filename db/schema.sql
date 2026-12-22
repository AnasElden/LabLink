-- LabLink schema (PostgreSQL)

DROP TABLE IF EXISTS demo_state; -- left over from an earlier version of demo mode
DROP TABLE IF EXISTS bookings;
DROP TABLE IF EXISTS equipment;
DROP TABLE IF EXISTS users;

CREATE TABLE users (
  id            SERIAL PRIMARY KEY,
  name          VARCHAR(100) NOT NULL,
  email         VARCHAR(150) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role          VARCHAR(10)  NOT NULL CHECK (role IN ('student', 'staff')),
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE TABLE equipment (
  id           SERIAL PRIMARY KEY,
  name         VARCHAR(100) NOT NULL,
  category     VARCHAR(50)  NOT NULL,
  lab_location VARCHAR(100) NOT NULL,
  description  TEXT,
  under_maintenance BOOLEAN NOT NULL DEFAULT false
);

CREATE TABLE bookings (
  id            SERIAL PRIMARY KEY,
  equipment_id  INT NOT NULL REFERENCES equipment(id),
  student_id    INT NOT NULL REFERENCES users(id),
  start_time    TIMESTAMPTZ NOT NULL,
  end_time      TIMESTAMPTZ NOT NULL,
  purpose       VARCHAR(300) NOT NULL CHECK (char_length(purpose) BETWEEN 10 AND 300),
  status        VARCHAR(10) NOT NULL DEFAULT 'Pending'
                CHECK (status IN ('Pending', 'Approved', 'Rejected', 'Returned', 'Cancelled')),
  reject_reason TEXT,
  decided_by    INT REFERENCES users(id),
  decided_at    TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (end_time > start_time),
  CHECK (end_time - start_time <= INTERVAL '7 days')
);

CREATE INDEX idx_bookings_equipment_time ON bookings (equipment_id, start_time, end_time);
CREATE INDEX idx_bookings_status ON bookings (status);
