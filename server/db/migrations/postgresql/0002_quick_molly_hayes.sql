CREATE TYPE "public"."vehicleType" AS ENUM('bus');--> statement-breakpoint
CREATE TABLE "vehicles" (
	"id" text PRIMARY KEY NOT NULL,
	"type" "vehicleType" NOT NULL,
	"tripId" text NOT NULL,
	"lat" double precision NOT NULL,
	"lon" double precision NOT NULL,
	"bearing" double precision NOT NULL,
	"timestamp" bigint NOT NULL
);
--> statement-breakpoint
DROP TABLE "users" CASCADE;