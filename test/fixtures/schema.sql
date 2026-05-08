CREATE TABLE users (
    id      integer PRIMARY KEY,
    name    text    NOT NULL,
    age     integer NOT NULL,
    country text
);

INSERT INTO users (id, name, age, country) VALUES
    (1, 'Alice', 30, 'AU'),
    (2, 'Bob',   17, 'US'),
    (3, 'Carol', 42, 'AU'),
    (4, 'Dan',   25, NULL);
