UPDATE game_config
SET max_players = 4
WHERE max_players = 5;

UPDATE game_config
SET party_pass_max_players = 8
WHERE party_pass_max_players = 12;

ALTER TABLE game_config
    ALTER COLUMN max_players SET DEFAULT 4;

ALTER TABLE game_config
    ALTER COLUMN party_pass_max_players SET DEFAULT 8;
