CREATE TABLE "gold_prices" (
	"server" text NOT NULL,
	"ts" timestamp with time zone NOT NULL,
	"price" integer NOT NULL,
	CONSTRAINT "gold_prices_server_ts_pk" PRIMARY KEY("server","ts"),
	CONSTRAINT "gold_prices_server_check" CHECK ("gold_prices"."server" in ('europe', 'west', 'east'))
);
