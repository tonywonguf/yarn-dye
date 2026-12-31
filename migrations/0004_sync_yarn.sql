-- Allow syncing their yarn shelf (kind 'yarn'). SQLite cannot change a check, so copy the table.
create table "sync_item_new" (
  "user_id" text not null references "user" ("id") on delete cascade,
  "kind" text not null check ("kind" in ('shelf', 'journal', 'folder', 'pref', 'yarn')),
  "id" text not null,
  "t" integer not null,
  "deleted" integer not null default 0,
  "data" text,
  primary key ("user_id", "kind", "id")
);
insert into "sync_item_new" select * from "sync_item";
drop table "sync_item";
alter table "sync_item_new" rename to "sync_item";
