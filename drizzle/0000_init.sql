CREATE TABLE "builds" (
	"slug" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"server" text NOT NULL,
	"slots" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "builds_server_check" CHECK ("builds"."server" in ('europe', 'west', 'east'))
);
--> statement-breakpoint
CREATE TABLE "data_runs" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "data_runs_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"kind" text NOT NULL,
	"finished_at" timestamp with time zone NOT NULL,
	"stats" jsonb DEFAULT '{}'::jsonb NOT NULL,
	CONSTRAINT "data_runs_kind_check" CHECK ("data_runs"."kind" in ('import', 'collector'))
);
--> statement-breakpoint
CREATE TABLE "game_constants" (
	"key" text NOT NULL,
	"value" numeric NOT NULL,
	"effective_from" date NOT NULL,
	"source" text,
	CONSTRAINT "game_constants_key_effective_from_pk" PRIMARY KEY("key","effective_from")
);
--> statement-breakpoint
CREATE TABLE "items" (
	"item_id" text PRIMARY KEY NOT NULL,
	"tier" smallint NOT NULL,
	"enchantment" smallint DEFAULT 0 NOT NULL,
	"category" text,
	"subcategory" text,
	"names" jsonb NOT NULL,
	"search_names" jsonb NOT NULL,
	"stats" jsonb DEFAULT '{}'::jsonb NOT NULL,
	CONSTRAINT "items_tier_check" CHECK ("items"."tier" between 1 and 8),
	CONSTRAINT "items_enchantment_check" CHECK ("items"."enchantment" between 0 and 4)
);
--> statement-breakpoint
CREATE TABLE "locations" (
	"location_id" text PRIMARY KEY NOT NULL,
	"names" jsonb NOT NULL,
	"is_crafting_city" boolean NOT NULL
);
--> statement-breakpoint
CREATE TABLE "price_history" (
	"item_id" text NOT NULL,
	"location_id" text NOT NULL,
	"quality" smallint NOT NULL,
	"server" text NOT NULL,
	"ts" timestamp with time zone NOT NULL,
	"scale" smallint NOT NULL,
	"avg_price" bigint,
	"item_count" bigint,
	CONSTRAINT "price_history_item_id_location_id_quality_server_ts_scale_pk" PRIMARY KEY("item_id","location_id","quality","server","ts","scale"),
	CONSTRAINT "price_history_quality_check" CHECK ("price_history"."quality" between 1 and 5),
	CONSTRAINT "price_history_server_check" CHECK ("price_history"."server" in ('europe', 'west', 'east')),
	CONSTRAINT "price_history_scale_check" CHECK ("price_history"."scale" in (1, 6, 24))
);
--> statement-breakpoint
CREATE TABLE "price_snapshots" (
	"item_id" text NOT NULL,
	"location_id" text NOT NULL,
	"quality" smallint NOT NULL,
	"server" text NOT NULL,
	"sell_price_min" bigint,
	"sell_price_min_date" timestamp with time zone,
	"sell_price_max" bigint,
	"sell_price_max_date" timestamp with time zone,
	"buy_price_min" bigint,
	"buy_price_min_date" timestamp with time zone,
	"buy_price_max" bigint,
	"buy_price_max_date" timestamp with time zone,
	"fetched_at" timestamp with time zone NOT NULL,
	CONSTRAINT "price_snapshots_item_id_location_id_quality_server_fetched_at_pk" PRIMARY KEY("item_id","location_id","quality","server","fetched_at"),
	CONSTRAINT "price_snapshots_quality_check" CHECK ("price_snapshots"."quality" between 1 and 5),
	CONSTRAINT "price_snapshots_server_check" CHECK ("price_snapshots"."server" in ('europe', 'west', 'east'))
);
--> statement-breakpoint
CREATE TABLE "recipes" (
	"item_id" text NOT NULL,
	"variant" smallint NOT NULL,
	"resources" jsonb NOT NULL,
	"output_count" integer DEFAULT 1 NOT NULL,
	"craft_time" numeric,
	"station" text,
	CONSTRAINT "recipes_item_id_variant_pk" PRIMARY KEY("item_id","variant")
);
--> statement-breakpoint
CREATE TABLE "watchlist" (
	"item_id" text NOT NULL,
	"location_id" text NOT NULL,
	"priority" text DEFAULT 'normal' NOT NULL,
	CONSTRAINT "watchlist_item_id_location_id_pk" PRIMARY KEY("item_id","location_id"),
	CONSTRAINT "watchlist_priority_check" CHECK ("watchlist"."priority" in ('high', 'normal', 'low'))
);
--> statement-breakpoint
ALTER TABLE "price_history" ADD CONSTRAINT "price_history_item_id_items_item_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("item_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_history" ADD CONSTRAINT "price_history_location_id_locations_location_id_fk" FOREIGN KEY ("location_id") REFERENCES "public"."locations"("location_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_snapshots" ADD CONSTRAINT "price_snapshots_item_id_items_item_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("item_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_snapshots" ADD CONSTRAINT "price_snapshots_location_id_locations_location_id_fk" FOREIGN KEY ("location_id") REFERENCES "public"."locations"("location_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recipes" ADD CONSTRAINT "recipes_item_id_items_item_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("item_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "watchlist" ADD CONSTRAINT "watchlist_item_id_items_item_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("item_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "watchlist" ADD CONSTRAINT "watchlist_location_id_locations_location_id_fk" FOREIGN KEY ("location_id") REFERENCES "public"."locations"("location_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "items_tier_idx" ON "items" USING btree ("tier");--> statement-breakpoint
CREATE INDEX "items_category_idx" ON "items" USING btree ("category");