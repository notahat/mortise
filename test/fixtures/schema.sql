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

INSERT INTO users (id, name, age, country) VALUES
    (1, 'Alice', 30, 'AU'),
    (2, 'Bob',   17, 'US'),
    (3, 'Carol', 42, 'AU'),
    (4, 'Dan',   25, NULL),
    (5, 'Eve',   50, NULL);

INSERT INTO roles (user_id, role) VALUES
    (1, 'admin'),
    (3, 'admin'),
    (3, 'auditor');
