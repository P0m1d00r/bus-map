CREATE TYPE "public"."vehicleType" AS ENUM('bus', 'tram');--> statement-breakpoint
CREATE TABLE "gtfsData" (
	"key" text PRIMARY KEY NOT NULL,
	"lastModified" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tripData" (
	"tripId" text PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"routeId" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "vehicles" (
	"id" text PRIMARY KEY NOT NULL,
	"type" "vehicleType" NOT NULL,
	"routeId" text NOT NULL,
	"lat" double precision NOT NULL,
	"lon" double precision NOT NULL,
	"bearing" double precision NOT NULL,
	"timestamp" bigint NOT NULL
);
