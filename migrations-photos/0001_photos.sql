-- Photo backup (database yarn-dye-photos, binding PHOTOS). One row for each file, its bytes in parts.
create table if not exists photo_obj (
  user_id text not null,
  key text not null,
  type text not null,
  size integer not null,
  chunks integer not null,
  at integer not null,
  primary key (user_id, key)
);
create table if not exists photo_chunk (
  user_id text not null,
  key text not null,
  n integer not null,
  data blob not null,
  primary key (user_id, key, n)
);
