-- Named colors add the kinds 'color', 'recipe' and 'batch'. The server checks the kind itself
-- (server/sync.js KINDS), so the table has no check on "kind" from now on. This is the last copy.
create table "sync_item_new" (
  "user_id" text not null references "user" ("id") on delete cascade,
  "kind" text not null,
  "id" text not null,
  "t" integer not null,
  "deleted" integer not null default 0,
  "data" text,
  primary key ("user_id", "kind", "id")
);
insert into "sync_item_new" select * from "sync_item";
drop table "sync_item";
alter table "sync_item_new" rename to "sync_item";
