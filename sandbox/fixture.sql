-- Sandbox schema and seed data. The DDL mirrors test/fixtures/schema.sql
-- so that the four mortise primitives in sandbox/schema.ts line up with
-- the test fixtures; the seed is deliberately richer so that joins,
-- restrictions, and aggregations return interesting results when poked
-- at from the REPL.

CREATE TABLE users (
    id      integer PRIMARY KEY,
    name    text    NOT NULL,
    age     integer NOT NULL,
    country text
);

CREATE TABLE roles (
    user_id integer NOT NULL REFERENCES users(id),
    role    text    NOT NULL
);

CREATE TABLE enrollments (
    student_id integer NOT NULL REFERENCES users(id),
    course     text    NOT NULL
);

CREATE TABLE required_courses (
    course text PRIMARY KEY
);

INSERT INTO users (id, name, age, country) VALUES
    ( 1, 'Alice',     30, 'AU'),
    ( 2, 'Bob',       17, 'US'),
    ( 3, 'Carol',     42, 'AU'),
    ( 4, 'Dan',       25, NULL),
    ( 5, 'Eve',       50, NULL),
    ( 6, 'Frank',     19, 'US'),
    ( 7, 'Grace',     34, 'UK'),
    ( 8, 'Hugo',      28, 'DE'),
    ( 9, 'Iris',      22, 'NZ'),
    (10, 'Jack',      45, 'AU'),
    (11, 'Kira',      31, 'JP'),
    (12, 'Liam',      16, 'US'),
    (13, 'Maya',      38, 'UK'),
    (14, 'Nathan',    27, 'AU'),
    (15, 'Olive',     61, 'UK'),
    (16, 'Pavel',     33, 'DE'),
    (17, 'Quinn',     24, NULL),
    (18, 'Rosa',      47, 'AU'),
    (19, 'Sam',       18, 'US'),
    (20, 'Tara',      55, 'NZ'),
    (21, 'Uma',       29, 'JP'),
    (22, 'Victor',    40, 'DE'),
    (23, 'Wendy',     21, 'UK'),
    (24, 'Xavier',    36, 'AU'),
    (25, 'Yusuf',     52, NULL),
    (26, 'Zara',      26, 'US'),
    (27, 'Anders',    44, 'DE'),
    (28, 'Beatrice',  39, 'UK'),
    (29, 'Chen',      32, 'JP'),
    (30, 'Diana',     20, 'AU'),
    (31, 'Elena',     48, 'UK'),
    (32, 'Felix',     15, 'US'),
    (33, 'Greta',     58, 'DE'),
    (34, 'Hiro',      37, 'JP'),
    (35, 'Ines',      23, 'NZ'),
    (36, 'Joel',      41, 'AU'),
    (37, 'Karim',     35, NULL),
    (38, 'Lena',      49, 'DE'),
    (39, 'Marcus',    63, 'UK'),
    (40, 'Naomi',     14, 'AU');

INSERT INTO roles (user_id, role) VALUES
    ( 1, 'admin'),
    ( 3, 'admin'),
    ( 3, 'auditor'),
    ( 5, 'admin'),
    ( 7, 'moderator'),
    ( 8, 'moderator'),
    (10, 'admin'),
    (10, 'auditor'),
    (10, 'moderator'),
    (13, 'auditor'),
    (15, 'admin'),
    (18, 'moderator'),
    (20, 'admin'),
    (20, 'auditor'),
    (22, 'moderator'),
    (25, 'auditor'),
    (28, 'moderator'),
    (31, 'admin'),
    (33, 'admin'),
    (33, 'auditor'),
    (36, 'moderator'),
    (39, 'admin'),
    (39, 'auditor'),
    (39, 'moderator');

INSERT INTO enrollments (student_id, course) VALUES
    ( 1, 'algebra'),
    ( 1, 'calculus'),
    ( 1, 'logic'),
    ( 1, 'rhetoric'),
    ( 2, 'algebra'),
    ( 2, 'calculus'),
    ( 3, 'algebra'),
    ( 4, 'algebra'),
    ( 4, 'calculus'),
    ( 4, 'logic'),
    ( 6, 'rhetoric'),
    ( 6, 'ethics'),
    ( 7, 'algebra'),
    ( 7, 'calculus'),
    ( 7, 'logic'),
    ( 7, 'statistics'),
    ( 8, 'programming'),
    ( 9, 'algebra'),
    ( 9, 'calculus'),
    (11, 'algebra'),
    (11, 'logic'),
    (12, 'algebra'),
    (12, 'calculus'),
    (12, 'logic'),
    (13, 'statistics'),
    (13, 'programming'),
    (14, 'algebra'),
    (14, 'calculus'),
    (14, 'logic'),
    (16, 'algebra'),
    (17, 'rhetoric'),
    (19, 'algebra'),
    (19, 'calculus'),
    (19, 'logic'),
    (19, 'rhetoric'),
    (19, 'ethics'),
    (21, 'programming'),
    (22, 'statistics'),
    (23, 'algebra'),
    (23, 'logic'),
    (24, 'algebra'),
    (24, 'calculus'),
    (24, 'logic'),
    (26, 'ethics'),
    (29, 'algebra'),
    (29, 'calculus'),
    (29, 'logic'),
    (30, 'algebra'),
    (32, 'rhetoric'),
    (34, 'programming'),
    (34, 'statistics'),
    (35, 'algebra'),
    (35, 'calculus'),
    (36, 'algebra'),
    (36, 'calculus'),
    (36, 'logic'),
    (37, 'ethics'),
    (38, 'statistics'),
    (40, 'algebra');

INSERT INTO required_courses (course) VALUES
    ('algebra'),
    ('calculus'),
    ('logic');
