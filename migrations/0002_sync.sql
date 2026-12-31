-- Synced shelf jars and journal entries, one row per item. Deleting the user deletes the rows.
create table "sync_item" (
  "user_id" text not null references "user" ("id") on delete cascade,
  "kind" text not null check ("kind" in ('shelf', 'journal')),
  "id" text not null,
  "t" integer not null,
  "deleted" integer not null default 0,
  "data" text,
  primary key ("user_id", "kind", "id")
);
