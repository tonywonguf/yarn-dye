-- Own error log: page errors and failed saves. No user id, no IP: "client" is a salted daily hash.
create table "error_log" (
  "id" integer primary key autoincrement,
  "at" integer not null,
  "kind" text not null,
  "message" text not null,
  "stack" text not null default '',
  "route" text not null default '',
  "version" text not null default '',
  "ua" text not null default '',
  "client" text not null
);
create index "error_log_client_at" on "error_log" ("client", "at");
create index "error_log_at" on "error_log" ("at");
