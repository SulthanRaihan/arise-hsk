CREATE TABLE "vocab_lesson" (
	"vocab_id" integer NOT NULL,
	"book" text NOT NULL,
	"lesson" smallint NOT NULL,
	CONSTRAINT "vocab_lesson_vocab_id_book_lesson_pk" PRIMARY KEY("vocab_id","book","lesson")
);
--> statement-breakpoint
ALTER TABLE "vocab_lesson" ADD CONSTRAINT "vocab_lesson_vocab_id_vocab_id_fk" FOREIGN KEY ("vocab_id") REFERENCES "public"."vocab"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "vocab_lesson_book_idx" ON "vocab_lesson" USING btree ("book","lesson");