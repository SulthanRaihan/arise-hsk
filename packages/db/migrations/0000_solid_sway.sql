CREATE TYPE "public"."question_category" AS ENUM('reading_p1_sentence', 'reading_p1_dialog', 'reading_p2_short', 'reading_p2_long', 'reading_p3', 'writing_picture', 'writing_vocab_set');--> statement-breakpoint
CREATE TYPE "public"."card_direction" AS ENUM('hanzi_to_meaning', 'meaning_to_hanzi');--> statement-breakpoint
CREATE TYPE "public"."question_status" AS ENUM('active', 'flagged', 'retired');--> statement-breakpoint
CREATE TYPE "public"."report_reason" AS ENUM('wrong_answer', 'ambiguous', 'out_of_level', 'other');--> statement-breakpoint
CREATE TYPE "public"."submission_status" AS ENUM('queued', 'graded', 'failed');--> statement-breakpoint
CREATE TYPE "public"."track" AS ENUM('flashcard', 'reading', 'writing');--> statement-breakpoint
CREATE TYPE "public"."xp_track" AS ENUM('flashcard', 'reading', 'writing', 'all');--> statement-breakpoint
CREATE TABLE "account" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp,
	"refresh_token_expires_at" timestamp,
	"scope" text,
	"password" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "card_review" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"vocab_id" integer NOT NULL,
	"direction" "card_direction" NOT NULL,
	"rating" smallint NOT NULL,
	"reviewed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "daily_quota" (
	"user_id" text NOT NULL,
	"date" date NOT NULL,
	"category" "question_category" NOT NULL,
	"new_items_served" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "daily_quota_user_id_date_category_pk" PRIMARY KEY("user_id","date","category")
);
--> statement-breakpoint
CREATE TABLE "league_week" (
	"week_start" date NOT NULL,
	"track" "track" NOT NULL,
	"user_id" text NOT NULL,
	"tier" smallint NOT NULL,
	"group_no" smallint DEFAULT 1 NOT NULL,
	"xp" integer NOT NULL,
	"final_rank" smallint NOT NULL,
	"new_tier" smallint NOT NULL,
	CONSTRAINT "league_week_week_start_track_user_id_pk" PRIMARY KEY("week_start","track","user_id")
);
--> statement-breakpoint
CREATE TABLE "profile" (
	"user_id" text PRIMARY KEY NOT NULL,
	"username" text NOT NULL,
	"avatar_url" text,
	"timezone" text DEFAULT 'Asia/Shanghai' NOT NULL,
	"daily_goal" integer DEFAULT 20 NOT NULL,
	"xp_total" integer DEFAULT 0 NOT NULL,
	"streak_current" integer DEFAULT 0 NOT NULL,
	"streak_best" integer DEFAULT 0 NOT NULL,
	"last_active_date" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "question" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"category" "question_category" NOT NULL,
	"payload" jsonb NOT NULL,
	"answer_key" jsonb NOT NULL,
	"item_count" smallint NOT NULL,
	"vocab_ids" integer[] DEFAULT '{}'::integer[] NOT NULL,
	"status" "question_status" DEFAULT 'active' NOT NULL,
	"source_model" text,
	"report_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "question_attempt" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"question_id" uuid NOT NULL,
	"answers" jsonb NOT NULL,
	"score" real NOT NULL,
	"is_correct" boolean NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "question_report" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"question_id" uuid NOT NULL,
	"reason" "report_reason" NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "session" (
	"id" text PRIMARY KEY NOT NULL,
	"expires_at" timestamp NOT NULL,
	"token" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"user_id" text NOT NULL,
	CONSTRAINT "session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "user_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "user_card" (
	"user_id" text NOT NULL,
	"vocab_id" integer NOT NULL,
	"direction" "card_direction" NOT NULL,
	"state" smallint DEFAULT 0 NOT NULL,
	"stability" real DEFAULT 0 NOT NULL,
	"difficulty" real DEFAULT 0 NOT NULL,
	"scheduled_days" integer DEFAULT 0 NOT NULL,
	"learning_steps" integer DEFAULT 0 NOT NULL,
	"reps" integer DEFAULT 0 NOT NULL,
	"lapses" integer DEFAULT 0 NOT NULL,
	"due_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_review_at" timestamp with time zone,
	CONSTRAINT "user_card_user_id_vocab_id_direction_pk" PRIMARY KEY("user_id","vocab_id","direction")
);
--> statement-breakpoint
CREATE TABLE "user_league" (
	"user_id" text NOT NULL,
	"track" "track" NOT NULL,
	"tier" smallint DEFAULT 0 NOT NULL,
	CONSTRAINT "user_league_user_id_track_pk" PRIMARY KEY("user_id","track")
);
--> statement-breakpoint
CREATE TABLE "verification" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "vocab" (
	"id" integer PRIMARY KEY NOT NULL,
	"hanzi" text NOT NULL,
	"homograph" smallint,
	"pinyin" text NOT NULL,
	"pos" text,
	"meaning_en" text,
	"meaning_id" text,
	"hsk_level" smallint NOT NULL,
	"lesson" text,
	"image_query" text
);
--> statement-breakpoint
CREATE TABLE "vocab_example" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"vocab_id" integer NOT NULL,
	"sort" smallint DEFAULT 0 NOT NULL,
	"zh" text NOT NULL,
	"pinyin" text,
	"translation_id" text,
	"usage_note" text
);
--> statement-breakpoint
CREATE TABLE "writing_submission" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"question_id" uuid NOT NULL,
	"answer_text" text NOT NULL,
	"status" "submission_status" DEFAULT 'queued' NOT NULL,
	"provider" text,
	"feedback" jsonb,
	"score" smallint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"graded_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "xp_event" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"amount" integer NOT NULL,
	"track" "xp_track" NOT NULL,
	"reason" text NOT NULL,
	"ref_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "card_review" ADD CONSTRAINT "card_review_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "card_review" ADD CONSTRAINT "card_review_vocab_id_vocab_id_fk" FOREIGN KEY ("vocab_id") REFERENCES "public"."vocab"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "daily_quota" ADD CONSTRAINT "daily_quota_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "league_week" ADD CONSTRAINT "league_week_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profile" ADD CONSTRAINT "profile_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "question_attempt" ADD CONSTRAINT "question_attempt_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "question_attempt" ADD CONSTRAINT "question_attempt_question_id_question_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."question"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "question_report" ADD CONSTRAINT "question_report_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "question_report" ADD CONSTRAINT "question_report_question_id_question_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."question"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_card" ADD CONSTRAINT "user_card_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_card" ADD CONSTRAINT "user_card_vocab_id_vocab_id_fk" FOREIGN KEY ("vocab_id") REFERENCES "public"."vocab"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_league" ADD CONSTRAINT "user_league_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vocab_example" ADD CONSTRAINT "vocab_example_vocab_id_vocab_id_fk" FOREIGN KEY ("vocab_id") REFERENCES "public"."vocab"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "writing_submission" ADD CONSTRAINT "writing_submission_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "writing_submission" ADD CONSTRAINT "writing_submission_question_id_question_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."question"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "xp_event" ADD CONSTRAINT "xp_event_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_user_idx" ON "account" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "card_review_user_idx" ON "card_review" USING btree ("user_id","reviewed_at");--> statement-breakpoint
CREATE INDEX "card_review_vocab_idx" ON "card_review" USING btree ("user_id","vocab_id");--> statement-breakpoint
CREATE UNIQUE INDEX "profile_username_lower_uq" ON "profile" USING btree (lower("username"));--> statement-breakpoint
CREATE INDEX "question_pick_idx" ON "question" USING btree ("category","status","created_at");--> statement-breakpoint
CREATE INDEX "question_attempt_user_idx" ON "question_attempt" USING btree ("user_id","question_id");--> statement-breakpoint
CREATE INDEX "question_attempt_recent_idx" ON "question_attempt" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "question_report_user_question_uq" ON "question_report" USING btree ("user_id","question_id");--> statement-breakpoint
CREATE INDEX "session_user_idx" ON "session" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "user_card_due_idx" ON "user_card" USING btree ("user_id","direction","due_at");--> statement-breakpoint
CREATE INDEX "verification_identifier_idx" ON "verification" USING btree ("identifier");--> statement-breakpoint
CREATE INDEX "vocab_level_idx" ON "vocab" USING btree ("hsk_level");--> statement-breakpoint
CREATE INDEX "vocab_hanzi_idx" ON "vocab" USING btree ("hanzi");--> statement-breakpoint
CREATE INDEX "vocab_example_vocab_idx" ON "vocab_example" USING btree ("vocab_id");--> statement-breakpoint
CREATE INDEX "writing_submission_user_idx" ON "writing_submission" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "writing_submission_status_idx" ON "writing_submission" USING btree ("status");--> statement-breakpoint
CREATE INDEX "xp_event_track_time_idx" ON "xp_event" USING btree ("track","created_at");--> statement-breakpoint
CREATE INDEX "xp_event_user_time_idx" ON "xp_event" USING btree ("user_id","created_at");