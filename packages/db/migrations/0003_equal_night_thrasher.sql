CREATE TABLE "weak_word" (
	"user_id" text NOT NULL,
	"vocab_id" integer NOT NULL,
	"source" text NOT NULL,
	"hits" integer DEFAULT 1 NOT NULL,
	"good_reviews" smallint DEFAULT 0 NOT NULL,
	"last_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "weak_word_user_id_vocab_id_pk" PRIMARY KEY("user_id","vocab_id")
);
--> statement-breakpoint
ALTER TABLE "weak_word" ADD CONSTRAINT "weak_word_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "weak_word" ADD CONSTRAINT "weak_word_vocab_id_vocab_id_fk" FOREIGN KEY ("vocab_id") REFERENCES "public"."vocab"("id") ON DELETE cascade ON UPDATE no action;